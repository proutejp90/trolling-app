/**
 * Ask Waypoint's model calls. Kept apart from src/server/agent/client.ts because Ask's prompt reads the lookups, which
 * read the recommendation, which reads the agent client: importing it from there made a cycle.
 */
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { agentModel, thinkingFor } from "../agent/client";
import type { AskAnswerCall, AskRouteCall } from "./ask";
import type { PlanCall } from "./answer";
import { ANSWER_SYSTEM, answerUser, answerWire, argsFor, ROUTE_SYSTEM, routeUser, routeWire } from "./prompt";

let client: Anthropic | null = null;

/**
 * Ask Waypoint's two calls (docs/ASK-TERN.md, 2): routing a question into lookups, then wording the answer from their
 * results. Both are short and latency sensitive, so effort is low; the plan is checked against each lookup's schema
 * and the answer against the results, in src/server/ask.
 */
export const callAskRoute: AskRouteCall = async ({ question, today, port, timeZone, signedIn, signal }) => {
  client ??= new Anthropic({ maxRetries: 0 });
  const response = await client.messages.parse(
    {
      model: agentModel(), max_tokens: 1000, ...thinkingFor(agentModel()),
      system: [{ type: "text", text: ROUTE_SYSTEM, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: routeUser({ question, today, port, timeZone, signedIn }) }],
      output_config: { effort: "low", format: zodOutputFormat(routeWire) },
    },
    { signal },
  );
  if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens" || !response.parsed_output) return null;
  const year = Number(today.slice(0, 4)) || new Date().getFullYear();
  const calls = response.parsed_output.calls.map((c) => ({ lookup: c.lookup as PlanCall["lookup"], args: argsFor(c.lookup, c.args, year) }));
  return { calls };
};

export const callAskAnswer: AskAnswerCall = async ({ question, kind, results, retryNote, previous, signal }) => {
  client ??= new Anthropic({ maxRetries: 0 });
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: answerUser({ question, kind, results }) }];
  if (retryNote && previous) messages.push({ role: "assistant", content: previous }, { role: "user", content: retryNote });
  const response = await client.messages.parse(
    {
      model: agentModel(), max_tokens: 1500, ...thinkingFor(agentModel()),
      system: [{ type: "text", text: ANSWER_SYSTEM, cache_control: { type: "ephemeral" } }],
      messages,
      output_config: { effort: "low", format: zodOutputFormat(answerWire) },
    },
    { signal },
  );
  if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") return null;
  return response.parsed_output;
};
