/**
 * Brown and lake trout as the target (docs/TROUT-RULES.md, approved as drafted on 2026-12-01).
 * With no target, or Chinook, nothing changes; with a trout target that species' rules decide,
 * and only the Chinook color rules that rest on science still apply.
 */
import { describe, expect, it } from "vitest";
import { evaluate, type Catalog, type CatalogLure, type EngineResult } from "../src";
import { catalog as seed, codes, ctx, profileWithBreakAt, rules, thresholds } from "./helpers";

const dodger: CatalogLure = { id: "dodger", lure_type: "attractor", name: "Jensen Dodger", is_house_brand: false, size_in: 5.81, body_style: "dodger", is_placeholder: false, speed_min_mph: null, speed_max_mph: null, active: true,
  finishes: [{ id: "dodger/Chrome", name: "Chrome", base_color: "silver", color_family: "silver", finish_types: ["chrome"], pattern: null, active: true }] };
const catalog: Catalog = { lures: [...seed.lures, dodger] };
const run = (c: Parameters<typeof ctx>[0]) => evaluate(ctx(c), rules, thresholds, catalog);
const types = (r: EngineResult) => [...new Set(r.setups.map((s) => s.lure_type))];
const trout = (r: EngineResult) => codes(r).filter((c) => /^[BL]/.test(c));

describe("no target, or Chinook: nothing changes", () => {
  it("a July result fires no trout rule, and says why each was skipped", () => {
    const plain = run({ date: "2026-07-10", clarity: "clear", sky: "bright", temp_source_level: 1, temp_profile: profileWithBreakAt(50) });
    const chinook = run({ date: "2026-07-10", clarity: "clear", sky: "bright", temp_source_level: 1, temp_profile: profileWithBreakAt(50), target: "chinook" });
    expect(trout(plain)).toEqual([]);
    expect(chinook.setups).toEqual(plain.setups);
    expect(plain.skipped.find((s) => s.code === "B01")?.reason).toBe("only when the target is brown trout");
    expect(plain.skipped.find((s) => s.code === "L01")?.reason).toBe("only when the target is lake trout");
    expect(plain.target).toBe("chinook");
  });
  it("in January, Chinook as the target keeps the cold-water rules", () => {
    const r = run({ date: "2026-01-15", clarity: "clear", sky: "overcast", target: "chinook" });
    expect(codes(r)).toContain("C04");
    expect(trout(r)).toEqual([]);
  });
});

describe("brown trout", () => {
  it("April, clear and bright: near shore in the top 10 ft over 7 to 20 ft, body baits first, gold first, 1.5 to 2.0 mph", () => {
    const r = run({ date: "2026-04-10", clarity: "clear", sky: "bright", target: "brown_trout" });
    expect(r.status).toBe("ok");
    expect(r.target).toBe("brown_trout");
    expect(r.season.targets).toEqual(["Brown trout"]);
    expect(r.mode).toBe("nearshore");
    expect(r.depth_ft).toEqual({ min: 0, max: 10 });
    expect(r.depth_source).toBe("B01");
    expect(r.water_depth_ft).toEqual({ min: 7, max: 20 });
    expect(r.setups[0]!.lure_type).toBe("plug");
    for (const s of r.setups.filter((x) => x.lure_type === "plug")) expect(s.body_style).toMatch(/stickbait|crankbait/);
    expect(types(r).every((t) => t === "plug" || t === "spoon")).toBe(true);
    expect(r.spread_speed_mph).toEqual({ min: 1.5, max: 2.0 });
    expect(codes(r)).toEqual(expect.arrayContaining(["B10", "B01", "B11", "B04", "B15", "B18"]));
    expect(r.finish_ranking.plug![0]!.rule_codes).toContain("B04");
    // The cold-water rules and the Chinook rules that place fish do not run.
    expect(codes(r).some((c) => /^[CP]/.test(c) || ["R01", "R05", "R15"].includes(c))).toBe(false);
  });

  it("stained water in April: orange, yellow and chartreuse lead, at the cold-water speed", () => {
    const r = run({ date: "2026-04-10", clarity: "stained", sky: "overcast", target: "brown_trout" });
    expect(codes(r)).toEqual(expect.arrayContaining(["B03", "B14"]));
    expect(r.spread_speed_mph).toEqual({ min: 1.0, max: 1.5 });
  });

  it("July: offshore, where the water enters 50 to 65 °F, about 2 mph; with no temperature it asks", () => {
    const r = run({ date: "2026-07-10", clarity: "clear", sky: "overcast", target: "brown_trout", temp_source_level: 1, temp_profile: profileWithBreakAt(50) });
    expect(r.mode).toBe("offshore");
    expect(r.depth_source).toBe("B12");
    expect(r.depth_ft!.max - r.depth_ft!.min).toBe(15);
    expect(r.spread_speed_mph).toEqual({ min: 1.8, max: 2.2 });
    const blind = run({ date: "2026-07-10", target: "brown_trout" });
    expect(blind.status).toBe("needs_input");
  });

  it("January: the brown trout rules replace the cold-water rules, and the pier tip is there", () => {
    const r = run({ date: "2026-01-15", clarity: "clear", sky: "overcast", target: "brown_trout" });
    expect(codes(r).some((c) => c.startsWith("C"))).toBe(false);
    expect(r.tips.map((t) => t.rule_code)).toEqual(expect.arrayContaining(["B06", "B09", "B18"]));
  });

  it("each tip carries its own rule's evidence tags (docs/HOME-DETAILS.md, 4), not a blanket Lore", () => {
    const r = run({ date: "2026-01-15", clarity: "clear", sky: "overcast", target: "brown_trout" });
    const tags = Object.fromEntries(r.tips.map((t) => [t.rule_code, t.tags]));
    expect(tags.B06).toEqual(["science", "reports"]);
    expect(tags.B09).toEqual(["reports"]);
  });
});

