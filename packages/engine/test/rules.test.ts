/** Each rule firing and not firing at its boundaries, plus properties that must hold for any context. */
import { describe, expect, it } from "vitest";
import { evaluate, type EngineContext, type Threshold } from "../src";
import { catalog, codes, ctx, profileWithBreakAt, rules, thresholds, windFrom } from "./helpers";

type C = Partial<EngineContext> & { date: string };
const fires = (code: string, c: C, th: Threshold[] = thresholds) => codes(evaluate(ctx(c), rules, th, catalog)).includes(code);
const day = { clarity: "clear" as const, sky: "bright" as const };
const at = (ft: number, extra: Partial<EngineContext> = {}): C => ({ date: "2026-07-15", ...day, lure_depth_ft: ft, ...extra });

const br = (date: string, extra: Partial<EngineContext> = {}): C => ({ date, ...day, target: "brown_trout", ...extra });
const lt = (date: string, extra: Partial<EngineContext> = {}): C => ({ date, ...day, target: "lake_trout", ...extra });

// A summer brown trout result asks for water temperature before it says anything else.
const warmProfile: Partial<EngineContext> = { temp_source_level: 1, temp_profile: profileWithBreakAt(50) };
const warm = { temp_f: 60, source: "measured" as const }, chilly = { temp_f: 44, source: "measured" as const };

