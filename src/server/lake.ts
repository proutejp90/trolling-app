/**
 * The lake map and its list (docs/PORT-MAP-REPORTS.md, 3): one snapshot a port, north to south, from the
 * cache alone. Each port's headline is its shared brief for Home (the same stored summary Home shows), so
 * the map costs at most one AI call a port an hour.
 */
import { compassPoint } from "@/lib/format";
import { BREAK_BANDS, portSlug, tempScale, type BreakScale, type TempScale } from "@/lib/lake-map";
import type { Queryable } from "./db";
import { localDate } from "./forecast-panel";
import { portListed } from "./lakes";
import { recommend } from "./recommend";
import { briefForRec, type SummaryDeps } from "./summaries/make";

export interface PortSnapshot {
  name: string; state: string; slug: string; lat: number; lon: number;
  /** The surface temperature the port's result uses, and whether a buoy measured it or the lake model gave it. */
  surface_f: number | null; surface_source: "Measured" | "Modeled" | null;
  /** Measured at a station when one reports today, else the forecast for now. */
  wind_mph: number | null; wind_from: string | null; wind_source: "Measured" | "Forecast" | null;
  break_ft: { min: number; max: number } | null; break_modeled: boolean;
  headline: string; brief_source: "agent" | "template"; label_time: string | null;
}

/**
 * The newest lake grid, when it is under a day old (docs/PORT-MAP-REPORTS.md, 3.1): each cell's surface temperature
 * in °F and its break in feet. A cell whose column cools less than break_min_drop_f top to bottom is mixed, with no
 * break, by the same rule as a port's own profile. Null when there is no grid.
 */
export interface LakeSurface {
  valid_at: string; cell_deg: number;
  /** [lat, lon, °F, break ft or null] */
  cells: [number, number, number, number | null][];
  min_f: number; max_f: number;
  /** The breaks' range, or null when the grid has none (an older upload, or the whole lake mixed). */
  break_ft: { min_ft: number; max_ft: number } | null;
  /** Whether the grid carries breaks at all: an upload from before the break layer does not. */
  has_breaks: boolean;
  /** The colour scales the map and its key share (3.3): temperature fitted to most of the water; the break to break_max_ft. */
  temp_scale: TempScale;
  break_scale: BreakScale;
}
const SURFACE_MAX_AGE_H = 24;
export async function lakeSurface(q: Queryable | null, now: Date): Promise<LakeSurface | null> {
  if (!q) return null;
  const row = (await q.query("select valid_at, cell_deg, cells from public.lake_surface where valid_at > $1 order by valid_at desc limit 1", [new Date(now.getTime() - SURFACE_MAX_AGE_H * 3_600_000)])).rows[0];
  if (!row) return null;
  const th = new Map((await q.query("select name, value from public.thresholds where name in ('break_min_drop_f', 'break_max_ft')")).rows.map((r) => [r.name as string, Number(r.value)]));
  const minDropF = th.get("break_min_drop_f") ?? 2, capFt = th.get("break_max_ft") ?? 150;
  const cells = (row.cells as number[][]).map(([lat, lon, c, brk, cool]): [number, number, number, number | null] => {
    const mixed = cool === null || cool === undefined || cool * 9 / 5 < minDropF - 1e-9;
    // °F to a tenth, not whole degrees: whole degrees make the smooth map's band edges follow the squares' steps.
    return [lat!, lon!, Math.round((c! * 9 / 5 + 32) * 10) / 10, brk === null || brk === undefined || mixed ? null : Math.round(brk * 3.28084)];
  });
  const temps = cells.map((c) => c[2]);
  const breaks = cells.map((c) => c[3]).filter((b): b is number => b !== null);
  return {
    valid_at: new Date(row.valid_at).toISOString(), cell_deg: Number(row.cell_deg), cells, min_f: Math.round(Math.min(...temps)), max_f: Math.round(Math.max(...temps)),
    break_ft: breaks.length ? { min_ft: Math.min(...breaks), max_ft: Math.max(...breaks) } : null,
    has_breaks: (row.cells as number[][]).some((c) => c.length >= 5),
    temp_scale: tempScale(temps), break_scale: { cap_ft: capFt, step_ft: capFt / BREAK_BANDS },
  };
}

export async function lakeOverview(deps: SummaryDeps & { db: Queryable | null }): Promise<{ ports: PortSnapshot[]; updated_at: string | null }> {
  const ports = deps.db
    ? (await deps.db.query(`select name, state, lat, lon, coalesce(time_zone, 'America/Detroit') as tz from public.ports where ${portListed()} order by lat desc`)).rows
    : [];
  const snaps = await Promise.all(ports.map(async (p): Promise<PortSnapshot | null> => {
    try {
      const date = localDate(deps.now, p.tz);
      const rec = await recommend({ port: p.name, date }, { db: deps.db, now: deps.now, store: false, user: null });
      const { brief, facts } = await briefForRec(rec, { date, place: "home" }, deps);
      const c = rec.conditions;
      const station = c.readings.find((r) => r.used_for.includes("wind") && r.wind_speed_mph !== null) ?? null;
      const fc = c.forecast;
      const windMph = station?.wind_speed_mph ?? fc?.wind_speed_mph ?? null;
      const windDir = station ? station.wind_dir_deg : fc?.wind_dir_deg ?? null;
      return {
        name: p.name, state: p.state, slug: portSlug(p.name), lat: Number(p.lat), lon: Number(p.lon),
        surface_f: c.water_temp_surface_f === null ? null : Math.round(c.water_temp_surface_f), surface_source: c.surface_source,
        wind_mph: windMph === null ? null : Math.round(windMph), wind_from: windDir === null ? null : compassPoint(windDir), wind_source: station ? "Measured" : windMph !== null ? "Forecast" : null,
        break_ft: facts.break ? { min: facts.break.min_ft, max: facts.break.max_ft } : null, break_modeled: Boolean(facts.break?.modeled),
        headline: brief.headline, brief_source: brief.source, label_time: brief.label_time,
      };
    } catch (err) {
      console.error(`lake snapshot failed for ${p.name}`, err);
      return null;
    }
  }));
  const ok = snaps.filter((s): s is PortSnapshot => s !== null);
  const updated = ok.map((s) => s.label_time).filter((t): t is string => Boolean(t)).sort().at(-1) ?? null;
  return { ports: ok, updated_at: updated };
}