describe("lake trout", () => {
  it("May: 2 to 8 ft off a 40 to 60 ft bottom, a fly behind a dodger first, 1.5 to 2.0 mph", () => {
    const r = run({ date: "2026-05-12", clarity: "clear", sky: "bright", target: "lake_trout" });
    expect(r.status).toBe("ok");
    expect(r.season.targets).toEqual(["Lake trout"]);
    expect(r.depth_ft).toEqual({ min: 32, max: 58 });
    expect(r.water_depth_ft).toEqual({ min: 40, max: 60 });
    expect(r.depth_source).toBe("L01");
    expect(r.setups[0]!.lure_type).toBe("flasher_fly");
    expect(r.setups[0]!.attractor_id).toBe("dodger");
    expect(r.setups[0]!.leader_in).toBe(21);
    expect(types(r).every((t) => t === "flasher_fly" || t === "spoon")).toBe(true);
    expect(r.spread_speed_mph!.min).toBeGreaterThanOrEqual(1.5);
    expect(r.spread_speed_mph!.max).toBeLessThanOrEqual(2.0);
    expect(codes(r)).toEqual(expect.arrayContaining(["L10", "L01", "L02", "L06", "L11", "L04"]));
  });

  it("a known water depth sets it exactly: 80 ft of water runs the lures at 72 to 78 ft", () => {
    const r = run({ date: "2026-05-12", target: "lake_trout", water_depth_ft: 80 });
    expect(r.depth_ft).toEqual({ min: 72, max: 78 });
  });

  it("July: 100 to 150 ft of water, glow first that deep, and the science color limits still hold", () => {
    const r = run({ date: "2026-07-20", clarity: "clear", sky: "bright", target: "lake_trout" });
    expect(r.depth_ft).toEqual({ min: 92, max: 148 });
    expect(codes(r)).toContain("L05");
    // R11 and R20 rest on science: they still keep red out this deep.
    const spoons = r.finish_ranking.flasher_fly ?? [];
    expect(spoons.length).toBeGreaterThan(0);
    expect(spoons.some((f) => /red/i.test(f.name))).toBe(false);
    expect(r.setups.some((s) => /red/i.test(s.finish_name))).toBe(false);
    expect(codes(r).some((c) => ["R11", "R20"].includes(c))).toBe(true);
  });

  it("with no dodger in the catalog, a flasher stands in", () => {
    const r = evaluate(ctx({ date: "2026-05-12", target: "lake_trout" }), rules, thresholds, seed);
    expect(r.setups.find((s) => s.lure_type === "flasher_fly")?.attractor_name).toMatch(/flasher/);
  });
});
