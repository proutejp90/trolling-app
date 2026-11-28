/**
 * Time of day from the clock. For today the angler never picks a time: the phone's clock names
 * the window, from the port's sunrise and sunset. The engine still gets the exact minute.
 */
export type ClockWindow = "first_light" | "morning" | "midday" | "evening" | "dark";
export interface ClockLimits { lowLightMinutes: number; firstLightEndH: number; middayStartH: number; eveningStartH: number; maxSkewMinutes: number }
export interface ClockReading {
  window: ClockWindow;
  /** The moment used, as an ISO time. */
  at: string;
  /** Your phone when the phone's clock was believed; Default when the server's had to stand in. */
  source: "Your phone" | "Default";
  /** What the recommendation is worked out for: the exact time, or today's first light when it is still dark before sunrise. */
  use: "now" | "first_light";
  /** True once the evening window has ended: today's result stays and tomorrow is offered. */
  after_evening: boolean;
  /** When the window next changes, so the screen knows when to ask again. */
  next_change_at: string | null;
}

type Sun = { sunrise: Date; sunset: Date } | null;
const H = 3_600_000;

/** The start of each window on a day, in order. Dark starts when evening ends. */
function starts(sun: NonNullable<Sun>, l: ClockLimits): [ClockWindow, number][] {
  const rise = sun.sunrise.getTime(), set = sun.sunset.getTime(), low = l.lowLightMinutes * 60_000;
  return [["first_light", rise - low], ["morning", rise + l.firstLightEndH * H], ["midday", rise + l.middayStartH * H], ["evening", set - l.eveningStartH * H], ["dark", set + low]];
}

export function clockWindow(sun: NonNullable<Sun>, at: Date, limits: ClockLimits): ClockWindow {
  let name: ClockWindow = "dark";
  for (const [window, from] of starts(sun, limits)) if (at.getTime() >= from) name = window;
  return name;
}

/** What the clock says for today. `device` is the phone's own time, if it sent one. */
export function clockReading(sun: Sun, server: Date, device: Date | null, limits: ClockLimits): ClockReading | null {
  if (!sun) return null;
  const believed = device !== null && !Number.isNaN(device.getTime()) && Math.abs(device.getTime() - server.getTime()) <= limits.maxSkewMinutes * 60_000;
  const at = believed ? device! : server;
  const window = clockWindow(sun, at, limits);
  const beforeSunrise = window === "dark" && at.getTime() < sun.sunrise.getTime();
  const next = starts(sun, limits).find(([, from]) => from > at.getTime());
  return {
    window, at: at.toISOString(), source: believed ? "Your phone" : "Default",
    use: beforeSunrise ? "first_light" : "now", after_evening: window === "dark" && !beforeSunrise,
    next_change_at: next ? new Date(next[1]).toISOString() : null,
  };
}
