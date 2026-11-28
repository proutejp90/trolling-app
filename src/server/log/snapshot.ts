/** The conditions copied into a pass when it is stored, so later analysis does not depend on the cache. */
import { loadConditions, type PortRow } from "../conditions";
import type { Queryable } from "../db";
import { localDate } from "../forecast-panel";
import { loadRuleset } from "../ruleset";

/** Wind, sky, surface temperature and where the water temperature came from, as the cache has them now. */
export function snapshotFromCache(q: Queryable, now: Date) {
  let thresholds: Awaited<ReturnType<typeof loadRuleset>>["thresholds"] | null = null;
  return async (portId: string): Promise<Record<string, unknown> | null> => {
    const row = (await q.query("select id, name, shore, lat, lon, time_zone from public.ports where id = $1", [portId])).rows[0];
    if (!row) return null;
    const port: PortRow = { id: row.id, name: row.name, shore: row.shore, lat: Number(row.lat), lon: Number(row.lon), time_zone: row.time_zone };
    thresholds ??= (await loadRuleset(q)).thresholds;
    const c = await loadConditions(q, port, localDate(now, port.time_zone ?? "America/Detroit"), "now", now, thresholds);
    const wind = c.readings.find((r) => r.used_for.includes("wind")) ?? c.readings.find((r) => r.wind_dir_deg !== null);
    return {
      taken_at: now.toISOString(),
      wind_dir_deg: wind?.wind_dir_deg ?? c.forecast?.wind_dir_deg ?? null,
      wind_speed_mph: wind?.wind_speed_mph ?? c.forecast?.wind_speed_mph ?? null,
      wind_source: c.wind_source,
      sky: c.sky, sky_source: c.sky_source, sky_cover_pct: c.forecast?.sky_cover_pct ?? null,
      water_temp_surface_f: c.water_temp_surface_f,
      temp_source_level: c.temp_source_level,
      temp_station: c.temp_station?.name ?? null,
      observations_at: c.observations_at,
    };
  };
}