const cases: [string, C[], C[]][] = [
  // Before April 16 the dates say cold water, so R01 needs the water to be warm to speak for early April.
  ["R01", [{ date: "2026-04-16" }, { date: "2026-05-31" }, { date: "2026-04-01", season_temp: warm }], [{ date: "2026-06-01" }, { date: "2026-03-31" }, { date: "2026-04-15" }, { date: "2026-05-10", season_temp: chilly }]],
  ["R02", [{ date: "2026-06-01" }, { date: "2026-07-31" }], [{ date: "2026-05-31" }, { date: "2026-08-01" }]],
  ["R03", [{ date: "2026-08-01" }, { date: "2026-08-31" }], [{ date: "2026-07-31" }, { date: "2026-09-01" }]],
  ["R04", [{ date: "2026-09-01" }, { date: "2026-10-31" }], [{ date: "2026-08-31" }, { date: "2026-11-01" }]],
  ["R05", [{ date: "2026-07-15", temp_source_level: 4, break_depth_ft: 40 }, { date: "2026-06-15", temp_source_level: 0, break_depth_ft: 62 }], [{ date: "2026-07-15" }, { date: "2026-07-15", temp_source_level: 5, break_depth_ft: 40 }]],
  ["R06", [{ date: "2026-07-01" }, { date: "2026-07-31" }], [{ date: "2026-08-01" }, { date: "2026-06-30" }, { date: "2026-07-15", temp_source_level: 4, break_depth_ft: 40 }]],
  ["R07", [{ date: "2026-08-01" }, { date: "2026-08-31" }], [{ date: "2026-07-31" }, { date: "2026-08-15", temp_source_level: 4, break_depth_ft: 40 }]],
  ["R08", [{ date: "2026-08-15", wind_history: windFrom(0, 24) }, { date: "2026-08-15", wind_history: windFrom(90, 30) }], [{ date: "2026-08-15", wind_history: windFrom(0, 23) }, { date: "2026-08-15", wind_history: windFrom(180, 48) }, { date: "2026-08-15", shore: "west", wind_history: windFrom(0, 48) }]],
  ["R09", [at(0), at(19.9)], [at(20)]],
  ["R10", [at(20), at(44.9)], [at(19.9), at(45)]],
  ["R11", [at(45), at(110)], [at(44.9), at(110.1)]],
  ["R12", [at(65.1), at(30, { sky: "overcast" }), at(30, { sky: "low_light" })], [at(65), at(30)]],
  ["R13", [at(60), at(30, { clarity: "stained" })], [at(59.9), at(10)]],
  ["R14", [at(30, { clarity: "stained" }), at(30, { clarity: "murky" })], [at(30), at(30, { clarity: "unknown" })]],
  ["R15", [at(30)], [at(30, { sky: "overcast" }), at(30, { clarity: "stained" })]],
  ["R16", [at(30, { mode: "staging" }), { date: "2026-09-15", lure_depth_ft: 30 }], [at(30, { mode: "offshore" })]],
  ["R17", [at(30, { mode: "staging" })], [at(30, { mode: "offshore", lure_types_available: ["plug"] })]],
  ["R18", [at(30, { mode: "offshore", lure_types_available: ["plug"] })], [at(30, { mode: "staging" })]],
  ["R19", [at(30), { date: "2026-04-20" }], [{ date: "2026-01-10" }]],
  ["R20", [at(110.1), at(55.1, { clarity: "murky" })], [at(110), at(55, { clarity: "murky" })]],
  ["P01", [at(54.9)], [at(55)]],
  ["P02", [at(55), at(100)], [at(54.9), at(100.1)]],
  ["P03", [at(100.1)], [at(100)]],
  ["P04", [at(30, { light_period: "before_sunrise" }), at(30, { light_period: "after_sunset" })], [at(30, { light_period: "day" }), at(30)]],
  ["P05", [at(30, { mode: "staging" }), { date: "2026-08-15", lure_depth_ft: 30, water_depth_ft: 70 }, { date: "2026-10-15", lure_depth_ft: 30, mode: "offshore", water_depth_ft: 40 }], [{ date: "2026-08-15", lure_depth_ft: 30, water_depth_ft: 70.1 }, at(30, { mode: "offshore", water_depth_ft: 50 })]],
  ["P06", [at(60, { hours_after_sunrise: 2.1 }), { date: "2026-08-15", lure_depth_ft: 60, hours_after_sunrise: 5 }], [at(60, { hours_after_sunrise: 2 }), { date: "2026-06-30", lure_depth_ft: 60, hours_after_sunrise: 5 }, at(60, { mode: "staging", hours_after_sunrise: 5 }), at(60)]],
  ["P07", [at(54.9, { wind_calm: true })], [at(55, { wind_calm: true }), at(30, { wind_calm: false }), at(30), at(30, { wind_calm: true, sky: "overcast" })]],
  ["P08", [], [at(30, { clarity: "stained" }), at(30, { clarity: "murky" })]], // seeded disabled
  ["P09", [], [at(30, { lure_temp_f: 75 })]], // warm_water_f has no value
  ["P10", [at(80.1)], [at(80)]],
  ["P11", [at(30)], [{ date: "2026-02-10" }]],
  ["P12", [at(30)], [{ date: "2026-02-10" }]],
  // Cold water: each fires in the cold season only, whether the dates or the water temperature decided it.
  ["C01", [{ date: "2026-11-01" }, { date: "2026-04-15" }, { date: "2026-05-10", season_temp: chilly }, { date: "2026-10-01", season_temp: chilly }], [{ date: "2026-10-31" }, { date: "2026-04-16" }, { date: "2026-12-10", season_temp: warm }, { date: "2026-07-15", season_temp: chilly }]],
  ["C02", [{ date: "2026-03-01" }, { date: "2026-04-15" }], [{ date: "2026-02-28" }, { date: "2026-04-16" }, { date: "2026-05-10", season_temp: chilly }, { date: "2026-03-10", lure_depth_ft: 10 }]],
  ["C03", [{ date: "2026-11-01", water_depth_ft: 40 }, { date: "2026-10-20", season_temp: chilly, water_depth_ft: 30 }], [{ date: "2026-11-10" }, { date: "2026-12-01", water_depth_ft: 40 }, { date: "2026-10-20", water_depth_ft: 40 }]],
  ["C04", [{ date: "2026-01-10" }], [{ date: "2026-07-10" }]],
  ["C05", [{ date: "2026-01-10" }], [{ date: "2026-07-10" }]],
  ["C06", [{ date: "2026-01-10" }], [{ date: "2026-07-10" }]],
  ["C07", [{ date: "2026-01-10", clarity: "clear" }], [{ date: "2026-01-10" }, { date: "2026-01-10", clarity: "murky" }, at(30)]],
  ["C08", [{ date: "2026-01-10" }], [{ date: "2026-07-10" }]],
  ["C09", [{ date: "2026-03-01" }, { date: "2026-03-31" }], [{ date: "2026-02-28" }, { date: "2026-04-01" }, { date: "2026-03-10", season_temp: warm, temp_source_level: 4, break_depth_ft: 40 }]],
  // Brown and lake trout: each fires only with that target, and on its own months and conditions.
  ["B10", [br("2026-04-10"), br("2026-01-10")], [{ date: "2026-04-10" }, lt("2026-04-10")]],
  ["B07", [br("2026-05-01"), br("2026-08-31")], [br("2026-04-30"), br("2026-09-01"), { date: "2026-07-10" }]],
  ["B01", [br("2026-03-01"), br("2026-04-30")], [br("2026-02-28"), br("2026-05-01"), { date: "2026-04-10" }]],
  ["B12", [br("2026-05-01", warmProfile), br("2026-08-31", warmProfile)], [br("2026-09-01"), { date: "2026-07-10", temp_source_level: 1, temp_profile: profileWithBreakAt(50) }]],
  ["B08", [br("2026-09-01"), br("2026-10-31")], [br("2026-08-31"), br("2026-11-01")]],
  ["B11", [br("2026-04-10")], [{ date: "2026-04-10" }]],
  ["B02", [br("2026-03-01"), br("2026-04-30")], [br("2026-05-01"), br("2026-02-28")]],
  ["B03", [br("2026-04-10", { clarity: "stained" }), br("2026-04-10", { clarity: "murky" })], [br("2026-04-10", { clarity: "clear" })]],
  ["B04", [br("2026-04-10", { clarity: "clear", sky: "bright" })], [br("2026-04-10", { clarity: "clear", sky: "overcast" }), br("2026-04-10", { clarity: "stained", sky: "bright" })]],
  ["B05", [br("2026-04-10", { sky: "overcast" }), br("2026-04-10", { sky: "low_light" })], [br("2026-04-10", { sky: "bright" })]],
  ["B14", [br("2026-04-10", { clarity: "stained" })], [br("2026-04-10", { clarity: "clear", sky: "bright" }), { date: "2026-04-10", clarity: "stained" }]],
  ["B15", [br("2026-04-10", { clarity: "clear", sky: "bright" })], [br("2026-04-10", { clarity: "stained" })]],
  ["B16", [br("2026-05-01", warmProfile), br("2026-08-31", warmProfile)], [br("2026-04-30"), br("2026-09-01")]],
  ["B17", [br("2026-09-01"), br("2026-10-31")], [br("2026-08-31"), br("2026-11-01")]],
  ["B06", [br("2026-10-01"), br("2026-06-30", warmProfile)], [br("2026-07-01"), br("2026-09-30")]],
  ["B09", [br("2026-11-01"), br("2026-04-30")], [br("2026-05-01"), br("2026-10-31")]],
  ["B18", [br("2026-07-10", warmProfile), br("2026-01-10")], [{ date: "2026-07-10" }]],
  ["L10", [lt("2026-05-12"), lt("2026-01-10")], [{ date: "2026-05-12" }, br("2026-05-12")]],
  ["L01", [lt("2026-04-01"), lt("2026-05-31")], [lt("2026-03-31"), lt("2026-06-01"), { date: "2026-05-12" }]],
  ["L03", [lt("2026-06-01"), lt("2026-09-30")], [lt("2026-05-31"), lt("2026-10-01")]],
  ["L02", [lt("2026-05-12")], [{ date: "2026-05-12" }]],
  ["L05", [lt("2026-05-12", { sky: "overcast" }), lt("2026-07-20", { sky: "bright" })], [lt("2026-05-12", { sky: "bright" })]],
  ["L06", [lt("2026-05-12", { sky: "bright" })], [lt("2026-05-12", { sky: "overcast" }), br("2026-05-12", { sky: "bright" })]],
  ["L11", [lt("2026-05-12")], [{ date: "2026-05-12" }]],
  ["L04", [lt("2026-05-12"), lt("2026-01-10")], [{ date: "2026-05-12" }]],
  ["L07", [lt("2026-01-10"), lt("2026-04-15")], [lt("2026-07-10"), lt("2026-04-16")]],
  ["L08", [lt("2026-10-01"), lt("2026-11-30")], [lt("2026-09-30"), lt("2026-12-01")]],
];

