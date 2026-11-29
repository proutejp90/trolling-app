/**
 * The last recommendation this phone was given, kept on the phone. It lets a trip start from
 * its setups, and it is what Home shows when there is no signal.
 */
import type { Recommendation } from "@/server/recommend";
import type { Setup } from "./trip";

const KEY = "last-recommendation";
const mid = (r: { min: number; max: number }) => (r.min + r.max) / 2;

/** Each recommended setup as a line's starting point: the middle of its depth range, to the nearest 5 ft, at the spread's shared speed. */
export function setupsForTrip(rec: Pick<Recommendation, "recommendation_id" | "engine">): Setup[] {
  const shared = rec.engine.spread_speed_mph;
  return rec.engine.setups.map((s) => ({
    lure_type: s.lure_type, lure_id: s.lure_id, finish_id: s.finish_id, attractor_id: s.attractor_id, attractor_finish_id: s.attractor_finish_id, leader_in: s.leader_in,
    lure_depth_ft: Math.round(mid(s.depth_ft) / 5) * 5, speed_mph: Math.round(mid(shared ?? s.speed_mph) * 10) / 10,
    recommendation_id: rec.recommendation_id ?? null,
  }));
}

export interface StoredRec { port: string; date: string; saved_at: string; rec: Recommendation }

export function saveLastRec(port: string, date: string, rec: Recommendation, now = new Date()): void {
  if (rec.status !== "ok") return;
  try { localStorage.setItem(KEY, JSON.stringify({ port, date, saved_at: now.toISOString(), rec } satisfies StoredRec)); } catch { /* not remembered */ }
}

/** The stored recommendation, if it is for this port and day. */
export function readLastRec(port: string, date: string): StoredRec | null {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? "null") as StoredRec | null;
    return stored && stored.port === port && stored.date === date && stored.rec?.engine ? stored : null;
  } catch { return null; }
}

/** Today's recommendation for a port, if this phone got one in the last 18 hours. A trip can start from its setups. */
export function todaysRecFor(port: string, now = new Date()): StoredRec | null {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? "null") as StoredRec | null;
    if (!stored || stored.port !== port || !stored.rec?.day?.is_today || !stored.rec.engine?.setups?.length) return null;
    return now.getTime() - Date.parse(stored.saved_at) <= 18 * 3_600_000 ? stored : null;
  } catch { return null; }
}
