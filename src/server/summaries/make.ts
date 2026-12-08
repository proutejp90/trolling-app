/**
 * Makes, checks, caches and stores the conditions brief and the reports digest (docs/AI-SUMMARIES.md).
 *
 * - One model call, checked here; on a failed check, one retry that says what was wrong; after that, or on
 *   any error or timeout, the template. The screens never wait on the model being up.
 * - A brief is shared by every angler at a port for an hour, and remade within the hour only when nothing
 *   is stored; after the hour, only when a reading changed. One written from an angler's probe reading or
 *   clarity answer is theirs alone and is never shared.
 * - A digest is made once a day per port, and again when a new report is validated (its facts change).
 * - Each is stored with its facts, prompt version and model, so a wrong one can be traced.
 */
import { createHash } from "node:crypto";
import { z } from "zod";
import type { Queryable } from "../db";
import { agentConfigured, agentModel, callSummary } from "../agent/client";
import { recommend, recommendInput, type Recommendation } from "../recommend";
import { speciesFor } from "../reports/use";
import { checkBrief, checkDigest } from "./checks";
import { appCatchGroup, briefFacts, digestFacts, surfaceChange, walleyePlace, type BriefFacts, type DigestFacts } from "./facts";
import { BRIEF_SYSTEM, BRIEF_SYSTEM_WALLEYE, DIGEST_SYSTEM, SUMMARY_PROMPT_VERSION, userMessage } from "./prompt";
import { briefOutput, digestOutput, type Brief, type BriefOutput, type Digest, type DigestOutput } from "./schema";
import { templateBrief, templateDigest } from "./template";

export type SummaryCall = (args: { kind: "brief" | "digest"; system: string; user: string; retryNote?: string; previous?: string; signal: AbortSignal }) => Promise<unknown>;
export interface SummaryDeps { db: Queryable | null; now: Date; call?: SummaryCall | null; model?: string | null; user?: { id: string } | null; timeoutMs?: number }

const HOUR = 3_600_000;
/** A template stored because the model failed is retried after this long. */
const TEMPLATE_RETRY_MS = 10 * 60_000;

const hash = (x: unknown) => createHash("sha256").update(JSON.stringify(x)).digest("hex").slice(0, 32);

/** One model call with its checks and one retry. Null when both attempts fail, or on an error or timeout. */
async function write<T>(kind: "brief" | "digest", system: string, facts: unknown, schema: z.ZodType<T>, check: (o: T) => string[], call: SummaryCall, timeoutMs: number): Promise<{ out: T | null; rejections: string[][] }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const rejections: string[][] = [];
  let retryNote: string | undefined, previous: string | undefined;
  try {
    for (let attempt = 1; attempt <= 2; attempt++) {
      const raw = await call({ kind, system, user: userMessage(facts), retryNote, previous, signal: controller.signal });
      const parsed = schema.safeParse(raw);
      const problems = parsed.success ? check(parsed.data) : parsed.error.issues.map((i) => `schema: ${i.path.join(".")} ${i.message}`);
      if (parsed.success && !problems.length) return { out: parsed.data, rejections };
      rejections.push(problems);
      previous = JSON.stringify(raw ?? null);
      retryNote = `Your last answer was rejected by the server's checks. Fix exactly these problems and answer again:\n- ${problems.slice(0, 12).join("\n- ")}`;
    }
  } catch (err) {
    const status = typeof (err as { status?: unknown }).status === "number" ? ` (HTTP ${(err as { status: number }).status})` : "";
    rejections.push([`call failed: ${err instanceof Error ? err.name : "error"}${status}`]);
  } finally {
    clearTimeout(timer);
  }
  if (rejections.length) console.warn(`${kind} summary rejected`, JSON.stringify(rejections));
  return { out: null, rejections };
}

interface Stored { id: string; text: unknown; source: "agent" | "template"; created_at: Date; facts_hash: string; prompt_version: string | null }

async function lookup(q: Queryable, kind: string, portId: string, key: string, userId: string | null, since: Date): Promise<Stored | null> {
  const { rows } = await q.query(
    `select id, text, source, created_at, facts_hash, prompt_version from public.ai_summaries
     where kind = $1 and port_id = $2 and cache_key = $3 and user_id is not distinct from $4 and created_at > $5
     order by created_at desc limit 1`,
    [kind, portId, key, userId, since]);
  return rows[0] ? { ...rows[0], created_at: new Date(rows[0].created_at) } : null;
}

async function store(q: Queryable, row: { kind: string; portId: string; userId: string | null; key: string; factsHash: string; text: unknown; facts: unknown; source: "agent" | "template"; rejections: string[][]; model: string | null; expires: Date }): Promise<string> {
  const { rows } = await q.query(
    `insert into public.ai_summaries (kind, port_id, user_id, cache_key, facts_hash, text, facts, source, passed_checks, rejections, prompt_version, model, expires_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) returning id`,
    [row.kind, row.portId, row.userId, row.key, row.factsHash, JSON.stringify(row.text), JSON.stringify(row.facts), row.source, row.source === "agent",
      JSON.stringify(row.rejections), row.source === "agent" ? SUMMARY_PROMPT_VERSION : null, row.source === "agent" ? row.model : null, row.expires]);
  return rows[0].id;
}

