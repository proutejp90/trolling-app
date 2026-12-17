import { compassPoint } from "./format";

/**
 * The forecast hours as the Conditions screen draws them. Everything here is worked out on the
 * phone from the forecast panel as the server sent it. Nothing rates the day: these are the
 * National Weather Service's numbers, picked out and put in order.
 */
export interface ForecastHour {
  valid_at: string; wind_speed_mph: number | null; wind_dir_deg: number | null; sky_cover_pct: number | null; precip_pct: number | null; air_temp_f: number | null;
  /** The National Weather Service's few words for the hour ("Chance Showers And Thunderstorms"). The forecast panel does not carry it yet. */
  short_forecast?: string | null;
}
export interface WaveHour { valid_at: string; height_ft: number }
export interface ObservedWaves { station: string; height_ft: number; age_minutes: number }
export interface Span { from: number; to: number }
export type Window = "now" | "first_light" | "morning" | "midday" | "evening";

/** The sky icon is rain from this chance of rain up. */
export const RAIN_PCT = 50;
/** In daylight, from this chance up to that one, with the sky under the cloud line, it is showers: sun, cloud and drops. */
export const SHOWERS_PCT = 30;
/** Under that, it is a cloud from this much cloud cover, */
export const CLOUD_PCT = 70;
/** partly cloudy from this much, and the sun or moon below it. */
export const PARTLY_PCT = 30;
/** The wind scale never tops out lower than this, so a light day does not fill the chart. */
export const SCALE_FLOOR_MPH = 25;
/** How long the band for the angler's time is drawn. */
export const WINDOW_HOURS = 3;

/** The eight sky icons, in the order the sky key lists them. */
export const SKY_KINDS = ["sun", "moon", "partly", "night-partly", "cloud", "showers", "rain", "storm"] as const;
export type SkyIcon = (typeof SKY_KINDS)[number];
/** What a screen reader says for each. They describe the sky; none of them rates the day. */
export const SKY_LABEL: Record<SkyIcon, string> = {
  sun: "Clear", moon: "Night, clear", partly: "Partly cloudy", "night-partly": "Night, partly cloudy",
  cloud: "Cloudy", showers: "Showers", rain: "Rain likely", storm: "Thunderstorms",
};
/** The words in a short forecast that mean thunder. */
const THUNDER = /thunder|t-?storm/i;

const isDay = (iso: string, sunrise: string | null, sunset: string | null) => {
  if (!sunrise || !sunset) return true;
  const t = Date.parse(iso);
  // An hour counts as daylight when most of it is: its middle falls between sunrise and sunset.
  return t + 1_800_000 >= Date.parse(sunrise) && t + 1_800_000 < Date.parse(sunset);
};

export function skyIcon(hour: ForecastHour, sunrise: string | null, sunset: string | null): { icon: SkyIcon; label: string } {
  const rain = hour.precip_pct ?? 0, cloud = hour.sky_cover_pct ?? 0, day = isDay(hour.valid_at, sunrise, sunset);
  const icon: SkyIcon =
    hour.short_forecast && THUNDER.test(hour.short_forecast) ? "storm"
    : rain >= RAIN_PCT ? "rain"
    : day && rain >= SHOWERS_PCT && cloud < CLOUD_PCT ? "showers"
    : cloud >= CLOUD_PCT ? "cloud"
    : cloud >= PARTLY_PCT ? (day ? "partly" : "night-partly")
    : day ? "sun" : "moon";
  return { icon, label: SKY_LABEL[icon] };
}

/** The top of the wind scale: 25 mph, or the day's highest wind when that is more. */
export function chartScale(hours: readonly ForecastHour[]): number {
  return Math.max(SCALE_FLOOR_MPH, ...hours.map((h) => h.wind_speed_mph ?? 0));
}

/**
 * Where the angler's chosen time falls on the clock, from the day's sunrise and sunset, the way
 * the server places it: first light half an hour before sunrise, morning two hours after, midday
 * halfway, evening half an hour before sunset. The band starts at the top of that hour.
 */
