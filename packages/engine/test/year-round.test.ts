/**
 * Year-round recommendations (docs/YEAR-ROUND.md): the season decision and the cold-water rules C01 to C09.
 */
import { describe, expect, it } from "vitest";
import { coldSeason, evaluate, isBodyBait, thresholdMap, type EngineResult } from "../src";
import { catalog, codes, ctx, rules, thresholds } from "./helpers";

const t = thresholdMap(thresholds);
const run = (c: Parameters<typeof ctx>[0]) => evaluate(ctx(c), rules, thresholds, catalog);
const lureOf = (id: string) => catalog.lures.find((l) => l.id === id)!;
const types = (r: EngineResult) => [...new Set(r.setups.map((s) => s.lure_type))];

describe("the season decision", () => {
  it("is decided by the measured 7-day surface average when there is one", () => {
    expect(coldSeason("2026-05-04", { temp_f: 48, source: "measured" }, t)).toEqual({ cold: true, basis: "measured", temp_f: 48 });
    expect(coldSeason("2026-05-04", { temp_f: 52, source: "measured" }, t)).toEqual({ cold: false, basis: "measured", temp_f: 52 });
    // A week that averages 53 is not cold, whatever one day in it read.
    expect(coldSeason("2026-11-10", { temp_f: 53, source: "measured" }, t).cold).toBe(false);
    // The line itself is not cold: the rule is "below".
    expect(coldSeason("2026-11-10", { temp_f: 50, source: "measured" }, t).cold).toBe(false);
  });

  it("uses the lake model's temperature when no station measured one, and says so", () => {
    expect(coldSeason("2026-12-03", { temp_f: 41, source: "modeled" }, t)).toEqual({ cold: true, basis: "modeled", temp_f: 41 });
  });

  it("never applies inside the summer guard, however cold an upwelling leaves the surface", () => {
    expect(coldSeason("2026-07-14", { temp_f: 45, source: "measured" }, t)).toEqual({ cold: false, basis: "summer_guard", temp_f: 45 });
    expect(coldSeason("2026-06-01", { temp_f: 45, source: "measured" }, t).basis).toBe("summer_guard");
    expect(coldSeason("2026-09-30", { temp_f: 45, source: "measured" }, t).basis).toBe("summer_guard");
    expect(coldSeason("2026-05-31", { temp_f: 45, source: "measured" }, t)).toMatchObject({ cold: true, basis: "measured" });
    expect(coldSeason("2026-10-01", { temp_f: 45, source: "measured" }, t)).toMatchObject({ cold: true, basis: "measured" });
  });

  it("falls back to the dates when no temperature is known", () => {
    expect(coldSeason("2026-11-01", null, t)).toEqual({ cold: true, basis: "dates", temp_f: null });
    expect(coldSeason("2026-10-31", null, t).cold).toBe(false);
    expect(coldSeason("2026-01-15", null, t).cold).toBe(true);
    expect(coldSeason("2026-04-15", null, t).cold).toBe(true);
    expect(coldSeason("2026-04-16", null, t)).toEqual({ cold: false, basis: "dates", temp_f: null });
  });
});

describe("every day of the year", () => {
  it("returns a setup, with and without a temperature, on both shores", () => {
    for (let d = new Date("2026-01-01T12:00:00Z"); d.getUTCFullYear() === 2026; d = new Date(d.getTime() + 86_400_000)) {
      const date = d.toISOString().slice(0, 10);
      for (const shore of ["east", "west"] as const) for (const season_temp of [undefined, { temp_f: 44, source: "measured" as const }, { temp_f: 56, source: "modeled" as const }]) {
        const bare = run({ date, shore, ...(season_temp ? { season_temp } : {}), water_depth_ft: 40 });
        // The cold-water rules always have a depth. A summer month with no temperature data still asks for the break, as before.
        expect(bare.status, `${date} ${shore} ${season_temp?.temp_f}`).toMatch(bare.season.cold ? /^ok$/ : /^(ok|needs_input)$/);
        const r = run({ date, shore, ...(season_temp ? { season_temp } : {}), water_depth_ft: 40, temp_source_level: 4, break_depth_ft: 50 });
        expect(r.status, `${date} ${shore} ${season_temp?.temp_f}`).toBe("ok");
        expect(r.setups.length, date).toBeGreaterThan(0);
        expect(r.season.targets.length, date).toBeGreaterThan(0);
      }
    }
  });
});

