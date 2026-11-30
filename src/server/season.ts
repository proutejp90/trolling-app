/**
 * The surface temperature the season is decided on (docs/YEAR-ROUND.md): the nearest reporting
 * station's average over the last days, then the lake model, and for a day ahead the model's forecast.
 * Past dates and dates beyond the forecast have none, and the engine falls back to the calendar.
 */
import type { SeasonTemp } from "@recommender/engine";
import type { Conditions } from "./conditions";
import type { Queryable } from "./db";

export interface SurfaceDay { station: string; distance_mi: number; day: string; temp_c: number }
export interface SeasonReading {
  temp: SeasonTemp | null;
  /** The station behind a measured average, and how many days it covers. Null for the model and for the dates. */
  station: { name: string; distance_mi: number; days: number } | null;
  /** How many days the average was asked for. */
  window_days: number;
}

const cToF = (c: number) => c * 9 / 5 + 32;
const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * The nearest station with enough days of readings, averaged day by day so one busy day does not outweigh the rest.
 * A station that reported on too few days is passed over: one cold morning is not a cold week.
 */
export function averageSurface(rows: SurfaceDay[], minDays: number): { temp_f: number; station: string; distance_mi: number; days: number } | null {
  const stations = new Map<string, SurfaceDay[]>();
  for (const r of rows) stations.set(r.station, [...(stations.get(r.station) ?? []), r]);
  const usable = [...stations.values()].filter((days) => days.length >= minDays).sort((a, b) => a[0]!.distance_mi - b[0]!.distance_mi)[0];
  if (!usable) return null;
  const mean = usable.reduce((sum, d) => sum + d.temp_c, 0) / usable.length;
  return { temp_f: round1(cToF(mean)), station: usable[0]!.station, distance_mi: usable[0]!.distance_mi, days: usable.length };
}

export async function seasonReading(
  q: Queryable | null, portId: string | null, conditions: Conditions, now: Date,
  limits: { days: number; minDays: number; maxMiles: number },
): Promise<SeasonReading> {
  const none: SeasonReading = { temp: null, station: null, window_days: limits.days };
  const modeled = (): SeasonReading => {
    const point = conditions.model?.points.find((p) => p.label === conditions.model!.point);
    return point && point.surface_temp_f !== null ? { ...none, temp: { temp_f: point.surface_temp_f, source: "modeled" } } : none;
  };
  // A day ahead has no measurement yet: the model's forecast for the trip speaks for it, inside the forecast's reach.
  if (conditions.day_kind === "forecast") return modeled();
  if (conditions.day_kind !== "today" || !q || !portId) return none;
  const { rows } = await q.query(
    `select s.name as station, ps.distance_mi, to_char(date_trunc('day', o.observed_at), 'YYYY-MM-DD') as day, avg(o.water_temp_c) as temp_c
     from public.port_stations ps join public.stations s on s.id = ps.station_id join public.observations o on o.station_id = s.id
     where ps.port_id = $1 and ps.distance_mi <= $2 and o.water_temp_c is not null and o.observed_at > $3 and o.observed_at <= $4
     group by 1, 2, 3`,
    [portId, limits.maxMiles, new Date(now.getTime() - limits.days * 86_400_000), now]);
  const measured = averageSurface(rows.map((r) => ({ station: r.station, distance_mi: Number(r.distance_mi), day: r.day, temp_c: Number(r.temp_c) })), limits.minDays);
  if (measured) return { temp: { temp_f: measured.temp_f, source: "measured" }, station: { name: measured.station, distance_mi: measured.distance_mi, days: measured.days }, window_days: limits.days };
  return modeled();
}
