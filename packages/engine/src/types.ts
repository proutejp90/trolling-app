import type { Season, SeasonTemp } from "./season";
import type { CATALOG_LURE_TYPES, COLOR_FAMILIES, FINISH_TYPES, SETUP_LURE_TYPES, TAGS, WALLEYE_LURE_TYPES } from "./schema";

export type SetupLureType = (typeof SETUP_LURE_TYPES)[number] | (typeof WALLEYE_LURE_TYPES)[number];
export type CatalogLureType = (typeof CATALOG_LURE_TYPES)[number];
export type FinishType = (typeof FINISH_TYPES)[number];
export type Tag = (typeof TAGS)[number];
/** Near shore is the cold season's water: harbors, pier heads and the beach. */
export type Mode = "offshore" | "staging" | "nearshore";
export interface Range { min: number; max: number }

/** Everything the engine reads. All lengths in feet, speeds in mph, temperatures in °F. */
/** The fish the setup is for. Chinook is the default and keeps the Chinook and cold-water rules; a trout target uses that species' rules. */
export type Target = "chinook" | "brown_trout" | "lake_trout" | "walleye";

export interface EngineContext {
  /** Trip date, YYYY-MM-DD. */
  date: string;
  shore: "east" | "west";
  /** The angler's choice, when given. Otherwise the location rule sets it. */
  mode?: Mode;
  /** 0 the angler's probe, 1 buoy profile, "1m" NOAA's lake model, 2 buoy surface, 3 report, 4 the angler's answer, 5 month defaults. */
  temp_source_level: 0 | 1 | "1m" | 2 | 3 | 4 | 5;
  temp_profile?: { depth_ft: number; temp_f: number }[];
  /**
   * How coarse the profile is, in feet: one model layer's thickness. When set, the depth range
   * from the profile is widened by this much, half above the start and half below, so a modeled
   * break is never stated more finely than the model resolves it.
   */
  profile_resolution_ft?: number;
  break_depth_ft?: number;
  /** A lure depth the angler states outright. It replaces the Depth stage. */
  lure_depth_ft?: number;
  water_depth_ft?: number;
  lure_temp_f?: number;
  /** Hourly wind for the last 48 hours. */
  wind_history?: { hours_ago: number; dir_deg: number }[];
  /** Overrides the value derived from wind_history. */
  upwelling_likely?: boolean;
  sky?: "bright" | "overcast" | "low_light";
  wind_calm?: boolean;
  clarity?: "clear" | "stained" | "murky" | "unknown";
  light_period?: "before_sunrise" | "day" | "after_sunset";
  hours_after_sunrise?: number;
  /**
   * The surface temperature the season is decided on. Left out, the dates decide.
   * The engine has no clock and no cache: whoever calls it reads the temperature and says where it came from.
   */
  season_temp?: SeasonTemp;
  lure_types_available?: SetupLureType[];
  lines_available?: number;
  /**
   * The signed-in angler's own passes, already chosen by place and time of year: this port and
   * its neighbours, within a month either side of the trip date. Given, the personal results
   * stage runs last. Left out, it does not run and the result is the rules' alone.
   */
  personal_passes?: PersonalPass[];
  /**
   * Combined figures from anglers who said yes to improving the app, already chosen for these
   * conditions (docs/ACCOUNTS-PRIVACY.md). They break ties in the Color stage between finishes the
   * rules score the same, and do nothing else.
   */
  app_stats?: AppStat[];
  /** The fish the angler is after. Left out, Chinook. */
  target?: Target;
  /** The port's lake and basin. Given, a rule runs only on the lakes it names. Left out, no rule is held back by lake. */
  lake?: string;
  basin?: string;
  /** Where the fish are marking on the angler's sonar, in feet down. Walleye lures run at and just above it, never below. */
  marks_depth_ft?: number;
  /** The angler picked a night trip. */
  night_trip?: boolean;
}

/** One combined hit rate: a pattern on a lure type, from at least the minimum number of anglers. No angler is named. */
export interface AppStat { lure_type: SetupLureType; pattern_id: string; hits: number; passes: number; anglers: number }

/** One pass from the angler's log, as the personal results stage reads it. */
export interface PersonalPass { lure_type: SetupLureType; lure_id: string | null; finish_id: string | null; depth_ft: number | null; speed_mph: number | null; hours: number; hit: boolean }