export function timeWindow(window: string | null, sunrise: string | null, sunset: string | null): Span | null {
  if (!window || !sunrise || !sunset) return null;
  const rise = Date.parse(sunrise), set = Date.parse(sunset), h = 3_600_000;
  const moment = window === "first_light" ? rise - 0.5 * h : window === "morning" ? rise + 2 * h : window === "midday" ? (rise + set) / 2 : window === "evening" ? set - 0.5 * h : null;
  if (moment === null) return null;
  const from = Math.floor(moment / h) * h;
  return { from, to: from + WINDOW_HOURS * h };
}

/** The hour the screen opens on: the current hour today, else the first hour of the angler's time, else the first. */
export function focusIndex(hours: readonly ForecastHour[], now: string | null, window: Span | null): number {
  if (!hours.length) return -1;
  const last = (t: number) => hours.reduce((best, h, i) => (Date.parse(h.valid_at) <= t ? i : best), 0);
  if (now) return last(Date.parse(now));
  if (window) { const i = hours.findIndex((h) => Date.parse(h.valid_at) >= window.from); return i < 0 ? 0 : i; }
  return 0;
}

export interface ForecastSummary {
  wind: { mph: number; dir_deg: number | null; valid_at: string; basis: "now" | "your time" | "first hour" } | null;
  peak: { mph: number; dir_deg: number | null; valid_at: string } | null;
  waves: { min: number; max: number } | null;
  observed: ObservedWaves | null;
  rain: { pct: number; valid_at: string } | null;
}

/** The four fields at the top of the forecast. `now` is given only when the date is today. */
export function forecastSummary(
  hours: readonly ForecastHour[], waves: readonly WaveHour[] | null, observed: (ObservedWaves & { period_s?: number | null }) | null, now: string | null, window: Span | null,
): ForecastSummary {
  const at = hours[focusIndex(hours, now, window)];
  const windy = hours.filter((h): h is ForecastHour & { wind_speed_mph: number } => h.wind_speed_mph !== null);
  const peak = windy.reduce<(typeof windy)[number] | null>((best, h) => (!best || h.wind_speed_mph > best.wind_speed_mph ? h : best), null);
  const wet = hours.filter((h): h is ForecastHour & { precip_pct: number } => h.precip_pct !== null);
  const rain = wet.reduce<(typeof wet)[number] | null>((best, h) => (!best || h.precip_pct > best.precip_pct ? h : best), null);
  const heights = (waves ?? []).map((w) => w.height_ft);
  return {
    wind: at && at.wind_speed_mph !== null ? { mph: at.wind_speed_mph, dir_deg: at.wind_dir_deg, valid_at: at.valid_at, basis: now ? "now" : window ? "your time" : "first hour" } : null,
    peak: peak ? { mph: peak.wind_speed_mph, dir_deg: peak.wind_dir_deg, valid_at: peak.valid_at } : null,
    waves: heights.length ? { min: Math.min(...heights), max: Math.max(...heights) } : null,
    observed: observed ? { station: observed.station, height_ft: observed.height_ft, age_minutes: observed.age_minutes } : null,
    rain: rain ? { pct: rain.precip_pct, valid_at: rain.valid_at } : null,
  };
}