describe("each rule at its boundaries", () => {
  it("covers every seeded rule", () => {
    // The walleye rules run on their own catalog and target; their boundaries are in walleye-rules.test.ts.
    expect(cases.map(([c]) => c).sort()).toEqual(rules.filter((r) => r.species !== "walleye").map((r) => r.code).sort());
  });
  for (const [code, yes, no] of cases) {
    it(`${code} fires ${yes.length} time(s) and stays quiet ${no.length} time(s)`, () => {
      yes.forEach((c, i) => expect(fires(code, c), `${code} should fire, case ${i}`).toBe(true));
      no.forEach((c, i) => expect(fires(code, c), `${code} should not fire, case ${i}`).toBe(false));
    });
  }

  it("P09 fires once warm_water_f has a value, above it only", () => {
    const th = thresholds.map((t) => (t.name === "warm_water_f" ? { ...t, value: 60 } : t));
    expect(fires("P09", at(30, { lure_temp_f: 60.1 }), th)).toBe(true);
    expect(fires("P09", at(30, { lure_temp_f: 60 }), th)).toBe(false);
  });

  it("records why a rule was skipped", () => {
    const r = evaluate(ctx(at(30, { clarity: "stained", lure_temp_f: 75 })), rules, thresholds, catalog);
    expect(r.skipped).toContainEqual({ code: "P08", reason: "disabled" });
    expect(r.skipped).toContainEqual({ code: "P09", reason: "threshold warm_water_f has no value" });
  });

  it("a disabled rule changes the result", () => {
    const withR15 = evaluate(ctx(at(60, { lure_types_available: ["plug"] })), rules, thresholds, catalog);
    const without = evaluate(ctx(at(60, { lure_types_available: ["plug"] })), rules.map((r) => (r.code === "R15" ? { ...r, enabled: false } : r)), thresholds, catalog);
    expect(withR15.setups[0]!.finish_name).toMatch(/^Chrome/);
    expect(without.setups[0]!.finish_name).not.toMatch(/^Chrome/);
  });
});

