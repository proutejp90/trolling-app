/**
 * Home's answers kept for the trip to the Weather screen and back (docs/WEATHER-RADAR.md, 2). Weather is its own
 * page, so Home starts again on Back; it saves the day's answers in session storage when Full conditions is
 * tapped and takes them back for the same port within the hour. Pure: the screen does the storing.
 */
export const RETURN_KEY = "home-return";
const MAX_MINUTES = 60;

export interface HomeAnswers {
  port: string; date: string; window: string | null; sky: string | null; wind: string | null; mode: string | null; target: string | null;
  depthKind: "none" | "break" | "lure" | "marks"; depthValue: string; waterPoint: string | null;
}
type Saved = HomeAnswers & { saved_at: string };

export function homeSnapshot(a: HomeAnswers, now: Date): string {
  return JSON.stringify({ ...a, saved_at: now.toISOString() } satisfies Saved);
}

/** The answers saved for this port, if they are under an hour old and make sense; otherwise null. */
export function returningTo(raw: string | null, port: string, now: Date): HomeAnswers | null {
  if (!raw) return null;
  let s: Partial<Saved>;
  try { s = JSON.parse(raw) as Partial<Saved>; } catch { return null; }
  if (!s || s.port !== port || typeof s.saved_at !== "string" || typeof s.date !== "string") return null;
  const age = (now.getTime() - Date.parse(s.saved_at)) / 60_000;
  if (!(age >= 0 && age <= MAX_MINUTES)) return null;
  if (!["none", "break", "lure", "marks"].includes(s.depthKind as string)) return null;
  const a = s as Saved;
  return { port: a.port, date: a.date, window: a.window ?? null, sky: a.sky ?? null, wind: a.wind ?? null, mode: a.mode ?? null, target: a.target ?? null, depthKind: a.depthKind, depthValue: typeof a.depthValue === "string" ? a.depthValue : "", waterPoint: a.waterPoint ?? null };
}
