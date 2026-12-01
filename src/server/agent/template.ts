/** Templated explanation: used first on every result, and whenever the agent is unavailable or fails a check. */
import type { EngineResult, SetupLureType, Tag } from "@recommender/engine";
import { COLD_SPEED_REASON, REASONS, SPEED_CAVEAT, TYPE_SPEED_REASON } from "@/lib/reasons";
import type { Conditions } from "../conditions";
import { seasonNote, templateNote } from "../reports/use";
import type { Explanation, Reason, ReportRow } from "./schema";

export const groupsOf = (engine: EngineResult): SetupLureType[] => [...new Set(engine.setups.map((s) => s.lure_type))];
export const codesFor = (engine: EngineResult, type: SetupLureType): string[] =>
  [...new Set(engine.setups.filter((s) => s.lure_type === type).flatMap((s) => s.rule_codes))];
export const tagsOf = (engine: EngineResult, code: string): Tag[] => engine.fired.find((f) => f.code === code)?.tags ?? ["lore"];

/** The speed reason for types whose speed comes from a threshold, not a rule. Always written by the server. */
/** Whether the cold-water Chinook-season rules built the spread: cold water, with no trout target. */
export const coldRules = (engine: EngineResult): boolean => Boolean(engine.season?.cold) && (engine.target ?? "chinook") === "chinook";

/** A trout target's own speed rules say why for every lure type, so no fixed line is added. */
export const speedReason = (type: SetupLureType, cold = false, trout = false): Reason | null =>
  trout ? null : type === "plug" ? (cold ? { text: COLD_SPEED_REASON.text, rule_codes: [], tags: COLD_SPEED_REASON.tags } : null) : { text: TYPE_SPEED_REASON[type].text, rule_codes: [], tags: TYPE_SPEED_REASON[type].tags };

/** Where the fish are this time of year. Where the data came from is left to the confidence reason. */
export function conditionsSummary(engine: EngineResult): string {
  return REASONS[engine.fired.find((f) => f.stage === "location")?.code ?? ""] ?? "";
}

export function templateExplanation(engine: EngineResult, _conditions: Conditions, confidenceReason: string, reports: ReportRow[] = []): Explanation {
  return {
    source: "template", prompt_version: null, model: null,
    conditions_summary: conditionsSummary(engine),
    groups: groupsOf(engine).map((type) => {
      const cold = coldRules(engine);
      const speed = speedReason(type, cold, (engine.target ?? "chinook") !== "chinook");
      // In cold water the summer plug-speed rules lend their ranges only. Their sentences are about staging and offshore Chinook, so they are not said.
      const said = (c: string) => Boolean(REASONS[c]) && !(cold && engine.fired.find((f) => f.code === c)?.stage === "speed");
      return {
        lure_type: type,
        reasons: [
          ...codesFor(engine, type).filter(said).map((c) => ({ text: REASONS[c]!, rule_codes: [c], tags: tagsOf(engine, c) })),
          ...(speed ? [speed] : []),
        ],
      };
    }),
    // One note per report that agrees or conflicts, in the app's own words.
    // In the Chinook season, one note per report that agrees or conflicts. In the cold season every report used is noted
    // with its species, since it may be the only current word there is; it carries a verdict only when it has one.
    report_notes: engine.season.cold || (engine.target ?? "chinook") !== "chinook"
      ? reports.map((r) => ({ text: seasonNote({ ...r, distance_mi: 0 }), report_date: r.report_date, agrees: r.verdict ? r.verdict === "agrees" : null }))
      : reports.flatMap((r) => (r.verdict ? [{ text: templateNote({ ...r, verdict: r.verdict }), report_date: r.report_date, agrees: r.verdict === "agrees" }] : [])),
    confidence_reason: confidenceReason,
    caveats: [SPEED_CAVEAT],
  };
}