describe("cold-water rules", () => {
  it("January: brown trout first, body baits lead, small spoons second, no salmon plug and no meat rig", () => {
    const r = run({ date: "2026-01-15", clarity: "clear", sky: "overcast" });
    expect(r.status).toBe("ok");
    expect(r.season).toMatchObject({ cold: true, basis: "dates", period: "winter" });
    expect(r.season.targets[0]).toBe("Brown trout");
    expect(r.mode).toBe("nearshore");
    expect(codes(r)).toEqual(expect.arrayContaining(["C01", "C04", "C05", "C06", "C07", "C08"]));
    expect(types(r)).toEqual(["plug", "spoon"]);
    expect(r.setups[0]!.lure_type).toBe("plug");
    for (const s of r.setups.filter((x) => x.lure_type === "plug")) {
      expect(isBodyBait(lureOf(s.lure_id)), s.lure_name).toBe(true);
      expect(s.body_style).toMatch(/stickbait|crankbait/);
    }
    // One of each shape across the body-bait lines, stickbait first, as the rule names them.
    expect(r.setups.filter((x) => x.lure_type === "plug").map((x) => x.body_style)).toEqual(["stickbait", "crankbait"]);
    expect(r.setups.some((s) => s.lure_type === "meat_rig" || s.lure_type === "flasher_fly")).toBe(false);
    expect(r.dropped_types.find((d) => d.lure_type === "meat_rig")?.rule_code).toBe("C04");
    // Smaller spoons: the smallest in the catalog.
    expect(lureOf(r.setups.find((s) => s.lure_type === "spoon")!.lure_id).name).toBe("Mini spoon");
    // No summer rule about Chinook takes part.
    expect(codes(r).filter((c) => /^P|^R0[1-8]$/.test(c))).toEqual([]);
    expect(r.spread_speed_mph).not.toBeNull();
  });

  it("no cold-water speed is set: plugs take the whole of the existing plug ranges, and C08 says to vary speed", () => {
    const r = run({ date: "2026-01-15" });
    expect(r.spread_speed_mph).toEqual({ min: 2.4, max: 3.0 });
    expect(r.tips.find((x) => x.rule_code === "C08")?.text).toMatch(/vary/i);
    // The summer tips do not show: one of them says to swap a line to a plug.
    expect(r.tips.map((x) => x.rule_code).filter((c) => !c.startsWith("C"))).toEqual([]);
  });

  it("March 20: lure depth no deeper than 15 ft, in 6 to 25 ft of water", () => {
    const r = run({ date: "2026-03-20" });
    expect(r.season.period).toBe("early_spring");
    expect(r.depth_source).toBe("C02");
    expect(r.depth_ft!.max).toBeLessThanOrEqual(15);
    expect(r.water_depth_ft).toEqual({ min: 6, max: 25 });
    expect(r.season.targets).toEqual(["Brown trout", "Coho", "Lake trout", "Steelhead"]);
  });

  it("November: about halfway down the water fished, when its depth is known", () => {
    const r = run({ date: "2026-11-12", water_depth_ft: 40 });
    expect(r.season.period).toBe("late_fall");
    expect(r.depth_source).toBe("C03");
    expect(r.depth_ft).toEqual({ min: 16, max: 24 });
    // Without the water's depth C03 cannot say, and the cold-water default stands in.
    const blind = run({ date: "2026-11-12" });
    expect(blind.depth_source).toBe("C01");
    expect(blind.depth_ft).toEqual({ min: 0, max: 15 });
    expect(blind.skipped.find((s) => s.code === "C03")?.reason).toMatch(/water/);
  });

  it("the lure depth the angler gives still wins", () => {
    const r = run({ date: "2026-01-15", lure_depth_ft: 22 });
    expect(r.depth_ft).toEqual({ min: 22, max: 22 });
    expect(r.depth_source).toBe("angler");
  });

  it("C07 speaks only in clear water", () => {
    expect(codes(run({ date: "2026-02-02", clarity: "clear" }))).toContain("C07");
    expect(codes(run({ date: "2026-02-02", clarity: "stained" }))).not.toContain("C07");
  });

  it("C09 is a weak tie-breaker in March: it never outranks a color-by-depth or light rule", () => {
    const march = run({ date: "2026-03-10", sky: "bright", clarity: "clear" });
    expect(codes(march)).toContain("C09");
    const april = run({ date: "2026-04-10", sky: "bright", clarity: "clear" });
    expect(codes(april)).not.toContain("C09");
    // Low light still puts glow first in March, as it does all year.
    const dark = run({ date: "2026-03-10", sky: "low_light", clarity: "clear" });
    const top = dark.finish_ranking.plug![0]!;
    expect(catalog.lures.flatMap((l) => l.finishes).find((f) => f.id === top.finish_id)!.finish_types).toContain("glow");
  });

  it("a cold May week gets the cold-water rules and a warm one the Chinook rules", () => {
    const cold = run({ date: "2026-05-04", season_temp: { temp_f: 48, source: "measured" } });
    expect(cold.season).toMatchObject({ cold: true, basis: "measured", temp_f: 48 });
    expect(codes(cold)).toContain("C01");
    expect(codes(cold)).not.toContain("R01");
    const warm = run({ date: "2026-05-04", season_temp: { temp_f: 52, source: "measured" } });
    expect(warm.season).toMatchObject({ cold: false, basis: "measured", temp_f: 52, period: "chinook" });
    expect(codes(warm)).toContain("R01");
    expect(codes(warm).some((c) => c.startsWith("C"))).toBe(false);
  });

  it("a July upwelling at 45 °F still gets the Chinook rules", () => {
    const r = run({ date: "2026-07-14", season_temp: { temp_f: 45, source: "measured" } });
    expect(r.season).toMatchObject({ cold: false, basis: "summer_guard" });
    expect(codes(r)).toContain("R02");
  });

  it("a warm November borrows October's Chinook rules and says so", () => {
    const r = run({ date: "2026-11-03", season_temp: { temp_f: 54, source: "measured" }, temp_source_level: 4, break_depth_ft: 60 });
    expect(r.status).toBe("ok");
    expect(r.season).toMatchObject({ cold: false, period: "chinook" });
    expect(codes(r)).toContain("R04");
    expect(r.notes.join(" ")).toMatch(/October/);
  });
});

