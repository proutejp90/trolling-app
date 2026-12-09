/**
 * Walleye as the target (docs/LAKES-WALLEYE-SPEC.md, section 10; build step 8). The rules are starting values for
 * the captains to confirm. With any other target nothing changes.
 */
import { describe, expect, it } from "vitest";
import { buildSpread, evaluate, ruleSchema, thresholdMap, TYPICAL_WALLEYE_BOAT, undeliverableRules, type Catalog, type CatalogFinish, type CatalogLure, type EngineContext, type EngineResult } from "../src";
import { catalog as salmon, codes, ctx, profileWithBreakAt, rules, thresholds } from "./helpers";

const finish = (lure: string, name: string, color: string): CatalogFinish => ({ id: `${lure}/${name}`, name, base_color: color, color_family: color, finish_types: ["paint"], pattern: null, active: true });
const lure = (lure_type: CatalogLure["lure_type"], name: string, body_style: string | null, colors: [string, string][]): CatalogLure => ({
  id: name, lure_type, name, is_house_brand: false, size_in: 4, body_style, is_placeholder: false, speed_min_mph: null, speed_max_mph: null, active: true,
  finishes: colors.map(([n, c]) => finish(name, n, c)),
});
const COLORS: [string, string][] = [["Blue Chrome", "blue"], ["Firetiger", "chartreuse"], ["Chrome", "silver"], ["Black Gold", "black"], ["Pearl", "white"]];
const catalog: Catalog = { lures: [
  lure("crankbait", "Deep Diver", "deep_diver", COLORS), lure("crankbait", "Stick", "stickbait", COLORS), lure("crankbait", "Shad", "shad", COLORS),
  lure("crawler_harness", "Colorado harness", null, [["Watermelon", "green"], ["Purple Black", "purple"], ["Red", "red"]]),
  lure("spoon", "Walleye Spoon", "flutter", COLORS),
] };
const run = (c: Partial<EngineContext> & { date: string }) => evaluate(ctx({ target: "walleye", lake: "erie", basin: "erie_west", ...c }), rules, thresholds, catalog);
const types = (r: EngineResult) => [...new Set(r.setups.map((s) => s.lure_type))];
const W = (r: EngineResult) => codes(r).filter((c) => c.startsWith("W"));
const set = (name: string, value: { min: number; max: number }) => thresholds.map((t) => (t.name === name ? { ...t, value } : t));

describe("any other target: nothing changes", () => {
  it("a Lake Michigan result fires no walleye rule and says why each was skipped", () => {
    const r = evaluate(ctx({ date: "2026-07-10", clarity: "clear", sky: "bright", temp_source_level: 1, temp_profile: profileWithBreakAt(50) }), rules, thresholds, salmon);
    expect(W(r)).toEqual([]);
    expect(r.skipped.find((s) => s.code === "W01")?.reason).toBe("only when the target is walleye");
    expect(r.setups.every((s) => ["spoon", "flasher_fly", "meat_rig", "plug"].includes(s.lure_type))).toBe(true);
  });
  it("naming the lake keeps Lake Michigan's rules and holds back the rest", () => {
    const at = { date: "2026-07-10", clarity: "clear" as const, sky: "bright" as const, temp_source_level: 1 as const, temp_profile: profileWithBreakAt(50) };
    const plain = evaluate(ctx(at), rules, thresholds, salmon), named = evaluate(ctx({ ...at, lake: "michigan" }), rules, thresholds, salmon);
    expect(named.setups).toEqual(plain.setups);
    expect(named.fired).toEqual(plain.fired);
    expect(named.skipped.find((s) => s.code === "W01")?.reason).toBe("not for this lake");
  });
});