/** The brief as the screens show it, from what the model wrote or the template. */
function briefView(id: string | null, text: BriefOutput | { headline: string }, source: "agent" | "template", f: BriefFacts, version: string | null): Brief {
  const agent = source === "agent" ? (text as BriefOutput) : null;
  const rules = new Map(f.fired_rules.map((r) => [r.code, r.tag]));
  const meaning = agent?.fishing_meaning && f.place === "setup" ? agent.fishing_meaning : null;
  return {
    id, source, headline: text.headline, brief: agent?.brief ?? null, what_changed: agent?.what_changed ?? null,
    fishing_meaning: meaning ? { text: meaning.text, rules: meaning.rule_codes.filter((c) => rules.has(c)).map((code) => ({ code, tag: rules.get(code)! })) } : null,
    label_time: f.day_kind === "today" ? f.readings_at : f.model_run_at ?? f.readings_at,
    label_kind: f.day_kind === "today" || !f.model_run_at ? "reading" : "model_run",
    old_hours: f.readings_old ? f.reading_age_hours : null,
    prompt_version: version,
  };
}

export async function makeBrief(f: BriefFacts, ctx: SummaryDeps & { portId: string | null; personal: string | null; key: string }): Promise<Brief> {
  const call = ctx.call === undefined ? (agentConfigured() ? callSummary : null) : ctx.call;
  const model = ctx.model === undefined ? (agentConfigured() ? agentModel() : null) : ctx.model;
  const userId = ctx.personal && ctx.user ? ctx.user.id : null;
  // The age of the newest reading changes by the minute; what it says (old or not) is part of the facts.
  const { reading_age_hours: _age, ...stable } = f;
  void _age;
  const factsHash = hash(stable);
  if (ctx.db && ctx.portId) {
    const hit = await lookup(ctx.db, "conditions", ctx.portId, ctx.key, userId, new Date(ctx.now.getTime() - 24 * HOUR));
    if (hit) {
      const age = ctx.now.getTime() - hit.created_at.getTime();
      const fresh = hit.facts_hash === factsHash || age < HOUR;
      const retryTemplate = hit.source === "template" && call && age > TEMPLATE_RETRY_MS;
      if (fresh && !retryTemplate) return briefView(hit.id, hit.text as BriefOutput, hit.source, f, hit.prompt_version);
    }
  }
  const { out, rejections } = call && model ? await write("brief", f.walleye ? BRIEF_SYSTEM_WALLEYE : BRIEF_SYSTEM, f, briefOutput, (o) => checkBrief(o, f), call, ctx.timeoutMs ?? 10_000) : { out: null, rejections: [] };
  const text = out ? { ...out, fishing_meaning: f.place === "setup" ? out.fishing_meaning : null } : templateBrief(f);
  const source = out ? "agent" as const : "template" as const;
  const id = ctx.db && ctx.portId
    ? await store(ctx.db, { kind: "conditions", portId: ctx.portId, userId, key: ctx.key, factsHash, text, facts: f, source, rejections, model, expires: new Date(ctx.now.getTime() + HOUR) })
    : null;
  return briefView(id, text, source, f, out ? SUMMARY_PROMPT_VERSION : null);
}

export async function makeDigest(f: DigestFacts, ctx: SummaryDeps & { portId: string | null; key: string }): Promise<Digest> {
  const base = { species: f.species, depth_ft: f.depth_ft, lure_types: f.lure_types, report_count: f.report_count, newest_report: f.newest_report, sources: f.sources };
  // No report in the window: say so, and ask nothing of the model.
  if (!f.report_count) return { id: null, source: "empty", digest: null, ...base };
  const call = ctx.call === undefined ? (agentConfigured() ? callSummary : null) : ctx.call;
  const model = ctx.model === undefined ? (agentConfigured() ? agentModel() : null) : ctx.model;
  const factsHash = hash(f);
  if (ctx.db && ctx.portId) {
    const hit = await lookup(ctx.db, "reports", ctx.portId, ctx.key, null, new Date(ctx.now.getTime() - 24 * HOUR));
    const retryTemplate = hit?.source === "template" && call && ctx.now.getTime() - hit.created_at.getTime() > TEMPLATE_RETRY_MS;
    if (hit && hit.facts_hash === factsHash && !retryTemplate) return { id: hit.id, source: hit.source, digest: (hit.text as DigestOutput).digest, ...base };
  }
  const { out, rejections } = call && model ? await write("digest", DIGEST_SYSTEM, f, digestOutput, (o) => checkDigest(o, f), call, ctx.timeoutMs ?? 10_000) : { out: null, rejections: [] };
  const text = out ?? { digest: templateDigest(f) };
  const source = out ? "agent" as const : "template" as const;
  const id = ctx.db && ctx.portId
    ? await store(ctx.db, { kind: "reports", portId: ctx.portId, userId: null, key: ctx.key, factsHash, text, facts: f, source, rejections, model, expires: new Date(ctx.now.getTime() + 24 * HOUR) })
    : null;
  return { id, source, digest: text.digest, ...base };
}

