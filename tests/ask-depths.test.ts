/**
 * Line out for a named lure at a walleye port (docs/LAKES-WALLEYE-SPEC.md, 12): the angler's own depths or the app's
 * one starting line, never a dive chart; and sonar marks said in the question.
 */
import { describe, expect, it } from "vitest";
import { buildCards, classify, keywordPlan, marksIn, sourceLine, templateAnswer } from "../src/server/ask/answer";
import { summarizeDepths, type LookupResult } from "../src/server/ask/lookups";
import { UNKNOWN_DEPTH, type MyDepth } from "../src/lib/dive-depth";

const place = { port: "Luna Pier", port_from: "current" as const, date: "2026-12-08", part_of_day: null, month: null };
const row = (lure_name: string | null, feet_out: number, depth_ft: number, o: Partial<MyDepth> = {}): MyDepth => ({
  id: `${lure_name}-${feet_out}`, lure_model_id: lure_name ? "m" : null, device_id: lure_name ? null : "Jet Diver 30", line_type: "mono", line_test_lb: 10,
  feet_out, speed_mph: 2, depth_ft, method: "ticked_bottom", created_at: "2026-06-01T12:00:00Z", lure_name, ...o,
});
const depths = (rows: MyDepth[], text: string): LookupResult[] => [{ lookup: "get_my_depths", input: { text }, data: summarizeDepths(rows, text) }];

describe("sonar marks said in a question", () => {
  it("reads the depth the fish are marking at", () => {
    expect(marksIn("Why harnesses today? Marks at 24 feet.")).toBe(24);
    expect(marksIn("fish marking around 30 ft off Luna Pier")).toBe(30);
    expect(marksIn("I marked them at 18'")).toBe(18);
  });
  it("reads nothing from a depth that is not a mark, or from a number too deep to be one", () => {
    expect(marksIn("What worked for me around 80 feet?")).toBeNull();
    expect(marksIn("What's working at Luna Pier?")).toBeNull();
    expect(marksIn("marks at 900 feet")).toBeNull();
  });
  it("go to the setup and to its reasons, and to nothing else", () => {
    expect(keywordPlan("setup", "What setup today? Marks at 20 feet.", place)[0]).toEqual({ lookup: "get_recommendation", args: { port: "Luna Pier", date: "2026-12-08", marks_depth_ft: 20 } });
    expect(keywordPlan("why", "Why crankbaits? Marks at 20 feet.", place)[0]).toEqual({ lookup: "explain_recommendation", args: { port: "Luna Pier", date: "2026-12-08", marks_depth_ft: 20 } });
    expect(keywordPlan("conditions", "How's the water? Marks at 20 feet.", place)).toEqual([{ lookup: "get_conditions", args: { port: "Luna Pier", date: "2026-12-08" } }]);
    expect(keywordPlan("setup", "What setup today?", place)[0]!.args).toEqual({ port: "Luna Pier", date: "2026-12-08" });
  });
});

describe("how much line to let out", () => {
  it("is its own kind of question at a walleye port only", () => {
    for (const q of ["How much line out for a Bandit to reach 20 feet?", "How far back should I run a Reef Runner?", "How many feet back for a Flicker Minnow?"]) {
      expect(classify(q, { walleye: true }), q).toBe("depths");
      expect(classify(q), q).not.toBe("depths");
    }
    expect(classify("What's working at Luna Pier?", { walleye: true })).toBe("working");
  });
  it("plans the one private lookup, with the angler's words", () => {
    expect(keywordPlan("depths", " How far back for a Bandit? ", place)).toEqual([{ lookup: "get_my_depths", args: { text: "How far back for a Bandit?" } }]);
  });
  it("picks the rows for the lure the words name, by its maker's name, three at most", () => {
    const rows = [row("Bandit Walleye Deep", 60, 14), row("Bandit Walleye Deep", 90, 19), row("Bandit Walleye Deep", 120, 23), row("Bandit Walleye Deep", 150, 26), row("Reef Runner 800", 80, 18), row(null, 100, 30)];
    const d = summarizeDepths(rows, "How much line out for a bandit to reach 20 feet?");
    expect(d.lure).toBe("Bandit Walleye Deep");
    expect(d.rows.map((r) => r.line)).toEqual(["60 ft back at 2 mph: 14 ft down", "90 ft back at 2 mph: 19 ft down", "120 ft back at 2 mph: 23 ft down"]);
    expect(d.label).toBe("from your depths");
    expect(summarizeDepths(rows, "how far back for a Flicker Minnow").lure).toBeNull();
    expect(summarizeDepths(rows, "how far back for abandit").lure).toBeNull();
  });
  it("answers with the angler's own figures, labeled as theirs", () => {
    const rs = depths([row("Bandit Walleye Deep", 90, 19)], "How far back for a Bandit?");
    const a = templateAnswer("depths", rs, place);
    expect(a.answer).toBe("Bandit Walleye Deep, from your depths: 90 ft back at 2 mph: 19 ft down.");
    expect(buildCards(rs).map((c) => [c.kind, c.link?.href])).toEqual([["depths", "/boat"]]);
    expect(sourceLine(rs, place)).toMatch(/your own depths/);
  });
  it("with none of the angler's own, gives the app's one starting line and no figure from a chart", () => {
    const rs = depths([], "How far back for a Bandit to reach 20 feet?");
    expect(templateAnswer("depths", rs, place).answer).toBe(`No depth of your own for that lure yet. ${UNKNOWN_DEPTH}`);
    expect(buildCards(rs)).toEqual([]);
  });
  it("signed out, says to sign in and states nothing", () => {
    expect(templateAnswer("depths", [], place).answer).toBe("Sign in to see your own depths. Waypoint keeps no dive chart of its own.");
  });
});
