/** How a report is read against a spread: agreement, conflict, and which rows are used. Pure functions. */
import { describe, expect, it } from "vitest";
import { evaluate } from "@recommender/engine";
import { catalog, rules, thresholds } from "../src/lib/ruleset";
import { evidenceFrom, judge, onePerReport, reportBreak, templateNote, type NearbyRow } from "../src/server/reports/use";

// August at Muskegon with no temperature data: 50 to 90 ft down, flasher and fly first.
const engine = evaluate({ date: "2026-08-20", shore: "east", temp_source_level: 5, mode: "offshore", clarity: "clear", sky: "bright", light_period: "day", hours_after_sunrise: 4 }, rules, thresholds, catalog);
const row = (over: Partial<NearbyRow> = {}): NearbyRow => ({
  port: "Muskegon", report_date: "2026-08-19", species: "chinook", water_depth_min_ft: 90, water_depth_max_ft: 170, lure_depth_min_ft: 50, lure_depth_max_ft: 100,
  lures: ["flasher and fly"], colors: ["glow"], water_temp_f: null, break_depth_ft: null, notes: null, distance_mi: 0, ...over,
});

describe("does a report agree with the spread", () => {
  it("sets up the case: the spread runs 50 to 90 ft with flasher and fly first", () => {
    expect(engine.depth_ft).toEqual({ min: 50, max: 90 });
    expect(engine.setups[0]!.lure_type).toBe("flasher_fly");
  });
  it("agrees when the depths overlap and the first lure type is among the report's", () => {
    expect(judge(row(), engine)).toBe("agrees");
    expect(judge(row({ lure_depth_min_ft: 90, lure_depth_max_ft: 120 }), engine)).toBe("agrees"); // touching at 90 ft counts
    expect(judge(row({ lures: [] }), engine)).toBe("agrees"); // the report named no lures, so only depth is compared
    expect(judge(row({ lures: ["spoon", "flies behind a flasher"] }), engine)).toBe("agrees");
  });
  it("conflicts when the report's lures ran at a depth the spread does not reach", () => {
    expect(judge(row({ lure_depth_min_ft: 100, lure_depth_max_ft: 120 }), engine)).toBe("conflicts");
    expect(judge(row({ lure_depth_min_ft: 91, lure_depth_max_ft: 120 }), engine)).toBe("conflicts");
    expect(judge(row({ lure_depth_min_ft: 10, lure_depth_max_ft: 49 }), engine)).toBe("conflicts");
  });
  it("says nothing either way when the depths overlap but the lures differ, or the report gave no lure depth", () => {
    expect(judge(row({ lures: ["glow spoon", "glow plug"] }), engine)).toBeNull();
    expect(judge(row({ lure_depth_min_ft: null, lure_depth_max_ft: null }), engine)).toBeNull();
  });
});

describe("which rows are used", () => {
  it("keeps one row per report: the port's own before a neighbor's, Chinook before unnamed salmon", () => {
    const rows = [row({ port: "Grand Haven", distance_mi: 12, species: "salmon" }), row({ species: "salmon", lures: [] }), row(), row({ report_date: "2026-08-12", port: "Grand Haven", distance_mi: 12 })];
    expect(onePerReport(rows).map((r) => [r.report_date, r.port, r.species])).toEqual([["2026-08-19", "Muskegon", "chinook"], ["2026-08-12", "Grand Haven", "chinook"]]);
  });
  it("takes a stated break from the port's own report first, then the newest", () => {
    expect(reportBreak([row()])).toBeNull();
    const rows = [row({ port: "Grand Haven", distance_mi: 12, break_depth_ft: 60 }), row({ report_date: "2026-08-05", break_depth_ft: 70 }), row({ report_date: "2026-08-12", break_depth_ft: 65 })];
    expect(reportBreak(rows)).toMatchObject({ port: "Muskegon", report_date: "2026-08-12", break_depth_ft: 65 });
  });
  it("lets the newest report with a verdict decide", () => {
    expect(evidenceFrom([{ ...row(), verdict: null }, { ...row({ report_date: "2026-08-12" }), verdict: "conflicts" }])).toBe("conflicts");
    expect(evidenceFrom([{ ...row(), verdict: "agrees" }, { ...row({ report_date: "2026-08-12" }), verdict: "conflicts" }])).toBe("agrees");
    expect(evidenceFrom([])).toBeNull();
  });
});

describe("the note shown without the agent", () => {
  it("states only what the row holds, and credits nothing it does not know", () => {
    expect(templateNote({ ...row({ lures: ["glow spoon", "glow plug"] }), verdict: "agrees" })).toBe("The August 19 Muskegon report had fish 50 to 100 ft down in 90 to 170 ft of water on glow spoon, glow plug, which agrees with this spread.");
    expect(templateNote({ ...row({ lure_depth_min_ft: 100, lure_depth_max_ft: 120, water_depth_min_ft: null, water_depth_max_ft: null, lures: [] }), verdict: "conflicts" })).toBe("The August 19 Muskegon report had fish 100 to 120 ft down, which is a different depth from this spread.");
  });
});