describe("stained and murky water (R14 with murky_factor)", () => {
  const names = (c: C) => evaluate(ctx({ ...c, lure_types_available: ["plug"] }), rules, thresholds, catalog);
  it("halves the color bands: plain red goes at 10 ft, not 20", () => {
    for (const clarity of ["stained", "murky"] as const) {
      expect(fires("R09", at(9.9, { clarity }))).toBe(true);
      expect(fires("R09", at(10, { clarity }))).toBe(false);
      expect(fires("R10", at(10, { clarity }))).toBe(true);
      expect(names(at(15, { clarity })).excluded_finishes.map((e) => e.name)).toEqual(expect.arrayContaining(["Plain red", "Plain orange"]));
    }
    expect(names(at(15)).excluded_finishes.map((e) => e.name)).not.toContain("Plain red");
  });
  it("keeps chartreuse and firetiger at mid depths, and allows only silver, chrome and glow past the blue limit", () => {
    const mid = names(at(30, { clarity: "murky" }));
    expect(mid.finish_ranking.plug!.map((f) => f.name)).toEqual(expect.arrayContaining(["Chartreuse", "Firetiger", "Fluorescent red"]));
    expect(mid.excluded_finishes.map((e) => e.name)).toEqual(expect.arrayContaining(["Plain red", "Plain orange"]));
    const deep = names(at(60, { clarity: "murky" }));
    expect(deep.finish_ranking.plug!.map((f) => f.name).sort()).toEqual(["Blue glow", "Chrome, blue back", "Chrome, green back", "Glow ladderback", "Green glow", "Plain silver", "White glow"]);
    expect(deep.excluded_finishes.find((e) => e.name === "Plain red")?.rule_code).toBe("R20");
    // The same holds in clear water below 110 ft, where only flasher and fly and meat run.
    const clearDeep = evaluate(ctx(at(120)), rules, thresholds, catalog);
    expect(clearDeep.excluded_finishes.map((e) => e.name)).toEqual(expect.arrayContaining(["Green", "Blue", "Chartreuse"]));
    expect(clearDeep.setups.every((s) => /glow/i.test(s.finish_name))).toBe(true);
  });
  it("moves the mid-depth band up to 22.5 to 55 ft", () => {
    expect(fires("R11", at(22.4, { clarity: "murky" }))).toBe(false);
    expect(fires("R11", at(22.5, { clarity: "murky" }))).toBe(true);
    expect(fires("R11", at(55, { clarity: "murky" }))).toBe(true);
    expect(fires("R11", at(55.1, { clarity: "murky" }))).toBe(false);
  });
  it("leaves clear and unknown water on the full bands, and reports the factor used", () => {
    expect(names(at(15)).color_band_factor).toBe(1);
    expect(names(at(15, { clarity: "unknown" })).color_band_factor).toBe(1);
    expect(names(at(15, { clarity: "murky" })).color_band_factor).toBe(0.5);
  });
  it("follows the owner's value when the factor is tuned", () => {
    const th = thresholds.map((t) => (t.name === "murky_factor" ? { ...t, value: 0.8 } : t));
    expect(fires("R09", at(15.9, { clarity: "murky" }), th)).toBe(true); // red now carries to 16 ft
    expect(fires("R09", at(16, { clarity: "murky" }), th)).toBe(false);
  });
});

