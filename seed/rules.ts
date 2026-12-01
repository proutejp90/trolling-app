/**
 * Starter rules: R01 to R19 from the spec's Rules engine section, R20 added by the owner, and P01 to P12
 * from the Presentation stage. Rules are rows, so the owner edits them in admin
 * without a deploy; this file only seeds a fresh database.
 *
 * C01 to C09 are the cold-water rules (docs/YEAR-ROUND.md), filed under the species "cold_water". They run only in
 * the cold season, where the Chinook location, depth, presentation and tip rules stand down.
 *
 * Context fields these conditions read (computed by the engine in Phase 1):
 *   month (1-12), month_day (April 15 is 415), cold_season, shore, mode, temp_source_level (0-5), has_temp_data,
 *   upwelling_likely, lure_depth_ft (midpoint of the depth range), water_depth_ft,
 *   lure_temp_f, sky, wind_calm, clarity, light_period (before_sunrise, day,
 *   after_sunset), hours_after_sunrise, lure_type, finish_types
 */
import type { Condition, Rule } from "@recommender/engine";

type Tag = Rule["tags"][number];
const always: Condition = { all: [] };
const f = (field: string, op: "eq" | "ne" | "in" | "gt" | "gte" | "lt" | "lte" | "contains", value: string | number | boolean | (string | number)[]): Condition => ({ field, op, value });
const th = (field: string, op: "gt" | "gte" | "lt" | "lte", threshold: string): Condition => ({ field, op, threshold });

const rule = (
  code: string,
  stage: Rule["stage"],
  priority: number,
  when: Condition,
  recommend: Record<string, unknown>,
  tags: Tag[],
  source_note: string,
  opts: { enabled?: boolean; lakes?: string[]; species?: string } = {},
): Rule => ({
  code, stage, priority, when, recommend, tags, source_note,
  lakes: opts.lakes ?? ["michigan"],
  species: opts.species ?? "chinook",
  enabled: opts.enabled ?? true,
  version: 1,
});

const research = (section: string) => `Great Lakes Salmon Research: Recommender Logic, ${section}`;

const cold: typeof rule = (code, stage, priority, when, recommend, tags, source_note, opts = {}) =>
  rule(code, stage, priority, when, recommend, tags, source_note, { ...opts, species: "cold_water" });

const brown: typeof rule = (code, stage, priority, when, recommend, tags, source_note, opts = {}) =>
  rule(code, stage, priority, when, recommend, tags, source_note, { ...opts, species: "brown_trout" });
const laker: typeof rule = (code, stage, priority, when, recommend, tags, source_note, opts = {}) =>
  rule(code, stage, priority, when, recommend, tags, source_note, { ...opts, species: "lake_trout" });
/** Low light: an overcast or dim sky, or before sunrise or after sunset. */
const lowLight: Condition = { any: [f("sky", "in", ["overcast", "low_light"]), f("light_period", "in", ["before_sunrise", "after_sunset"])] };
const DNR = "Michigan DNR weekly fishing report";

