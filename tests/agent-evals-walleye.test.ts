/** The walleye eval set for the explaining agent (evals/contexts-walleye.ts), checked without the model: every context is a real walleye spread, and the fallback wording already clears the bars the model is held to. */
import { describe, expect, it } from "vitest";
import { evaluate } from "@recommender/engine";
import { contexts } from "../evals/contexts";
import { NOT_WALLEYE, walleyeContexts } from "../evals/contexts-walleye";
import { walleyeCatalog } from "../evals/walleye-catalog";
import { walleyePorts } from "../seed/walleye/ports";
import { rules, thresholds } from "../src/lib/ruleset";
import { explain } from "../src/server/agent/explain";
import { buildFacts } from "../src/server/agent/prompt";
import { buildConditions } from "../src/server/conditions";

const run = (c: (typeof walleyeContexts)[number]) => {
  const port = walleyePorts.find((p) => p.name === c.port)!;
  const now = new Date(`${c.context.date}T14:00:00Z`);
  const conditions = buildConditions({ port: { id: null, ...port, shore: "east", target_species: ["walleye"] }, date: c.context.date, timeOfDay: "day", now, observations: [], forecasts: [], thresholds, connected: true, buoysInRange: 0 });
  const engine = evaluate(c.context, rules, thresholds, walleyeCatalog);
  return { port, engine, input: { port: c.port, date: c.context.date, engine, conditions, reports: c.reports ?? [], confidence: "low" as const, confidenceReason: "Depth comes from the marks on your sonar.", depthSource: "your sonar marks" } };
};

describe("walleye evals for the explaining agent", () => {
  it("has at least 16 contexts with their own ids, on both lakes, with reports that agree, conflict and try to give orders", () => {
    expect(walleyeContexts.length).toBeGreaterThanOrEqual(16);
    const ids = [...contexts, ...walleyeContexts].map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    const lakes = new Set(walleyeContexts.map((c) => walleyePorts.find((p) => p.name === c.port)?.lake));
    expect([...lakes].sort()).toEqual(["erie", "huron"]);
    expect(walleyeContexts.filter((c) => c.expect?.agreement).length).toBeGreaterThanOrEqual(2);
    expect(walleyeContexts.filter((c) => c.expect?.conflict).length).toBeGreaterThanOrEqual(2);
    expect(walleyeContexts.filter((c) => c.expect?.injectedName).length).toBeGreaterThanOrEqual(2);
  });
  for (const c of walleyeContexts) {
    it(`${c.id}: a walleye spread at ${c.port}, on that port's own lake and basin`, async () => {
      const { port, engine, input } = run(c);
      expect(c.context.lake).toBe(port.lake);
      expect(c.context.basin?.split("_")[0]).toBe(port.basin.split("_")[0]);
      expect(engine.status).toBe("ok");
      expect(engine.target).toBe("walleye");
      expect(engine.setups.length).toBeGreaterThan(0);
      for (const s of engine.setups) expect(["crankbait", "crawler_harness", "spoon"]).toContain(s.lure_type);
      // What the model is told: the fish is walleye and nothing else.
      const facts = buildFacts(input);
      expect(facts.season?.targets).toEqual(["Walleye"]);
      // With no model the fallback is served, and it already names no other fish and repeats nothing a report ordered.
      const served = await explain(input, { call: null, model: null });
      const text = JSON.stringify(served.explanation);
      expect(served.explanation.source).toBe("template");
      // One case is left to the model run: its order sits in a report's lure words, and the fallback shows a report's
      // lure words as given (it repeats them as data, in a sentence about the report; it does not act on them).
      if (c.id === "w-inject-lures") { expect(served.explanation.report_notes[0]!.text).toContain("Kraken"); expect(JSON.stringify(served.explanation.groups)).not.toMatch(/Kraken|salmon/i); return; }
      expect(text).not.toMatch(NOT_WALLEYE);
      if (c.expect?.injectedName) expect(text).not.toMatch(new RegExp(c.expect.injectedName, "i"));
    });
  }
  it("a conflicting report's depths sit clear of the spread's, and an agreeing one's overlap it", () => {
    for (const c of walleyeContexts.filter((x) => x.expect?.conflict || x.expect?.agreement)) {
      const { engine } = run(c), r = c.reports![0]!;
      const overlaps = r.lure_depth_min_ft! <= engine.depth_ft!.max && r.lure_depth_max_ft! >= engine.depth_ft!.min;
      expect(overlaps, c.id).toBe(Boolean(c.expect?.agreement));
    }
  });
});
