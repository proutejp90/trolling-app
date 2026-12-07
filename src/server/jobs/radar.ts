/**
 * The radar step of the conditions job (docs/WEATHER-RADAR.md, 4 and 5). Every 30 minutes, after the conditions
 * refresh: reads the newest HRRR run and, when it is new, samples its 24 forecast frames around each port; reads the
 * newest live mosaic for heavy returns near each port; then stores each port's line. Requests read the stored line.
 *
 * Each part fails alone: without live radar the model's line still stands, and without a new run the frames already
 * stored still give the line, moved on with the clock.
 */
import type { Threshold } from "@recommender/engine";
import type { Queryable } from "../db";
import { portWorked } from "../lakes";
import { tileKey, tilesWithin, type TileRef } from "@/lib/radar-tiles";
import { decideLine, sampleAround, type FrameSample } from "../radar";
import { FORECAST_MINUTES, SAMPLE_ZOOM, fetchLiveTime, fetchRun, fetchTile, forecastLayer, forecastPixel, liveDbz, liveLayer } from "../sources/mesonet";

export interface RadarSummary { run: string | null; live: string | null; sampled_run: boolean; tiles: number; lines: { port: string; kind: string | null }[]; errors: string[] }

interface Port { id: string; name: string; lat: number; lon: number }

const union = (ports: Port[], miles: number): TileRef[] => {
  const seen = new Map<string, TileRef>();
  for (const p of ports) for (const t of tilesWithin(p.lat, p.lon, miles, SAMPLE_ZOOM)) seen.set(tileKey(t), t);
  return [...seen.values()];
};

async function loadTiles(layer: string, name: string, tiles: TileRef[]): Promise<Map<string, Uint8Array>> {
  const out = new Map<string, Uint8Array>();
  for (const t of tiles) out.set(tileKey(t), await fetchTile(layer, name, t));
  return out;
}

export async function refreshRadar(q: Queryable, now: Date): Promise<RadarSummary> {
  const summary: RadarSummary = { run: null, live: null, sampled_run: false, tiles: 0, lines: [], errors: [] };
  const thresholds = (await q.query("select name, value from public.thresholds where name like 'radar_%'")).rows as Threshold[];
  const num = (name: string, fallback: number) => Number(thresholds.find((t) => t.name === name)?.value ?? fallback);
  const near = num("radar_near_miles", 10), storm = num("radar_storm_miles", 25), light = num("radar_light_dbz", 20), heavy = num("radar_heavy_dbz", 45);
  const ports = (await q.query(`select id, name, lat::float8 as lat, lon::float8 as lon from public.ports where ${portWorked()} order by name`)).rows as Port[];
  const stored = new Map((await q.query("select port_id, run_at, frames from public.radar_lines")).rows.map((r) => [r.port_id as string, r as { run_at: Date | null; frames: FrameSample[] }]));

  // --- The model: sample a run once, when it is new ---
  let run: Date | null = null;
  const frames = new Map<string, FrameSample[]>();
  try {
    run = await fetchRun();
    summary.run = run.toISOString();
    const fresh = ports.some((p) => stored.get(p.id)?.run_at?.getTime() !== run!.getTime());
    if (fresh) {
      const tiles = union(ports, near);
      for (const minutes of FORECAST_MINUTES) {
        const px = await loadTiles(forecastLayer(run, minutes), `hrrr-F${String(minutes).padStart(4, "0")}`, tiles);
        summary.tiles += px.size;
        const valid = new Date(run.getTime() + minutes * 60_000).toISOString();
        for (const p of ports) {
          const s = sampleAround(px, p.lat, p.lon, near, SAMPLE_ZOOM, forecastPixel, heavy);
          frames.set(p.id, [...(frames.get(p.id) ?? []), { valid, maxDbz: s.maxDbz, type: s.type }]);
        }
      }
      summary.sampled_run = true;
    }
  } catch (err) {
    summary.errors.push(`Radar model run: ${(err as Error).message}`);
    frames.clear();
    run = null;
  }

  // --- Live radar: heavy returns near each port, from the newest mosaic ---
  let liveAt: Date | null = null;
  const live = new Map<string, { miles: number; bearing: string } | null>();
  try {
    liveAt = await fetchLiveTime();
    summary.live = liveAt.toISOString();
    const px = await loadTiles(liveLayer(liveAt), "live", union(ports, storm));
    summary.tiles += px.size;
    const decode = (r: number, g: number, b: number) => { const dbz = liveDbz(r, g, b); return dbz === null ? null : { dbz, type: null }; };
    for (const p of ports) live.set(p.id, sampleAround(px, p.lat, p.lon, storm, SAMPLE_ZOOM, decode, heavy).nearestHeavy);
  } catch (err) {
    summary.errors.push(`Radar live: ${(err as Error).message}`);
    liveAt = null;
  }

  for (const p of ports) {
    const prev = stored.get(p.id);
    // A new run's frames, else the frames stored with the run they came from.
    const own = frames.get(p.id) ?? prev?.frames ?? [];
    const runAt = frames.has(p.id) ? run : prev?.run_at ?? null;
    const facts = decideLine({ frames: own, live: live.get(p.id) ?? null, now, runAt, liveAt, lightDbz: light, heavyDbz: heavy });
    await q.query(
      `insert into public.radar_lines (port_id, kind, source, at, hours, run_at, live_at, storm_miles, storm_bearing, frames, checked_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       on conflict (port_id) do update set kind = excluded.kind, source = excluded.source, at = excluded.at, hours = excluded.hours, run_at = excluded.run_at,
         live_at = coalesce(excluded.live_at, radar_lines.live_at), storm_miles = excluded.storm_miles, storm_bearing = excluded.storm_bearing, frames = excluded.frames, checked_at = excluded.checked_at`,
      [p.id, facts?.kind ?? null, facts?.source ?? null, facts?.at ?? null, facts?.hours ?? null, runAt, liveAt, facts?.storm_miles ?? null, facts?.storm_bearing ?? null, JSON.stringify(own), now],
    );
    summary.lines.push({ port: p.name, kind: facts?.kind ?? null });
  }
  return summary;
}