/** What the forecast says for the angler's own hours: the range of each number, and when it is highest. It rates nothing. */
export interface DuringYourTime {
  wind: { min: number; max: number; from_deg: number | null; to_deg: number | null } | null;
  waves: { min: number; max: number; peak_at: string } | null;
  rain: { min: number; max: number; peak_at: string } | null;
}
export function duringYourTime(hours: readonly ForecastHour[], waves: readonly WaveHour[] | null, window: Span | null): DuringYourTime | null {
  if (!window) return null;
  const inside = <T extends { valid_at: string }>(rows: readonly T[]) => rows.filter((r) => { const t = Date.parse(r.valid_at); return t >= window.from && t < window.to; });
  const mine = inside(hours);
  if (!mine.length) return null;
  const range = <T extends { valid_at: string }>(rows: readonly T[], value: (r: T) => number | null) => {
    const have = rows.filter((r) => value(r) !== null);
    if (!have.length) return null;
    const peak = have.reduce((best, r) => (value(r)! > value(best)! ? r : best));
    return { min: Math.min(...have.map((r) => value(r)!)), max: value(peak)!, peak_at: peak.valid_at };
  };
  const windy = mine.filter((h) => h.wind_speed_mph !== null), wind = range(mine, (h) => h.wind_speed_mph);
  return {
    wind: wind ? { min: wind.min, max: wind.max, from_deg: windy[0]!.wind_dir_deg, to_deg: windy[windy.length - 1]!.wind_dir_deg } : null,
    waves: range(inside(waves ?? []), (w) => w.height_ft),
    rain: range(mine, (h) => h.precip_pct),
  };
}
const span = (min: number, max: number, round: (v: number) => number) => (round(min) === round(max) ? `${round(max)}` : `${round(min)}–${round(max)}`);
const tenth = (v: number) => Math.round(v * 10) / 10;
/** The card's three fields in words. A number that does not change is "Steady"; one that does names the hour it is highest. */
export function duringLines(d: DuringYourTime, timeZone: string): Record<"wind" | "waves" | "rain", { value: string; sub: string } | null> {
  const turn = (w: NonNullable<DuringYourTime["wind"]>) => {
    if (w.from_deg === null || w.to_deg === null) return "Forecast";
    const a = compassPoint(w.from_deg), b = compassPoint(w.to_deg);
    return a === b ? a : `${a} turning ${b}`;
  };
  const when = (r: { min: number; max: number; peak_at: string }, round: (v: number) => number) => (round(r.min) === round(r.max) ? "Steady" : `Highest at ${hourLabel(r.peak_at, timeZone)}`);
  return {
    wind: d.wind ? { value: span(d.wind.min, d.wind.max, Math.round), sub: turn(d.wind) } : null,
    waves: d.waves ? { value: span(d.waves.min, d.waves.max, tenth), sub: when(d.waves, tenth) } : null,
    rain: d.rain ? { value: span(d.rain.min, d.rain.max, Math.round), sub: when(d.rain, Math.round) } : null,
  };
}
/** The Forecast section's summary when the angler has chosen hours: "Your time: 10–14 mph SW, waves 2 ft". */
export function yourTimeLine(d: DuringYourTime): string | null {
  if (!d.wind) return null;
  const dir = d.wind.from_deg === null ? "" : ` ${compassPoint(d.wind.from_deg)}`;
  return `Your time: ${span(d.wind.min, d.wind.max, Math.round)} mph${dir}${d.waves ? `, waves ${span(d.waves.min, d.waves.max, tenth)} ft` : ""}`;
}

