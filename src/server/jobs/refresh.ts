/**
 * Fills the conditions cache. Runs on a schedule (every 30 minutes in season),
 * never from a user request: the request path reads only what this job stored.
 *
 * Each source and each station fails alone. A buoy that is pulled, slow or
 * renamed costs that one buoy's readings, not the cycle.
 */
import type { SeagullMeta } from "../../../seed/stations";
import { distanceMi } from "../../../seed/geo";
import type { Queryable } from "../db";
import { fetchNdbc } from "../sources/ndbc";
import { fetchAhead } from "../fetch-ahead";
import type { Threshold } from "@recommender/engine";
import { recordModelChecks } from "./model";
import { fetchAlerts, fetchGrid, fetchMarineOutlines, fetchNearshoreProduct, fetchPoint, fetchStationList, fetchStationObservations, fetchWaves, isMarineZone, MARINE_AREA, MARINE_ZONE_MAX_MILES, nearestMarineZone, parseNearshore, type ForecastHour, type WaveHour, type ZoneOutline } from "../sources/nws";
import { fetchSeagull } from "../sources/seagull";
import { fetchLatest, type Latest } from "../sources/seagull-live";
import { portWorked, stationWorked } from "../lakes";
import { discoverStations, discoveryDue, type DiscoverySummary } from "./stations";
import { hourly, type Reading } from "../sources/types";

const KEEP_HOURS = 72; // enough for the 48 hour wind rule with room to spare
const PRUNE_DAYS = 7;

export interface RefreshSummary {
  now: string;
  stations: { source: string; id: string; name: string; readings: number; newest: string | null; note?: string }[];
  forecasts: { port: string; hours: number; note?: string }[];
  discovery?: DiscoverySummary;
  errors: string[];
}

/** Every parameter id a station's readings can arrive under. */
const paramIds = (m: SeagullMeta) => [m.params.wind_dir, m.params.wind_speed, m.params.wave_height, m.params.wave_period ?? null, m.params.air_temp, m.params.surface_temp, ...m.params.temps.map((t) => t.id)].filter((id): id is number => typeof id === "number");

export async function storeReadings(q: Queryable, stationId: string, readings: Reading[]) {
  if (!readings.length) return;
  await q.query(
    `insert into public.observations (station_id, observed_at, wind_dir_deg, wind_speed_ms, wave_height_m, wave_period_s, air_temp_c, water_temp_c, temp_profile)
     select $1, x.observed_at, x.wind_dir_deg, x.wind_speed_ms, x.wave_height_m, x.wave_period_s, x.air_temp_c, x.water_temp_c, x.temp_profile
     from jsonb_to_recordset($2::jsonb) as x(observed_at timestamptz, wind_dir_deg numeric, wind_speed_ms numeric, wave_height_m numeric, wave_period_s numeric, air_temp_c numeric, water_temp_c numeric, temp_profile jsonb)
     on conflict (station_id, observed_at) do update set
       wind_dir_deg = excluded.wind_dir_deg, wind_speed_ms = excluded.wind_speed_ms, wave_height_m = excluded.wave_height_m, wave_period_s = excluded.wave_period_s,
       air_temp_c = excluded.air_temp_c, water_temp_c = excluded.water_temp_c, temp_profile = excluded.temp_profile`,
    [stationId, JSON.stringify(readings)],
  );
}

async function storeForecast(q: Queryable, portId: string, hours: ForecastHour[], now: Date) {
  if (!hours.length) return;
  await q.query(
    `insert into public.forecasts (port_id, valid_at, fetched_at, sky_cover_pct, precip_pct, air_temp_c, wind_dir_deg, wind_speed_ms, hazards)
     select $1, x.valid_at, $3, x.sky_cover_pct, x.precip_pct, x.air_temp_c, x.wind_dir_deg, x.wind_speed_ms, coalesce(x.hazards, '[]'::jsonb)
     from jsonb_to_recordset($2::jsonb) as x(valid_at timestamptz, sky_cover_pct numeric, precip_pct numeric, air_temp_c numeric, wind_dir_deg numeric, wind_speed_ms numeric, hazards jsonb)
     on conflict (port_id, valid_at) do update set
       fetched_at = excluded.fetched_at, sky_cover_pct = excluded.sky_cover_pct, precip_pct = excluded.precip_pct, air_temp_c = excluded.air_temp_c,
       wind_dir_deg = excluded.wind_dir_deg, wind_speed_ms = excluded.wind_speed_ms, hazards = excluded.hazards`,
    [portId, JSON.stringify(hours), now],
  );
}

