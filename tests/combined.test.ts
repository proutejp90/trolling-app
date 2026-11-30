/** Combined figures (docs/ACCOUNTS-PRIVACY.md): the guardrails, worked on plain rows with no database. */
import { describe, expect, it } from "vitest";
import { combine, type CombinedPass } from "../src/server/jobs/combined";

const P = "11111111-1111-1111-1111-111111111111";
const limits = { minAnglers: 5, maxShare: 0.4 };
const pass = (angler: string, hit: boolean, over: Partial<CombinedPass> = {}): CombinedPass =>
  ({ angler, lure_type: "spoon", pattern_id: P, depth_ft: 55, clarity: "clear", sky: "bright", temp_f: 52, month: 7, hit, ...over });
/** `n` anglers, each with `each` passes, the first `hits` of each angler's passes hits. */
const crowd = (n: number, each: number, hits = 1, over: Partial<CombinedPass> = {}) =>
  Array.from({ length: n }, (_, a) => Array.from({ length: each }, (_, i) => pass(`angler-${a}`, i < hits, over))).flat();
const broad = (rows: ReturnType<typeof combine>) => rows.find((r) => [r.period, r.depth_band, r.light, r.clarity, r.temp_band].every((d) => d === "any"));

describe("combine", () => {
  it("a figure from four anglers is not stored; a fifth makes it appear", () => {
    expect(combine(crowd(4, 4), limits)).toEqual([]);
    const five = combine(crowd(5, 4), limits);
    expect(broad(five)).toEqual({ pattern_id: P, lure_type: "spoon", period: "any", depth_band: "any", light: "any", clarity: "any", temp_band: "any", passes: 20, hits: 5, anglers: 5 });
  });

  it("one angler supplying 60% of a figure's passes keeps it from being stored", () => {
    const rows = [...crowd(5, 2), ...Array.from({ length: 15 }, () => pass("heavy", false))]; // 15 of 25 passes
    expect(combine(rows, limits)).toEqual([]);
    // At 40% exactly it is kept.
    const ok = [...crowd(6, 2), ...Array.from({ length: 8 }, () => pass("heavy", false))]; // 8 of 20
    expect(broad(combine(ok, limits))).toMatchObject({ passes: 20, anglers: 7 });
  });

  it("counts passes with no fish: the figure is hits over all passes", () => {
    expect(broad(combine(crowd(5, 10, 1), limits))).toMatchObject({ passes: 50, hits: 5 });
  });

  it("splits by month, 20 ft depth band, light, clarity and 5 °F band, alone and together", () => {
    const rows = combine(crowd(5, 2), limits);
    const keys = rows.map((r) => [r.period, r.depth_band, r.light, r.clarity, r.temp_band].join("/")).sort();
    expect(keys).toEqual([
      "7/40/any/any/any", "7/40/bright/clear/50", "7/any/any/any/any",
      "any/40/any/any/any", "any/any/any/any/50", "any/any/any/clear/any", "any/any/any/any/any", "any/any/bright/any/any",
    ].sort());
  });

  it("an unknown value is left out of any figure split by it, and still counts in the broad one", () => {
    const rows = combine(crowd(5, 2, 1, { clarity: null, temp_f: null, sky: null }), limits);
    expect(rows.some((r) => r.clarity !== "any" || r.temp_band !== "any" || r.light !== "any")).toBe(false);
    expect(broad(rows)).toMatchObject({ passes: 10 });
  });

  it("keeps patterns and lure types apart, and a pass with no pattern counts in none", () => {
    const rows = combine([...crowd(5, 2), ...crowd(5, 2, 1, { lure_type: "plug" }), ...crowd(5, 2, 1, { pattern_id: null })], limits);
    expect(new Set(rows.map((r) => r.lure_type))).toEqual(new Set(["spoon", "plug"]));
    expect(rows.every((r) => r.pattern_id === P)).toBe(true);
  });

  it("no row it returns names an angler", () => {
    for (const r of combine(crowd(6, 3), limits)) expect(Object.keys(r).sort()).toEqual(["anglers", "clarity", "depth_band", "hits", "light", "lure_type", "passes", "pattern_id", "period", "temp_band"]);
  });
});

import { auditRules, type CombinedRow } from "../src/server/jobs/combined";
import type { Ruleset } from "../src/server/ruleset";
import { catalog as seedCatalog, rules as seedRules, thresholds as seedThresholds } from "../packages/engine/test/helpers";

describe("auditRules", () => {
  // The seed catalog with each finish given a pattern of its own name.
  const ruleset = { source: "bundled", rules: seedRules, thresholds: seedThresholds, ports: [],
    catalog: { lures: seedCatalog.lures.map((l) => ({ ...l, finishes: l.finishes.map((f) => ({ ...f, pattern_id: `pattern:${f.name}` })) })) } } as unknown as Ruleset;
  const names = new Map(seedCatalog.lures.flatMap((l) => l.finishes.map((f) => [`pattern:${f.name}`, f.name] as const)));
  const row = (name: string, hits: number, passes: number, over: Partial<CombinedRow> = {}): CombinedRow =>
    ({ pattern_id: `pattern:${name}`, lure_type: "plug", period: "7", depth_band: "60", light: "any", clarity: "any", temp_band: "any", passes, hits, anglers: 6, ...over });

  it("lists a pattern a rule excludes that app anglers hit more often than anything the rules allow, with the numbers", () => {
    const out = auditRules([row("Plain red", 30, 100), row("Chrome, green back", 5, 100), row("Green glow", 8, 100)], ruleset, names);
    const red = out.find((a) => a.expected.includes("Plain red"))!;
    expect(red).toMatchObject({ rule_code: "R11", conditions: { lure_type: "plug", month: 7, depth_band_ft: "60 to 80" }, passes: 100, anglers: 6 });
    expect(red.observed).toBe("App anglers: 30 hits in 100 passes (30%) from 6 anglers on Plain red. The best pattern the rules allow, Green glow: 8 hits in 100 passes (8%) from 6 anglers.");
  });

  it("says nothing when the excluded pattern does worse than what the rules allow, or the figures are not split by month and depth", () => {
    expect(auditRules([row("Plain red", 2, 100), row("Green glow", 20, 100)], ruleset, names).filter((a) => a.expected.includes("Plain red"))).toEqual([]);
    expect(auditRules([row("Plain red", 30, 100, { period: "any" }), row("Green glow", 1, 100, { period: "any" })], ruleset, names)).toEqual([]);
  });

  it("lists a pattern a rule ranks first that app anglers hit at under half the rate of one ranked lower", () => {
    // At 70 ft in July, R12 ranks the glows first for plugs.
    const out = auditRules([row("Green glow", 2, 100), row("Chrome, green back", 20, 100)], ruleset, names);
    expect(out).toContainEqual({
      rule_code: "R12", conditions: { lure_type: "plug", month: 7, depth_band_ft: "60 to 80" }, passes: 200, anglers: 6,
      expected: "Rule R12 ranks Green glow first for plugs here.",
      observed: "App anglers: 2 hits in 100 passes (2%) from 6 anglers on Green glow, against 20 hits in 100 passes (20%) from 6 anglers on Chrome, green back, which the rules rank lower.",
    });
    // Half the rate or better is no disagreement.
    expect(auditRules([row("Green glow", 11, 100), row("Chrome, green back", 20, 100)], ruleset, names).filter((a) => a.rule_code === "R12")).toEqual([]);
  });
});
