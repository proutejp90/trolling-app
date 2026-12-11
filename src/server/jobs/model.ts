/**
 * Stores what the lake model job posts: sample points off each port and one modeled
 * temperature profile per point per hour. The job (jobs/lake_model, Python, on GitHub
 * Actions) does the reading; this is the only code that writes it down.
 */
import type { Threshold } from "@recommender/engine";
import { z } from "zod";
import { distanceMi } from "../../../seed/geo";
import type { Queryable } from "../db";
import { steepestDropM } from "../model";
import { ONTARIO_LINE } from "../../lib/border-lines";

const point = z.object({
  port_id: z.string().uuid(), label: z.enum(["near", "mid", "off"]),
  lat: z.number().min(41).max(47), lon: z.number().min(-89).max(-78),
  node_index: z.number().int().min(0), bottom_depth_m: z.number().min(1).max(300),
}).strict();

const layer = z.object({ depth_m: z.number().min(0).max(300), temp_c: z.number().min(-1).max(35) }).strict();
const profile = z.object({
  port_id: z.string().uuid(), label: z.enum(["near", "mid", "off"]),
  valid_at: z.string().datetime(), is_forecast: z.boolean(),
  profile: z.array(layer).min(3).max(40),
  surface_temp_c: z.number().min(-1).max(35),
  break_depth_m: z.number().min(0).max(300).nullable(),
  band_depth_m: z.number().min(0).max(300).nullable(),
}).strict();

/** The surface temperature over one lake in small cells: [lat, lon, °C] each (docs/PORT-MAP-REPORTS.md, 3.1). */
// Every lake's box at once (Lake Michigan west to Lake Erie east), with a little room past the edges for the centre of
// a cell that straddles one. storeModel then holds a grid to the box of the lake it names.
const cellLat = z.number().min(41.25).max(46.45), cellLon = z.number().min(-88.25).max(-78.75), cellTemp = z.number().min(-1).max(35);
/** [lat, lon, °C], or with the break: [lat, lon, °C, break in metres or null, top-to-bottom cooling in °C or null]. */
const cell = z.union([z.tuple([cellLat, cellLon, cellTemp]), z.tuple([cellLat, cellLon, cellTemp, z.number().min(0).max(300).nullable(), z.number().min(0).max(35).nullable()])]);
// `lake` is the lake the grid covers; an upload that names none is Lake Michigan's, as every upload once was.
const surface = z.object({ lake: z.string().min(1).max(40).optional(), valid_at: z.string().datetime(), cell_deg: z.number().positive().max(0.5), cells: z.array(cell).min(1).max(20000) }).strict();

export const modelUpload = z.object({
  run_at: z.string().datetime(),
  points: z.array(point).max(200),
  profiles: z.array(profile).max(5000),
  surface: surface.optional(),
}).strict();
export type ModelUpload = z.infer<typeof modelUpload>;

/** The models the job can read. Keep in step with SOURCES in jobs/lake_model/lake_model.py. */
export const MODEL_SOURCES = ["lmhofs", "leofs"];

/** What the job needs to know before it reads anything: the lakes and their bounds, the ports and the top of the temperature band. */
export async function modelSetup(q: Queryable, thresholds: Threshold[]) {
  const band = thresholds.find((t) => t.name === "temp_band_f")?.value;
  // Every lake that is switched on, in testing or not, whose model the job can read (NOAA's Lake Michigan and Huron
  // model and its Lake Erie model), with its bounds and its ports. A lake that is off costs no reads.
  const lakes = (await q.query("select id, model_source, lat_min, lat_max, lon_min, lon_max from public.lakes where active and model_source = any($1) order by sort, id", [MODEL_SOURCES])).rows;
  const { rows } = await q.query("select id, name, lat, lon, shore, lake from public.ports where active and lake = any($1) order by lat", [lakes.map((l) => l.id)]);
  return {
    temp_band_top_f: band !== null && typeof band === "object" ? band.max : 55,
    lakes: lakes.map((l) => ({ id: l.id as string, model_source: l.model_source as string, lat: [Number(l.lat_min), Number(l.lat_max)] as [number, number], lon: [Number(l.lon_min), Number(l.lon_max)] as [number, number] })),
    ports: rows.map((r) => ({ id: r.id as string, name: r.name as string, lat: Number(r.lat), lon: Number(r.lon), shore: r.shore as "east" | "west" | null, lake: r.lake as string })),
    // The Ontario line as [lon, lat]: a port with one sample point keeps it on its own side (the Weather Service forecasts no waves across it).
    ontario_line: ONTARIO_LINE.points,
  };
}

/**
 * Keeps the model honest: wherever a buoy has measured a temperature profile within a few miles
 * of a sample point, the measured and modeled break depths are stored side by side. Run from
 * the conditions refresh, after new readings arrive. One row per point and reading.
 */
