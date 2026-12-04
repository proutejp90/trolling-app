/**
 * What the top bar's StatusLight says. Screens report what they know (the conditions are stale,
 * a sync failed, the phone is offline) and the light shows one state at a time: the most serious.
 */
export type Status = "live" | "stale" | "failed" | "offline";

/**
 * Most serious first. A failed sync is at the top: it is the one state where the angler may
 * have to do something to keep their log. Then no signal, then old data, then all well.
 */
const ORDER: Status[] = ["failed", "offline", "stale", "live"];
export const STATUS_WORD: Record<Status, string> = { live: "Live data", stale: "Stale", failed: "Sync failed", offline: "Offline" };

/**
 * The conditions' light answers one question: is today's data up to date? Live while the nearest readings, the depth
 * source and the forecast are all current; Stale once any of them stopped updating. Where depth came from (a buoy or
 * NOAA's lake model) is not its business: the water card says that, next to the number. The lake model is judged by its
 * own limit, because a run is already hours old when it lands and the next lands six hours later.
 * None on another day, or with nothing measured or modeled.
 */
export function conditionsLight(c: {
  is_today: boolean; level: 1 | "1m" | 2 | 5; age_minutes: number | null | undefined; stale_hours: number; model_stale_hours: number;
  surface_age_minutes: number | null | undefined; forecast_stale: boolean;
}): Status | null {
  if (!c.is_today || (c.age_minutes == null && c.surface_age_minutes == null)) return null;
  const old = (minutes: number | null | undefined, hours: number) => minutes != null && minutes > hours * 60;
  const depthOld = old(c.age_minutes, c.level === "1m" ? c.model_stale_hours : c.stale_hours);
  return depthOld || old(c.surface_age_minutes, c.stale_hours) || c.forecast_stale ? "stale" : "live";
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
