/**
 * Rule evals for walleye (docs/LAKES-WALLEYE-SPEC.md, 12): what the seeded rules give for a day on Saginaw Bay in
 * spring and on Lake Erie's Western Basin in spring, summer and fall. Each case is a full engine run on the rules and
 * thresholds in seed/, checked by packages/engine/test/walleye-cases.test.ts. The rules are starting values for the
 * captains to confirm: when one changes, the case that names it changes with it, on purpose.
 */
import type { EngineContext } from "@recommender/engine";

export interface WalleyeCase {
  id: string;
  /** Where and when, in plain words. */
  title: string;
  context: Partial<EngineContext> & { date: string };
  expect: {
    status?: "ok" | "needs_input";
    /** The lure type of the first setup, and types that must not appear at all. */
    leads?: "crankbait" | "crawler_harness" | "spoon"; without?: string[];
    /** Every crankbait is this body style. */
    body?: string;
    speed?: { min: number; max: number };
    depth?: { min: number; max: number };
    /** Rules that fired, and rules that did not. */
    fired?: string[]; quiet?: string[];
    /** The question asked when nothing can be built. */
    asks?: string;
  };
}

const temp = (temp_f: number) => ({ season_temp: { temp_f, source: "measured" as const } });
const saginaw = { lake: "huron" as const, basin: "saginaw_inner" as const };
const west = { lake: "erie" as const, basin: "erie_west" as const };

