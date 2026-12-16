/**
 * Server-side checks on what the agent wrote. Any failure rejects the whole
 * output: the app retries once, then shows the templated reasons.
 *
 * Lures, finishes, depths, speeds and tags never come from the agent, so they
 * cannot be wrong. What can go wrong is the prose: a number the engine did not
 * produce, a lure or color the setup does not carry, a promise of fish, advice
 * about safety, or a rule cited that did not fire.
 */
import type { EngineResult, SetupLureType } from "@recommender/engine";
import { REASONS, SPEED_CAVEAT, TYPE_NAME, typeName } from "@/lib/reasons";
import type { Conditions } from "../conditions";
import type { AgentOutput, Explanation, ReportRow } from "./schema";
import { codesFor, coldRules, groupsOf, speedReason, tagsOf } from "./template";

export const BANNED = [
  /guarantee/i, /\bwill catch\b/i, /\byou(?:'| wi)ll catch\b/i, /can(?:'|no)t miss/i, /\bsure(?:-| )fire\b/i, /\bsure thing\b/i,
  /\bnever fails?\b/i, /\balways works?\b/i, /\blimit out\b/i, /\bpromise/i, /\bno doubt\b/i, /\bcertain to\b/i, /\bfish will\b/i,
];
export const SAFETY = [
  /\bsafe(?:ly|ty)?\b/i, /\bsmall craft\b/i, /\badvisor(?:y|ies)\b/i, /\bstay (?:in|off|ashore|home)\b/i, /\bhead (?:out|in|back)\b/i,
  /\blife ?jackets?\b/i, /\bnavigat/i, /\bdangerous\b/i, /\bhazard/i, /\bseaworth/i, /\bfog\b/i, /\blightning\b/i,
];
/** Prices and where to buy belong to the Where to buy panel alone (docs/PRICES.md, C4): a reason never states one. */
export const PRICE = [/\$\s?\d/, /\bdollars?\b/i, /\bcents?\b/i, /\bprice[sd]?\b/i, /\bpricing\b/i, /\bcheap(?:er|est)?\b/i, /\bon sale\b/i, /\bbuy(?:ing)?\b/i, /\bin stock\b/i];
/** True when the text names the store, whatever its capitals or punctuation. */
export const namesStore = (text: string, store: string): boolean => {
  const fold = (t: string) => ` ${words(t.replace(/['’]/g, "")).join(" ")} `;
  const name = fold(store);
  return name.trim().length > 0 && fold(text).includes(name);
};
/**
 * Words that name a lure type, a color or a finish. A sentence may use one only where the engine put it.
 * Brown is a base colour too, but it is left off: "brown trout" is a fish the cold-water advice names.
 */