describe("walleye depth", () => {
  it("marks at 28 ft: lures run from 23 to 28 ft, at and just above the marks and never below", () => {
    const r = run({ date: "2026-05-20", marks_depth_ft: 28, clarity: "clear" });
    expect(r.status).toBe("ok");
    expect(r.depth_ft).toEqual({ min: 23, max: 28 });
    expect(r.depth_source).toBe("W03");
    expect(r.setups.every((s) => s.depth_ft.max <= 28)).toBe(true);
    expect(r.target).toBe("walleye");
    expect(r.season.targets).toEqual(["Walleye"]);
    expect(r.mode).toBeNull();
  });
  it("shallow marks never give a depth above the surface", () => {
    expect(run({ date: "2026-05-20", marks_depth_ft: 3 }).depth_ft).toEqual({ min: 0, max: 3 });
  });
  it("no marks and no season depth set: the app asks for the marks and builds nothing", () => {
    const r = run({ date: "2026-05-20" });
    expect(r.status).toBe("needs_input");
    expect(r.question?.field).toBe("marks_depth_ft");
    expect(r.setups).toEqual([]);
    expect(r.skipped.find((s) => s.code === "W04")?.reason).toBe("its depth threshold has no value");
  });
  it("once a captain sets the season's range, it is used when there are no marks, and the marks still win", () => {
    const withSpring = set("walleye_spring_depth_ft", { min: 8, max: 15 });
    const noMarks = evaluate(ctx({ target: "walleye", lake: "erie", date: "2026-05-20" }), rules, withSpring, catalog);
    expect(noMarks.depth_ft).toEqual({ min: 8, max: 15 });
    expect(noMarks.depth_source).toBe("W04");
    const marks = evaluate(ctx({ target: "walleye", lake: "erie", date: "2026-05-20", marks_depth_ft: 30 }), rules, withSpring, catalog);
    expect(marks.depth_source).toBe("W03");
    expect(marks.skipped.find((s) => s.code === "W04")?.reason).toBe("a higher-priority depth rule applied (W03)");
  });
  it("a lure depth the angler states outright still replaces the depth rules", () => {
    const r = run({ date: "2026-05-20", lure_depth_ft: 18, marks_depth_ft: 30 });
    expect(r.depth_ft).toEqual({ min: 18, max: 18 });
    expect(r.depth_source).toBe("angler");
  });
});

describe("walleye presentation and speed", () => {
  it("below 48 F: stickbaits only, at 1.0 to 1.5 mph", () => {
    const r = run({ date: "2026-04-05", marks_depth_ft: 15, season_temp: { temp_f: 44, source: "measured" } });
    expect(types(r)).toEqual(["crankbait"]);
    expect(r.setups.every((s) => s.body_style === "stickbait")).toBe(true);
    expect(r.spread_speed_mph).toEqual({ min: 1, max: 1.5 });
    expect(W(r)).toEqual(expect.arrayContaining(["W07", "W12"]));
    expect(r.notes).toContain("Cold water: stickbaits, run slow.");
  });
  it("below 48 F with no stickbait in the catalog: the crankbaits it has are run slow, and a note says so", () => {
    const noStick: Catalog = { lures: catalog.lures.filter((l) => l.body_style !== "stickbait") };
    const r = evaluate(ctx({ target: "walleye", lake: "erie", basin: "erie_west", date: "2026-12-09", clarity: "stained", marks_depth_ft: 20, season_temp: { temp_f: 41, source: "measured" } }), rules, thresholds, noStick);
    expect(types(r)).toEqual(["crankbait"]);
    expect(r.setups.length).toBeGreaterThan(0);
    expect(r.spread_speed_mph).toEqual({ min: 1, max: 1.5 });
    expect(r.notes).toContain("The catalog has no stickbait crankbaits, so its other crankbaits are shown.");
    expect(r.notes).not.toContain("No lure in the catalog fits these conditions.");
    expect(r.dropped_types.find((d) => d.lure_type === "crankbait")).toBeUndefined();
  });
  it("spring in warmer water: crankbaits lead, at 2.0 to 3.0 mph, and harnesses are dropped because one speed cannot serve both", () => {
    const r = run({ date: "2026-05-20", marks_depth_ft: 20, season_temp: { temp_f: 56, source: "measured" } });
    expect(r.setups[0]!.lure_type).toBe("crankbait");
    expect(r.spread_speed_mph).toEqual({ min: 2, max: 3 });
    expect(types(r)).not.toContain("crawler_harness");
    expect(r.dropped_types.find((d) => d.lure_type === "crawler_harness")?.reason).toMatch(/no overlap with the spread speed/);
    expect(codes(r)).not.toContain("W07");
  });
  it("with no surface temperature the cold rules are skipped as unknown, not applied", () => {
    const r = run({ date: "2026-05-20", marks_depth_ft: 20 });
    expect(r.skipped.find((s) => s.code === "W07")?.reason).toBe("surface_temp_f is not known");
    expect(r.spread_speed_mph).toEqual({ min: 2, max: 3 });
  });
  it("summer: harnesses lead, at 1.0 to 1.8 mph", () => {
    const r = run({ date: "2026-07-20", marks_depth_ft: 30, season_temp: { temp_f: 72, source: "measured" } });
    expect(r.setups[0]!.lure_type).toBe("crawler_harness");
    expect(r.spread_speed_mph).toEqual({ min: 1, max: 1.8 });
    expect(W(r)).toEqual(expect.arrayContaining(["W10", "W13"]));
  });
  it("summer with no harness on the boat: spoons and crankbaits at 2.0 to 3.0 mph", () => {
    const r = run({ date: "2026-07-20", marks_depth_ft: 30, lure_types_available: ["spoon", "crankbait"] });
    expect(types(r).sort()).toEqual(["crankbait", "spoon"]);
    expect(r.spread_speed_mph).toEqual({ min: 2, max: 3 });
  });
  it("fall: crankbaits lead again", () => {
    expect(run({ date: "2026-10-10", marks_depth_ft: 18, season_temp: { temp_f: 58, source: "measured" } }).setups[0]!.lure_type).toBe("crankbait");
  });
  it("stained water in summer puts crankbaits first", () => {
    const r = run({ date: "2026-07-20", marks_depth_ft: 30, clarity: "stained" });
    expect(r.setups[0]!.lure_type).toBe("crankbait");
    expect(codes(r)).toContain("W08");
  });
  it("never recommends a salmon lure type", () => {
    for (const date of ["2026-01-15", "2026-04-05", "2026-07-20", "2026-10-10"]) {
      expect(types(run({ date, marks_depth_ft: 20 })).every((t) => ["crankbait", "crawler_harness", "spoon"].includes(t)), date).toBe(true);
    }
  });
});

