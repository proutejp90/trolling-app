/** The foot of the angler screens, as pure steps (docs/HOME-NAV.md). */
import type { TripState } from "./trip";

export type Tab = "today" | "map" | "weather" | "log";

/** The tab a path belongs to: Home is Today; a port's pages and the other screens light no tab. */
export function tabFor(path: string): Tab | null {
  const p = path.split(/[?#]/)[0]!.replace(/\/+$/, "") || "/";
  if (p === "/") return "today";
  if (p === "/map" || p.startsWith("/map/")) return "map";
  if (p === "/weather" || p.startsWith("/weather/")) return "weather";
  if (p === "/log" || p.startsWith("/log/")) return "log";
  return null;
}

/** "1 h 42 min", "25 min" or "Just started". */
export function tripLength(startedAt: string, now: number): string {
  const min = Math.max(0, Math.floor((now - Date.parse(startedAt)) / 60_000));
  if (min < 1) return "Just started";
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h} h ${m} min` : `${m} min`;
}

/** The trip bar's two lines: "Trip on · 1 h 42 min" and "Grand Haven · 4 lines down · 2 fish". */
export function tripBarLine(trip: TripState, now: number): { title: string; sub: string } {
  const length = tripLength(trip.started_at, now);
  const down = trip.lines.filter((l) => !l.off && l.current).length;
  const fish = trip.tally.landed;
  const parts = [trip.port, `${down} ${down === 1 ? "line" : "lines"} down`, `${fish} fish`];
  return { title: length === "Just started" ? "Trip on · just started" : `Trip on · ${length}`, sub: parts.join(" · ") };
}
