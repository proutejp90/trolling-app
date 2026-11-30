/**
 * Combined figures from app anglers (docs/ACCOUNTS-PRIVACY.md): a tie-breaker in the Color stage,
 * between finishes the rules score the same. They never override a rule's ranking and never set depth.
 */
import { describe, expect, it } from "vitest";
import { evaluate, type AppStat, type Catalog, type EngineResult } from "../src";
import { catalog as seedCatalog, ctx, PLUG_ONLY, profileWithBreakAt, rules, thresholds } from "./helpers";

// Each finish gets a pattern id of its own name, as a real catalog's colorways carry their pattern's id.
const catalog: Catalog = { lures: seedCatalog.lures.map((l) => ({ ...l, finishes: l.finishes.map((f) => ({ ...f, pattern_id: `pattern:${f.name}` })) })) };
// July 10, break at 50 ft, plugs only: the rules score Chrome, green back and Chrome, blue back 1, the glows and the rest 0.
const base = { date: "2026-07-10", temp_source_level: 1 as const, temp_profile: profileWithBreakAt(50), clarity: "clear" as const, sky: "bright" as const, ...PLUG_ONLY };
const stat = (name: string, hits: number, passes: number, anglers = 6): AppStat => ({ lure_type: "plug", pattern_id: `pattern:${name}`, hits, passes, anglers });
const run = (app_stats?: AppStat[]) => evaluate(ctx({ ...base, ...(app_stats ? { app_stats } : {}) }), rules, thresholds, catalog);
const order = (r: EngineResult) => r.setups.map((s) => s.finish_name);
const plain = run();

describe("combined figures from app anglers", () => {
  it("with none given, the rules' own order stands and nothing is said", () => {
    expect(order(plain)).toEqual(["Chrome, green back", "Green glow", "Chrome, blue back", "Blue glow"]);
    expect(plain.app_anglers).toEqual([]);
    expect(order(run([]))).toEqual(order(plain));
  });

  it("breaks a tie the rules leave: among the 0-scored finishes, the one app anglers hit most leads", () => {
    const r = run([stat("White glow", 30, 100), stat("Green glow", 5, 100)]);
    expect(order(r)).toEqual(["Chrome, green back", "White glow", "Chrome, blue back", "Green glow"]);
    expect(r.app_anglers).toEqual([{ lure_type: "plug", finish_id: expect.stringContaining("White glow"), name: "White glow", hits: 30, passes: 100, anglers: 6 }]);
    expect(r.finish_ranking.plug!.find((f) => f.name === "White glow")!.score).toBe(0);
  });

  it("never lifts a finish over one a rule ranks higher, however good its figures", () => {
    const r = run([stat("Green glow", 90, 100), stat("Chrome, green back", 0, 100)]);
    expect(order(r)[0]).toBe("Chrome, green back");
    expect(r.finish_ranking.plug!.slice(0, 2).map((f) => f.name).sort()).toEqual(["Chrome, blue back", "Chrome, green back"]);
  });

  it("orders the rules' top tie too: Chrome, blue back over Chrome, green back when app anglers hit it more", () => {
    const r = run([stat("Chrome, blue back", 40, 100), stat("Chrome, green back", 10, 100)]);
    expect(order(r)).toEqual(["Chrome, blue back", "Green glow", "Chrome, green back", "Blue glow"]);
  });

  it("never brings back a finish a rule excludes", () => {
    const r = run([stat("Plain red", 99, 100)]);
    expect(order(r)).toEqual(order(plain));
    expect(r.excluded_finishes).toContainEqual(expect.objectContaining({ name: "Plain red" }));
    expect(r.app_anglers).toEqual([]);
  });

  it("leaves depth, speed and lures exactly as the rules set them", () => {
    const r = run([stat("White glow", 30, 100), stat("Chrome, blue back", 40, 100)]);
    expect(r.depth_ft).toEqual(plain.depth_ft);
    expect(r.spread_speed_mph).toEqual(plain.spread_speed_mph);
    expect(r.setups.map((s) => [s.depth_ft, s.speed_mph, s.lure_id])).toEqual(plain.setups.map((s) => [s.depth_ft, s.speed_mph, s.lure_id]));
  });

  it("ignores figures for another lure type, and finishes with no pattern", () => {
    const r = run([{ ...stat("White glow", 30, 100), lure_type: "spoon" }]);
    expect(order(r)).toEqual(order(plain));
    const bare = evaluate(ctx({ ...base, app_stats: [stat("White glow", 30, 100)] }), rules, thresholds, seedCatalog);
    expect(order(bare)).toEqual(order(plain));
  });
});
