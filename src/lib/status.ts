/**
 * What the top bar's StatusLight says. Screens report what they know (the conditions are stale,
 * a sync failed, the phone is offline) and the light shows one state at a time: the most serious.
 */
export type Status = "live" | "model" | "stale" | "failed" | "offline";

/**
 * Most serious first. A failed sync is at the top: it is the one state where the angler may
 * have to do something to keep their log. Then no signal, then old data, then modeled water, then all well.
 */
const ORDER: Status[] = ["failed", "offline", "stale", "model", "live"];
export const STATUS_WORD: Record<Status, string> = { live: "Live data", model: "Lake model", stale: "Stale", failed: "Sync failed", offline: "Offline" };

/**
 * The conditions' light. A buoy reading is Live up to the stale limit. NOAA's lake model is not a reading: it says Lake model,
 * and it is judged by its own limit, because a run is already hours old when it lands and the next lands six hours later.
 * None on another day, or with nothing measured or modeled.
 */
export function conditionsLight(c: { is_today: boolean; level: 1 | "1m" | 2 | 5; age_minutes: number | null | undefined; stale_hours: number; model_stale_hours: number }): Status | null {
  if (!c.is_today || c.age_minutes == null) return null;
  if (c.level === "1m") return c.age_minutes > c.model_stale_hours * 60 ? "stale" : "model";
  return c.age_minutes > c.stale_hours * 60 ? "stale" : "live";
}

export function mostSerious(states: Iterable<Status | null | undefined>): Status | null {
  const present = new Set([...states].filter((s): s is Status => Boolean(s)));
  return ORDER.find((s) => present.has(s)) ?? null;
}

// A small store, so any screen can report without the top bar knowing which screen is open.
const reports = new Map<string, Status>();
const listeners = new Set<() => void>();
let snapshot: Status | null = null;

/** Reports a state under a name, or clears it with null. The name is the reporter: "conditions", "log", "network". */
export function reportStatus(source: string, status: Status | null): void {
  if (status) reports.set(source, status); else reports.delete(source);
  const next = mostSerious(reports.values());
  if (next !== snapshot) { snapshot = next; for (const l of listeners) l(); }
}
export const subscribeStatus = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const currentStatus = () => snapshot;
/** For tests: forget every report. */
export function resetStatus(): void { reports.clear(); snapshot = null; for (const l of listeners) l(); }
