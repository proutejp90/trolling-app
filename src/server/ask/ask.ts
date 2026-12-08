/**
 * POST /api/ask (docs/ASK-TERN.md, 2): a plain question in, a short answer out, built only from the lookups.
 * Fast path first (a port, lure or color on its own, no model). Then the limits and the cache. Then a plan of
 * lookups (the model's when it is configured, the keyword router's otherwise), run in parallel; then the answer
 * (the model's if it passes the check, once more if not, else the template). Every question is stored.
 */
import { z } from "zod";
import type { Queryable } from "../db";
import { bundledRuleset, loadRuleset } from "../ruleset";
import { isAdmin } from "../admin";
import { buildCards, checkAnswer, classify, clipWords, findResult, keywordPlan, sourceLine, templateAnswer, type AskCard, type PlanCall, type QuestionKind } from "./answer";
import { isWalleyePort, LOOKUP_INPUTS, LOOKUP_NAMES, newMemo, PRIVATE_LOOKUPS, runLookup, searchCatalog, type LookupCtx, type LookupName, type LookupResult } from "./lookups";
import { portIn, resolvePlaceTime, type PlaceTime } from "./place-time";

export const askInput = z.object({
  question: z.string().trim().min(1).max(300),
  /** The port on screen, if one is open. */
  port: z.string().min(1).max(80).nullish(),
  time_zone: z.string().min(1).max(60).default("America/Detroit"),
  /** Stands in for an angler who is not signed in, for the daily limit and their thumbs. */
  device_id: z.string().min(8).max(80).nullish(),
}).strict();

export interface AskAnswer {
  id: string | null; question: string; kind: QuestionKind; port: string | null; date: string;
  answer: string; emphasis: string[]; source_line: string; cards: AskCard[]; missing: string[]; followups: string[];
  /** "No shared catches here this week: fewer than 5 anglers have shared." */
  footer: string | null;
  check: "passed" | "retried" | "template"; fast: boolean; cached: boolean;
  needs_port?: boolean; sign_in?: boolean; limited?: boolean;
}

/** The model's two jobs, both optional: plan the lookups, then write the answer from their results. */
export type AskRouteCall = (args: { question: string; today: string; port: string | null; timeZone: string; signedIn: boolean; signal: AbortSignal }) => Promise<{ calls: PlanCall[] } | null>;
export type AskAnswerCall = (args: { question: string; kind: QuestionKind; results: LookupResult[]; retryNote?: string; previous?: string; signal: AbortSignal }) => Promise<{ answer: string; emphasis: string[]; missing: string[]; followups: string[] } | null>;
export interface AskDeps {
  db: Queryable | null; now: Date; user: { id: string } | null;
  route?: AskRouteCall | null; write?: AskAnswerCall | null; model?: string | null; timeoutMs?: number;
}