/** What the personal results stage did. Every figure it used is here, so nothing about it has to be worked out again. */
export interface PersonalOutcome {
  /** too_few: fewer passes than the stage needs, nothing done. kept: it ran and the rules' order stands. applied: the angler's best option moved to rank 1. */
  status: "too_few" | "kept" | "applied";
  /** Passes in the set: the angler's, near here, around this time of year, in the setup's depth band. */
  passes: number;
  /** How many more the stage needs before it runs. */
  needed: number;
  best: { level: "finish" | "lure_type"; lure_type: SetupLureType; finish_id: string | null; name: string; hits: number; passes: number; hours: number; rate: number } | null;
  /** The rules' first choice, as the log has it. */
  first: { name: string; hits: number; passes: number; hours: number; rate: number } | null;
  /** The spread speed narrowed to the angler's best band, and what it was narrowed from. */
  speed: { band: Range; from: Range; hits: number; passes: number } | null;
  /** Finishes a rule excluded that the log has hits on. They stay excluded; the owner reviews the rule. */
  conflicts: { finish_id: string; name: string; rule_code: string; hits: number; passes: number }[];
  /** The Your log reason, with its counts. Null when there is nothing to say. */
  reason: string | null;
  speed_reason: string | null;
}

export interface CatalogFinish {
  id: string; name: string; base_color: string; finish_types: FinishType[];
  pattern: string | null; color_family: (typeof COLOR_FAMILIES)[number] | string; active?: boolean;
  /** For drawing the lure when it has no photo. The rules do not read these. */
  secondary_color?: string | null; marking?: string | null;
  /** The shared pattern this color belongs to. Combined figures are kept by pattern; the rules do not read it. */
  pattern_id?: string | null;
}
export interface CatalogLure {
  id: string; lure_type: CatalogLureType; name: string; is_house_brand?: boolean;
  size_in: number | null; speed_min_mph: number | null; speed_max_mph: number | null;
  /** A stand-in, not something a shop sells. A real lure of the same type that fits is always chosen ahead of it. */
  is_placeholder?: boolean;
  /** For a plug: "stickbait" or "crankbait" marks a body bait. Anything else is a salmon plug. */
  body_style?: string | null;
  active?: boolean; finishes: CatalogFinish[];
}
export interface Catalog { lures: CatalogLure[] }

export interface FiredRule { code: string; stage: string; tags: Tag[]; note?: string }
export interface SkippedRule { code: string; reason: string }

export interface RankedFinish { finish_id: string; name: string; score: number; rule_codes: string[] }

export interface Setup {
  rank: number;
  lure_type: SetupLureType;
  lure_id: string; lure_name: string;
  /** The lure's body style, when the catalog records one. A plug that is a stickbait or crankbait is a body bait, not a salmon plug. */
  body_style: string | null;
  finish_id: string; finish_name: string;
  attractor_id: string | null; attractor_name: string | null;
  attractor_finish_id: string | null; attractor_finish_name: string | null;
  leader_in: number | null;
  depth_ft: Range;
  speed_mph: Range;
  /** How the lure gets to depth, when a rule says (docs/LAKES-WALLEYE-SPEC.md, section 7). No Lake Michigan rule does. */
  delivery?: import("./delivery").Delivery | null;
  /** Set when a rule places this line, for example meat on the deepest lines. */
  position: "deepest" | null;
  /** Codes of every rule that shaped this setup. */
  rule_codes: string[];
  /** Set when every finish was filtered out and this is the closest match. */
  breaks_rule: string | null;
}

export interface EngineResult {
  status: "ok" | "needs_input";
  /** Which rules applied, the Chinook rules or the cold-water rules, what decided it, and the period's targets. */
  season: Season;
  question?: { field: "break_depth_ft" | "marks_depth_ft"; text: string };
  month: number;
  mode: Mode | null;
  alternative_mode: Mode | null;
  location_note: string | null;
  depth_ft: Range | null;
  /** What set the depth: a rule code, or "angler" when the angler gave the lure depth. A rule that reads the angler's sonar marks is still a rule code. */
  depth_source: string | null;
  water_depth_ft: Range | null;
  upwelling_likely: boolean;
  spread_speed_mph: Range | null;
  lines: number;
  setups: Setup[];
  /** Finish ranking per lure type in the spread, best first, after exclusions. */
  finish_ranking: Partial<Record<SetupLureType, RankedFinish[]>>;
  excluded_finishes: { lure_id: string; finish_id: string; name: string; rule_code: string }[];
  dropped_types: { lure_type: SetupLureType; reason: string; rule_code?: string }[];
  dropped_lures: { lure_id: string; name: string; reason: string }[];
  attractor_size_in: Range | null;
  /** What the color depth bands were multiplied by. 1 in clear water; the murky factor in stained or murky water. */
  color_band_factor: number;
  /** Each tip with its rule's evidence tags (docs/HOME-DETAILS.md, 4). */
  tips: { text: string; rule_code: string; tags: Tag[] }[];
  notes: string[];
  fired: FiredRule[];
  skipped: SkippedRule[];
  /** The personal results stage. Null when it did not run: no signed-in angler, or no setup. */
  personal: PersonalOutcome | null;
  /** Finishes on a line because app anglers' figures broke a tie the rules left, with the figures. */
  app_anglers: { lure_type: SetupLureType; finish_id: string; name: string; hits: number; passes: number; anglers: number }[];
  /** The fish this setup is for. */
  target: Target;
}
