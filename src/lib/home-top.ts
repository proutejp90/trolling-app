/**
 * The phone Home's answer card, its tiles and its panel summaries (docs/HOME-TOP.md), with no React in them.
 * Every figure here is one the result or the conditions already hold; nothing is estimated, and no word rates the day.
 */
import { alertOffice } from "./marine";
import { isStale } from "./chips";
import { compassPoint } from "./format";
import { evidenceShare } from "./water-column";
import { typeName } from "./reasons";
import { focusIndex, hourLabel, timeWindow, type ForecastHour, type WaveHour } from "./forecast-view";
import { windowCard } from "./dashboard";
import { SPEED_SCALE as SPEED_SCALE_LOCAL } from "./gauge";

type Range = { min: number; max: number };

/** "2.4–3.0", or one number when both ends agree. */
export const rangeText = (r: Range, digits = 0) => (r.min.toFixed(digits) === r.max.toFixed(digits) ? r.min.toFixed(digits) : `${r.min.toFixed(digits)}–${r.max.toFixed(digits)}`);

interface SetupLike { rank: number; lure_type: string; body_style?: string | null; depth_ft: Range; speed_mph: Range; finish_id: string; finish_name: string; lure_name: string }

/** The lure depth across every setup in the spread. */
export function spreadDepth(setups: readonly SetupLike[]): Range | null {
  if (!setups.length) return null;
  return { min: Math.min(...setups.map((s) => s.depth_ft.min)), max: Math.max(...setups.map((s) => s.depth_ft.max)) };
}

/** One row a lure type, in rank order: how many lines, its first setup, its name. The top pick is the type of the engine's first setup. */
export function spreadRows<S extends SetupLike>(setups: readonly S[]): { type: string; count: number; first: S; name: string; top: boolean }[] {
  const sorted = [...setups].sort((a, b) => a.rank - b.rank);
  const rows: { type: string; count: number; first: S; name: string; top: boolean }[] = [];
  for (const s of sorted) {
    const row = rows.find((r) => r.type === s.lure_type);
    if (row) row.count++;
    else rows.push({ type: s.lure_type, count: 1, first: s, name: typeName(s.lure_type, s.body_style), top: rows.length === 0 });
  }
  return rows;
}

/** Above the break by this much or less is "just above" it. */
const JUST_ABOVE_FT = 15;
/** The Water column panel's summary, from the same numbers the chart draws. */
export function columnSummary(depth: Range, brk: Range | null): string {
  const at = `Spread at ${rangeText(depth)} ft`;
  if (!brk) return at;
  const gap = brk.min - depth.max;
  if (gap < 0) return `${at}, break at ${rangeText(brk)} ft`;
  return `${at}, ${gap <= JUST_ABOVE_FT ? "just above" : "above"} the break at ${rangeText(brk)} ft`;
}

/** Why the app thinks so, in one line: every reason once, and how many rest on each kind of evidence, largest first. */
export function whySummary(reasons: readonly { tags: readonly string[] }[]): string {
  const share = evidenceShare(reasons);
  const kinds = share.rows.filter((r) => r.count > 0).sort((a, b) => b.count - a.count).map((r) => `${r.label} ${r.count}`);
  return `${share.total} ${share.total === 1 ? "reason" : "reasons"}${kinds.length ? `: ${kinds.join(", ")}` : ""}`;
}

const clock = (iso: string, timeZone: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone });

/**
 * The top bar's freshness chip: the time of the last refresh, with "Stale" in words when that refresh is itself old.
 * Both come from the same clock, so the chip never calls a recent time stale. How old the water reading is, is said
 * in Why the app thinks so. Null with no refresh at all.
 */
/**
 * Freshness, one rule everywhere (docs/MOBILE-POLISH.md, 1): when the app last checked its sources, and separately when
 * the readings it shows were taken. Stale goes by the check: an old reading on a fresh check is said by its own time.
 */
export function freshness(d: { checked_at: string | null; readings_at: string | null; now: string; stale_hours: number; is_today: boolean }, timeZone: string): { text: string; readings: string | null; stale: boolean } | null {
  if (!d.checked_at) return null;
  const minutes = (Date.parse(d.now) - Date.parse(d.checked_at)) / 60_000;
  const stale = d.is_today && isStale(minutes, d.stale_hours);
  return { text: `${stale ? "Stale · " : ""}Checked ${clock(d.checked_at, timeZone)}`, readings: d.readings_at ? `Readings from ${clock(d.readings_at, timeZone)}` : null, stale };
}

