/**
 * The trout body baits and the dodger (docs/TROUT-CATALOG.md): they never reach a summer salmon spread,
 * a dodger is never the flasher ahead of a salmon fly, and in cold water the body baits stay in.
 */
import { describe, expect, it } from "vitest";
import { evaluate, type Catalog, type CatalogLure, type EngineResult } from "../src";
import { catalog as seed, ctx, rules, thresholds } from "./helpers";

const finish = (lure: string, name: string, base: string) => ({ id: `${lure}/${name}`, name, base_color: base, color_family: base, finish_types: [] as never[], pattern: null, active: true });
const lure = (over: Partial<CatalogLure> & Pick<CatalogLure, "id" | "lure_type" | "name">): CatalogLure =>
  ({ is_house_brand: false, size_in: 3.5, body_style: null, is_placeholder: false, speed_min_mph: null, speed_max_mph: null, active: true, finishes: [], ...over });
const bayRat = lure({ id: "bay-rat", lure_type: "plug", name: "Bay Rat Lures Short Shallow Diver", body_style: "stickbait", finishes: ["Green Frog", "Blue Tiger", "Coho Crusher"].map((n, i) => finish("bay-rat", n, ["green", "blue", "orange"][i]!)) });
const wally = lure({ id: "wally", lure_type: "plug", name: "Cotton Cordell Wally Diver", body_style: "crankbait", size_in: 3.125, finishes: ["Chrome Blue", "Gold-Black"].map((n, i) => finish("wally", n, ["silver", "gold"][i]!)) });
// The dodger comes first in the catalog, so a pick that takes the first attractor would take it.
const dodger = lure({ id: "dodger", lure_type: "attractor", name: "Luhr Jensen Jensen Dodger", body_style: "dodger", size_in: 5.81, finishes: ["Chrome", "Chrome-Green Prism"].map((n, i) => finish("dodger", n, ["silver", "green"][i]!)) });
const catalog: Catalog = { lures: [dodger, ...seed.lures, bayRat, wally] };
const ids = new Set([bayRat.id, wally.id, dodger.id]);
const run = (c: Parameters<typeof ctx>[0]) => evaluate(ctx(c), rules, thresholds, catalog);
const used = (r: EngineResult) => r.setups.flatMap((s) => [s.lure_id, s.attractor_id]).filter((x): x is string => Boolean(x));

describe("trout body baits and the dodger", () => {
  it("July, Chinook: no body bait and no dodger in any spread, whatever lure types are allowed", () => {
    for (const lure_types_available of [undefined, ["plug" as const], ["flasher_fly" as const, "meat_rig" as const]]) {
      const r = run({ date: "2026-07-10", clarity: "clear", sky: "bright", temp_source_level: 4, break_depth_ft: 60, ...(lure_types_available ? { lure_types_available } : {}) });
      expect(r.status).toBe("ok");
      expect(used(r).filter((x) => ids.has(x)), JSON.stringify(lure_types_available)).toEqual([]);
    }
  });

  it("a flasher and fly or a meat rig never runs behind a dodger", () => {
    const r = run({ date: "2026-08-15", clarity: "clear", sky: "overcast", temp_source_level: 4, break_depth_ft: 70, lure_types_available: ["flasher_fly", "meat_rig"] });
    const attractors = r.setups.map((s) => s.attractor_id).filter(Boolean);
    expect(attractors.length).toBeGreaterThan(0);
    expect(attractors).not.toContain(dodger.id);
  });

  it("January, cold water: salmon plugs are dropped and the trout body baits are kept, real ones ahead of stand-ins", () => {
    const r = run({ date: "2026-01-15", clarity: "clear", sky: "overcast" });
    expect(r.season.cold).toBe(true);
    const plugs = r.setups.filter((s) => s.lure_type === "plug");
    expect(plugs.map((s) => s.body_style)).toEqual(["stickbait", "crankbait"]);
    expect(plugs.map((s) => s.lure_id)).toEqual([bayRat.id, wally.id]);
  });
});