export const normalize = (q: string) => q.toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();
const QUESTION_WORDS = /[?]|\b(what|what's|whats|where|where's|how|how's|when|why|is|are|did|does|should|can|show)\b/i;

function followupsFor(kind: QuestionKind, place: PlaceTime, signedIn: boolean, walleye = false): string[] {
  const port = place.port ?? "my port";
  const own = signedIn ? "Show my log for this" : "Is it fishable tomorrow?";
  // A walleye port has no temperature break to ask after.
  if (walleye || kind === "limits" || kind === "notice" || kind === "depths") {
    const all = [`What's working out of ${port}?`, `How's the water off ${port} today?`, `Is it fishable tomorrow out of ${port}?`];
    return all.filter((_, i) => !(i === 0 && kind === "working") && !(i === 1 && kind === "conditions") && !(i === 2 && kind === "fishable"));
  }
  switch (kind) {
    case "working": return [`Where's the break off ${port} today?`, `Why this setup at ${port} today?`, own];
    case "conditions": return [`What's working out of ${port}?`, `Is it fishable tomorrow out of ${port}?`];
    case "fishable": return [`How's the water off ${port} tomorrow morning?`, `What's working out of ${port}?`];
    case "why": return [`What's working out of ${port}?`, `Where's the break off ${port} today?`];
    case "log": return [`What's working out of ${port}?`];
    case "lures": return [`What's working out of ${port}?`];
    case "setup": return [`Why this setup at ${port} today?`, `What's working out of ${port}?`];
    default: return [];
  }
}

async function limits(q: Queryable | null): Promise<{ signedIn: number; anonymous: number; cacheMinutes: number; maxLookups: number }> {
  const read = new Map<string, number>();
  if (q) for (const r of (await q.query("select name, value from public.thresholds where name like 'ask_%'")).rows) read.set(r.name, Number(r.value));
  return { signedIn: read.get("ask_daily_limit_signed_in") ?? 20, anonymous: read.get("ask_daily_limit_anonymous") ?? 5, cacheMinutes: read.get("ask_cache_minutes") ?? 30, maxLookups: read.get("ask_max_lookups") ?? 4 };
}

async function withTimeout<T>(ms: number, fn: (signal: AbortSignal) => Promise<T>): Promise<T | null> {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try { return await fn(ac.signal); } catch { return null; } finally { clearTimeout(t); }
}

/** Like withTimeout, but says what went wrong: the error's message, and whether the time ran out. */
async function attempt<T>(ms: number, fn: (signal: AbortSignal) => Promise<T>): Promise<{ value: T } | { error: string; timedOut: boolean }> {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try { return { value: await fn(ac.signal) }; } catch (err) {
    return { error: (err instanceof Error ? err.message : String(err)).slice(0, 300), timedOut: ac.signal.aborted };
  } finally { clearTimeout(t); }
}

interface RouteOutcome {
  status: "ok" | "empty" | "refused" | "all_dropped" | "error" | "timeout";
  error?: string;
  /** Dates the model planned that the question's words overrode. */
  corrected?: { lookup: string; from: string; to: string }[];
  dropped: { lookup: string; args: Record<string, unknown>; problem: string }[];
}
/** Why a planned call was turned down, in a line for the admin's review. */
function dropReason(c: PlanCall, signedIn: boolean): string {
  if (!LOOKUP_NAMES.includes(c.lookup)) return `no lookup named ${String(c.lookup)}`;
  if (!signedIn && PRIVATE_LOOKUPS.includes(c.lookup)) return "needs a sign-in";
  const r = LOOKUP_INPUTS[c.lookup].safeParse(c.args);
  return r.success ? "" : r.error.issues.map((i) => `${i.path.join(".") || "arguments"}: ${i.message}`).join("; ").slice(0, 300);
}

/** A short record of what each lookup returned, for review: counts and ranges, never rows. */
function summarize(rs: readonly LookupResult[]): Record<string, unknown> {
  return Object.fromEntries(rs.map((r) => [r.lookup, r.lookup === "get_whats_working" ? { reports: r.data.reports, depth_ft: r.data.depth_ft, shared: Boolean(r.data.shared) }
    : r.lookup === "get_conditions" ? { break: r.data.break, surface: r.data.surface?.temp_f ?? null, waves: r.data.waves?.ft ?? null, alerts: r.data.alerts.length }
    : r.lookup === "get_my_log" ? { passes: r.data.passes, hits: r.data.hits }
    : r.lookup === "search_catalog" ? { hits: r.data.hits.length }
    : r.lookup === "get_my_depths" ? { rows: r.data.rows.length }
    : r.lookup === "get_port_links" ? { link: r.data.link?.jurisdiction ?? null, notices: r.data.notices.filter((n) => n.showing).length }
    : r.lookup === "get_recommendation" ? { status: r.data.status, setups: r.data.setups.length } : {}]));
}

export async function ask(raw: z.input<typeof askInput>, deps: AskDeps): Promise<AskAnswer> {
  const started = Date.now();
  const input = askInput.parse(raw);
  const rules = deps.db ? await loadRuleset(deps.db) : bundledRuleset();
  // The ports this person is offered: a lake in testing is an admin's only, a lake that is off is nobody's.
  const lakeRows = deps.db ? (await deps.db.query("select id, name, admin_only from public.lakes where active order by sort")).rows as { id: string; name: string; admin_only: boolean }[] : [{ id: "michigan", name: "Lake Michigan", admin_only: false }];
  const admin = deps.db && deps.user && lakeRows.some((l) => l.admin_only) ? await isAdmin(deps.db, deps.user.id) : false;
  const lakes = lakeRows.filter((l) => !l.admin_only || admin);
  const offered = rules.ports.filter((p) => lakes.some((l) => l.id === (p.lake ?? "michigan")));
  const portNames = offered.map((p) => p.name);
  // With a second lake offered, a question may name a lake or a basin: its last-used port, else its busiest by trips logged.
  const many = lakes.length > 1 && deps.db;
  const placeCtx = {
    portRows: offered.map((p) => ({ name: p.name, lake: p.lake ?? "michigan", basin: p.basin ?? null })), lakes: lakes.map(({ id, name }) => ({ id, name })),
    lastByLake: many && deps.user ? ((await deps.db!.query("select last_port_by_lake from public.profiles where user_id = $1", [deps.user.id])).rows[0]?.last_port_by_lake ?? {}) as Record<string, string> : {},
    busiest: many ? (await deps.db!.query("select p.name from public.ports p join public.trips t on t.port_id = p.id group by p.name order by count(*) desc, p.name")).rows.map((r) => r.name as string) : [],
  };
  const home = deps.user && deps.db ? (await deps.db.query("select home_port from public.angler_choices where user_id = $1", [deps.user.id])).rows[0]?.home_port ?? null : null;
  const current = input.port && portNames.includes(input.port) ? input.port : null;
  const place = resolvePlaceTime(input.question, { ports: portNames, now: deps.now, timeZone: input.time_zone, current, home, ...placeCtx });
  const asked = offered.find((p) => p.name === place.port);
  // The port decides the fish, and whether it links out for limits and notices. Lake Michigan's ports are as they were.
  const walleye = isWalleyePort(asked), links = Boolean(asked) && (asked!.lake ?? "michigan") !== "michigan";
  const ctx: LookupCtx = { db: deps.db, now: deps.now, user: deps.user, timeZone: input.time_zone, current, home, place: placeCtx, walleye };
  // Today in the angler's time zone. The model is told this, not the question's day: told the question's "tomorrow" as
  // today, it planned the day after (2026-12-02).
  const today = resolvePlaceTime("", { ports: portNames, now: deps.now, timeZone: input.time_zone, current: null, home: null }).date;
  const memo = newMemo(ctx);
  const lim = await limits(deps.db);
  const normalized = normalize(input.question);
  const signedIn = Boolean(deps.user);

  // ---- Fast path: a port, or a lure or color, on its own ----
  let fast: { kind: QuestionKind; plan: PlanCall[] } | null = null;
  const named = portIn(input.question, portNames);
  if (named && normalize(named) === normalized.replace(/\s+port$/, "")) {
    const at = { ...place, port: named, port_from: "question" as const };
    fast = { kind: "working", plan: keywordPlan("working", input.question, at) };
    Object.assign(place, at);
  } else if ((place.port_from === "lake" || place.port_from === "basin") && !QUESTION_WORDS.test(input.question) && normalized.split(" ").length <= 4) {
    // A lake or a basin on its own, like a port on its own.
    fast = { kind: "working", plan: keywordPlan("working", input.question, place) };
  } else if (!QUESTION_WORDS.test(input.question) && normalized.split(" ").length <= 4) {
    const hits = (await searchCatalog({ text: input.question }, await memo.rules(), null, walleye)).hits;
    if (hits.length && (normalized.split(" ").length <= 2 || classify(input.question) === "lures")) fast = { kind: "lures", plan: [{ lookup: "search_catalog", args: { text: input.question } }] };
  }

  const kind: QuestionKind = fast?.kind ?? classify(input.question, { links, walleye });
  // Limits and notices are links, worded by the server alone: no model plans or writes them.
  const linkOnly = kind === "limits" || kind === "notice" || kind === "depths";
  // A salmon or trout question at a walleye port: the port's own fish is answered, and the answer says so first.
  const offTarget = walleye && !linkOnly && /\b(salmon|chinook|kings?|coho|steelhead|trout|lakers?)\b/i.test(input.question)
    ? `${place.port} is a walleye port, so this is for walleye. Waypoint has no salmon or trout numbers there.` : null;
  const base = { question: input.question, kind, port: place.port, date: place.date, cached: false };

  // ---- Limits and the cache (fast-path searches are free and are not cached) ----
  if (!fast && deps.db && (deps.user || input.device_id)) {
    const used = Number((await deps.db.query(
      `select count(*) from public.ask_queries where not fast_path and created_at > $2::timestamptz - interval '1 day' and created_at <= $2::timestamptz and ${deps.user ? "user_id = $1" : "device_id = $1"}`,
      [deps.user?.id ?? input.device_id, deps.now.toISOString()])).rows[0].count);
    if (used >= (signedIn ? lim.signedIn : lim.anonymous)) {
      return { ...base, id: null, answer: `That's ${signedIn ? lim.signedIn : lim.anonymous} questions today, the daily limit${signedIn ? "" : " without signing in"}. Port, lure and color searches still work.`, emphasis: [], source_line: "", cards: [], missing: [], followups: [], footer: null, check: "template", fast: false, limited: true };
    }
  }
  if (kind === "depths" && !signedIn) {
    return { ...base, id: null, answer: "Sign in to see your own depths. Waypoint keeps no dive chart of its own.", emphasis: [], source_line: "", cards: [], missing: [], followups: followupsFor("working", place, false, walleye), footer: null, check: "template", fast: false, sign_in: true };
  }
  if (kind === "log" && !signedIn) {
    return { ...base, id: null, answer: "Sign in to search your log.", emphasis: [], source_line: "", cards: [], missing: [], followups: followupsFor("working", place, false), footer: null, check: "template", fast: false, sign_in: true };
  }
  const portId = place.port ? rules.ports.find((p) => p.name === place.port)?.id ?? null : null;
  if (!fast && kind !== "log" && kind !== "depths" && deps.db) {
    const reuse = (await deps.db.query(
      `select answer, emphasis, cards, missing, followups, source_line, footer, check_status from public.ask_queries
       where normalized = $1 and port_id is not distinct from $2 and not ('get_my_log' = any(lookups_used))
         and created_at >= $3::timestamptz - make_interval(mins => $4) and date_trunc('hour', created_at) = date_trunc('hour', $3::timestamptz)
       order by created_at desc limit 1`, [normalized, portId, deps.now.toISOString(), lim.cacheMinutes])).rows[0];
    if (reuse) {
      return { ...base, id: null, answer: reuse.answer, emphasis: reuse.emphasis, source_line: reuse.source_line, cards: reuse.cards, missing: reuse.missing, followups: reuse.followups, footer: reuse.footer, check: reuse.check_status, fast: false, cached: true };
    }
  }

  // ---- Plan: the model's, else the keyword router's; checked, capped, and private lookups only when signed in ----
  let plan: PlanCall[] = fast?.plan ?? [];
  let routedBy: "fast_path" | "model" | "keywords" = fast ? "fast_path" : "keywords";
  // Why the model's plan was or was not used, kept on the row for review: an error, a timeout, no calls, or calls a lookup's schema turned down.
  let route: RouteOutcome | null = null;
  const usable = (calls: PlanCall[]) => calls.filter((c) => LOOKUP_NAMES.includes(c.lookup) && LOOKUP_INPUTS[c.lookup].safeParse(c.args).success && (signedIn || !PRIVATE_LOOKUPS.includes(c.lookup)));
  if (!fast && !linkOnly && deps.route) {
    const routed = await attempt(deps.timeoutMs ?? 8000, (signal) => deps.route!({ question: input.question, today, port: place.port, timeZone: input.time_zone, signedIn, signal }));
    if ("error" in routed) {
      route = { status: routed.timedOut ? "timeout" : "error", error: routed.error, dropped: [] };
      console.error("ask: the route failed", routed.error);
    } else if (!routed.value?.calls.length) {
      route = { status: routed.value ? "empty" : "refused", dropped: [] };
    } else {
      const kept = usable(routed.value.calls);
      const dropped = routed.value.calls.filter((c) => !kept.includes(c)).map((c) => ({ lookup: String(c.lookup), args: c.args, problem: dropReason(c, signedIn) }));
      // A day the question's words name ("tomorrow", "Saturday") is worked out in code and wins over the model's date.
      const corrected: { lookup: string; from: string; to: string }[] = [];
      const fixed = place.date !== today ? kept.map((c) => {
        const d = (c.args as { date?: unknown }).date;
        if (typeof d !== "string" || d === place.date) return c;
        corrected.push({ lookup: c.lookup, from: d, to: place.date });
        return { ...c, args: { ...c.args, date: place.date } };
      }) : kept;
      route = { status: kept.length ? "ok" : "all_dropped", dropped, ...(corrected.length ? { corrected } : {}) };
      if (kept.length) { plan = fixed; routedBy = "model"; }
    }
  }
  if (!plan.length) plan = keywordPlan(kind, input.question, place);
  plan = usable(plan).slice(0, lim.maxLookups);
  if (!plan.length) {
    return { ...base, id: null, answer: "Which port? Name it in the question, or pick one on Home.", emphasis: [], source_line: "", cards: [], missing: [], followups: portNames.slice(0, 3).map((p) => `What's working out of ${p}?`), footer: null, check: "template", fast: Boolean(fast), needs_port: true };
  }

  // ---- Run ----
  const results = (await Promise.all(plan.map((c) => runLookup(c.lookup, c.args, ctx, memo).catch((err) => { console.error(`ask: ${c.lookup} failed`, err); return null; }))))
    .filter((r): r is LookupResult => r !== null);
  // The answer is checked against the port and day actually looked up.
  const looked = results.find((r) => "port" in (r.input as object) && (r.input as { port?: string }).port);
  const at: PlaceTime = { ...place, port: (looked?.input as { port?: string } | undefined)?.port ?? place.port, date: (results.find((r) => (r.input as { date?: string }).date)?.input as { date?: string } | undefined)?.date ?? place.date };

  // ---- Answer: the model's if it passes the check, once more if not, else the template ----
  const template = templateAnswer(kind, results, at);
  let written: { answer: string; emphasis: string[]; missing: string[]; followups: string[] } | null = null;
  let check: AskAnswer["check"] = "template";
  let problems: string[] = [];
  if (!fast && !linkOnly && !offTarget && deps.write && results.length) {
    const first = await withTimeout(deps.timeoutMs ?? 8000, (signal) => deps.write!({ question: input.question, kind, results, signal }));
    problems = first ? checkAnswer(first.answer, first.emphasis, results, at, portNames) : ["no answer"];
    if (first && !problems.length) { written = first; check = "passed"; }
    else if (first) {
      const second = await withTimeout(deps.timeoutMs ?? 8000, (signal) => deps.write!({ question: input.question, kind, results, signal, previous: JSON.stringify(first), retryNote: `Your answer failed these checks: ${problems.join("; ")}. Use only what the lookups returned.` }));
      const again = second ? checkAnswer(second.answer, second.emphasis, results, at, portNames) : ["no answer"];
      if (second && !again.length) { written = second; check = "retried"; } else problems = again;
    }
  }
  const words = written ?? { ...template, ...(offTarget ? { answer: clipWords(`${offTarget} ${template.answer}`) } : {}), followups: [] };
  const working = findResult(results, "get_whats_working")?.data;
  const answer: Omit<AskAnswer, "id"> = {
    ...base, port: at.port, date: at.date, answer: words.answer, emphasis: words.emphasis.filter((e) => words.answer.includes(e)),
    source_line: sourceLine(results, at), cards: buildCards(results),
    missing: [...new Set([...(offTarget ? [offTarget] : []), ...template.missing, ...(written?.missing ?? [])])].slice(0, 4),
    followups: (written?.followups.length ? written.followups : followupsFor(kind, at, signedIn, walleye)).filter((f) => f.length <= 80).slice(0, 3),
    footer: working?.shared_note ?? null, check, fast: Boolean(fast),
  };

  // ---- Store ----
  let id: string | null = null;
  if (deps.db) {
    try {
      id = (await deps.db.query(
        `insert into public.ask_queries (user_id, device_id, question, normalized, port_id, kind, plan, lookups_used, results_summary, answer, emphasis, cards, missing, followups, source_line, footer, fast_path, check_status, check_problems, model, latency_ms, created_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22) returning id`,
        [deps.user?.id ?? null, deps.user ? null : input.device_id ?? null, input.question, normalized, at.port ? rules.ports.find((p) => p.name === at.port)?.id ?? null : null, kind,
          JSON.stringify({ calls: plan, fast: Boolean(fast), routed_by: routedBy, ...(route ? { route } : {}) }), results.map((r) => r.lookup as LookupName), JSON.stringify(summarize(results)),
          answer.answer, answer.emphasis, JSON.stringify(answer.cards), answer.missing, answer.followups, answer.source_line, answer.footer, Boolean(fast), check, problems, written ? deps.model ?? null : null, Date.now() - started, deps.now.toISOString()])).rows[0].id;
    } catch (err) { console.error("ask: could not store the question", err); }
  }
  return { ...answer, id };
}

/** The angler's thumbs on an answer: their own answers only. */
export async function askFeedback(q: Queryable, v: { id: string; feedback: "up" | "down" | null; user_id: string | null; device_id: string | null }): Promise<boolean> {
  const { rowCount } = await q.query(
    `update public.ask_queries set feedback = $2 where id = $1 and ((user_id is not null and user_id = $3) or (user_id is null and device_id is not null and device_id = $4))`,
    [v.id, v.feedback, v.user_id, v.device_id]);
  return Boolean(rowCount);
}