describe("presentation details", () => {
  it("P02 keeps exactly one spoon line beside flasher and fly", () => {
    const r = evaluate(ctx(at(60)), rules, thresholds, catalog);
    expect(r.setups.map((s) => s.lure_type)).toEqual(["flasher_fly", "flasher_fly", "flasher_fly", "spoon"]);
    expect(r.spread_speed_mph).toEqual({ min: 2.4, max: 2.5 });
  });

  it("P04 runs glow spoons and, from July, one glow plug", () => {
    const july = evaluate(ctx(at(30, { light_period: "before_sunrise", sky: "low_light" })), rules, thresholds, catalog);
    expect(july.setups.map((s) => s.lure_type)).toEqual(["spoon", "spoon", "spoon", "plug"]);
    expect(july.setups.every((s) => /glow/i.test(s.finish_name))).toBe(true);
    const june = evaluate(ctx({ date: "2026-06-15", ...day, lure_depth_ft: 30, light_period: "before_sunrise" }), rules, thresholds, catalog);
    expect(june.setups.map((s) => s.lure_type)).toEqual(["spoon", "spoon", "spoon", "spoon"]);
  });

  it("seeds leaders at 23 inches behind an 8 inch flasher and 28 behind an 11 inch", () => {
    const shallow = evaluate(ctx(at(60)), rules, thresholds, catalog).setups.find((s) => s.lure_type === "flasher_fly")!;
    const deep = evaluate(ctx(at(90)), rules, thresholds, catalog).setups.find((s) => s.lure_type === "flasher_fly")!;
    expect([shallow.attractor_name, shallow.leader_in]).toEqual(["8 inch flasher", 23]);
    expect([deep.attractor_name, deep.leader_in]).toEqual(["11 inch flasher", 28]);
  });

  it("a third lure type appears only with 6 or more lines", () => {
    const c = { date: "2026-09-15", ...day, temp_source_level: 4 as const, break_depth_ft: 50, mode: "staging" as const };
    const four = evaluate(ctx(c), rules, thresholds, catalog);
    const six = evaluate(ctx({ ...c, lines_available: 6 }), rules, thresholds, catalog);
    expect(new Set(four.setups.map((s) => s.lure_type)).size).toBe(2);
    expect(six.setups.map((s) => s.lure_type)).toEqual(["plug", "plug", "plug", "meat_rig", "meat_rig", "flasher_fly"]);
  });

  it("says which rule the closest match breaks when no finish passes", () => {
    const redOnly = { lures: catalog.lures.filter((l) => l.lure_type === "plug").slice(0, 1).map((l) => ({ ...l, finishes: l.finishes.filter((f) => f.name === "Plain red") })) };
    const r = evaluate(ctx(at(30, { lure_types_available: ["plug"] })), rules, thresholds, redOnly);
    expect(r.setups[0]).toMatchObject({ finish_name: "Plain red", breaks_rule: "R10" });
    expect(r.notes.join(" ")).toMatch(/closest match and breaks rule R10/);
  });
});

