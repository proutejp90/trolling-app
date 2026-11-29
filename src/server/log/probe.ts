/**
 * The angler's own probe reading. While it is fresh and close to the boat it is level 0, the
 * best source there is for where the water turns cold. It belongs to the angler who took it:
 * every read here names their id, and nothing of it reaches anyone else.
 */
import { distanceMi } from "../../../seed/geo";
import type { Queryable } from "../db";

export interface ProbePoint { depth_ft: number; temp_f: number }
export interface ProbeStatus {
  taken_at: string; minutes_ago: number;
  /** The break the reading gives: the depth the angler entered, or the steepest drop in their profile. */
  break_depth_ft: number | null;
  profile: ProbePoint[] | null;
  used: boolean;
  reason?: "expired" | "too_far" | "no_break";
  miles_away: number | null;
}

/** The depth of the steepest temperature drop, halfway between the two readings either side of it. */
export function probeBreakFt(reading: { break_depth_ft: number | null; profile: ProbePoint[] | null }): number | null {
  if (reading.break_depth_ft !== null && reading.break_depth_ft !== undefined) return Number(reading.break_depth_ft);
  const points = [...(reading.profile ?? [])].sort((a, b) => a.depth_ft - b.depth_ft);
  let best: { rate: number; depth: number } | null = null;
  for (let i = 1; i < points.length; i++) {
    const above = points[i - 1]!, below = points[i]!;
    if (below.depth_ft <= above.depth_ft) continue;
    const rate = (above.temp_f - below.temp_f) / (below.depth_ft - above.depth_ft);
    if (rate > 0 && (!best || rate > best.rate)) best = { rate, depth: (above.depth_ft + below.depth_ft) / 2 };
  }
  return best ? Math.round(best.depth) : null;
}

/** The angler's newest reading and whether it still counts: under the age limit, and within range of the boat when both positions are known. */
export async function latestProbe(q: Queryable, userId: string, now: Date, limits: { maxAgeHours: number; maxMiles: number }, boat: { lat: number; lon: number } | null): Promise<ProbeStatus | null> {
  const row = (await q.query(
    `select taken_at, lat, lon, profile, break_depth_ft from public.probe_readings
     where user_id = $1 and taken_at <= $2 and taken_at > $3 order by taken_at desc limit 1`,
    [userId, now, new Date(now.getTime() - 24 * 3_600_000)])).rows[0];
  if (!row) return null;
  const profile = (row.profile as ProbePoint[] | null) ?? null;
  const breakFt = probeBreakFt({ break_depth_ft: row.break_depth_ft === null ? null : Number(row.break_depth_ft), profile });
  const minutes = Math.round((now.getTime() - new Date(row.taken_at).getTime()) / 60_000);
  const miles = boat && row.lat !== null && row.lon !== null ? distanceMi(boat.lat, boat.lon, Number(row.lat), Number(row.lon)) : null;
  const reason = minutes > limits.maxAgeHours * 60 ? "expired" as const : miles !== null && miles > limits.maxMiles ? "too_far" as const : breakFt === null ? "no_break" as const : undefined;
  return { taken_at: new Date(row.taken_at).toISOString(), minutes_ago: minutes, break_depth_ft: breakFt, profile, used: !reason, ...(reason ? { reason } : {}), miles_away: miles === null ? null : Math.round(miles) };
}

/** What the result says when a reading exists and was not used. */
export function probeMessage(p: ProbeStatus): string | null {
  if (p.used) return null;
  if (p.reason === "expired") { const h = Math.round(p.minutes_ago / 60); return `Your probe reading from ${h} hour${h === 1 ? "" : "s"} ago has expired, so it was not used.`; }
  if (p.reason === "too_far") return `Your probe reading was taken ${p.miles_away} miles from here, so it was not used.`;
  return "Your probe reading gave no temperature break, so it was not used for depth.";
}

/**
 * Wherever a probe reading sits near one of the lake model's sample points, the difference
 * between measured and modeled break is kept, so the model's error can be watched by port.
 */
export async function recordProbeCheck(q: Queryable, reading: { taken_at: string; lat: number | null; lon: number | null; break_ft: number | null }, maxMiles: number): Promise<number> {
  if (reading.break_ft === null || reading.lat === null || reading.lon === null) return 0;
  const { rows } = await q.query(
    `select mp.id, mp.lat, mp.lon, pr.break_depth_m from public.model_points mp
     join lateral (
       select break_depth_m from public.model_profiles
       where model_point_id = mp.id and valid_at between $1::timestamptz - interval '45 minutes' and $1::timestamptz + interval '45 minutes'
       order by abs(extract(epoch from valid_at - $1::timestamptz)) limit 1
     ) pr on true
     where pr.break_depth_m is not null and abs(mp.lat - $2) < 0.2 and abs(mp.lon - $3) < 0.3`,
    [reading.taken_at, reading.lat, reading.lon]);
  let stored = 0;
  for (const r of rows) {
    if (distanceMi(reading.lat, reading.lon, Number(r.lat), Number(r.lon)) > maxMiles) continue;
    const res = await q.query(
      `insert into public.model_checks (model_point_id, checked_at, measured_source, measured_break_m, modeled_break_m)
       values ($1, $2, 'probe', $3, $4) on conflict (model_point_id, checked_at, measured_source) do nothing`,
      [r.id, reading.taken_at, (reading.break_ft / 3.28084).toFixed(2), r.break_depth_m]);
    stored += res.rowCount ?? 0;
  }
  return stored;
}