const dayAt = (iso: string, timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
/** Under an advisory's headline: when it ends and who issued it. */
export function advisoryLine(alert: { headline: string; ends_at: string | null }, now: string, timeZone: string): string {
  const office = alertOffice(alert.headline) ?? "National Weather Service";
  if (!alert.ends_at) return `No end time given · ${office}`;
  const today = dayAt(alert.ends_at, timeZone) === dayAt(now, timeZone);
  const day = today ? "" : `${new Date(alert.ends_at).toLocaleDateString("en-US", { weekday: "short", timeZone })} `;
  return `Until ${day}${clock(alert.ends_at, timeZone)}${today ? " today" : ""} · ${office}`;
}

/** Which rules built the setup, in the season row's own words: "Cold-water rules · surface 46 °F". */
export function rulesLine(season: { cold: boolean; basis: string; temp_f: number | null; line: string | null }, target: string = "chinook"): string {
  // A trout target's rules apply because the angler picked that fish; the water's temperature did not decide.
  if (target === "brown_trout") return "Brown trout rules";
  if (target === "lake_trout") return "Lake trout rules";
  // A walleye port runs the walleye rules, whatever the season.
  if (target === "walleye") return "Walleye rules";
  const temp = season.temp_f === null ? null : Math.round(season.temp_f);
  const decided = temp !== null && (season.basis === "measured" || season.basis === "modeled" || (season.basis === "summer_guard" && season.line)) ? ` · surface ${temp} °F` : "";
  return `${season.cold ? "Cold-water rules" : "Chinook rules"}${decided}`;
}

/** A change this big by the day's end is said; less is "Steady". */
const CHANGE_MPH = 3;
/**
 * How the wind changes from now to the end of the forecast day: "Eases to 6 by 6 PM", "Rises to 22 by 10 PM", or "Steady".
 * The time is the first hour the lowest or highest speed is forecast. Null with no forecast after `fromMs`.
 */
export function windChange(hours: readonly { valid_at: string; wind_speed_mph: number | null }[], nowMph: number, fromMs: number, timeZone: string): string | null {
  const later = hours.filter((h): h is { valid_at: string; wind_speed_mph: number } => h.wind_speed_mph !== null && Date.parse(h.valid_at) > fromMs);
  if (!later.length) return null;
  const low = later.reduce((a, h) => (h.wind_speed_mph < a.wind_speed_mph ? h : a));
  const high = later.reduce((a, h) => (h.wind_speed_mph > a.wind_speed_mph ? h : a));
  const drop = nowMph - low.wind_speed_mph, rise = high.wind_speed_mph - nowMph;
  if (rise >= CHANGE_MPH && rise >= drop) return `Rises to ${Math.round(high.wind_speed_mph)} by ${hourLabel(high.valid_at, timeZone)}`;
  if (drop >= CHANGE_MPH) return `Eases to ${Math.round(low.wind_speed_mph)} by ${hourLabel(low.valid_at, timeZone)}`;
  return "Steady";
}

export interface Tile { value: string; unit: string; sub: string; source?: "buoy" | "forecast" }
interface ConditionsLike {
  now: string; time_window: string | null; sunrise: string | null; sunset: string | null; water_temp_surface_f: number | null;
  readings: readonly { station: string; used_for: readonly string[]; wind_speed_mph: number | null; wind_dir_deg: number | null }[];
  forecast_panel: { is_today: boolean; time_zone: string; hours: readonly ForecastHour[]; forecast_waves: { hours: readonly WaveHour[] } | null; observed_waves: { height_ft: number } | null };
}
const NONE: Tile = { value: "—", unit: "", sub: "No reading" };

/**
 * The three tiles under On the water now. Today: the wind from the station the result read (it is measured), else the
 * forecast's current hour; the waves forecast for the next four hours, with the buoy's latest height; the water the
 * result used. Another day: that day's forecast for the chosen time, and no buoy line.
 */
export function waterNow(c: ConditionsLike): { wind: Tile; waves: Tile; water: Tile; window: { from: number; to: number } | null } {
  const p = c.forecast_panel, tz = p.time_zone;
  const window = p.is_today ? null : timeWindow(c.time_window, c.sunrise, c.sunset);
  const now = p.is_today ? c.now : null;
  const at = p.hours[focusIndex(p.hours, now, window)] ?? null;
  const from = now ? Date.parse(now) : at ? Date.parse(at.valid_at) : 0;

  const station = p.is_today ? c.readings.find((r) => r.used_for.includes("wind") && r.wind_speed_mph !== null) ?? null : null;
  const windMph = station ? station.wind_speed_mph! : at?.wind_speed_mph ?? null;
  const windDir = station ? station.wind_dir_deg : at?.wind_dir_deg ?? null;
  const wind: Tile = windMph === null ? NONE : {
    value: String(Math.round(windMph)), unit: `mph${windDir === null ? "" : ` ${compassPoint(windDir)}`}`,
    sub: windChange(p.hours, windMph, from, tz) ?? "Steady", source: station ? "buoy" : "forecast",
  };

  // The same range the dashboard's Next 4 hours, or During your time, card gives.
  const card = windowCard(p.hours, p.forecast_waves?.hours ?? null, window, now, tz);
  const waveField = card?.fields.find((f) => f.label === "Waves");
  const buoy = p.is_today && p.observed_waves ? `Buoy ${p.observed_waves.height_ft} ft now` : null;
  const waves: Tile = waveField && waveField.value !== "—"
    ? { value: waveField.value, unit: "ft", sub: buoy ?? waveField.sub }
    : buoy ? { value: String(p.observed_waves!.height_ft), unit: "ft", sub: buoy } : NONE;

  const air = at?.air_temp_f != null ? `Air ${Math.round(at.air_temp_f)}°` : null, rain = at?.precip_pct != null ? `${Math.round(at.precip_pct)}% rain` : null;
  const water: Tile = c.water_temp_surface_f === null ? NONE : { value: String(c.water_temp_surface_f), unit: "°F", sub: [air, rain].filter(Boolean).join(", ") || "No reading" };
  return { wind, waves, water, window };
}

// ---- Run this today's scale bars (docs/HOME-REFINE.md, 4.7) ------------------------------------------------
// Both take their numbers from the same values as the text above them, and add none.

export { SPEED_SCALE } from "./gauge";

/** Where a range sits on a scale, as percentages of the bar: its left edge and its width. Clamped to the bar; never less than a sliver. */
export function scaleBand(range: { min: number; max: number }, scaleMin: number, scaleMax: number): { left: number; width: number } {
  const span = scaleMax - scaleMin;
  const at = (v: number) => Math.min(100, Math.max(0, ((v - scaleMin) / span) * 100));
  const r = (n: number) => Math.round(n * 10) / 10;
  const left = r(at(range.min)), right = r(at(range.max));
  return { left: Math.min(left, 98), width: Math.max(2, r(right - left)) };
}

/** The depth bar's scale: the water depth, or with none a quarter past the deepest number on the card (the lures or the break). */
export function depthScale(depth: { min: number; max: number }, brk: { min: number; max: number } | null, waterFt: number | null): number {
  return waterFt ?? Math.round(Math.max(depth.max, brk?.max ?? 0) * 1.25);
}

/** Ticks closer than this, as a share of the bar, to the break's own tick are left out so the labels never touch. */
const TICK_GAP = 25;
export interface AnswerScale { band: { left: number; width: number }; mark: number | null; ticks: { at: number; label: string }[]; describe: string }

/**
 * The bar under each number on the Run this today card (docs/RUN-CARD-E4.md): today's range lit on its whole scale.
 * Speed uses the Gauge's 1 to 4 mph. Depth runs from 0 to the water depth, or depthScale rounded up to 10 ft, with the break marked and named when there is one.
 */
export function answerScale(kind: "speed" | "depth", r: Range, brk: Range | null = null, waterFt: number | null = null): AnswerScale {
  const pct = (v: number, lo: number, hi: number) => Math.round(((v - lo) / (hi - lo)) * 1000) / 10;
  if (kind === "speed") {
    const { min, max } = SPEED_SCALE_LOCAL;
    const ticks = Array.from({ length: max - min + 1 }, (_, i) => ({ at: pct(min + i, min, max), label: String(min + i) }));
    return { band: scaleBand(r, min, max), mark: null, ticks, describe: `${rangeText(r, 1)} mph on a scale of ${min} to ${max} mph` };
  }
  // The water depth as it is; otherwise depthScale rounded up to the next 10 ft so the end reads cleanly.
  const max = waterFt ?? Math.ceil(depthScale(r, brk, null) / 10) * 10;
  const b = brk ? brk.min : null;
  const mark = b !== null && b > 0 && b < max ? pct(b, 0, max) : null;
  const ends = [{ at: 0, label: "0" }, { at: 100, label: String(max) }];
  const ticks = mark === null ? [ends[0]!, { at: 50, label: String(Math.round(max / 2)) }, ends[1]!]
    : [...ends.filter((t) => Math.abs(t.at - mark) >= TICK_GAP), { at: mark, label: `${b} break` }].sort((x, y) => x.at - y.at);
  return { band: scaleBand(r, 0, max), mark, ticks, describe: `${rangeText(r)} ft on a scale of 0 to ${max} ft${mark === null ? "" : `, break at ${b} ft`}` };
}

/** The line under the depth: where the lures run against the break, or the water fished, or nothing. */
export function depthLine(depth: { min: number; max: number }, brk: { min: number; max: number } | null, waterFt: number | null): string | null {
  if (brk) {
    if (depth.max <= brk.min) return `Above the ${brk.min} ft break`;
    if (depth.min >= brk.min) return `Below the ${brk.min} ft break`;
    return `Across the ${brk.min} ft break`;
  }
  return waterFt !== null ? `${waterFt} ft of water` : null;
}