describe("properties over random contexts", () => {
  // Small seeded generator so failures reproduce.
  let seed = 20261127;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)]!;
  const finishes = new Map(catalog.lures.flatMap((l) => l.finishes).map((f) => [f.id, f]));
  const typeBand = { spoon: [2.4, 3.0], flasher_fly: [2.0, 2.5], meat_rig: [1.8, 2.2] } as const;

  /** The color exclusions written out again, independent of the engine's rule interpreter. */
  const excluded = (id: string, depth: number, clarity: string | undefined) => {
    const f = finishes.get(id)!;
    const has = (x: string) => f.finish_types.includes(x as never);
    const k = clarity === "stained" || clarity === "murky" ? 0.5 : 1; // murky_factor halves the color bands
    if (depth >= 20 * k && depth < 45 * k && ["red", "orange"].includes(f.color_family) && !has("fluorescent")) return "R10";
    if (depth >= 45 * k && depth <= 110 * k && !["green", "blue", "silver", "chartreuse"].includes(f.color_family) && !has("chrome") && !has("glow") && !has("fluorescent")) return "R11";
    if (depth > 110 * k && f.color_family !== "silver" && !has("chrome") && !has("glow")) return "R20";
    if (f.finish_types.every((x) => x === "uv") && !(depth < 60 && clarity === "clear")) return "R13";
    return null;
  };

  it("never puts an excluded finish, an excluded type or an impossible speed in a spread", () => {
    let checked = 0;
    for (let i = 0; i < 600; i++) {
      const month = 4 + Math.floor(rnd() * 7);
      const c = ctx({
        date: `2026-${String(month).padStart(2, "0")}-${String(1 + Math.floor(rnd() * 28)).padStart(2, "0")}`,
        clarity: pick(["clear", "stained", "murky", "unknown", undefined] as const),
        sky: pick(["bright", "overcast", "low_light", undefined] as const),
        mode: pick(["offshore", "staging", undefined] as const),
        light_period: pick(["before_sunrise", "day", "after_sunset", undefined] as const),
        hours_after_sunrise: pick([0, 1, 3, 8, undefined] as const),
        wind_calm: pick([true, false, undefined] as const),
        lure_depth_ft: rnd() < 0.6 ? Math.round(rnd() * 140) : undefined,
        break_depth_ft: rnd() < 0.4 ? Math.round(20 + rnd() * 80) : undefined,
        temp_source_level: pick([0, 1, 3, 4, 5] as const),
        water_depth_ft: pick([40, 70, 150, undefined] as const),
        lines_available: pick([2, 3, 4, 6, 8, undefined] as const),
        wind_history: rnd() < 0.3 ? windFrom(pick([0, 45, 90, 180, 270]), 30) : undefined,
        // These properties describe the Chinook rules, so the water is warm on every date drawn.
        season_temp: warm,
      });
      const r = evaluate(c, rules, thresholds, catalog);
      if (r.status !== "ok") { expect(r.setups).toEqual([]); continue; }
      checked++;
      const mid = (r.depth_ft!.min + r.depth_ft!.max) / 2;
      const label = JSON.stringify(c);
      expect(r.setups.length, label).toBeLessThanOrEqual(r.lines);
      expect(r.setups.filter((s) => s.lure_type === "meat_rig").length, label).toBeLessThanOrEqual(Math.floor(r.lines / 2));
      if (mid > 100) expect(r.setups.some((s) => s.lure_type === "spoon"), label).toBe(false);
      for (const s of r.setups) {
        expect(excluded(s.finish_id, mid, c.clarity), `${s.finish_name} at ${mid} ft ${label}`).toBeNull();
        if (s.attractor_finish_id) expect(excluded(s.attractor_finish_id, mid, c.clarity), label).toBeNull();
        expect(s.breaks_rule).toBeNull();
        expect(s.depth_ft).toEqual(r.depth_ft);
        expect(s.speed_mph.min, label).toBeGreaterThanOrEqual(r.spread_speed_mph!.min);
        expect(s.speed_mph.max, label).toBeLessThanOrEqual(r.spread_speed_mph!.max);
        expect(s.speed_mph.min, label).toBeLessThanOrEqual(s.speed_mph.max);
        if (s.lure_type === "spoon" || s.lure_type === "flasher_fly" || s.lure_type === "meat_rig") {
          expect(r.spread_speed_mph!.min, label).toBeGreaterThanOrEqual(typeBand[s.lure_type][0]);
          expect(r.spread_speed_mph!.max, label).toBeLessThanOrEqual(typeBand[s.lure_type][1]);
        }
        expect((s.attractor_id !== null), label).toBe(s.lure_type === "flasher_fly" || s.lure_type === "meat_rig");
        for (const code of s.rule_codes) expect(codes(r), `${code} ${label}`).toContain(code);
      }
    }
    expect(checked).toBeGreaterThan(300);
  });
});