describe("walleye color and tips", () => {
  it("stained water ranks bright and dark colors first; clear water ranks natural ones and says longer leads", () => {
    const stained = run({ date: "2026-10-10", marks_depth_ft: 18, clarity: "stained" });
    expect(["chartreuse", "black"]).toContain(catalog.lures[0]!.finishes.find((f) => f.id === stained.setups[0]!.finish_id)!.color_family);
    const clear = run({ date: "2026-10-10", marks_depth_ft: 18, clarity: "clear" });
    expect(["silver", "white"]).toContain(catalog.lures[0]!.finishes.find((f) => f.id === clear.setups[0]!.finish_id)!.color_family);
    expect(clear.tips.map((t) => t.text)).toContain("Clear water: run longer leads.");
    expect(stained.tips.map((t) => t.text)).not.toContain("Clear water: run longer leads.");
  });
  it("unknown clarity fires neither clarity rule and says so", () => {
    const r = run({ date: "2026-10-10", marks_depth_ft: 18 });
    expect(codes(r)).not.toContain("W15");
    expect(codes(r)).not.toContain("W16");
    expect(r.notes).toContain("Water clarity unknown, so the colors are the pick for all conditions.");
  });
  it("the late fall night tip shows only on Erie, only on a night trip", () => {
    const tip = "Late fall nights on Erie: walleye come in near shore.";
    const tips = (c: Partial<EngineContext>) => run({ date: "2026-11-10", marks_depth_ft: 12, ...c }).tips.map((t) => t.text);
    expect(tips({ night_trip: true })).toContain(tip);
    expect(tips({})).not.toContain(tip);
    expect(tips({ night_trip: true, lake: "huron", basin: "saginaw_inner" })).not.toContain(tip);
  });
  it("always says how to stagger the boards", () => {
    expect(run({ date: "2026-07-20", marks_depth_ft: 30 }).tips.map((t) => t.text)).toContain("Stagger depth across the board lines: shallowest outside, deepest inside.");
  });
});

