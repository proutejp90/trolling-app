/** Home's own arithmetic and words, with no React in them (docs/HOME-LAYOUT.md). Nothing here is a number the setup does not already show. */
import type { Span } from "./forecast-view";

/** "Wed Jul 15": the date above the port. */
export const shortDate = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).replace(",", "");

/**
 * What the button beside the From line does, in its own words (docs/HOME-POLISH.md, 8): "Change water clarity" when
 * the angler gave one answer, "Change answers" for several or none.
 */
export function changeLabel(prefilled: readonly { field: string; source: string | null }[], names: Record<string, string>): string {
  const mine = prefilled.filter((p) => p.source === "Your answer" || p.source === "Your last answer");
  const one = mine.length === 1 ? names[mine[0]!.field] : undefined;
  return one ? `Change ${one[0]!.toLowerCase()}${one.slice(1)}` : "Change answers";
}

/**
 * The angler's own answers in one line, for the You said row. A value the data supplied is not something the
 * angler said, so it is left out. Null when they said nothing.
 */
export function youSaid(
  prefilled: readonly { field: string; value: string | number | null; source: string | null }[],
  name: (value: string | number | null) => string,
  depth: string | null,
): string | null {
  const said = prefilled.filter((p) => p.source === "Your answer" || p.source === "Your last answer");
  const words = said.flatMap((p) => {
    if (p.field === "depth") return depth ? [depth] : [];
    if (p.field === "clarity") return [p.value === "unknown" ? name(p.value) : `${name(p.value)} water`];
    if (p.field === "lines") return [`${p.value} ${p.value === 1 ? "line" : "lines"}`];
    return [name(p.value)];
  });
  return words.length ? words.join(" · ") : null;
}

export interface WindSpark {
  points: { x: number; y: number }[];
  /** The angler's hours along the bottom, when they chose some and the forecast reaches them. */
  yours: { x1: number; x2: number } | null;
  /** Now, on today only. */
  now: { x: number; y: number } | null;
}

/** The day's wind as a small line: time left to right, speed bottom to top, to the strongest hour. Null with fewer than two hours of wind. */
export function windSpark(hours: readonly { valid_at: string; wind_speed_mph: number | null }[], window: Span | null, now: string | null, width: number, height: number): WindSpark | null {
  const have = hours.filter((h): h is { valid_at: string; wind_speed_mph: number } => h.wind_speed_mph !== null).map((h) => ({ t: Date.parse(h.valid_at), mph: h.wind_speed_mph }));
  if (have.length < 2) return null;
  const first = have[0]!.t, last = have[have.length - 1]!.t, top = Math.max(1, ...have.map((h) => h.mph));
  const x = (t: number) => Math.min(width, Math.max(0, ((t - first) / (last - first)) * width));
  // Two pixels of air above the strongest hour and below a calm one, so the line is never cut by the box.
  const y = (mph: number) => 2 + (1 - mph / top) * (height - 4);
  const at = (t: number) => {
    const after = have.findIndex((h) => h.t >= t);
    if (after <= 0) return have[Math.max(0, after)]!.mph;
    const a = have[after - 1]!, b = have[after]!;
    return a.mph + ((t - a.t) / (b.t - a.t)) * (b.mph - a.mph);
  };
  const inDay = (t: number) => t >= first && t <= last;
  const nowAt = now ? Date.parse(now) : null;
  return {
    points: have.map((h) => ({ x: x(h.t), y: y(h.mph) })),
    yours: window && window.to > first && window.from < last ? { x1: x(window.from), x2: x(window.to) } : null,
    now: nowAt !== null && inDay(nowAt) ? { x: x(nowAt), y: y(at(nowAt)) } : null,
  };
}