export async function recordModelChecks(q: Queryable, thresholds: Threshold[], now: Date): Promise<number> {
  const maxMiles = Number(thresholds.find((t) => t.name === "model_check_max_miles")?.value ?? 5);
  const { rows } = await q.query(
    `select mp.id as point_id, mp.lat as point_lat, mp.lon as point_lon, s.lat as station_lat, s.lon as station_lon,
            o.observed_at, o.temp_profile, pr.break_depth_m as modeled
     from public.model_points mp
     join public.port_stations ps on ps.port_id = mp.port_id
     join public.stations s on s.id = ps.station_id and s.source <> 'nws'
     join lateral (
       select observed_at, temp_profile from public.observations
       where station_id = s.id and observed_at > $1 and observed_at <= $2 and jsonb_array_length(coalesce(temp_profile, '[]'::jsonb)) >= 3
       order by observed_at desc limit 1
     ) o on true
     join lateral (
       select break_depth_m from public.model_profiles
       where model_point_id = mp.id and valid_at between o.observed_at - interval '45 minutes' and o.observed_at + interval '45 minutes'
       order by abs(extract(epoch from valid_at - o.observed_at)) limit 1
     ) pr on true
     where pr.break_depth_m is not null`,
    [new Date(now.getTime() - 3 * 3_600_000), now],
  );
  let stored = 0;
  for (const r of rows) {
    if (distanceMi(Number(r.point_lat), Number(r.point_lon), Number(r.station_lat), Number(r.station_lon)) > maxMiles) continue;
    const measured = steepestDropM(r.temp_profile as { depth_m: number; temp_c: number }[]);
    if (measured === null) continue;
    const res = await q.query(
      `insert into public.model_checks (model_point_id, checked_at, measured_source, measured_break_m, modeled_break_m)
       values ($1, $2, 'buoy', $3, $4) on conflict (model_point_id, checked_at, measured_source) do nothing`,
      [r.point_id, r.observed_at, measured, r.modeled],
    );
    stored += res.rowCount ?? 0;
  }
  return stored;
}

/** A grid the app will not store: it names no lake the app has, or reaches outside that lake's box. */
export class SurfaceRefused extends Error {}

const KEEP_PAST_HOURS = 48; // yesterday's profile is needed to see an upwelling arrive

export async function storeModel(q: Queryable, upload: ModelUpload, now: Date): Promise<{ points: number; profiles: number }> {
  if (upload.points.length) {
    // A point that moved to another node is another place: the forecast cell and the wave hours kept for the old one go.
    const moved = `jsonb_to_recordset($1::jsonb) as x(port_id uuid, label text, node_index int) where mp.port_id = x.port_id and mp.label = x.label and mp.node_index is distinct from x.node_index`;
    await q.query(`delete from public.wave_forecasts w using public.model_points mp, ${moved} and w.model_point_id = mp.id`, [JSON.stringify(upload.points)]);
    await q.query(`update public.model_points mp set nws = null from ${moved}`, [JSON.stringify(upload.points)]);
    await q.query(
      `insert into public.model_points (port_id, label, lat, lon, node_index, bottom_depth_m)
       select x.port_id, x.label, x.lat, x.lon, x.node_index, x.bottom_depth_m
       from jsonb_to_recordset($1::jsonb) as x(port_id uuid, label text, lat double precision, lon double precision, node_index int, bottom_depth_m numeric)
       join public.ports p on p.id = x.port_id
       on conflict (port_id, label) do update set lat = excluded.lat, lon = excluded.lon, node_index = excluded.node_index, bottom_depth_m = excluded.bottom_depth_m`,
      [JSON.stringify(upload.points)],
    );
  }
  let stored = 0;
  if (upload.profiles.length) {
    // An older run never replaces a newer run's value for the same hour.
    const res = await q.query(
      `insert into public.model_profiles (model_point_id, run_at, valid_at, is_forecast, profile, surface_temp_c, break_depth_m, band_depth_m)
       select mp.id, $2, x.valid_at, x.is_forecast, x.profile, x.surface_temp_c, x.break_depth_m, x.band_depth_m
       from jsonb_to_recordset($1::jsonb) as x(port_id uuid, label text, valid_at timestamptz, is_forecast boolean, profile jsonb, surface_temp_c numeric, break_depth_m numeric, band_depth_m numeric)
       join public.model_points mp on mp.port_id = x.port_id and mp.label = x.label
       on conflict (model_point_id, valid_at) do update set
         run_at = excluded.run_at, is_forecast = excluded.is_forecast, profile = excluded.profile,
         surface_temp_c = excluded.surface_temp_c, break_depth_m = excluded.break_depth_m, band_depth_m = excluded.band_depth_m
       where public.model_profiles.run_at <= excluded.run_at`,
      [JSON.stringify(upload.profiles), upload.run_at],
    );
    stored = res.rowCount ?? 0;
  }
  await q.query("delete from public.model_profiles where valid_at < $1", [new Date(now.getTime() - KEEP_PAST_HOURS * 3_600_000)]);
  if (upload.surface) {
    const lakeId = upload.surface.lake ?? "michigan";
    const lake = (await q.query("select lat_min, lat_max, lon_min, lon_max from public.lakes where id = $1", [lakeId])).rows[0];
    if (!lake) throw new SurfaceRefused(`no lake named ${lakeId}`);
    // A cell's centre sits inside its lake's box, give or take the half cell that straddles an edge.
    const half = upload.surface.cell_deg / 2 + 1e-9;
    const out = upload.surface.cells.find(([lat, lon]) => lat < Number(lake.lat_min) - half || lat > Number(lake.lat_max) + half || lon < Number(lake.lon_min) - half || lon > Number(lake.lon_max) + half);
    if (out) throw new SurfaceRefused(`a cell at ${out[0]}, ${out[1]} is outside ${lakeId}`);
    await q.query(
      `insert into public.lake_surface (lake_id, run_at, valid_at, cell_deg, cells) values ($1, $2, $3, $4, $5::jsonb)
       on conflict (lake_id, valid_at) do update set run_at = excluded.run_at, cell_deg = excluded.cell_deg, cells = excluded.cells where public.lake_surface.run_at <= excluded.run_at`,
      [lakeId, upload.run_at, upload.surface.valid_at, upload.surface.cell_deg, JSON.stringify(upload.surface.cells)]);
    // The map reads only the lake's newest; a few are kept in case a run arrives late.
    await q.query("delete from public.lake_surface where lake_id = $1 and id not in (select id from public.lake_surface where lake_id = $1 order by valid_at desc limit 4)", [lakeId]);
  }
  return { points: upload.points.length, profiles: stored };
}