interface ZonePort { id: string; name: string; marine_zone: string | null }

/** Active alerts for each port's marine zone. Runs every 15 minutes, on its own and inside the full refresh. */
export async function refreshAlerts(q: Queryable, now: Date, ports?: ZonePort[]): Promise<{ zones: number; alerts: number; errors: string[] }> {
  const list = ports ?? (await q.query(`select id, name, marine_zone from public.ports where ${portWorked()} and marine_zone is not null`)).rows as ZonePort[];
  const byZone = new Map<string, Awaited<ReturnType<typeof fetchAlerts>>>(), errors: string[] = [];
  let alerts = 0;
  const asked = await fetchAhead(list.flatMap((p) => (p.marine_zone ? [p.marine_zone] : [])), fetchAlerts);
  for (const port of list) {
    if (!port.marine_zone) continue;
    try {
      if (!byZone.has(port.marine_zone)) byZone.set(port.marine_zone, asked.take(port.marine_zone));
      const found = byZone.get(port.marine_zone)!;
      alerts += found.length;
      await q.query(
        `insert into public.marine_forecasts (port_id, zone, alerts, alerts_fetched_at) values ($1, $2, $3, $4)
         on conflict (port_id) do update set zone = excluded.zone, alerts = excluded.alerts, alerts_fetched_at = excluded.alerts_fetched_at`,
        [port.id, port.marine_zone, JSON.stringify(found), now],
      );
    } catch (err) {
      errors.push(`NWS alerts for ${port.name}: ${(err as Error).message}`);
    }
  }
  return { zones: byZone.size, alerts, errors };
}

/**
 * GLOS Seagull: find the stations once a day, then one request for the latest readings and one for
 * the history. Never per port and never per angler.
 */
export async function refreshSeagull(q: Queryable, now: Date, thresholds: Threshold[], summary: RefreshSummary): Promise<void> {
  const since = new Date(now.getTime() - KEEP_HOURS * 3_600_000);
  const recent = (rs: Reading[]) => hourly(rs.filter((r) => r.observed_at >= since && r.observed_at <= now));
  const report = (s: { source: string; external_id: string; name: string }, kept: Reading[], note?: string) =>
    summary.stations.push({ source: s.source, id: s.external_id, name: s.name, readings: kept.length, newest: kept.at(-1)?.observed_at.toISOString() ?? null, ...(note ? { note } : {}) });
  try {
    if (await discoveryDue(q, now)) {
      const found = await discoverStations(q, now, thresholds);
      summary.discovery = found;
    }
  } catch (err) {
    summary.errors.push(`Seagull station list: ${(err as Error).message}`);
  }
  // Only stations within range of a port are read. The seeded ones stay in, so a failed discovery costs nothing.
  const seagull = (await q.query(
    `select s.id, s.source, s.external_id, s.name, s.meta from public.stations s
     where s.source = 'seagull' and ${stationWorked("s.")} and s.meta ? 'dataset_id' and exists (select 1 from public.port_stations ps where ps.station_id = s.id)
     order by s.external_id`)).rows;
  let latest: Latest | null = null;
  try {
    const known = new Set<number>();
    for (const s of seagull) for (const id of paramIds(s.meta as SeagullMeta)) known.add(id);
    latest = await fetchLatest(known);
    if (latest.unknown) console.warn(`Seagull: ${latest.unknown} parameter ids are not on the parameter list and were ignored`);
  } catch (err) {
    summary.errors.push(`Seagull latest readings: ${(err as Error).message}`);
  }
  // With the latest list in hand, history is asked only for stations that reported inside the window.
  const reporting = latest?.newest.size ? seagull.filter((s) => { const at = latest!.newest.get(s.meta.dataset_id); return at !== undefined && at >= since; }) : seagull;
  try {
    const byDataset = await fetchSeagull(reporting.map((s) => s.meta as SeagullMeta), since, latest?.failed);
    for (const s of reporting) {
      const kept = recent(byDataset.get(s.meta.dataset_id) ?? []);
      await storeReadings(q, s.id, kept);
      report(s, kept, kept.length ? undefined : "no readings in the window");
    }
    for (const s of seagull) if (!reporting.includes(s)) report(s, [], "not reporting");
  } catch (err) {
    summary.errors.push(`Seagull: ${(err as Error).message}`);
  }
}

