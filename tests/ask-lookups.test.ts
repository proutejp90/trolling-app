import { describe, expect, it } from "vitest";
import { LOOKUP_INPUTS, LOOKUP_NAMES, newMemo, runLookup, searchCatalog, summarizeLog } from "../src/server/ask/lookups";
import { bundledRuleset } from "../src/server/ruleset";
import type { DataPass } from "../src/lib/log-stats";

describe("each lookup's input (docs/ASK-TERN.md, 1)", () => {
  it("there are exactly the eight lookups the spec names, and the two the other lakes added", () => {
    expect(LOOKUP_NAMES).toEqual(["get_conditions", "get_whats_working", "get_recommendation", "explain_recommendation", "get_my_log", "get_season", "search_catalog", "resolve_place_time", "get_port_links", "get_my_depths"]);
  });
  it("accepts what it should and turns away the rest", () => {
    expect(LOOKUP_INPUTS.get_conditions.safeParse({ port: "Ludington", date: "2026-10-15", part_of_day: "morning" }).success).toBe(true);
    expect(LOOKUP_INPUTS.get_conditions.safeParse({ port: "Ludington", date: "tomorrow" }).success).toBe(false);
    expect(LOOKUP_INPUTS.get_conditions.safeParse({ port: "Ludington", date: "2026-10-15", url: "https://example.com" }).success).toBe(false);
    expect(LOOKUP_INPUTS.get_whats_working.parse({ port: "Ludington" })).toEqual({ port: "Ludington", days: 21 });
    expect(LOOKUP_INPUTS.get_whats_working.safeParse({ port: "Ludington", days: 90 }).success).toBe(false);
    expect(LOOKUP_INPUTS.get_recommendation.safeParse({ port: "Ludington", date: "2026-10-14", species: "steelhead" }).success).toBe(false);
    expect(LOOKUP_INPUTS.explain_recommendation.safeParse({}).success).toBe(false);
    expect(LOOKUP_INPUTS.explain_recommendation.safeParse({ port: "Ludington", date: "2026-10-14" }).success).toBe(true);
    expect(LOOKUP_INPUTS.get_my_log.safeParse({ month: { year: 2026, month: 8 }, depth_min_ft: 70, depth_max_ft: 90 }).success).toBe(true);
    expect(LOOKUP_INPUTS.get_my_log.safeParse({ user_id: "someone else" }).success).toBe(false);
    expect(LOOKUP_INPUTS.get_season.safeParse({ port: "Ludington", month: 13 }).success).toBe(false);
    expect(LOOKUP_INPUTS.search_catalog.safeParse({ text: "green glow", lure_type: "attractor" }).success).toBe(true);
    expect(LOOKUP_INPUTS.resolve_place_time.safeParse({ text: "" }).success).toBe(false);
  });
});

const ctx = { db: null, now: new Date("2026-10-14T14:00:00Z"), user: null, timeZone: "America/Detroit", current: null, home: "Ludington" };

describe("running lookups", () => {
  it("never runs the angler's log without a sign-in", async () => {
    expect(await runLookup("get_my_log", {}, ctx, newMemo(ctx))).toBeNull();
  });
  it("turns away a call that fails its schema", async () => {
    expect(await runLookup("get_conditions", { port: "Ludington", date: "soon" }, ctx, newMemo(ctx))).toBeNull();
  });
  it("the season calendar with no database to read says there is no charter data", async () => {
    expect(await runLookup("get_season", { port: "Ludington", month: 8 }, ctx, newMemo(ctx))).toMatchObject({ data: { available: false, note: "No charter data for Ludington." } });
  });
  it("resolve_place_time falls back to the home port", async () => {
    expect(await runLookup("resolve_place_time", { text: "where's the break tomorrow" }, ctx, newMemo(ctx))).toMatchObject({ data: { port: "Ludington", port_from: "home", date: "2026-10-15" } });
  });
});

