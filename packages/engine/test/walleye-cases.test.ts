/** The walleye rule evals (evals/walleye-cases.ts; docs/LAKES-WALLEYE-SPEC.md, 12): each case is one engine run on the seeded rules. */
import { describe, expect, it } from "vitest";
import { WALLEYE_CASES } from "../../../evals/walleye-cases";
import { evaluate, type Catalog, type CatalogLure } from "../src";
import { codes, ctx, rules, thresholds } from "./helpers";

const COLORS: [string, string][] = [["Blue Chrome", "blue"], ["Firetiger", "chartreuse"], ["Chrome", "silver"], ["Black Gold", "black"], ["Pearl", "white"]];
const lure = (lure_type: CatalogLure["lure_type"], name: string, body_style: string | null, colors = COLORS): CatalogLure => ({
  id: name, lure_type, name, is_house_brand: false, size_in: 4, body_style, is_placeholder: false, speed_min_mph: null, speed_max_mph: null, active: true,
  finishes: colors.map(([n, c]) => ({ id: `${name}/${n}`, name: n, base_color: c, color_family: c, finish_types: ["paint"], pattern: null, active: true })),
});
const catalog: Catalog = { lures: [
  lure("crankbait", "Deep Diver", "deep_diver"), lure("crankbait", "Stick", "stickbait"), lure("crankbait", "Shad", "shad"),
  lure("crawler_harness", "Colorado harness", null, [["Watermelon", "green"], ["Purple Black", "purple"], ["Red", "red"]]), lure("spoon", "Walleye Spoon", "flutter"),
] };

describe("walleye rule evals", () => {
  it("has at least 20 cases: Saginaw Bay in spring, and the Western Basin in spring, summer and fall", () => {
    expect(WALLEYE_CASES.length).toBeGreaterThanOrEqual(20);
    expect(new Set(WALLEYE_CASES.map((c) => c.id)).size).toBe(WALLEYE_CASES.length);
    const month = (c: (typeof WALLEYE_CASES)[number]) => Number(c.context.date.slice(5, 7));
    const count = (basin: string, from: number, to: number) => WALLEYE_CASES.filter((c) => c.context.basin === basin && month(c) >= from && month(c) <= to).length;
    expect(count("saginaw_inner", 3, 6)).toBeGreaterThanOrEqual(5);
    expect(count("erie_west", 3, 6)).toBeGreaterThanOrEqual(5);
    expect(count("erie_west", 7, 8)).toBeGreaterThanOrEqual(5);
    expect(count("erie_west", 9, 11)).toBeGreaterThanOrEqual(5);
  });
  for (const c of WALLEYE_CASES) {
    it(`${c.id}: ${c.title}`, () => {
      const r = evaluate(ctx({ target: "walleye", ...c.context }), rules, thresholds, catalog), e = c.expect, fired = codes(r);
      expect(r.status).toBe(e.status ?? "ok");
      expect(r.target).toBe("walleye");
      if (e.asks) { expect(r.question?.field).toBe(e.asks); expect(r.setups).toEqual([]); }
      if (e.leads) expect(r.setups[0]?.lure_type).toBe(e.leads);
      for (const t of e.without ?? []) expect(r.setups.map((s) => s.lure_type)).not.toContain(t);
      if (e.body) expect([...new Set(r.setups.filter((s) => s.lure_type === "crankbait").map((s) => s.body_style))]).toEqual([e.body]);
      if (e.speed) expect(r.spread_speed_mph).toEqual(e.speed);
      if (e.depth) expect(r.depth_ft).toEqual(e.depth);
      for (const code of e.fired ?? []) expect(fired, `${code} should fire`).toContain(code);
      for (const code of e.quiet ?? []) expect(fired, `${code} should stay quiet`).not.toContain(code);
      // Whatever the day, a walleye spread holds no salmon tackle and nothing below the marks.
      for (const s of r.setups) {
        expect(["crankbait", "crawler_harness", "spoon"]).toContain(s.lure_type);
        if (c.context.marks_depth_ft != null) expect(s.depth_ft.max).toBeLessThanOrEqual(c.context.marks_depth_ft);
      }
    });
  }
});
