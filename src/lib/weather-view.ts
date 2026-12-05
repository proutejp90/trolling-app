/**
 * The Weather screen's choices (docs/WEATHER-RADAR.md, 2): which port it opens on, which side of the Radar |
 * Forecast switch, and the address every way in uses. Pure, so the screen and its tests share them.
 */
import { portSlug } from "@/lib/lake-map";

export type WeatherSide = "radar" | "forecast";
/** The Radar side arrives in the spec's step 3. Until then the screen shows Forecast and no switch. */
export const RADAR_READY = false;
/** Kept on the phone: the side used last. The port looked at last is Home's own key, "last-port". */
export const SIDE_KEY = "weather-side";
export const LAST_PORT_KEY = "last-port";

const SIDES: readonly string[] = ["radar", "forecast"];

/** The port in the address (slug or name), then the port last looked at, then the home port, then the first port. */
export function pickWeatherPort<P extends { name: string; slug: string }>(ports: P[], o: { asked: string | null; last: string | null; home: string | null }): P | null {
  const asked = o.asked ? ports.find((p) => p.slug === o.asked || p.name === o.asked) : undefined;
  return asked ?? ports.find((p) => p.name === o.last) ?? ports.find((p) => p.name === o.home) ?? ports[0] ?? null;
}

/** The side the way in asks for, then the side used last, then Radar the first time. Forecast until radar is built. */
export function pickWeatherSide(o: { asked: string | null; stored: string | null; radarReady: boolean }): WeatherSide {
  if (!o.radarReady) return "forecast";
  for (const s of [o.asked, o.stored]) if (s && SIDES.includes(s)) return s as WeatherSide;
  return "radar";
}

/** The Weather screen's address: the port by slug, and a side, day and time window only when asked. */
export function weatherHref(o: { port: string; side?: WeatherSide; date?: string | null; window?: string | null }): string {
  const q = new URLSearchParams({ port: portSlug(o.port) });
  if (o.side) q.set("side", o.side);
  if (o.date) q.set("date", o.date);
  if (o.window) q.set("window", o.window);
  return `/weather?${q}`;
}