export const summariesInput = recommendInput.extend({
  /** Home before a setup has no rules to cite; the setup screen does. */
  place: z.enum(["home", "setup"]).default("setup"),
  want: z.array(z.enum(["brief", "digest"])).min(1).max(2).default(["brief"]),
  /** A random id the phone keeps, so a signed-out angler's own brief is never shared. */
  device_id: z.string().min(8).max(64).regex(/^[A-Za-z0-9-]+$/).optional(),
});

/** Both summaries for a port and day. The recommendation is rebuilt here: nothing the browser sends is trusted as engine output. */
export async function summariesFor(raw: z.input<typeof summariesInput>, deps: SummaryDeps): Promise<{ brief: Brief | null; digest: Digest | null }> {
  const { place, want, device_id, ...input } = summariesInput.parse(raw);
  const rec: Recommendation = await recommend(input, { db: deps.db, now: deps.now, store: false, user: deps.user });
  const [brief, digest] = await Promise.all([
    want.includes("brief") ? briefForRec(rec, { date: input.date, place, clarity: input.answers?.clarity, device_id }, deps).then((b) => b.brief) : null,
    want.includes("digest") ? digestForRec(rec, input.date, deps).then((d) => d.digest) : null,
  ]);
  return { brief, digest };
}

/**
 * The brief for a recommendation already built, with its facts. Shared by the summaries route and the lake
 * map, so a port's brief is the same stored one wherever it shows.
 */
export async function briefForRec(rec: Recommendation, input: { date: string; place: "home" | "setup"; clarity?: string; device_id?: string }, deps: SummaryDeps): Promise<{ brief: Brief; facts: BriefFacts }> {
  const portId = rec.conditions.port.id;
  const maxMiles = rec.conditions.limits?.max_miles ?? 25;
  const surface = deps.db && portId && rec.conditions.is_today ? await surfaceChange(deps.db, portId, deps.now, maxMiles).catch(() => null) : null;
  // A walleye port's brief names its lake and basin and its measured chop (docs/LAKES-WALLEYE-SPEC.md, 12).
  const walleye = deps.db && portId && rec.engine.target === "walleye"
    ? await walleyePlace(deps.db, portId, deps.now, maxMiles).catch(() => null) : null;
  const f = briefFacts(rec, { place: input.place, surface, now: deps.now, date: input.date, walleye, clarity_answer: input.clarity ?? null });
  // The angler's own probe reading or clarity answer makes the brief theirs alone.
  const own = rec.temp_source_level === 0 || (input.place === "setup" && Boolean(input.clarity));
  const personal = own ? (deps.user ? `user:${deps.user.id}` : input.device_id ? `device:${input.device_id}` : `once:${deps.now.getTime()}`) : null;
  const key = [input.date, rec.conditions.time_window ?? "now", input.place, rec.engine.target ?? "chinook", f.fired_rules.map((r) => r.code).join(","), personal ?? ""].join("|");
  return { brief: await makeBrief(f, { ...deps, portId, personal, key }), facts: f };
}

/**
 * The digest for a recommendation already built, with the facts behind it: the reports that count for the
 * season's species (or the trout target) and the grouped catches of anglers who share theirs. Shared by
 * the summaries route and the reports screen, so both show the same reports.
 */
export async function digestForRec(rec: Recommendation, date: string, deps: SummaryDeps): Promise<{ digest: Digest; facts: DigestFacts; app: ReturnType<typeof digestFacts>["app"] }> {
  const portId = rec.conditions.port.id;
  const app = deps.db && portId ? await appCatchGroup(deps.db, portId, deps.now).catch(() => null) : null;
  const species = (rec.engine.target ?? "chinook") !== "chinook" ? [rec.engine.target as string, "trout"] : speciesFor(rec.season);
  const facts = digestFacts({ port: rec.conditions.port.name, reports: rec.reports_apply ? rec.reports : [], app, species });
  const digest = await makeDigest(facts, { ...deps, portId, key: [date, species.join(",")].join("|") });
  return { digest, facts, app: facts.app };
}

/** One vote per angler per summary; a second tap changes it. A template, which no AI wrote, takes no vote. */
export async function castVote(q: Queryable, v: { summary_id: string; vote: "up" | "down"; user_id: string | null; device_id: string | null }): Promise<boolean> {
  const { rows } = await q.query("select source from public.ai_summaries where id = $1", [v.summary_id]);
  if (rows[0]?.source !== "agent") return false;
  if (v.user_id) {
    await q.query(
      `insert into public.ai_summary_votes (summary_id, user_id, vote) values ($1, $2, $3)
       on conflict (summary_id, user_id) where user_id is not null do update set vote = excluded.vote`, [v.summary_id, v.user_id, v.vote]);
  } else if (v.device_id) {
    await q.query(
      `insert into public.ai_summary_votes (summary_id, device_id, vote) values ($1, $2, $3)
       on conflict (summary_id, device_id) where user_id is null do update set vote = excluded.vote`, [v.summary_id, v.device_id, v.vote]);
  } else return false;
  return true;
}
