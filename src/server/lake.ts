/**
 * The lake map and its list (docs/PORT-MAP-REPORTS.md, 3): one snapshot a port, north to south, from the
 * cache alone. Each port's headline is its shared brief for Home (the same stored summary Home shows), so
 * the map costs at most one AI call a port an hour.
 */
import { compassPoint } from "@/lib/format";
import { BREAK_BANDS, portSlug, tempScale, type BreakScale, type TempScale } from "@/lib/lake-map";
import type { Queryable } from "./db";
import { localDate } from "./forecast-panel";
import { MICHIGAN_LAKE, type MapLake } from "@/lib/lake-geo";
import { activeLakes, portListed, portWorked } from "./lakes";
import { recommend } from "./recommend";
import { loadRuleset } from "./ruleset";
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
export async function lakeSurface(q: Queryable | null, now: Date, lake = "michigan"): Promise<LakeSurface | null> {
  if (!q) return null;
  const row = (await q.query("select valid_at, cell_deg, cells from public.lake_surface where lake_id = $2 and valid_at > $1 order by valid_at desc limit 1", [new Date(now.getTime() - SURFACE_MAX_AGE_H * 3_600_000), lake])).rows[0];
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

/**
 * The lakes this visitor may look at on the map, and the one being viewed (docs/LAKES-WALLEYE-SPEC.md, 2): the lake
 * asked for when the visitor may see it, else the current port's lake, else Lake Michigan. A lake in testing is an
 * admin's only.
 */
export async function lakeChoice(q: Queryable | null, asked: string | null, who: { admin?: boolean; port?: string | null } = {}): Promise<{ lake: MapLake; lakes: MapLake[]; port_lake: string | null }> {
  const lakes: MapLake[] = q ? (await activeLakes(q, who)).map((l) => ({ id: l.id, name: l.name, bounds: { south: l.lat_min, north: l.lat_max, west: l.lon_min, east: l.lon_max } })) : [];
  // The current port's lake, when this visitor may see that lake: the map opens on it.
  const found = q && who.port ? ((await q.query("select lake from public.ports where name = $1 and active", [who.port])).rows[0]?.lake as string | undefined) : undefined;
  const portLake = lakes.some((l) => l.id === found) ? found! : null;
  const lake = lakes.find((l) => l.id === asked) ?? lakes.find((l) => l.id === portLake) ?? lakes.find((l) => l.id === "michigan") ?? lakes[0] ?? MICHIGAN_LAKE;
  return { lake, lakes: lakes.length ? lakes : [MICHIGAN_LAKE], port_lake: portLake };
}

/** One lake's ports, north to south: the listed ones, and for an admin a lake in testing's too. */
export async function lakePorts(q: Queryable, lake: string, who: { admin?: boolean } = {}): Promise<{ name: string; state: string; lat: number; lon: number; tz: string; target_species: string[] }[]> {
  const { rows } = await q.query(
    `select name, state, lat, lon, coalesce(time_zone, 'America/Detroit') as tz, target_species from public.ports where ${who.admin ? portWorked() : portListed()} and lake = $1 order by lat desc`, [lake]);
  return rows.map((r) => ({ name: r.name as string, state: r.state as string, lat: Number(r.lat), lon: Number(r.lon), tz: r.tz as string, target_species: (r.target_species as string[] | null) ?? ["chinook"] }));
}

export async function lakeOverview(deps: SummaryDeps & { db: Queryable | null }, view: { lake?: string; admin?: boolean } = {}): Promise<{ ports: PortSnapshot[]; updated_at: string | null }> {
  const ports = deps.db ? await lakePorts(deps.db, view.lake ?? "michigan", view) : [];
  // One read of the rules and the catalog for the whole lake: read per port, they were a third of the map's queries.
  const ruleset = deps.db && ports.length ? await loadRuleset(deps.db) : undefined;
  const snaps = await Promise.all(ports.map(async (p): Promise<PortSnapshot | null> => {
    try {
      const date = localDate(deps.now, p.tz);
      const rec = await recommend({ port: p.name, date }, { db: deps.db, now: deps.now, store: false, user: null, ruleset });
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

/** A stored copy older than this is not used. The job runs every half hour; this leaves room for a late one. */
export const LAKE_OVERVIEW_MAX_AGE_MIN = 40;

/**
 * The scheduled job: builds the map's ports for every lake visitors can see and stores a row a lake. Run after each
 * refresh, so a visitor's map reads one row and does not build a plan for every port.
 */
export async function storeLakeOverviews(deps: SummaryDeps & { db: Queryable }): Promise<{ lakes: { lake: string; ports: number }[] }> {
  const lakes = await activeLakes(deps.db);
  const out: { lake: string; ports: number }[] = [];
  // One lake at a time: the pool has two connections, and a lake's ports already share them.
  for (const l of lakes) {
    const o = await lakeOverview(deps, { lake: l.id });
    await deps.db.query(
      `insert into public.lake_overviews (lake_id, built_at, ports, updated_at) values ($1, $2, $3::jsonb, $4)
       on conflict (lake_id) do update set built_at = excluded.built_at, ports = excluded.ports, updated_at = excluded.updated_at`,
      [l.id, deps.now.toISOString(), JSON.stringify(o.ports), o.updated_at]);
    out.push({ lake: l.id, ports: o.ports.length });
  }
  return { lakes: out };
}

/**
 * The map's ports for a request: a visitor gets the stored copy when there is a fresh one, and a live build
 * otherwise (no row yet, a row too old, a store that cannot be read). An admin always gets a live build, because
 * theirs holds the ports of a lake in testing.
 */
export async function lakeOverviewFor(deps: SummaryDeps & { db: Queryable | null }, view: { lake?: string; admin?: boolean } = {}): Promise<{ ports: PortSnapshot[]; updated_at: string | null }> {
  if (deps.db && !view.admin) {
    try {
      const oldest = new Date(deps.now.getTime() - LAKE_OVERVIEW_MAX_AGE_MIN * 60_000).toISOString();
      const row = (await deps.db.query("select ports, updated_at from public.lake_overviews where lake_id = $1 and built_at >= $2 and built_at <= $3", [view.lake ?? "michigan", oldest, deps.now.toISOString()])).rows[0];
      if (row) return { ports: row.ports as PortSnapshot[], updated_at: (row.updated_at as string | null) ?? null };
    } catch (err) {
      console.error("lake overview: stored copy could not be read", err);
    }
  }
  return lakeOverview(deps, view);
}

/**
 * The lake map's answer is never kept by a cache. A CDN copy was tried (Dec 2026) and taken out the same day:
 * Netlify's Next.js runtime keys its copies on the path alone, so a request for Lake Erie was answered with Lake
 * Michigan's. An admin's answer (lakes in testing) is marked private as it always was.
 */
export function lakeCacheHeaders(admin: boolean): Record<string, string> {
  return admin ? { "Cache-Control": "private, no-store" } : { "Cache-Control": "no-store" };
}