describe("search_catalog", () => {
  it("finds lures and colors holding every word, with lure type words as a filter", async () => {
    const rules = bundledRuleset();
    const { hits } = await searchCatalog({ text: "green glow spoons" }, rules, null);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h) => h.lure_type === "spoon" && /green/i.test(`${h.finish} ${h.lure}`))).toBe(true);
    expect((await searchCatalog({ text: "zzzz nothing" }, rules, null)).hits).toEqual([]);
  });
  it("reads the walleye lures at a walleye port or for walleye's own words, and never mixes the two lists", async () => {
    const lure = (id: string, lure_type: string, name: string) => ({ id, lure_type, name, is_house_brand: false, active: true, finishes: [{ id: `${id}-f`, name: "Purple Chrome", base_color: "purple", finish_types: [], active: true }] });
    const rules = { ...bundledRuleset(), walleye_catalog: { lures: [lure("w1", "crankbait", "Bandit Walleye Deep"), lure("w2", "crawler_harness", "Crawler harness")] } } as unknown as ReturnType<typeof bundledRuleset>;
    expect((await searchCatalog({ text: "purple crankbaits" }, rules, null)).hits.map((h) => h.lure)).toEqual(["Bandit Walleye Deep"]);
    expect((await searchCatalog({ text: "purple" }, rules, null, true)).hits.map((h) => h.lure_type).sort()).toEqual(["crankbait", "crawler_harness"]);
    expect((await searchCatalog({ text: "bandit" }, rules, null)).hits).toEqual([]);
    expect((await searchCatalog({ text: "green glow spoons" }, rules, null, true)).hits).toEqual([]);
    expect(LOOKUP_INPUTS.get_my_log.safeParse({ lure_type: "crankbait", species: "walleye" }).success).toBe(true);
    expect(LOOKUP_INPUTS.get_whats_working.safeParse({ port: "Luna Pier", species: "walleye" }).success).toBe(true);
  });
});

describe("get_my_log, summed", () => {
  let n = 0;
  const pass = (over: Partial<DataPass>): DataPass => ({
    id: `p${++n}`, trip_id: "t", port: "Ludington", line_name: "Port rigger", started_at: "2026-08-12T11:00:00Z", ended_at: "2026-08-12T12:00:00Z", lure_type: "spoon", lure_id: "l", lure_name: "Magnum spoon",
    finish_id: null, finish_name: null, attractor_id: null, attractor_finish_id: null, leader_in: null, lure_depth_ft: 80, speed_mph: 2.4, speed_source: "gps", break_depth_ft: null, water_depth_ft: null,
    clarity: null, lat: null, lon: null, outcome: "no_hit", hit_at: null, species: null, recommendation_id: null, ...over,
  });
  const passes = [
    pass({ outcome: "landed", species: "chinook" }), pass({ lure_depth_ft: 85, outcome: "lost" }), pass({ lure_depth_ft: 60 }),
    pass({ started_at: "2026-07-02T11:00:00Z", ended_at: "2026-07-02T11:30:00Z", outcome: "landed", species: "coho" }),
    pass({ port: "Manistee", lure_type: "plug", lure_name: "J-plug" }),
  ];
  it("filters by month and depth band, and counts passes, hits and hours", () => {
    const s = summarizeLog(passes, { month: { year: 2026, month: 8 }, depth_min_ft: 70, depth_max_ft: 90 });
    expect(s).toMatchObject({ passes: 3, hits: 2, landed: 1, hours: 3, depth_ft: { min: 80, max: 85 } });
    expect(s.lures).toEqual([{ name: "Magnum spoon", passes: 2, hits: 2 }, { name: "J-plug", passes: 1, hits: 0 }]);
    expect(s.filters).toEqual(["August 2026", "70 to 90 ft"]);
  });
  it("says when nothing matches", () => {
    expect(summarizeLog(passes, { port: "Pentwater" }).missing).toEqual(["No passes in your log for Pentwater."]);
  });
});