export async function refreshConditions(q: Queryable, now: Date): Promise<RefreshSummary> {
  const summary: RefreshSummary = { now: now.toISOString(), stations: [], forecasts: [], errors: [] };
  const since = new Date(now.getTime() - KEEP_HOURS * 3_600_000);
  const thresholds = (await q.query("select name, value from public.thresholds")).rows as Threshold[];
  const recent = (rs: Reading[]) => hourly(rs.filter((r) => r.observed_at >= since && r.observed_at <= now));
  const report = (s: { source: string; external_id: string; name: string }, kept: Reading[], note?: string) =>
    summary.stations.push({ source: s.source, id: s.external_id, name: s.name, readings: kept.length, newest: kept.at(-1)?.observed_at.toISOString() ?? null, ...(note ? { note } : {}) });

  // --- Ports: resolve each one's NWS grid and nearest observation station once ---
  const ports = (await q.query(`select id, name, lake, lat, lon, nws, marine_zone from public.ports where ${portWorked()}`)).rows;
  // A lake's marine zones and their outlines, read at most once a run and only when a port needs them.
  const outlines = new Map<string, Promise<ZoneOutline[]>>();
  const zonesOf = (lake: string) => {
    const area = MARINE_AREA[lake];
    if (!area) return Promise.resolve([] as ZoneOutline[]);
    if (!outlines.has(area)) outlines.set(area, fetchMarineOutlines(area));
    return outlines.get(area)!;
  };
  for (const port of ports) {
    // Ports linked before the forecast panel have a grid but no marine zone yet. A port whose pin is on land was
    // given its county's zone by /points; that is no marine zone, and it is looked up again.
    if (port.nws && isMarineZone(port.marine_zone)) continue;
    try {
      const point = await fetchPoint(port.lat, port.lon);
      let zone: string | null = isMarineZone(point.zone) ? point.zone : null, office: string | null = null;
      if (!zone) {
        // On land: the marine zone is the one whose water comes nearest, and its forecast is that zone's office's.
        const near = nearestMarineZone(Number(port.lat), Number(port.lon), await zonesOf(port.lake));
        if (near) { zone = near.id; office = near.office; }
        else summary.errors.push(`NWS marine zone for ${port.name}: none within ${MARINE_ZONE_MAX_MILES} miles`);
      }
      if (zone !== port.marine_zone || point.time_zone) {
        await q.query("update public.ports set marine_zone = $2, time_zone = coalesce($3, time_zone) where id = $1", [port.id, zone, point.time_zone]);
        // A zone stored before under the county's name goes with its text and alerts: they were the land's.
        if (port.marine_zone && zone !== port.marine_zone) await q.query("delete from public.marine_forecasts where port_id = $1", [port.id]);
        port.marine_zone = zone;
      }
      if (port.nws) {
        if (office && port.nws.marine_office !== office) {
          port.nws = { ...port.nws, marine_office: office };
          await q.query("update public.ports set nws = $2 where id = $1", [port.id, JSON.stringify(port.nws)]);
        }
        continue;
      }
      const station = (await fetchStationList(point))[0];
      let stationRef: string | null = null;
      if (station) {
        const { rows } = await q.query(
          `insert into public.stations (source, external_id, name, lake, lat, lon, has_temp_profile, seasonal)
           values ('nws', $1, $2, $5, $3, $4, false, false)
           on conflict (source, external_id) do update set name = excluded.name returning id`,
          [station.id, station.name, station.lat, station.lon, port.lake],
        );
        await q.query(
          `insert into public.port_stations (port_id, station_id, distance_mi, rank)
           select $1, $2, $3, coalesce(max(rank), 0) + 1 from public.port_stations where port_id = $1
           on conflict (port_id, station_id) do nothing`,
          [port.id, rows[0].id, distanceMi(port.lat, port.lon, station.lat, station.lon).toFixed(1)],
        );
        stationRef = station.id;
      }
      port.nws = { ...point, zone, station_id: stationRef, ...(office ? { marine_office: office } : {}) };
      await q.query("update public.ports set nws = $2 where id = $1", [port.id, JSON.stringify(port.nws)]);
    } catch (err) {
      summary.errors.push(`NWS lookup for ${port.name}: ${(err as Error).message}`);
    }
  }

  const stations = (await q.query(`select id, source, external_id, name, meta from public.stations where ${stationWorked()} order by source, external_id`)).rows;

  // --- NDBC: one file per station per cycle ---
  const ndbc = stations.filter((x) => x.source === "ndbc");
  const ndbcFiles = await fetchAhead(ndbc.map((s) => s.external_id as string), fetchNdbc);
  for (const s of ndbc) {
    try {
      const readings = ndbcFiles.take(s.external_id);
      if (readings === null) { report(s, [], "no file: pulled for the season"); continue; }
      const kept = recent(readings);
      await storeReadings(q, s.id, kept);
      report(s, kept);
    } catch (err) {
      summary.errors.push(`NDBC ${s.external_id}: ${(err as Error).message}`);
    }
  }

  await refreshSeagull(q, now, thresholds, summary);

  // --- NWS: forecast per port, wind history per observation station ---
  const gridKey = (n: { grid_id: string; grid_x: number; grid_y: number }) => `${n.grid_id}/${n.grid_x},${n.grid_y}`;
  const gridPorts = new Map<string, (typeof ports)[number]>();
  for (const port of ports) if (port.nws?.grid_url && !gridPorts.has(gridKey(port.nws))) gridPorts.set(gridKey(port.nws), port);
  const grids = await fetchAhead<ForecastHour[]>([...gridPorts.keys()], (key) => fetchGrid(gridPorts.get(key)!.nws));
  for (const port of ports) {
    if (!port.nws?.grid_url) continue;
    try {
      const hours = grids.take(gridKey(port.nws));
      await storeForecast(q, port.id, hours, now);
      summary.forecasts.push({ port: port.name, hours: hours.length });
    } catch (err) {
      summary.errors.push(`NWS forecast for ${port.name}: ${(err as Error).message}`);
    }
  }
  // --- Marine forecast text, one product per office, and alerts per zone ---
  // The text is the zone's own office's: a port's land grid can belong to another office than its water.
  const officeOf = (port: (typeof ports)[number]) => (port.nws.marine_office ?? port.nws.grid_id) as string;
  const products = await fetchAhead(ports.filter((p) => p.marine_zone && p.nws?.grid_id).map(officeOf), fetchNearshoreProduct);
  for (const port of ports) {
    if (!port.marine_zone || !port.nws?.grid_id) continue;
    try {
      const product = products.take(officeOf(port));
      const marine = product ? parseNearshore(product.text, port.marine_zone, product.issued_at) : null;
      await q.query(
        `insert into public.marine_forecasts (port_id, zone, forecast_text, issued_at, text_fetched_at) values ($1, $2, $3, $4, $5)
         on conflict (port_id) do update set zone = excluded.zone, forecast_text = excluded.forecast_text, issued_at = excluded.issued_at, text_fetched_at = excluded.text_fetched_at`,
        [port.id, port.marine_zone, marine?.text ?? null, marine?.issued_at ?? null, now],
      );
    } catch (err) {
      summary.errors.push(`NWS marine forecast for ${port.name}: ${(err as Error).message}`);
    }
  }
  summary.errors.push(...(await refreshAlerts(q, now, ports)).errors);

  const airports = (await q.query(`select id, source, external_id, name from public.stations where source = 'nws' and ${stationWorked()}`)).rows;
  const observed = await fetchAhead(airports.map((s) => s.external_id as string), (id) => fetchStationObservations(id, since));
  for (const s of airports) {
    try {
      const kept = recent(observed.take(s.external_id));
      await storeReadings(q, s.id, kept);
      report(s, kept);
    } catch (err) {
      summary.errors.push(`NWS observations ${s.external_id}: ${(err as Error).message}`);
    }
  }

  // --- Forecast waves at the lake model's sample points, from the NWS grid cell under each ---
  const points = (await q.query(`select mp.id, mp.lat, mp.lon, mp.nws, mp.label, p.name from public.model_points mp join public.ports p on p.id = mp.port_id where ${portWorked("p.")}`)).rows;
  // A new sample point's grid cell is looked up once and kept.
  const unplaced = new Map<string, (typeof points)[number]>(points.filter((p) => !p.nws).map((p) => [p.id as string, p]));
  const placed = await fetchAhead([...unplaced.keys()], (id) => fetchPoint(Number(unplaced.get(id)!.lat), Number(unplaced.get(id)!.lon)));
  const lookupFailed = new Map<string, Error>();
  for (const [id, point] of unplaced) {
    try {
      const found = placed.take(id);
      point.nws = { grid_id: found.grid_id, grid_x: found.grid_x, grid_y: found.grid_y, grid_url: found.grid_url };
      await q.query("update public.model_points set nws = $2 where id = $1", [id, JSON.stringify(point.nws)]);
    } catch (err) {
      lookupFailed.set(id, err as Error);
    }
  }
  const wavePoints = new Map<string, (typeof points)[number]>();
  for (const point of points) if (point.nws && !wavePoints.has(gridKey(point.nws))) wavePoints.set(gridKey(point.nws), point);
  const waveGrids = await fetchAhead<WaveHour[]>([...wavePoints.keys()], (key) => fetchWaves(wavePoints.get(key)!.nws));
  for (const point of points) {
    try {
      if (lookupFailed.has(point.id)) throw lookupFailed.get(point.id)!;
      const hours = waveGrids.take(gridKey(point.nws));
      if (hours.length) {
        await q.query(
          `insert into public.wave_forecasts (model_point_id, run_at, valid_at, wave_height_m, peak_period_s, direction_deg, source)
           select $1, $3, x.valid_at, x.wave_height_m, x.peak_period_s, x.direction_deg, 'nws_grid'
           from jsonb_to_recordset($2::jsonb) as x(valid_at timestamptz, wave_height_m numeric, peak_period_s numeric, direction_deg numeric)
           on conflict (model_point_id, valid_at, source) do update set
             run_at = excluded.run_at, wave_height_m = excluded.wave_height_m, peak_period_s = excluded.peak_period_s, direction_deg = excluded.direction_deg`,
          [point.id, JSON.stringify(hours), now],
        );
      }
    } catch (err) {
      summary.errors.push(`NWS waves for ${point.name} ${point.label}: ${(err as Error).message}`);
    }
  }
  await q.query("delete from public.wave_forecasts where valid_at < $1", [new Date(now.getTime() - 86_400_000)]);

  // With new readings in, compare any buoy profile with the lake model beside it.
  try {
    await recordModelChecks(q, thresholds, now);
  } catch (err) {
    summary.errors.push(`Model checks: ${(err as Error).message}`);
  }

  await q.query("delete from public.observations where observed_at < $1", [new Date(now.getTime() - PRUNE_DAYS * 86_400_000)]);
  await q.query("delete from public.forecasts where valid_at < $1", [new Date(now.getTime() - 86_400_000)]);
  return summary;
}
