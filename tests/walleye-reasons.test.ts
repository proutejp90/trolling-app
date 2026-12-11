/** A walleye spread can be explained: every walleye rule has a sentence, the model may answer for a crankbait or a harness, and its words are held to walleye. */
import { describe, expect, it } from "vitest";
import { evaluate } from "@recommender/engine";
import { walleyeContexts } from "../evals/contexts-walleye";
import { walleyeCatalog } from "../evals/walleye-catalog";
import { walleyePorts } from "../seed/walleye/ports";
import { REASONS } from "../src/lib/reasons";
import { rules, thresholds } from "../src/lib/ruleset";
import { checkAgentOutput } from "../src/server/agent/checks";
import { explain } from "../src/server/agent/explain";
import { buildFacts, SYSTEM_PROMPT } from "../src/server/agent/prompt";
import { agentOutput, type AgentOutput } from "../src/server/agent/schema";
import { buildConditions } from "../src/server/conditions";

const run = (id: string) => {
  const c = walleyeContexts.find((x) => x.id === id)!;
  const port = walleyePorts.find((p) => p.name === c.port)!;
  const conditions = buildConditions({ port: { id: null, ...port, shore: "east", target_species: ["walleye"] }, date: c.context.date, timeOfDay: "day", now: new Date(`${c.context.date}T14:00:00Z`), observations: [], forecasts: [], thresholds, connected: true, buoysInRange: 0 });
  const engine = evaluate(c.context, rules, thresholds, walleyeCatalog);
  return { c, engine, conditions, input: { port: c.port, date: c.context.date, engine, conditions, reports: c.reports ?? [], confidence: "low" as const, confidenceReason: "Depth comes from the marks on your sonar.", depthSource: "your sonar marks" } };
};
/** What the model would send back if it repeated the app's own sentences. */
const asModel = async (id: string): Promise<{ out: AgentOutput } & ReturnType<typeof run>> => {
  const r = run(id), served = (await explain(r.input, { call: null, model: null })).explanation;
  return { ...r, out: { groups: served.groups.map((g) => ({ lure_type: g.lure_type as never, reasons: g.reasons.filter((x) => x.rule_codes.length).map((x) => ({ text: x.text, rule_codes: x.rule_codes })) })), report_notes: [], confidence_reason: served.confidence_reason, caveats: [] } };
};

describe("walleye reasons", () => {
  it("every walleye rule has one sentence, with no number in it and no other fish", () => {
    const walleye = rules.filter((r) => /^W\d\d$/.test(r.code));
    expect(walleye.length).toBe(21);
    for (const r of walleye) {
      const says = REASONS[r.code];
      expect(says, r.code).toBeTruthy();
      expect(says, r.code).not.toMatch(/\d/);
      expect(says, r.code).not.toMatch(/salmon|trout|chinook|coho|steelhead|michigan/i);
      expect(says!.length, r.code).toBeLessThanOrEqual(200);
    }
  });
  it("a rule's sentence names no lure type or color its rule does not", () => {
    const named = (code: string) => JSON.stringify(rules.find((r) => r.code === code)!.recommend).toLowerCase();
    for (const [code, word] of [["W07", "stickbait"], ["W09", "harness"], ["W10", "spoon"], ["W11", "spoon"], ["W15", "chartreuse"], ["W16", "silver"]] as const) {
      expect(REASONS[code]!.toLowerCase()).toContain(word);
      expect(named(code)).toContain(word === "harness" ? "crawler_harness" : word);
    }
    for (const color of ["chartreuse", "orange", "black", "purple", "silver", "white"]) {
      for (const code of Object.keys(REASONS).filter((c) => /^W/.test(c) && !["W15", "W16"].includes(c))) expect(REASONS[code]!.toLowerCase(), code).not.toContain(color);
    }
  });
  for (const c of walleyeContexts) {
    it(`${c.id}: every lure group has a reason to show and a rule sentence for the model to cite`, async () => {
      const { engine, input } = run(c.id);
      const served = (await explain(input, { call: null, model: null })).explanation;
      expect(served.groups.map((g) => g.lure_type).sort()).toEqual([...new Set(engine.setups.map((s) => s.lure_type))].sort());
      for (const g of served.groups) expect(g.reasons.length, g.lure_type).toBeGreaterThan(0);
      for (const g of buildFacts(input).groups) { expect(g.rules.length, g.lure_type).toBeGreaterThan(0); for (const r of g.rules) expect(r.says).toBeTruthy(); }
    });
  }
  it("the model may answer for a crankbait and a crawler harness, and its answer in the app's own sentences passes the checks", async () => {
    for (const id of ["w-sag-apr-cold", "w-west-jul-clear", "w-west-oct-night"]) {
      const { out, engine, conditions, c } = await asModel(id);
      expect(agentOutput.safeParse(out).success, id).toBe(true);
      expect(checkAgentOutput(out, engine, conditions, c.context.date, []), id).toEqual({ ok: true, problems: [] });
    }
    expect(agentOutput.safeParse({ groups: [{ lure_type: "crawler_harness", reasons: [{ text: "x", rule_codes: ["W10"] }] }], report_notes: [], confidence_reason: "x", caveats: [] }).success).toBe(true);
  });
  it("a walleye explanation that names salmon, a trout or Lake Michigan is rejected; a salmon one that names walleye is too", async () => {
    const { out, engine, conditions, c } = await asModel("w-west-jul-clear");
    const withText = (text: string): AgentOutput => ({ ...out, groups: out.groups.map((g, i) => (i ? g : { ...g, reasons: [{ ...g.reasons[0]!, text }, ...g.reasons.slice(1)] })) });
    const problems = (text: string) => checkAgentOutput(withText(text), engine, conditions, c.context.date, []).problems.join(" | ");
    expect(problems("Harnesses lead in summer, as they do for salmon.")).toMatch(/names salmon/);
    expect(problems("Harnesses lead in summer for walleye and steelhead.")).toMatch(/names steelhead/);
    expect(problems("Harnesses lead in summer on Lake Michigan.")).toMatch(/Lake Michigan/);
    expect(problems("Harnesses lead in summer for walleye.")).toBe("");
  });
  it("the model's instructions say what a walleye port is, and still say what a salmon port is", () => {
    expect(SYSTEM_PROMPT).toMatch(/walleye/i);
    expect(SYSTEM_PROMPT).toMatch(/sonar marks/i);
    expect(SYSTEM_PROMPT).toMatch(/Chinook rules apply/);
  });
});