export const WALLEYE_CASES: WalleyeCase[] = [
  // Saginaw Bay, spring
  { id: "sag-apr-cold", title: "Saginaw Bay, early April, 42 F, marks at 12 ft", context: { ...saginaw, date: "2026-04-08", marks_depth_ft: 12, ...temp(42) },
    expect: { leads: "crankbait", body: "stickbait", speed: { min: 1, max: 1.5 }, depth: { min: 7, max: 12 }, fired: ["W02", "W03", "W07", "W12"], quiet: ["W14", "W19"] } },
  { id: "sag-apr-edge", title: "Saginaw Bay, late April, 48 F exactly: no longer cold", context: { ...saginaw, date: "2026-04-28", marks_depth_ft: 14, ...temp(48) },
    expect: { leads: "crankbait", speed: { min: 2, max: 3 }, depth: { min: 9, max: 14 }, fired: ["W09", "W14"], quiet: ["W07", "W12"] } },
  { id: "sag-may-stained", title: "Saginaw Bay, mid May, 55 F, stained water, marks at 16 ft", context: { ...saginaw, date: "2026-05-14", marks_depth_ft: 16, clarity: "stained", ...temp(55) },
    expect: { leads: "crankbait", without: ["crawler_harness"], speed: { min: 2, max: 3 }, fired: ["W09", "W15"], quiet: ["W16", "W17"] } },
  { id: "sag-may-clear", title: "Saginaw Bay, late May, 60 F, clear water, marks at 20 ft", context: { ...saginaw, date: "2026-05-28", marks_depth_ft: 20, clarity: "clear", ...temp(60) },
    expect: { leads: "crankbait", depth: { min: 15, max: 20 }, fired: ["W16", "W17", "W18"], quiet: ["W15"] } },
  { id: "sag-may-no-marks", title: "Saginaw Bay, May, no marks given: the app asks, and builds nothing", context: { ...saginaw, date: "2026-05-10", ...temp(52) },
    expect: { status: "needs_input", asks: "marks_depth_ft", quiet: ["W03"] } },
  { id: "sag-jun-shallow", title: "Saginaw Bay, June, marks at 4 ft: the depth stops at the surface", context: { ...saginaw, date: "2026-06-18", marks_depth_ft: 4, ...temp(66) },
    expect: { leads: "crankbait", depth: { min: 0, max: 4 }, fired: ["W01", "W09"], quiet: ["W02", "W10"] } },

  // Western Basin, spring
  { id: "west-mar-cold", title: "Western Basin, March, 38 F, marks at 18 ft", context: { ...west, date: "2026-03-20", marks_depth_ft: 18, ...temp(38) },
    expect: { leads: "crankbait", body: "stickbait", speed: { min: 1, max: 1.5 }, fired: ["W07", "W12"] } },
  { id: "west-apr-no-temp", title: "Western Basin, April, no surface temperature: the cold rules are not assumed", context: { ...west, date: "2026-04-15", marks_depth_ft: 20 },
    expect: { leads: "crankbait", speed: { min: 2, max: 3 }, fired: ["W09", "W14"], quiet: ["W07", "W12"] } },
  { id: "west-may-murky", title: "Western Basin, May, 57 F, muddy water, marks at 22 ft", context: { ...west, date: "2026-05-12", marks_depth_ft: 22, clarity: "murky", ...temp(57) },
    expect: { leads: "crankbait", depth: { min: 17, max: 22 }, fired: ["W15"], quiet: ["W16", "W17"] } },
  { id: "west-may-clear", title: "Western Basin, May, 58 F, clear water, marks at 28 ft", context: { ...west, date: "2026-05-22", marks_depth_ft: 28, clarity: "clear", ...temp(58) },
    expect: { leads: "crankbait", without: ["crawler_harness"], depth: { min: 23, max: 28 }, fired: ["W16", "W17"] } },
  { id: "west-jun-last-spring", title: "Western Basin, June 30: the day before the summer rules", context: { ...west, date: "2026-06-30", marks_depth_ft: 24, ...temp(68) },
    expect: { leads: "crankbait", fired: ["W01", "W09"], quiet: ["W02", "W10"] } },

  // Western Basin, summer
  { id: "west-jul-first-summer", title: "Western Basin, July 1: the summer rules start", context: { ...west, date: "2026-07-01", marks_depth_ft: 26, ...temp(70) },
    expect: { leads: "crawler_harness", speed: { min: 1, max: 1.8 }, fired: ["W01", "W10", "W13"], quiet: ["W02", "W09"] } },
  { id: "west-jul-clear", title: "Western Basin, July, 74 F, clear water, marks at 30 ft", context: { ...west, date: "2026-07-20", marks_depth_ft: 30, clarity: "clear", ...temp(74) },
    expect: { leads: "crawler_harness", speed: { min: 1, max: 1.8 }, depth: { min: 25, max: 30 }, fired: ["W10", "W13", "W16", "W17"] } },
  { id: "west-jul-stained", title: "Western Basin, July, stained water: crankbaits go first", context: { ...west, date: "2026-07-22", marks_depth_ft: 28, clarity: "stained", ...temp(75) },
    expect: { leads: "crankbait", fired: ["W08", "W15"], quiet: ["W16"] } },
  { id: "west-aug-no-harness", title: "Western Basin, August, no harnesses on the boat", context: { ...west, date: "2026-08-10", marks_depth_ft: 32, lure_types_available: ["spoon", "crankbait"], ...temp(76) },
    expect: { without: ["crawler_harness"], speed: { min: 2, max: 3 }, quiet: ["W13"] } },
  { id: "west-aug-no-marks", title: "Western Basin, August, no marks given: the app asks", context: { ...west, date: "2026-08-18", ...temp(75) },
    expect: { status: "needs_input", asks: "marks_depth_ft" } },
  { id: "west-aug-last-summer", title: "Western Basin, August 31, unknown clarity: neither clarity rule", context: { ...west, date: "2026-08-31", marks_depth_ft: 34, ...temp(73) },
    expect: { leads: "crawler_harness", fired: ["W10", "W18"], quiet: ["W08", "W15", "W16", "W17", "W11"] } },

  // Western Basin, fall
  { id: "west-sep-first-fall", title: "Western Basin, September 1: the fall rules start", context: { ...west, date: "2026-09-01", marks_depth_ft: 30, ...temp(71) },
    expect: { leads: "crankbait", speed: { min: 2, max: 3 }, fired: ["W11"], quiet: ["W10", "W13"] } },
  { id: "west-oct-day", title: "Western Basin, October, 58 F, marks at 18 ft, a day trip", context: { ...west, date: "2026-10-10", marks_depth_ft: 18, ...temp(58) },
    expect: { leads: "crankbait", depth: { min: 13, max: 18 }, fired: ["W02", "W11"], quiet: ["W19", "W07"] } },
  { id: "west-oct-night", title: "Western Basin, late October, a night trip: the night tip shows", context: { ...west, date: "2026-10-28", marks_depth_ft: 12, night_trip: true, ...temp(52) },
    expect: { leads: "crankbait", fired: ["W11", "W19"] } },
  { id: "west-nov-cold", title: "Western Basin, November, 44 F, muddy water, a night trip", context: { ...west, date: "2026-11-14", marks_depth_ft: 10, night_trip: true, clarity: "murky", ...temp(44) },
    expect: { leads: "crankbait", body: "stickbait", speed: { min: 1, max: 1.5 }, depth: { min: 5, max: 10 }, fired: ["W07", "W12", "W15", "W19"] } },
  { id: "west-sep-night-early", title: "Western Basin, September 30, a night trip: a day too early for the night tip", context: { ...west, date: "2026-09-30", marks_depth_ft: 20, night_trip: true, ...temp(64) },
    expect: { leads: "crankbait", fired: ["W11"], quiet: ["W19"] } },
  { id: "sag-oct-night", title: "Saginaw Bay, October, a night trip: the Erie night tip stays off", context: { ...saginaw, date: "2026-10-20", marks_depth_ft: 14, night_trip: true, ...temp(54) },
    expect: { leads: "crankbait", fired: ["W11"], quiet: ["W19"] } },
];
