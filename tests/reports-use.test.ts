/** How a report is read against a spread: agreement, conflict, and which rows are used. Pure functions. */
import { describe, expect, it } from "vitest";
import { evaluate } from "@recommender/engine";
import { catalog, rules, thresholds } from "../src/lib/ruleset";
import { evidenceFrom, judge, onePerReport, pausedLine, perReport, reportBreak, seasonNote, speciesFor, templateNote, type NearbyRow } from "../src/server/reports/use";

// August at Muskegon with no temperature data: 50 to 90 ft down, flasher and fly first.
const engine = evaluate({ date: "2026-08-20", shore: "east", temp_source_level: 5, mode: "offshore", clarity: "clear", sky: "bright", light_period: "day", hours_after_sunrise: 4 }, rules, thresholds, catalog);
const row = (over: Partial<NearbyRow> = {}): NearbyRow => ({
  port: "Muskegon", report_date: "2026-08-19", species: "chinook", water_depth_min_ft: 90, water_depth_max_ft: 170, lure_depth_min_ft: 50, lure_depth_max_ft: 100,
  lures: ["flasher and fly"], colors: ["glow"], water_temp_f: null, break_depth_ft: null, notes: null, distance_mi: 0, fished_from: "boat", ...over,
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
    expect(templateNote({ ...row({ lures: ["glow spoon", "glow plug"] }), verdict: "agrees" })).toBe("The August 19 Muskegon report had Chinook 50 to 100 ft down in 90 to 170 ft of water on glow spoon, glow plug, which agrees with this spread.");
    expect(templateNote({ ...row({ lure_depth_min_ft: 100, lure_depth_max_ft: 120, water_depth_min_ft: null, water_depth_max_ft: null, lures: [] }), verdict: "conflicts" })).toBe("The August 19 Muskegon report had Chinook 100 to 120 ft down, which is a different depth from this spread.");
  });
});

describe("reports through the year", () => {
  const cold = ["Brown trout", "Steelhead", "Coho"];
  it("the period's targets decide which species' lines count", () => {
    expect(speciesFor({ cold: false, targets: ["Chinook"] })).toEqual(["chinook", "salmon"]);
    expect(speciesFor({ cold: true, targets: cold })).toEqual(["brown_trout", "steelhead", "coho", "lake_trout", "trout", "salmon"]);
  });
  it("a cold-season note names its species, its lures and where the fish were caught", () => {
    const rows = [
      row({ species: "steelhead", fished_from: "pier", lures: ["spoon"], lure_depth_min_ft: null, lure_depth_max_ft: null, report_date: "2027-03-13" }),
      row({ species: "brown_trout", fished_from: "pier", lures: ["spoon", "body bait"], lure_depth_min_ft: null, lure_depth_max_ft: null, report_date: "2027-03-13" }),
    ];
    const [one] = perReport(rows, ["brown_trout", "steelhead"]);
    expect(one!.all_species).toEqual(["brown_trout", "steelhead"]);
    expect(seasonNote(one!)).toBe("Brown trout and steelhead on spoons and body baits off the pier.");
    expect(seasonNote({ ...row({ species: "coho", fished_from: "boat", lures: [] }), all_species: ["coho"], all_lures: [] })).toBe("Coho caught by boats on the lake.");
    expect(seasonNote({ ...row({ species: "trout", fished_from: "harbor", lures: ["spawn"] }), all_species: ["trout"], all_lures: ["spawn"] })).toBe("Trout on spawn in the harbor.");
  });
  it("takes the port's own lines before a neighbor's and keeps one entry per report", () => {
    const rows = [row({ species: "steelhead", distance_mi: 12, port: "Grand Haven", fished_from: "pier" }), row({ species: "brown_trout", distance_mi: 0, fished_from: "pier" })];
    const out = perReport(rows, ["brown_trout", "steelhead"]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ port: "Muskegon", all_species: ["brown_trout"] });
  });
  it("the summer note names its species too", () => {
    expect(templateNote({ ...row(), verdict: "agrees" })).toBe("The August 19 Muskegon report had Chinook 50 to 100 ft down in 90 to 170 ft of water on flasher and fly, which agrees with this spread.");
    expect(templateNote({ ...row({ species: "salmon" }), verdict: "conflicts" })).toMatch(/report had salmon 50 to 100 ft down/);
  });
  it("says when the report is paused, with the last date, and by season why", () => {
    expect(pausedLine("2026-11-04", true)).toBe("The DNR report is paused for the season. The last one was November 4.");
    expect(pausedLine("2026-08-19", false)).toBe("The app has no Michigan DNR report newer than August 19.");
  });
});