describe("each walleye rule at its boundaries", () => {
  const warm = { season_temp: { temp_f: 60, source: "measured" as const } }, marks = { marks_depth_ft: 20 };
  const on = (date: string, c: Partial<EngineContext> = {}) => ({ date, ...marks, ...c });
  const spring = set("walleye_spring_depth_ft", { min: 8, max: 15 }), summer = set("walleye_summer_depth_ft", { min: 20, max: 35 }), fall = set("walleye_fall_depth_ft", { min: 10, max: 25 });
  const fires = (code: string, c: Partial<EngineContext> & { date: string }, th = thresholds) => codes(evaluate(ctx({ target: "walleye", lake: "erie", basin: "erie_west", ...c }), rules, th, catalog)).includes(code);
  type Case = Partial<EngineContext> & { date: string };
  const cases: [string, Case[], Case[], typeof thresholds?][] = [
    ["W01", [on("2026-07-01"), on("2026-01-15"), on("2026-06-30")], [on("2026-05-31"), on("2026-10-01")]],
    ["W02", [on("2026-03-01"), on("2026-05-31"), on("2026-10-01"), on("2026-11-30")], [on("2026-02-28"), on("2026-06-01"), on("2026-09-30"), on("2026-12-01")]],
    ["W03", [on("2026-07-01")], [{ date: "2026-07-01" }, { date: "2026-07-01", lure_depth_ft: 20 }]],
    ["W04", [{ date: "2026-03-01" }, { date: "2026-06-30" }], [{ date: "2026-02-28" }, { date: "2026-07-01" }, on("2026-05-01")], spring],
    ["W05", [{ date: "2026-07-01" }, { date: "2026-08-31" }], [{ date: "2026-06-30" }, { date: "2026-09-01" }], summer],
    ["W06", [{ date: "2026-09-01" }, { date: "2026-02-28" }], [{ date: "2026-08-31" }, { date: "2026-03-01" }], fall],
    ["W07", [on("2026-04-05", { season_temp: { temp_f: 47.9, source: "measured" } })], [on("2026-04-05", { season_temp: { temp_f: 48, source: "measured" } }), on("2026-04-05")]],
    ["W08", [on("2026-07-01", { clarity: "stained" }), on("2026-07-01", { clarity: "murky" })], [on("2026-07-01", { clarity: "clear" }), on("2026-07-01")]],
    ["W09", [on("2026-03-01"), on("2026-06-30")], [on("2026-02-28"), on("2026-07-01")]],
    ["W10", [on("2026-07-01"), on("2026-08-31")], [on("2026-06-30"), on("2026-09-01")]],
    ["W11", [on("2026-09-01"), on("2026-02-28")], [on("2026-08-31"), on("2026-03-01")]],
    ["W12", [on("2026-04-05", { season_temp: { temp_f: 47.9, source: "modeled" } })], [on("2026-04-05", warm), on("2026-04-05")]],
    ["W13", [on("2026-07-20", warm)], [on("2026-10-10", warm), on("2026-07-20", { lure_types_available: ["spoon", "crankbait"] })]],
    ["W14", [on("2026-05-20", warm), on("2026-05-20")], [on("2026-04-05", { season_temp: { temp_f: 40, source: "measured" } }), on("2026-07-20", { lure_types_available: ["crawler_harness"] })]],
    ["W15", [on("2026-05-20", { clarity: "stained" }), on("2026-05-20", { clarity: "murky" })], [on("2026-05-20", { clarity: "clear" }), on("2026-05-20")]],
    ["W16", [on("2026-05-20", { clarity: "clear" })], [on("2026-05-20", { clarity: "stained" }), on("2026-05-20")]],
    ["W17", [on("2026-05-20", { clarity: "clear" })], [on("2026-05-20", { clarity: "murky" }), on("2026-05-20")]],
    ["W18", [on("2026-05-20"), on("2026-12-20")], []],
    ["W19", [on("2026-10-01", { night_trip: true }), on("2026-12-31", { night_trip: true })], [on("2026-09-30", { night_trip: true }), on("2026-01-01", { night_trip: true }), on("2026-11-10"), on("2026-11-10", { night_trip: true, lake: "huron" })]],
    ["W20", [], [on("2026-07-20", { basin: "erie_central" })]],
    ["W21", [], [on("2026-07-20", { lake: "st_clair" })]],
  ];
  it("covers every walleye rule", () => {
    expect(cases.map(([c]) => c)).toEqual(rules.filter((r) => r.species === "walleye").map((r) => r.code).sort());
  });
  for (const [code, yes, no, th] of cases) {
    it(`${code} fires ${yes.length} time(s) and stays quiet ${no.length} time(s)`, () => {
      yes.forEach((c, i) => expect(fires(code, c, th), `${code} should fire, case ${i}`).toBe(true));
      no.forEach((c, i) => expect(fires(code, c, th), `${code} should not fire, case ${i}`).toBe(false));
    });
  }
});

describe("the walleye rules as data", () => {
  const walleye = rules.filter((r) => r.species === "walleye");
  it("every rule is valid, is filed for Huron or Erie or St. Clair, and names no delivery method a rod cannot supply", () => {
    expect(walleye.length).toBe(21);
    for (const r of walleye) {
      expect(() => ruleSchema.parse(r), r.code).not.toThrow();
      expect(r.lakes.every((l) => ["huron", "erie", "st_clair"].includes(l)), r.code).toBe(true);
      expect(r.lakes, r.code).not.toContain("michigan");
    }
    expect(undeliverableRules(rules)).toEqual([]);
  });
  it("the Central Basin and Lake St. Clair rules are off, and St. Clair gets no recommendation", () => {
    expect(walleye.filter((r) => !r.enabled).map((r) => r.code).sort()).toEqual(["W20", "W21"]);
    const r = run({ date: "2026-07-20", marks_depth_ft: 12, lake: "st_clair", basin: undefined });
    expect(r.setups).toEqual([]);
    expect(r.notes).toContain("No location rule applies to this date, so there is nothing to build a spread on.");
  });
  it("no Lake Michigan rule runs on Erie except the color rules that rest on science", () => {
    const r = run({ date: "2026-07-20", marks_depth_ft: 30, clarity: "clear" });
    const others = r.fired.filter((f) => !f.code.startsWith("W"));
    expect(others.every((f) => f.stage === "color" && f.tags[0] === "science")).toBe(true);
  });
});

