/**
 * Which rules apply on a date: the Chinook rules or the cold-water rules (docs/YEAR-ROUND.md).
 * The cold season is set by water temperature, not by the calendar. The dates are the fallback
 * when no temperature is known, and the summer guard keeps an upwelling from switching the rules.
 */
import { readThreshold, type ThresholdMap } from "./conditions";
import type { CatalogLure } from "./types";

/** The surface temperature the season is decided on: a station's average over the last days, or the lake model's figure. */
export interface SeasonTemp { temp_f: number; source: "measured" | "modeled" }
export type SeasonBasis = "measured" | "modeled" | "dates" | "summer_guard";
export type Period = "chinook" | "late_fall" | "winter" | "early_spring";

export interface SeasonDecision { cold: boolean; basis: SeasonBasis; temp_f: number | null }
export interface Season extends SeasonDecision {
  period: Period;
  /** The period's main targets, first one first. A report or a log never changes these. */
  targets: string[];
  /** Where the period's fish are, in a few words. */
  where: string;
}

/** A date as month times 100 plus day: April 15 is 415. Thresholds that hold a day of the year use the same form. */
export const monthDay = (date: string) => Number(date.slice(5, 7)) * 100 + Number(date.slice(8, 10));

const FALLBACK = { cold_season_start: 1101, cold_season_end: 415, summer_guard_start: 601, summer_guard_end: 930, cold_season_max_f: 50 };
const limit = (t: ThresholdMap, name: keyof typeof FALLBACK) => readThreshold(t, name) ?? FALLBACK[name];

export function coldSeason(date: string, temp: SeasonTemp | null | undefined, t: ThresholdMap): SeasonDecision {
  const md = monthDay(date);
  const temp_f = temp?.temp_f ?? null;
  if (md >= limit(t, "summer_guard_start") && md <= limit(t, "summer_guard_end")) return { cold: false, basis: "summer_guard", temp_f };
  if (temp) return { cold: temp.temp_f < limit(t, "cold_season_max_f"), basis: temp.source, temp_f };
  const start = limit(t, "cold_season_start"), end = limit(t, "cold_season_end");
  // The cold season runs through the new year, so it is the days after its start or before its end.
  return { cold: start > end ? md >= start || md <= end : md >= start && md <= end, basis: "dates", temp_f: null };
}

/** The spec's table "What changes through the year". */
const PERIODS: Record<Period, { targets: string[]; where: string }> = {
  chinook: { targets: ["Chinook"], where: "As the Chinook rules place them for the month." },
  late_fall: { targets: ["Steelhead", "Brown trout", "Lake trout"], where: "Near shore and pier heads, with lines about halfway down the water column." },
  winter: { targets: ["Brown trout", "Steelhead", "Coho"], where: "Harbors, river mouths, pier heads and warm-water discharges, when the launch is ice-free." },
  early_spring: { targets: ["Brown trout", "Coho", "Lake trout", "Steelhead"], where: "Very shallow: 6 to 25 ft of water, along sandbars and the beach." },
};

/** The cold season's three periods by month. A cold spell after mid-April still fishes like early spring, and one in October like late fall. */
export function periodFor(date: string, cold: boolean): Period {
  if (!cold) return "chinook";
  const month = Number(date.slice(5, 7));
  if (month >= 10 && month <= 11) return "late_fall";
  if (month === 12 || month <= 2) return "winter";
  return "early_spring";
}

export function seasonFor(date: string, temp: SeasonTemp | null | undefined, t: ThresholdMap): Season {
  const decision = coldSeason(date, temp, t);
  const period = periodFor(date, decision.cold);
  return { ...decision, period, ...PERIODS[period] };
}

/** Stickbaits and crankbaits: plugs in the catalog, told apart from salmon plugs by body style and never by lure type alone. */
export const BODY_BAIT_STYLES = ["stickbait", "crankbait"];
export const isBodyBait = (l: Pick<CatalogLure, "lure_type" | "body_style">) => l.lure_type === "plug" && BODY_BAIT_STYLES.includes(l.body_style ?? "");