describe("summer is unchanged", () => {
  it("a July result has no body bait in it and no cold-water rule", () => {
    const r = run({ date: "2026-07-10", clarity: "clear", sky: "bright", lure_types_available: ["plug"] });
    expect(r.setups.length).toBeGreaterThan(0);
    for (const s of r.setups) expect(isBodyBait(lureOf(s.lure_id))).toBe(false);
    expect(codes(r).some((c) => c.startsWith("C"))).toBe(false);
    expect(r.skipped.filter((s) => s.code.startsWith("C")).every((s) => /cold/.test(s.reason))).toBe(true);
  });
});

describe("real lures lead stand-ins", () => {
  const real = (over: Partial<(typeof catalog.lures)[number]>) => {
    const base = catalog.lures.find((l) => l.name === "Standard spoon")!;
    return { ...base, id: "real-spoon", name: "Maker Real Spoon", is_placeholder: false, finishes: base.finishes.map((f) => ({ ...f, id: `real/${f.name}` })), ...over };
  };
  const withReal = (over: Partial<(typeof catalog.lures)[number]> = {}) => ({ lures: [...catalog.lures, real(over)] });
  const spoon = (r: EngineResult) => r.setups.find((s) => s.lure_type === "spoon")!;

  it("a real spoon is chosen ahead of a placeholder, in summer and in cold water, even when the placeholder is smaller", () => {
    const summer = evaluate(ctx({ date: "2026-07-10", lure_depth_ft: 30, clarity: "clear", sky: "bright" }), rules, thresholds, withReal());
    expect(spoon(summer).lure_id).toBe("real-spoon");
    const winter = evaluate(ctx({ date: "2026-01-15" }), rules, thresholds, withReal());
    expect(spoon(winter).lure_id).toBe("real-spoon");
  });

  it("a real lure whose every finish the color rules exclude gives way to a placeholder that has one to run", () => {
    const onlyRed = withReal({ finishes: [{ id: "real/red", name: "Plain red", base_color: "red", color_family: "red", finish_types: ["paint"], pattern: null, active: true }] });
    const r = evaluate(ctx({ date: "2026-07-10", lure_depth_ft: 60, clarity: "clear", sky: "bright", lure_types_available: ["spoon"] }), rules, thresholds, onlyRed);
    expect(spoon(r).lure_id).not.toBe("real-spoon");
    expect(spoon(r).breaks_rule).toBeNull();
  });

  it("with only placeholders in the catalog nothing changes", () => {
    const a = run({ date: "2026-07-10", lure_depth_ft: 30 });
    expect(spoon(a).lure_name).toBe("Mini spoon");
  });
});