export const rules: Rule[] = [
  // Location
  rule("R01", "location", 10, f("month", "in", [4, 5]),
    { mode: "offshore", depth_ft: { min: 0, max: 30 }, note: "Near shore, top 30 ft. Southern and central ports favored." },
    ["science"], research("Location")),
  rule("R02", "location", 10, f("month", "in", [6, 7]),
    { mode: "offshore", note: "Fish are suspended and moving north." },
    ["science"], research("Location")),
  rule("R03", "location", 10, f("month", "eq", 8),
    { mode: "offshore", alternative_mode: "staging", note: "Offshore, with a staging alternative." },
    ["science"], research("Location")),
  rule("R04", "location", 10, f("month", "in", [9, 10]),
    { mode: "staging", note: "River mouths and pierheads." },
    ["science"], research("Location")),

  // Depth
  rule("R05", "depth", 30, f("has_temp_data", "eq", true),
    { depth_from: "temp_band_entry_or_break", extend_below_ft: 20 },
    ["science", "lore"], research("Depth") + ". Fires whenever a profile or a break depth is known: a buoy, a report, or the angler's own reading."),
  rule("R06", "depth", 10, { all: [f("has_temp_data", "eq", false), f("month", "eq", 7)] },
    { depth_ft: { min: 25, max: 70 } },
    ["reports"], "Michigan DNR weekly reports, July"),
  rule("R07", "depth", 10, { all: [f("has_temp_data", "eq", false), f("month", "eq", 8)] },
    { depth_ft: { min: 50, max: 90 }, water_depth_ft: { min: 90, max: 300 } },
    ["reports"], "Michigan DNR weekly reports, August"),
  rule("R08", "depth", 20, { all: [f("shore", "eq", "east"), f("upwelling_likely", "eq", true)] },
    { shift_shallower_by_threshold: "upwelling_shift_ft", note: "Fish may be closer to the pier." },
    ["science"], research("Upwelling") + "; docs/research/upwelling-shift.md"),

  // Color. Lure depth is the midpoint of the depth range.
  rule("R09", "color", 10, th("lure_depth_ft", "lt", "red_max_ft"),
    { allow_all_colors: true },
    ["science"], research("Color")),
  rule("R10", "color", 20, { all: [th("lure_depth_ft", "gte", "red_max_ft"), th("lure_depth_ft", "lt", "yellow_max_ft")] },
    { exclude_colors: ["red", "orange"], unless_finish: ["fluorescent"] },
    ["science"], "Light attenuation; see research doc, Color"),
  rule("R11", "color", 20, { all: [th("lure_depth_ft", "gte", "yellow_max_ft"), th("lure_depth_ft", "lte", "blue_max_ft")] },
    { allow_colors: ["green", "blue", "silver", "chartreuse"], allow_finishes: ["chrome", "glow", "fluorescent"] },
    ["science"], research("Color") + ". Chartreuse and fluorescent finishes added by the owner, 2026-11-27, so R14's stained-water picks survive at mid depths."),
  rule("R12", "color", 40, { any: [th("lure_depth_ft", "gt", "glow_lead_ft"), f("sky", "in", ["low_light", "overcast"])] },
    { rank_first_finishes: ["glow"] },
    ["science", "reports"], research("Color") + "; Michigan DNR weekly reports"),
  rule("R13", "color", 30, { all: [f("finish_types", "contains", "uv"), { not: { all: [th("lure_depth_ft", "lt", "uv_max_ft"), f("clarity", "eq", "clear")] } }] },
    { exclude_finishes: ["uv"], uv_only: true },
    ["science"], research("Color") + ". Excludes UV-only finishes unless the lure is above uv_max_ft in clear water."),
  rule("R14", "color", 30, f("clarity", "in", ["stained", "murky"]),
    { rank_first_colors: ["chartreuse"], rank_first_patterns: ["firetiger"], rank_first_finishes: ["glow"], scale_color_bands_by_threshold: "murky_factor" },
    ["lore"], research("Color, stained water")),
  rule("R15", "color", 30, { all: [f("clarity", "eq", "clear"), f("sky", "eq", "bright")] },
    { rank_first_finishes: ["chrome"], rank_first_colors: ["silver"], with_back_colors: ["green", "blue"], prefer_size: "smaller" },
    ["lore"], research("Color, clear water")),
  rule("R16", "color", 30, f("mode", "eq", "staging"),
    { rank_first_finishes: ["fluorescent", "glow"], prefer_patterns: ["ladderback"] },
    ["lore"], research("Staging fish")),

  rule("R20", "color", 20, th("lure_depth_ft", "gt", "blue_max_ft"),
    { allow_colors: ["silver"], allow_finishes: ["chrome", "glow"] },
    ["science"], "Light attenuation past the blue limit. Added by the owner, 2026-11-27: the starter rules said nothing below it, so every color came back."),

  // Speed
  rule("R17", "speed", 10, { all: [f("lure_type", "eq", "plug"), f("mode", "eq", "staging")] },
    { speed_mph: { min: 1.8, max: 3.0 } },
    ["lore"], research("Speed")),
  rule("R18", "speed", 10, { all: [f("lure_type", "eq", "plug"), f("mode", "eq", "offshore")] },
    { speed_mph: { min: 2.4, max: 2.8 } },
    ["lore"], research("Speed")),

  // Tip
  rule("R19", "tip", 10, always,
    { tip: "If a pass draws no bites, change speed by about 0.5 mph before changing color." },
    ["lore"], research("Speed")),

  // Presentation. All Lore. Priority: P03 and P11, then P05, P04, P06, P02, P01, then the rest.
  rule("P01", "presentation", 50, th("lure_depth_ft", "lt", "spoon_first_max_ft"),
    { rank_first: ["spoon"] },
    ["lore"], "Forum posters on both lakes", { lakes: ["michigan", "ontario"] }),
  rule("P02", "presentation", 60, { all: [th("lure_depth_ft", "gte", "spoon_first_max_ft"), th("lure_depth_ft", "lte", "spoon_exclude_min_ft")] },
    { rank_first: ["flasher_fly"], keep_lines: { spoon: 1 } },
    ["lore"], "Forum posters on both lakes", { lakes: ["michigan", "ontario"] }),
  rule("P03", "presentation", 100, th("lure_depth_ft", "gt", "spoon_exclude_min_ft"),
    { rank_first: ["flasher_fly"], allow_only: ["flasher_fly", "meat_rig"], exclude: ["spoon"] },
    ["lore"], "Lake Michigan angler and fly maker"),
  rule("P04", "presentation", 80, f("light_period", "in", ["before_sunrise", "after_sunset"]),
    { rank_first: ["spoon"], require_finishes: ["glow"], add_from_month: { month: 7, lure_type: "plug", lines: 1, require_finishes: ["glow"] } },
    ["lore"], "Lake Michigan forum and blog"),
  rule("P05", "presentation", 90, { any: [f("mode", "eq", "staging"), { all: [f("month", "in", [8, 9, 10]), th("water_depth_ft", "lte", "staging_water_max_ft")] }] },
    { rank_first: ["plug"], rank_second: ["meat_rig"] },
    ["lore"], "Lake Michigan captains at Grand Haven and Manistee"),
  rule("P06", "presentation", 70, { all: [f("month", "gte", 7), f("mode", "eq", "offshore"), th("hours_after_sunrise", "gt", "meat_min_hours_after_sunrise")] },
    { add: { lure_type: "meat_rig", position: "deepest", max_lines: 2 }, rank_second: ["meat_rig"] },
    ["lore"], "Lake Michigan and Lake Ontario posters", { lakes: ["michigan", "ontario"] }),
  rule("P07", "presentation", 40, { all: [f("sky", "eq", "bright"), f("wind_calm", "eq", true), th("lure_depth_ft", "lt", "spoon_first_max_ft")] },
    { no_attractors: true, allow_only: ["spoon", "plug"] },
    ["lore"], "Lake Michigan captain"),
  rule("P08", "presentation", 40, f("clarity", "in", ["stained", "murky"]),
    { require_min_lines: { flasher_fly: 1 } },
    ["lore"], "Lake Ontario poster. Lake Ontario-only evidence, so seeded disabled as a note.", { enabled: false, lakes: ["ontario"] }),
  rule("P09", "presentation", 40, th("lure_temp_f", "gt", "warm_water_f"),
    { move_lines: { from: "spoon", to: "flasher_fly", lines: 1 } },
    ["lore"], "Forum, lake not stated. Skipped while warm_water_f has no value."),
  rule("P10", "presentation", 40, th("lure_depth_ft", "gt", "big_attractor_min_ft"),
    { attractor_size_in: { min: 10, max: 12 }, note: "Deep setups fish better with fewer lines." },
    ["lore"], "Lake Michigan captain at Manistee"),
  rule("P11", "presentation", 100, always,
    { cap_line_share: { meat_rig: 0.5 } },
    ["lore"], "Lake Michigan forum"),
  rule("P12", "tip", 5, always,
    { tip_threshold: "no_bite_swap_minutes", tip: "After 45 minutes with no bites, swap one line to a plug." },
    ["lore"], "Posters on both lakes", { lakes: ["michigan", "ontario"] }),

  // Cold water. All the owner's to confirm; the evidence is thinner than for the summer rules.
  cold("C01", "location", 10, always,
    { mode: "nearshore", depth_max_threshold: "cold_lure_depth_max_ft", note: "Fish near shore. Salmon have moved deep and trout have moved shallow." },
    ["lore"], "Captain's article, MidWest Outdoors; Game & Fish; Indiana DNR. The depth is the fallback for cold days outside C02 and C03, and is the owner's estimate."),
  cold("C02", "depth", 20, f("month", "in", [3, 4]),
    { depth_max_threshold: "cold_lure_depth_max_ft", water_depth_thresholds: { min: "cold_water_depth_min_ft", max: "cold_water_depth_max_ft" } },
    ["lore"], "Capt. Lee Haasch; MidWest Outdoors"),
  cold("C03", "depth", 20, f("month", "in", [10, 11]),
    { depth_fraction_of_water: { min: 0.4, max: 0.6 } },
    ["lore"], "Captain's article, MidWest Outdoors. About halfway down is read as 40 to 60 percent of the water fished, the owner's estimate."),
  cold("C04", "presentation", 100, always,
    { rank_first: ["plug"], plug_body_styles: ["stickbait", "crankbait"], rank_second: ["spoon"], prefer_smaller: ["spoon"], exclude: ["meat_rig"],
      note: "Body baits lead, with small spoons second. No salmon plugs and no meat rigs. A flasher and fly goes on one line at most." },
    ["lore"], "Game & Fish; MidWest Outdoors. Salmon plugs are left out by the owner's decision."),
  cold("C05", "tip", 40, always,
    { tip: "Long lines lead: flat lines and boards, and short lead core. Run downriggers only where the water is deep enough for them." },
    ["lore"], "Game & Fish; MidWest Outdoors"),
  cold("C06", "tip", 50, always,
    { tip: "Look for the warmest water in reach. A degree or two warmer holds bait and fish. Check the surface temperature, and try discharges and river mouths." },
    ["lore"], "Game & Fish; Indiana DNR"),
  cold("C07", "tip", 30, f("clarity", "eq", "clear"),
    { tip: "In clear water use lighter leaders and set lures well back from the boat." },
    ["lore"], "MidWest Outdoors"),
  cold("C08", "tip", 20, always,
    { tip: "Vary your speed until a fish hits, then hold that speed." },
    ["lore"], "Capt. Lee Haasch. The sources give no cold-water speed in numbers."),
  cold("C09", "color", 5, f("month", "eq", 3),
    { rank_first_colors: ["gold", "green", "orange"], rank_first_colors_for: { spoon: ["blue", "silver"] }, weight: 0.05 },
    ["reports"], "One Michigan DNR weekly report, March 2024. A weak tie-breaker: it sits under every other color rule."),

  // Brown trout (docs/TROUT-RULES.md). The owner approved the draft as written on 2026-12-01. B01 to B09 are the draft's
  // rules; B10 to B18 carry the parts of them the engine needs as rules of their own (one stage each).
  brown("B10", "location", 10, always,
    { mode: "nearshore", depth_max_threshold: "brown_lure_depth_max_ft", note: "Browns are a near-shore fish in cold water: shallow and slow." },
    ["lore"], "Base rule for the brown trout set. The depth is the owner's estimate (no source gives a number)."),
  brown("B07", "location", 20, { all: [f("month", "in", [5, 6, 7, 8]), f("cold_season", "eq", false)] },
    { mode: "offshore", note: "As the shore warms past 50 to 65 \u00b0F, browns move deeper and offshore." },
    ["science", "lore"], "Michigan DNR brown trout species page (prefers 50 to 65 \u00b0F); Indiana DNR"),
  brown("B01", "depth", 20, f("month", "in", [3, 4]),
    { depth_max_threshold: "brown_lure_depth_max_ft", water_depth_thresholds: { min: "brown_spring_water_min_ft", max: "brown_spring_water_max_ft" } },
    ["reports", "lore"], `${DNR}, Grand Haven, April 2026; Capt. Jim Hirt, MidWest Outdoors`),
  brown("B12", "depth", 20, f("month", "in", [5, 6, 7, 8]),
    { depth_from: "band", band_threshold: "brown_temp_band_f", extend_below_ft: 15 },
    ["science", "lore"], "Michigan DNR brown trout species page: the 50 to 65 \u00b0F layer. No source gives a summer depth."),
  brown("B08", "depth", 20, f("month", "in", [9, 10]),
    { depth_max_threshold: "brown_lure_depth_max_ft" },
    ["science", "reports"], `Michigan DNR brown trout species page (stage near stream outlets late summer); ${DNR}, Oct. 21, 2026`),
  brown("B11", "presentation", 100, always,
    { rank_first: ["plug"], plug_body_styles: ["stickbait", "crankbait"], rank_second: ["spoon"], prefer_smaller: ["spoon"], allow_only: ["plug", "spoon"],
      note: "Brown trout: body baits lead, small spoons second. No meat rigs and no flasher and fly." },
    ["reports", "lore"], `${DNR}; MidWest Outdoors; Great Lakes Angler`),
  brown("B02", "color", 20, f("month", "in", [3, 4]),
    { rank_first_colors: ["orange", "gold", "pink"] },
    ["reports"], `${DNR}, March 2024, April 2025 and April 2026 (orange, gold and pink body baits)`),
  brown("B03", "color", 30, f("clarity", "in", ["stained", "murky"]),
    { rank_first_colors: ["orange", "yellow", "chartreuse"] },
    ["reports", "lore"], `${DNR}, 2025 (brighter oranges and yellows in stained water); MidWest Outdoors`),
  brown("B04", "color", 30, { all: [f("clarity", "eq", "clear"), f("sky", "eq", "bright")] },
    { rank_first_colors: ["gold", "brown", "green", "blue"] },
    ["reports", "lore"], `${DNR}, 2025 (greens and blues in cleaner water); FishUSA (natural colors in clear water)`),
  brown("B05", "color", 25, lowLight,
    { rank_first_colors: ["black", "gold"] },
    ["lore"], "MidWest Outdoors, one column (firetiger and black and gold in low light)"),
  brown("B14", "speed", 10, always,
    { speed_threshold: "brown_spring_speed_mph" },
    ["lore"], "Capt. Jim Hirt, MidWest Outdoors (below 1.5 mph in cold water)"),
  brown("B15", "speed", 20, { all: [f("clarity", "eq", "clear"), f("sky", "eq", "bright")] },
    { speed_threshold: "brown_clear_speed_mph" },
    ["lore"], "From B04: a little faster in clear water. Lake Ontario guides; FishUSA"),
  brown("B16", "speed", 30, f("month", "in", [5, 6, 7, 8]),
    { speed_mph: { min: 1.8, max: 2.2 } },
    ["lore"], "From B07: about 2.0 mph once browns move deeper. Indiana DNR; angler sources"),
  brown("B17", "speed", 30, f("month", "in", [9, 10]),
    { speed_mph: { min: 1.5, max: 2.0 } },
    ["reports", "lore"], "From B08: river mouths in late summer and fall"),
  brown("B06", "tip", 30, f("month", "in", [10, 11, 12, 1, 2, 3, 4, 5, 6]),
    { tip: "Near a warm-water discharge, troll stickbaits or spoons shallow along the edge of the plume, 1.0 to 2.0 mph." },
    ["science", "reports"], "Wisconsin DNR brown trout sheet (power-plant plumes October to June); Indiana DNR"),
  brown("B09", "tip", 20, f("month", "in", [11, 12, 1, 2, 3, 4]),
    { tip: "From a pier or harbor wall, cast spoons or body baits, or fish spawn, at the pier heads." },
    ["reports"], `${DNR}, March 2026 and April 2024`),
  brown("B18", "tip", 10, always,
    { tip: "Run body baits on planer boards 50 to 150 ft back. In clear water, use the longer leads." },
    ["lore"], "From B01 and B04: Capt. Jim Hirt; lake-link anglers"),

  // Lake trout (docs/TROUT-RULES.md). L01 to L08 are the draft's rules; L10 and L11 carry the base location and speed.
  laker("L10", "location", 10, always,
    { mode: "offshore", depth_off_bottom_thresholds: "lake_trout_bottom_offset_ft",
      water_depth_thresholds: { min: "lake_trout_spring_water_min_ft", max: "lake_trout_spring_water_max_ft" },
      note: "Lake trout hold near bottom: low and slow, near but not on it." },
    ["reports", "lore"], "Base rule for the lake trout set. Game & Fish; Lakeland Boating. Height off bottom is the owner's estimate (no source gives a number)."),
  laker("L01", "depth", 20, f("month", "in", [4, 5]),
    { depth_off_bottom_thresholds: "lake_trout_bottom_offset_ft", water_depth_thresholds: { min: "lake_trout_spring_water_min_ft", max: "lake_trout_spring_water_max_ft" } },
    ["reports"], `${DNR}, May 6, 2026 (Ludington to Pentwater, 40 to 60 ft); South Haven, April 2025`),
  laker("L03", "depth", 20, f("month", "in", [6, 7, 8, 9]),
    { depth_off_bottom_thresholds: "lake_trout_bottom_offset_ft", water_depth_thresholds: { min: "lake_trout_summer_water_min_ft", max: "lake_trout_summer_water_max_ft" } },
    ["reports", "lore"], `${DNR}, St. Joseph, June 2025 (100 to 150 ft); Game & Fish`),
  laker("L02", "presentation", 100, always,
    { rank_first: ["flasher_fly"], rank_second: ["spoon"], allow_only: ["flasher_fly", "spoon"], attractor_body_style: "dodger",
      note: "Lake trout: a dodger ahead of a fly or Spin-N-Glo leads, spoons second, near bottom." },
    ["reports", "lore"], `${DNR}, June 24, 2026 (cowbells or flashers with Spin-N-Glos); Game & Fish; Lakeland Boating`),
  laker("L05", "color", 25, { any: [lowLight, th("lure_depth_ft", "gt", "lake_trout_deep_ft")] },
    { rank_first_finishes: ["glow", "uv"] },
    ["reports"], `${DNR}, July 2026 (Lake Huron ports)`),
  laker("L06", "color", 20, f("sky", "eq", "bright"),
    { rank_first_colors: ["green", "blue", "chartreuse", "white"] },
    ["reports"], `${DNR}, July 2026 (mostly Lake Huron ports)`),
  laker("L11", "speed", 10, always,
    { speed_threshold: "lake_trout_speed_mph" },
    ["reports", "lore"], "Lakeland Boating; MidWest Outdoors. The 1.7 to 2.0 mph figure comes from Lake Ontario and Superior pieces."),
  laker("L04", "tip", 40, always,
    { tip: "Lake trout like 40 to 55 \u00b0F water. Fish where the water near bottom is that cool." },
    ["science"], "Michigan DNR lake trout species page; USGS thermal habitat study"),
  laker("L07", "tip", 30, f("cold_season", "eq", true),
    { tip: "In cold surface water, if lakers mark high in the water, run lures high and fast, 3 to 4 mph, with S-turns." },
    ["lore"], "MidWest Outdoors, one article"),
  laker("L08", "tip", 35, f("month", "in", [10, 11]),
    { tip: "In October and November lake trout gather on rocky shoals and reefs to spawn. Check this season's regulations before targeting them." },
    ["science"], "Michigan DNR lake trout species page; USGS Mid-Lake Reef Complex"),
];
