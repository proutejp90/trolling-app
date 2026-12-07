/** Home screen logic with no React in it, so it can be tested on its own. */
import { distanceMi } from "../../seed/geo";

/** Null when the date can be sent; otherwise the sentence to show under the field. */
export function checkDate(value: string, today: string): string | null {
  const malformed = "Enter a date like 07/15/2027.";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return malformed;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const real = new Date(Date.UTC(year, month - 1, day));
  if (real.getUTCFullYear() !== year || real.getUTCMonth() !== month - 1 || real.getUTCDate() !== day) return malformed;
  const thisYear = Number(today.slice(0, 4));
  return year < thisYear - 1 || year > thisYear + 2 ? `Pick a date between ${thisYear - 1} and ${thisYear + 2}.` : null;
}

/** A port as the angler chooses it. The lake fields are absent on a list from before lakes (the bundled seed): such a port is on Lake Michigan. */
export interface PortOption { name: string; state: string; lat: number; lon: number; time_zone?: string; lake?: string; basin?: string | null; target_species?: string[]; sort_north_south?: number | null }

/** Today's date at the port, as YYYY-MM-DD. The day rolls over at the port's midnight, not the phone's. */
export const todayAt = (timeZone: string, now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

/** A date some days after another, both as YYYY-MM-DD. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * The day strip: today, tomorrow and the next five days at the port. `label` is the day's full
 * name, for screen readers; `weekday` and `day` are what the toggle prints, weekday over date.
 */
/** Today and the days after it for the strip: seven on the desktop, five on the phone (docs/HOME-REFINE.md, 4.3), then Other. */
export function dayStrip(today: string, count = 7): { date: string; label: string; weekday: string; day: string }[] {
  return Array.from({ length: count }, (_, i) => {
    const date = addDays(today, i);
    const weekday = new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
    const day = String(Number(date.slice(8)));
    const label = i === 0 ? "Today" : i === 1 ? "Tomorrow" : `${weekday} ${day}`;
    return { date, label, weekday: i === 0 ? "Today" : weekday, day };
  });
}

export function nearestFirst<P extends PortOption>(ports: readonly P[], here: { lat: number; lon: number }): P[] {
  return [...ports].sort((a, b) => distanceMi(here.lat, here.lon, a.lat, a.lon) - distanceMi(here.lat, here.lon, b.lat, b.lon));
}
