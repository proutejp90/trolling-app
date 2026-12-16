/** The Anthropic API call. Server-only: the key is read from the environment and never reaches the client. */
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { agentWire } from "./schema";
import { briefWire, digestWire } from "../summaries/schema";
import type { SummaryCall } from "../summaries/make";
import type { ModelCall } from "./explain";
import { extractedWalleyeWire, extractedWire, type ExtractCall } from "../reports/extract";
import { voiceWire, voiceWireWalleye, type VoiceModelCall } from "../voice/model";
import { recapWire, type RecapCall } from "../recap/make";
import { matchWire, type MatchCall } from "../prices/match";

/** The model name lives in an env var, as the spec asks. Opus 5.5 is the default. */
export const agentModel = () => process.env.ANTHROPIC_MODEL || "claude-opus-5-5";
export const agentConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY);

/**
 * Thinking adds seconds to a short, tightly specified writing task whose output is checked anyway.
 * Haiku 5.5 accepts thinking off at this effort; Opus 5.5 rejects it, so there the setting is left alone.
 */
export const thinkingFor = (model: string): { thinking?: { type: "disabled" } } =>
  model.startsWith("claude-haiku-5-5") ? { thinking: { type: "disabled" } } : {};

let client: Anthropic | null = null;

export const callModel: ModelCall = async ({ system, user, retryNote, previous, signal }) => {
  client ??= new Anthropic({ maxRetries: 0 }); // a slow retry is worse than the templated fallback
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: user }];
  if (retryNote && previous) messages.push({ role: "assistant", content: previous }, { role: "user", content: retryNote });
  const response = await client.messages.parse(
    {
      model: agentModel(),
      max_tokens: 4000,
      ...thinkingFor(agentModel()),
      // The instructions and examples never change between requests, so they are cached.
      system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
      messages,
      // A short, well-specified writing task: low effort keeps it inside the latency target.
      output_config: { effort: "low", format: zodOutputFormat(agentWire) },
    },
    { signal },
  );
  // A refusal or a cut-off answer is treated like any other failure: the templated reasons are shown.
  if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") return null;
  return response.parsed_output;
};

/**
 * The model that reads fishing reports. It runs a handful of times a week with nobody waiting, and a
 * misread depth feeds recommendations for three weeks, so it does not follow ANTHROPIC_MODEL, which
 * may be set to a faster model to keep explanations quick. Set ANTHROPIC_EXTRACT_MODEL to change it.
 */
export const extractModel = () => process.env.ANTHROPIC_EXTRACT_MODEL || "claude-opus-5-5";

/** The report extraction call: its own prompt and output shape. */
export const callExtract: ExtractCall = async ({ system, user, signal, target }) => {
  client ??= new Anthropic({ maxRetries: 0 });
  const response = await client.messages.parse(
    {
      // Reading a report is done once a week with nobody waiting, so the model is left to think.
      model: extractModel(), max_tokens: 4000,
      system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: user }],
      output_config: { effort: "medium", format: zodOutputFormat(target === "walleye" ? extractedWalleyeWire : extractedWire) },
    },
    { signal },
  );
  if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") return null;
  return response.parsed_output;
};

/** The summaries' call: the brief or the digest, each with its own output shape (docs/AI-SUMMARIES.md). */
export const callSummary: SummaryCall = async ({ kind, system, user, retryNote, previous, signal }) => {
  client ??= new Anthropic({ maxRetries: 0 });
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: user }];
  if (retryNote && previous) messages.push({ role: "assistant", content: previous }, { role: "user", content: retryNote });
  const response = await client.messages.parse(
    {
      model: agentModel(), max_tokens: 1500, ...thinkingFor(agentModel()),
      system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
      messages,
      output_config: { effort: "low", format: zodOutputFormat(kind === "brief" ? briefWire : digestWire) },
    },
    { signal },
  );
  if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") return null;
  return response.parsed_output;
};

/**
 * Voice logging's call (docs/VOICE-AND-RECAP.md): one short spoken sentence into log actions. Small and latency
 * sensitive (someone may have a fish on), so effort is low; what comes back is checked in src/server/voice/model.ts.
 */
export const callVoice: VoiceModelCall = async ({ system, user, signal, walleye }) => {
  client ??= new Anthropic({ maxRetries: 0 });
  const response = await client.messages.parse(
    {
      model: agentModel(), max_tokens: 2000, ...thinkingFor(agentModel()),
      system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: user }],
      output_config: { effort: "low", format: zodOutputFormat(walleye ? voiceWireWalleye : voiceWire) },
    },
    { signal },
  );
  if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") return null;
  return response.parsed_output;
};

/** The trip recap's call (docs/VOICE-AND-RECAP.md, part 2): one a trip, checked in src/server/recap/make.ts. */
export const callRecap: RecapCall = async ({ system, user, signal }) => {
  client ??= new Anthropic({ maxRetries: 0 });
  const response = await client.messages.parse(
    {
      model: agentModel(), max_tokens: 3000, ...thinkingFor(agentModel()),
      system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: user }],
      output_config: { effort: "low", format: zodOutputFormat(recapWire) },
    },
    { signal },
  );
  if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") return null;
  return response.parsed_output;
};

/**
 * The model that matches store listings to the catalog (docs/PRICES.md, B2). It runs in a job with nobody waiting
 * and a wrong match shows an angler the wrong price, so like report reading it does not follow ANTHROPIC_MODEL,
 * which may be set to a faster model. Set ANTHROPIC_MATCH_MODEL to change it.
 */
export const priceMatchModel = () => process.env.ANTHROPIC_MATCH_MODEL || "claude-opus-5-5";

/**
 * The scheduled matching job asks the model only once the owner has turned it on (PRICE_MATCH_MODEL=on): it spends
 * money with nobody asking, and its precision is measured with `npm run evals:prices` first.
 */
export const priceMatchOn = () => agentConfigured() && process.env.PRICE_MATCH_MODEL === "on";

/** One listing against its candidates: an id from the list or null, and a confidence. Checked in src/server/prices/match.ts. */
export const callPriceMatch: MatchCall = async ({ system, user, signal }) => {
  client ??= new Anthropic({ maxRetries: 0 });
  const response = await client.messages.parse(
    {
      model: priceMatchModel(), max_tokens: 2000,
      system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: user }],
      output_config: { effort: "low", format: zodOutputFormat(matchWire) },
    },
    { signal },
  );
  if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") return null;
  return response.parsed_output;
};