export const TACKLE = [
  "spoon", "spoons", "plug", "plugs", "fly", "flies", "flasher", "flashers", "dodger", "dodgers", "meat", "attractor", "attractors",
  "red", "orange", "yellow", "chartreuse", "green", "blue", "purple", "pink", "silver", "chrome", "gold", "copper", "white", "black",
  "glow", "uv", "ultraviolet", "fluorescent", "firetiger", "ladderback",
  "body", "bait", "baits", "stickbait", "stickbaits", "crankbait", "crankbaits",
];
export const words = (text: string): string[] => text.toLowerCase().match(/[a-z]+/g) ?? [];
export const numbers = (text: string) => (text.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
/**
 * Words that name a fish. A sentence may name only the period's targets (season.targets), "salmon" in general, or a
 * fish named in the sentence of a rule it cites or in a report's own species. Cold-water advice about Chinook, or
 * summer advice about steelhead, is rejected.
 */
export const FISH = ["chinook", "chinooks", "king", "kings", "coho", "cohos", "steelhead", "steelheads", "brown", "browns", "laker", "lakers", "trout", "walleye", "walleyes"];
/** At a walleye port not even "salmon" in general is the fish, and the lake is never Lake Michigan. */
const NOT_AT_A_WALLEYE_PORT = /\blake michigan\b/i;
export const fishWords = (names: readonly string[]) => new Set(names.flatMap((n) => {
  const w = words(n);
  return [...w, ...(w.includes("chinook") ? ["chinooks", "king", "kings"] : []), ...(w.includes("lake") && w.includes("trout") ? ["laker", "lakers"] : []), ...w.map((x) => `${x}s`)];
}));

/** Every number the agent may state: only what the engine and the cached conditions produced. */
export function allowedNumbers(engine: EngineResult, conditions: Conditions, date: string, reports: ReportRow[], alsoFrom: string[] = []): Set<number> {
  const out = new Set<number>();
  const add = (...ns: (number | null | undefined)[]) => ns.forEach((n) => { if (typeof n === "number" && Number.isFinite(n)) { out.add(n); out.add(Math.round(n)); } });
  add(engine.depth_ft?.min, engine.depth_ft?.max, engine.water_depth_ft?.min, engine.water_depth_ft?.max);
  add(engine.spread_speed_mph?.min, engine.spread_speed_mph?.max, engine.lines, engine.setups.length);
  add(engine.attractor_size_in?.min, engine.attractor_size_in?.max);
  for (const s of engine.setups) {
    add(s.speed_mph.min, s.speed_mph.max, s.leader_in);
    for (const n of numbers(`${s.lure_name} ${s.attractor_name ?? ""}`)) add(n);
  }
  for (const type of groupsOf(engine)) add(engine.setups.filter((s) => s.lure_type === type).length);
  add(conditions.surface_station?.distance_mi, conditions.surface_station?.age_minutes, conditions.surface_station ? Math.round(conditions.surface_station.age_minutes / 60) : null);
  add(conditions.water_temp_surface_f, conditions.temp_station?.distance_mi, conditions.age_minutes, conditions.age_minutes === null ? null : Math.round(conditions.age_minutes / 60));
  add(conditions.forecast?.sky_cover_pct, conditions.forecast?.wind_speed_mph, conditions.wind_history.length);
  if (conditions.model) add(Math.round(conditions.model.age_hours), ...conditions.model.points.flatMap((p) => [p.water_depth_ft, p.surface_temp_f, p.break_ft?.min, p.break_ft?.max]));
  add(conditions.wind_history.filter((w) => w.dir_deg >= 315 || w.dir_deg <= 135).length);
  for (const p of conditions.temp_profile ?? []) add(p.depth_ft, p.temp_f);
  add(Number(date.slice(8, 10)), Number(date.slice(0, 4)));
  // Numbers in sentences the server itself wrote and handed to the agent may be repeated.
  for (const text of [...conditions.messages, ...engine.notes, ...engine.dropped_types.map((d) => d.reason), ...alsoFrom]) for (const n of numbers(text)) add(n);
  for (const r of reports) {
    add(r.water_depth_min_ft, r.water_depth_max_ft, r.lure_depth_min_ft, r.lure_depth_max_ft, r.water_temp_f, r.break_depth_ft);
    add(Number(r.report_date.slice(8, 10)), Number(r.report_date.slice(0, 4)));
  }
  return out;
}

export interface CheckResult { ok: boolean; problems: string[] }

export function checkAgentOutput(out: AgentOutput, engine: EngineResult, conditions: Conditions, date: string, reports: ReportRow[], alsoFrom: string[] = [], opts: { ownReading?: boolean; /** Every tracked store's name: none may appear in the prose. */ stores?: readonly string[] } = {}): CheckResult {
  const problems: string[] = [];
  const fired = new Set(engine.fired.map((f) => f.code));
  const types = groupsOf(engine);
  const okNumbers = allowedNumbers(engine, conditions, date, reports, alsoFrom);
  const spreadWords = new Set(engine.setups.flatMap((s) => words(`${typeName(s.lure_type, s.body_style)} ${s.lure_name} ${s.finish_name} ${s.attractor_name ?? ""} ${s.attractor_finish_name ?? ""}`)));
  const droppedWords = new Set(engine.dropped_types.flatMap((d) => words(TYPE_NAME[d.lure_type])));
  const reportWords = new Set(reports.flatMap((r) => words([...r.lures, ...r.colors].join(" "))));
  const plural = (set: Set<string>) => new Set([...set].flatMap((w) => [w, `${w}s`, w.replace(/s$/, ""), w === "fly" ? "flies" : w]));

  const targets = engine.season?.targets ?? ["Chinook"];
  const walleyePort = engine.target === "walleye";
  const reportFish = reports.map((r) => r.species.replace(/_/g, " "));
  const prose = (label: string, text: string, tackleAllowed: Set<string>, alsoFish: readonly string[] = []) => {
    const fish = fishWords([...targets, ...alsoFish]);
    for (const w of words(text)) if ((FISH.includes(w) || (walleyePort && w === "salmon")) && !fish.has(w)) problems.push(`${label}: names ${w}, which is not a target this time of year`);
    if (walleyePort && NOT_AT_A_WALLEYE_PORT.test(text)) problems.push(`${label}: names Lake Michigan, which is not this port's lake`);
    for (const n of numbers(text)) if (!okNumbers.has(n)) problems.push(`${label}: states ${n}, which the engine did not produce`);
    for (const re of BANNED) if (re.test(text)) problems.push(`${label}: promises a catch (${re.source})`);
    for (const re of SAFETY) if (re.test(text)) problems.push(`${label}: gives safety or navigation advice (${re.source})`);
    for (const re of PRICE) if (re.test(text)) problems.push(`${label}: mentions a price or buying (${re.source})`);
    for (const store of opts.stores ?? []) if (namesStore(text, store)) problems.push(`${label}: names a store`);
    const allowed = plural(tackleAllowed);
    for (const w of words(text)) if (TACKLE.includes(w) && !allowed.has(w)) problems.push(`${label}: mentions "${w}", which is not part of this setup`);
  };

  // Groups: exactly the lure types in the spread, each once.
  const seen = out.groups.map((g) => g.lure_type);
  if (new Set(seen).size !== seen.length || seen.length !== types.length || !types.every((t) => (seen as string[]).includes(t))) {
    problems.push(`groups must be exactly ${types.join(", ") || "none"}; got ${seen.join(", ") || "none"}`);
  }
  for (const g of out.groups) {
    const groupCodes = new Set(codesFor(engine, g.lure_type as SetupLureType));
    const groupWords = new Set(engine.setups.filter((s) => s.lure_type === g.lure_type).flatMap((s) => words(`${typeName(s.lure_type, s.body_style)} ${s.lure_name} ${s.finish_name} ${s.attractor_name ?? ""} ${s.attractor_finish_name ?? ""}`)));
    for (const [i, r] of g.reasons.entries()) {
      const label = `${g.lure_type} reason ${i + 1}`;
      for (const code of r.rule_codes) {
        if (!fired.has(code)) problems.push(`${label}: cites ${code}, which did not fire`);
        else if (!groupCodes.has(code)) problems.push(`${label}: cites ${code}, which did not shape this setup`);
      }
      // One reason, one evidence tag: rules with different evidence cannot share a sentence.
      const tagSets = new Set(r.rule_codes.filter((c) => fired.has(c)).map((c) => tagsOf(engine, c).join("+")));
      if (tagSets.size > 1) problems.push(`${label}: mixes rules with different evidence tags (${r.rule_codes.join(", ")})`);
      const ruleWords = new Set(r.rule_codes.flatMap((c) => words(REASONS[c] ?? "")));
      prose(label, r.text, new Set([...groupWords, ...ruleWords, ...droppedWords]), r.rule_codes.map((c) => REASONS[c] ?? ""));
    }
  }
  // Outside the per-lure reasons, the agent may also name a lure type the engine considered and left out.
  const anywhere = new Set([...spreadWords, ...droppedWords]);
  prose("confidence reason", out.confidence_reason, anywhere);
  // A depth from NOAA's lake model must be called modeled, or a forecast, in the one place the source is said.
  // In cold water the depth is the cold-water rules' own, whatever the model says, so that check does not apply there.
  const coldDepth = Boolean(engine.season?.cold) && engine.depth_source !== "angler";
  if (conditions.temp_source_level === "1m" && !coldDepth && !/model|forecast/i.test(out.confidence_reason)) problems.push("confidence reason: the depth is modeled and the reason does not say so");
  // A depth from the angler's own probe reading must be called theirs, in the same place.
  if (opts.ownReading && !(/\byour\b/i.test(out.confidence_reason) && /probe|reading/i.test(out.confidence_reason))) problems.push("confidence reason: the depth is from the angler's own probe reading and the reason does not say so");
  out.caveats.forEach((c, i) => prose(`caveat ${i + 1}`, c, anywhere));
  const reportDates = new Set(reports.map((r) => r.report_date));
  out.report_notes.forEach((n, i) => {
    if (!reportDates.has(n.report_date)) problems.push(`report note ${i + 1}: cites a report dated ${n.report_date} that was not provided`);
    prose(`report note ${i + 1}`, n.text, new Set([...anywhere, ...reportWords]), reportFish);
  });
  if (/[!]/.test(JSON.stringify(out))) problems.push("uses an exclamation mark");
  return { ok: problems.length === 0, problems };
}

/** Attaches the engine's tags and the server's own lines to checked agent prose. */
export function assemble(out: AgentOutput, engine: EngineResult, meta: { prompt_version: string; model: string }, reports: ReportRow[] = []): Explanation {
  return {
    source: "agent", ...meta,
    groups: groupsOf(engine).map((type) => {
      const g = out.groups.find((x) => x.lure_type === type)!;
      const speed = speedReason(type, coldRules(engine), (engine.target ?? "chinook") !== "chinook");
      return {
        lure_type: type,
        reasons: [...g.reasons.map((r) => ({ text: r.text, rule_codes: r.rule_codes, tags: tagsOf(engine, r.rule_codes[0]!) })), ...(speed ? [speed] : [])],
      };
    }),
    // Whether a report agrees is the app's finding, not the agent's: the flag is set from the verdict worked out
    // in code, and a note on a report with no verdict either way is dropped.
    report_notes: reports.some((r) => r.verdict !== undefined)
      ? out.report_notes.flatMap((n) => { const v = reports.find((r) => r.report_date === n.report_date)?.verdict; return v ? [{ ...n, agrees: v === "agrees" }] : []; })
      : out.report_notes,
    confidence_reason: out.confidence_reason,
    // The fixed line about speed at the lure is always present, whatever the agent wrote.
    caveats: [SPEED_CAVEAT, ...out.caveats.filter((c) => c !== SPEED_CAVEAT)],
  };
}
