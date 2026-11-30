import type { EngineResult } from "@recommender/engine";
import type { Explanation } from "./agent/schema";

/** The line said for each finish a combined figure put on a line. Written from the engine's numbers, never by the model. */
export function appAnglersLine(a: EngineResult["app_anglers"][number]): string {
  return `App anglers: ${a.hits} ${a.hits === 1 ? "hit" : "hits"} in ${a.passes} passes on ${a.name}, from ${a.anglers} anglers, in conditions like these. The rules rank it the same as the colors it was chosen over.`;
}

/**
 * Adds the App anglers reasons to an explanation, under the Reports tag. Like the Your log
 * reasons they are attached in code: the language model never words them.
 */
export function withAppAnglers(explanation: Explanation, engine: EngineResult): Explanation {
  const used = engine.app_anglers ?? [];
  if (!used.length || !explanation.groups.length) return explanation;
  return {
    ...explanation,
    groups: explanation.groups.map((g) => {
      const lines = used.filter((a) => a.lure_type === g.lure_type).map(appAnglersLine).filter((text) => !g.reasons.some((r) => r.text === text));
      return lines.length ? { ...g, reasons: [...g.reasons, ...lines.map((text) => ({ text, rule_codes: [], tags: ["reports" as const] }))] } : g;
    }),
  };
}
