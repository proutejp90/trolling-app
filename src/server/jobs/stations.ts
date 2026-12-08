/**
 * Station discovery. Once a day the job reads Seagull's own list of datasets and parameters and
 * stores every station on a lake that is on (docs/LAKES-WALLEYE-SPEC.md), with which of its parameters is which measurement, then
 * links each one to the ports within range. A buoy deployed tomorrow is read at the next cycle
 * with no change to the code or the seed.
 */
import type { Threshold } from "@recommender/engine";
import { distanceMi } from "../../../seed/geo";
import type { Queryable } from "../db";
import { lakeAt, portWorked, readLakes } from "../lakes";
import { fetchDatasets, fetchParameters, inLakeMichigan, metaFor } from "../sources/seagull-live";

const DAY_MS = 24 * 3_600_000;
/** Seagull's platform type for a one-off sampling site. */
const SAMPLE_SITE = "sampling_location";
export interface DiscoverySummary { listed: number; stored: number; links: number }

/** True when the last discovery was more than a day ago, or never. */
export async function discoveryDue(q: Queryable, now: Date): Promise<boolean> {
  const { rows } = await q.query("select max((meta->>'discovered_at')::timestamptz) as at from public.stations where source = 'seagull'");
  return !rows[0]?.at || now.getTime() - new Date(rows[0].at).getTime() >= DAY_MS;
}

export async function discoverStations(q: Queryable, now: Date, thresholds: Threshold[]): Promise<DiscoverySummary> {
  const [datasets, params] = await Promise.all([fetchDatasets(), fetchParameters()]);
  const maxMiles = Number(thresholds.find((t) => t.name === "station_max_miles")?.value ?? 25);
  const ports = (await q.query(`select id, lake, lat, lon from public.ports where ${portWorked()}`)).rows;
  // Lake Michigan keeps the box it has always used; the other lakes use their bounds, and only when they are on.
  const others = (await readLakes(q)).filter((l) => l.active && l.id !== "michigan");
  const lakeOf = (lat: number, lon: number) => (inLakeMichigan(lat, lon) ? "michigan" : lakeAt(others, lat, lon));
  const summary: DiscoverySummary = { listed: datasets.length, stored: 0, links: 0 };
  for (const d of datasets) {
    // A place where a water sample was once taken is not a station: it never reports. Seagull lists hundreds of them.
    if (d.platform_type === SAMPLE_SITE) continue;
    const lake = lakeOf(d.lat, d.lon);
    if (!lake) continue;
    const meta = metaFor(d, params);
    const p = meta.params;
    // A dataset that measures none of what the app reads (a water-quality sampling site, say) is not a station here.
    if (p.wind_speed === null && p.wave_height === null && p.air_temp === null && !p.temps.length) continue;
    const { rows } = await q.query(
      `insert into public.stations (source, external_id, name, lake, lat, lon, has_temp_profile, seasonal, meta)
       values ('seagull', $1, $2, $8, $3, $4, $5, $6, $7)
       on conflict (source, external_id) do update set name = excluded.name, lat = excluded.lat, lon = excluded.lon, has_temp_profile = excluded.has_temp_profile, meta = excluded.meta
       returning id`,
      [String(d.dataset_id), d.name, d.lat, d.lon, p.temps.length >= 3, d.platform_type === "moored_buoy",
        JSON.stringify({ ...meta, platform_type: d.platform_type, collection_status: d.collection_status, discovered_at: now.toISOString() }), lake],
    );
    summary.stored++;
    for (const port of ports) {
      if (port.lake !== lake) continue; // a buoy on one lake says nothing about a port on another
      const miles = distanceMi(Number(port.lat), Number(port.lon), d.lat, d.lon);
      if (miles > maxMiles) continue;
      await q.query(
        `insert into public.port_stations (port_id, station_id, distance_mi, rank)
         select $1, $2, $3, coalesce(max(rank), 0) + 1 from public.port_stations where port_id = $1
         on conflict (port_id, station_id) do update set distance_mi = excluded.distance_mi`,
        [port.id, rows[0].id, miles.toFixed(1)],
      );
      summary.links++;
    }
  }
  // Sample sites an earlier discovery stored go, with their port links. None has ever held a reading.
  await q.query("delete from public.stations where source = 'seagull' and meta->>'platform_type' = $1", [SAMPLE_SITE]);
  return summary;
}
