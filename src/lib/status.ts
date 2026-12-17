/**
 * What the top bar's StatusLight says. Screens report what they know (the conditions are stale,
 * a sync failed, the phone is offline) and the light shows one state at a time: the most serious.
 */
export type Status = "live" | "aged" | "stale" | "failed" | "offline";

/**
 * Most serious first. A failed sync is at the top: it is the one state where the angler may
 * have to do something to keep their log. Then no signal, then old data, then all well.
 */
const ORDER: Status[] = ["failed", "offline", "stale", "aged", "live"];
/** "Updated" stands for "Updated 8h ago": the light is given the age with it (updatedWords). */
export const STATUS_WORD: Record<Status, string> = { live: "Live data", aged: "Updated", stale: "Stale", failed: "Sync failed", offline: "Offline" };

/** Live means a reading this new (docs/HOME-POLISH.md, 1.4). Older, and the light says how old instead. */
export const LIVE_MINUTES = 60;
/** "Updated 8h ago": hours once an hour has passed, days from two days on. */
export function updatedWords(minutes: number): string {
  const hours = Math.max(1, Math.floor(minutes / 60));
  return hours < 48 ? `Updated ${hours}h ago` : `Updated ${Math.floor(hours / 24)}d ago`;
}
/**
 * The age of the newest reading on screen today, in minutes: the surface buoy, the stations the result read, the wave
 * buoy; with none of those, the depth source (a buoy or the lake model). Null with nothing measured or modeled.
 */
export function newestReadingMinutes(c: {
  age_minutes: number | null | undefined; surface_station?: { age_minutes: number } | null;
  readings?: readonly { used_for: readonly string[]; age_minutes: number }[]; forecast_panel?: { observed_waves?: { age_minutes: number } | null };
}): number | null {
  const ages = [c.surface_station?.age_minutes, ...(c.readings ?? []).filter((r) => r.used_for.length).map((r) => r.age_minutes), c.forecast_panel?.observed_waves?.age_minutes]
    .filter((m): m is number => typeof m === "number");
  return ages.length ? Math.min(...ages) : c.age_minutes ?? null;
}

/**
 * The conditions' light answers one question: is today's data up to date? Live while the nearest readings, the depth
 * source and the forecast are all current and the newest reading is under an hour old; "Updated 8h ago" when all are
 * current by their own limits but nothing was read in the last hour; Stale once any of them stopped updating. Where depth came from (a buoy or
 * NOAA's lake model) is not its business: the water card says that, next to the number. The lake model is judged by its
 * own limit, because a run is already hours old when it lands and the next lands six hours later.
 * None on another day, or with nothing measured or modeled.
 */
export function conditionsLight(c: {
  is_today: boolean; level: 1 | "1m" | 2 | 5; age_minutes: number | null | undefined; stale_hours: number; model_stale_hours: number;
  surface_age_minutes: number | null | undefined; forecast_stale: boolean;
  /** The newest reading's age (newestReadingMinutes). Left out, the light never says "Updated". */ newest_minutes?: number | null;
}): Status | null {
  if (!c.is_today || (c.age_minutes == null && c.surface_age_minutes == null)) return null;
  const old = (minutes: number | null | undefined, hours: number) => minutes != null && minutes > hours * 60;
  const depthOld = old(c.age_minutes, c.level === "1m" ? c.model_stale_hours : c.stale_hours);
  if (depthOld || old(c.surface_age_minutes, c.stale_hours) || c.forecast_stale) return "stale";
  return c.newest_minutes != null && c.newest_minutes >= LIVE_MINUTES ? "aged" : "live";
}

export function mostSerious(states: Iterable<Status | null | undefined>): Status | null {
  const present = new Set([...states].filter((s): s is Status => Boolean(s)));
  return ORDER.find((s) => present.has(s)) ?? null;
}

// A small store, so any screen can report without the top bar knowing which screen is open.
const reports = new Map<string, { status: Status; words: string | null }>();
const listeners = new Set<() => void>();
let snapshot: Status | null = null;
let snapshotWords: string | null = null;

/**
 * Reports a state under a name, or clears it with null. The name is the reporter: "conditions", "log", "network".
 * `words` replaces the state's own word, for a state that carries a number ("Updated 8h ago").
 */
export function reportStatus(source: string, status: Status | null, words: string | null = null): void {
  if (status) reports.set(source, { status, words }); else reports.delete(source);
  const next = mostSerious([...reports.values()].map((r) => r.status));
  const nextWords = next ? [...reports.values()].find((r) => r.status === next)?.words ?? null : null;
  if (next !== snapshot || nextWords !== snapshotWords) { snapshot = next; snapshotWords = nextWords; for (const l of listeners) l(); }
}
export const subscribeStatus = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const currentStatus = () => snapshot;
/** The words to show for the current state: the reporter's own, else the state's word. */
export const currentWords = () => (snapshot ? snapshotWords ?? STATUS_WORD[snapshot] : null);
/** For tests: forget every report. */
export function resetStatus(): void { reports.clear(); snapshot = null; snapshotWords = null; for (const l of listeners) l(); }