describe("the spread on a walleye boat", () => {
  it("staggers the board lines across the depth: shallowest outside, deepest inside, none below the marks", () => {
    const r = run({ date: "2026-05-20", marks_depth_ft: 28, lines_available: 6 });
    const lines = buildSpread(r.setups, TYPICAL_WALLEYE_BOAT, thresholdMap(thresholds));
    const boards = lines.filter((l) => l.rod_type === "inline_board");
    expect(boards.length).toBe(4);
    expect(boards.map((l) => l.board_position)).toEqual(["outside", "middle", "middle", "inside"]);
    expect(boards.map((l) => l.depth_ft)).toEqual([23, 25, 26, 28]);
    expect(lines.every((l) => l.depth_ft <= 28)).toBe(true);
    expect(new Set(lines.map((l) => l.setup_rank)).size).toBe(lines.length);
  });
  it("a walleye spread puts the board lines on two sides, each shallowest outside, and says how each rod gets the lure down", () => {
    const r = run({ date: "2026-05-20", marks_depth_ft: 28, lines_available: 6 });
    const lines = buildSpread(r.setups, TYPICAL_WALLEYE_BOAT, thresholdMap(thresholds), "walleye");
    const boards = lines.filter((l) => l.rod_type === "inline_board");
    expect(boards.map((l) => [l.side, l.board_position, l.depth_ft])).toEqual([["port", "outside", 23], ["starboard", "outside", 25], ["port", "inside", 26], ["starboard", "inside", 28]]);
    expect(boards.map((l) => l.delivery?.delivery_method)).toEqual(["snap_weight", "snap_weight", "flat_line", "flat_line"]);
    expect(boards.every((l) => l.delivery?.board === "inline" && l.delivery.board_position === l.board_position && l.delivery.lead_ft === null)).toBe(true);
    const divers = lines.filter((l) => l.rod_type === "diver");
    expect(divers.map((l) => [l.side ?? null, l.delivery?.delivery_method, l.delivery?.board])).toEqual([[null, "mini_diver", "none"], [null, "mini_diver", "none"]]);
    // The lines and their depths are the same lines either way.
    const plain = buildSpread(r.setups, TYPICAL_WALLEYE_BOAT, thresholdMap(thresholds));
    expect(lines.map((l) => [l.rod, l.setup_rank, l.depth_ft])).toEqual(plain.map((l) => [l.rod, l.setup_rank, l.depth_ft]));
    expect(plain.every((l) => l.delivery === undefined && l.side === undefined)).toBe(true);
  });
  it("a board rod keeps the side it was given, and carries its own weight", () => {
    const r = run({ date: "2026-05-20", marks_depth_ft: 28, lines_available: 3 });
    const rows = [
      { rod_type: "inline_board" as const, count: 2, behind_board: "snap_weight" as const, weight_oz: 2, side: "starboard" as const },
      { rod_type: "mast_board" as const, count: 1, behind_board: "jet_diver" as const, side: "either" as const },
    ];
    const lines = buildSpread(r.setups, rows, thresholdMap(thresholds), "walleye");
    expect(lines.map((l) => [l.side, l.board_position])).toEqual([["starboard", "outside"], ["starboard", "inside"], ["port", null]]);
    expect(lines[0]!.delivery).toEqual({ delivery_method: "snap_weight", lead_ft: null, weight_oz: 2, leadcore_colors: null, diver_model: null, diver_setting: null, board: "inline", board_position: "outside" });
    expect(lines[2]!.delivery).toMatchObject({ delivery_method: "mini_diver", diver_model: "Jet Diver", board: "mast", board_position: null });
  });
  it("one board line runs at the marks", () => {
    const r = run({ date: "2026-05-20", marks_depth_ft: 28, lines_available: 1 });
    const lines = buildSpread(r.setups, [{ ...TYPICAL_WALLEYE_BOAT[0]!, count: 1 }], thresholdMap(thresholds));
    expect(lines.map((l) => [l.depth_ft, l.board_position])).toEqual([[28, null]]);
  });
});