describe("a spread takes different colours before it repeats one", () => {
  const base = catalog.lures.find((l) => l.name === "Standard spoon")!;
  const fin = (id: string, name: string, color: string, types: ("chrome" | "glow" | "paint" | "uv" | "fluorescent")[] = ["paint"]) => ({ id, name, base_color: color, color_family: color, finish_types: types, pattern: null, active: true });
  const spoon = (id: string, name: string, size: number, finishes: ReturnType<typeof fin>[]) => ({ ...base, id, name, size_in: size, is_placeholder: false, finishes });
  // 60 ft down in clear water: UV is left out and red, orange and yellow have faded, so few colours pass.
  const ctx60 = { date: "2026-07-10", lure_depth_ft: 60, clarity: "clear" as const, sky: "overcast" as const, lure_types_available: ["spoon" as const], lines_available: 4 };
  const one = spoon("one", "Maker One Spoon", 3.75, [fin("one/a", "Chartreuse Alewife", "chartreuse"), fin("one/b", "UV Blue", "blue", ["uv"]), fin("one/c", "UV Green", "green", ["uv"])]);
  const two = spoon("two", "Maker Two Spoon", 4, [fin("two/a", "Blue Alewife", "blue"), fin("two/b", "Green Dolphin", "green"), fin("two/c", "Chartreuse Alewife", "chartreuse"), fin("two/d", "Silver Streak", "silver", ["chrome"])]);

  it("when the first spoon runs out of allowed colours, the next real spoon fills the lines with its own", () => {
    const r = evaluate(ctx(ctx60), rules, thresholds, { lures: [...catalog.lures, one, two] });
    const lines = r.setups.filter((s) => s.lure_type === "spoon").map((s) => [s.lure_id, s.finish_name]);
    expect(lines).toHaveLength(4);
    expect(lines[0]).toEqual(["one", "Chartreuse Alewife"]);
    // No colour twice: the second spoon's Chartreuse Alewife is the same colour by name, so it is passed over.
    expect(new Set(lines.map((l) => l[1])).size).toBe(4);
    expect(lines.slice(1).every(([id]) => id === "two")).toBe(true);
    expect(lines.map((l) => l[1]).filter((n) => n === "Chartreuse Alewife")).toHaveLength(1);
  });

  it("a colour repeats only when every real lure of the type is out of allowed colours, and stand-ins do not fill in", () => {
    const r = evaluate(ctx(ctx60), rules, thresholds, { lures: [...catalog.lures, one] });
    const lines = r.setups.filter((s) => s.lure_type === "spoon");
    expect(lines).toHaveLength(4);
    expect(lines.every((s) => s.lure_id === "one")).toBe(true);
    expect(lines.every((s) => s.finish_name === "Chartreuse Alewife")).toBe(true);
  });

  it("with only stand-ins in the catalog, nothing changes", () => {
    const r = evaluate(ctx(ctx60), rules, thresholds, catalog);
    const lines = r.setups.filter((s) => s.lure_type === "spoon");
    expect(new Set(lines.map((s) => s.lure_id)).size).toBe(1);
  });
});