/** The angler's hours in words: "6–9 AM", or "11 AM–2 PM" when they cross noon. */
export function timeRange(span: Span, timeZone: string): string {
  const [from, to] = [span.from, span.to].map((t) => hourLabel(new Date(t).toISOString(), timeZone));
  const [fromHour, fromHalf] = from!.split(" "), toHalf = to!.split(" ")[1];
  return fromHalf === toHalf ? `${fromHour}–${to}` : `${from}–${to}`;
}
export const hourLabel = (iso: string, timeZone: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", timeZone });
const from = (deg: number | null) => (deg === null ? "" : ` ${compassPoint(deg)}`);
/** A wave range in whole feet: "1–4 ft". */
export const waveRange = (w: { min: number; max: number }, dash = "–") => (Math.round(w.min) === Math.round(w.max) ? `${Math.round(w.min)} ft` : `${Math.round(w.min)}${dash}${Math.round(w.max)} ft`);

/**
 * One line for the closed Forecast section: "Wind 14 mph SW at 9 AM, 22 mph N by 10 PM · waves 1–4 ft". A forecast
 * value is named by its hour, never "now": "now" is for what a station measured (docs/HOME-POLISH.md, 1).
 */
export function summaryLine(s: ForecastSummary, timeZone: string): string {
  if (!s.wind) return "No forecast covers that time";
  const when = `at ${hourLabel(s.wind.valid_at, timeZone)}`;
  let line = `Wind ${Math.round(s.wind.mph)} mph${from(s.wind.dir_deg)} ${when}`;
  if (s.peak && s.peak.valid_at !== s.wind.valid_at) {
    const later = Date.parse(s.peak.valid_at) > Date.parse(s.wind.valid_at);
    line += later ? `, ${Math.round(s.peak.mph)} mph${from(s.peak.dir_deg)} by ${hourLabel(s.peak.valid_at, timeZone)}` : `, peak ${Math.round(s.peak.mph)} mph${from(s.peak.dir_deg)} at ${hourLabel(s.peak.valid_at, timeZone)}`;
  }
  return s.waves ? `${line} · waves ${waveRange(s.waves)}` : line;
}

/** What the chart says, for anyone who cannot see it. The full numbers are in the table. */
export function chartLabel(hours: readonly ForecastHour[], s: ForecastSummary, timeZone: string): string {
  const first = hours.find((h) => h.wind_speed_mph !== null);
  if (!first || !s.peak) return "No wind forecast for these hours.";
  const dir = (deg: number | null) => (deg === null ? "" : ` from the ${compassPoint(deg)}`);
  const start = `Wind ${Math.round(first.wind_speed_mph!)} mph${dir(first.wind_dir_deg)} at ${hourLabel(first.valid_at, timeZone)}`;
  const peak = s.peak.valid_at === first.valid_at ? "" : `, peak ${Math.round(s.peak.mph)} mph${dir(s.peak.dir_deg)} at ${hourLabel(s.peak.valid_at, timeZone)}`;
  return `${start}${peak}.${s.waves ? ` Waves ${waveRange(s.waves, " to ")}.` : ""} Every hour is in the table below.`;
}

export interface HourRow {
  valid_at: string; hour: string; wind_mph: number | null; wind_dir_deg: number | null; wave_ft: number | null;
  cloud_pct: number | null; rain_pct: number | null; air_f: number | null; daylight: boolean; sky: { icon: SkyIcon; label: string };
}

/**
 * One row per forecast hour, rounded once, here. The chart, the hour strip and the table all
 * draw from these rows, so they cannot disagree. A wave height shows only for an hour a source gave one for.
 */
export function hourRows(hours: readonly ForecastHour[], waves: readonly WaveHour[] | null, sunrise: string | null, sunset: string | null, timeZone: string): HourRow[] {
  const waveAt = new Map((waves ?? []).map((w) => [w.valid_at, w.height_ft]));
  return hours.map((h) => ({
    valid_at: h.valid_at, hour: hourLabel(h.valid_at, timeZone),
    wind_mph: h.wind_speed_mph === null ? null : Math.round(h.wind_speed_mph), wind_dir_deg: h.wind_dir_deg === null ? null : Number(h.wind_dir_deg),
    wave_ft: waveAt.get(h.valid_at) ?? null,
    cloud_pct: h.sky_cover_pct === null ? null : Math.round(h.sky_cover_pct), rain_pct: h.precip_pct === null ? null : Math.round(h.precip_pct),
    air_f: h.air_temp_f, daylight: isDay(h.valid_at, sunrise, sunset), sky: skyIcon(h, sunrise, sunset),
  }));
}

/**
 * The Forecast section's one-line summary, the same on Home and on Conditions. With chosen hours it
 * leads with them; today it leads with now. The rain chance is added only when the forecast has some.
 */
export function forecastLine(input: { hours: readonly ForecastHour[]; waves: readonly WaveHour[] | null; observed: (ObservedWaves & { period_s?: number | null }) | null; now: string | null; window: Span | null; timeZone: string }): string {
  const summary = forecastSummary(input.hours, input.waves, input.observed, input.now, input.window);
  const yours = input.window ? duringYourTime(input.hours, input.waves, input.window) : null;
  const mine = yours ? yourTimeLine(yours) : null;
  if (mine) return yours!.rain && yours!.rain.max > 0 ? `${mine}, rain to ${Math.round(yours!.rain.max)}%` : mine;
  const line = summaryLine(summary, input.timeZone);
  return summary.wind && summary.rain && summary.rain.pct > 0 ? `${line} · rain to ${Math.round(summary.rain.pct)}%` : line;
}
