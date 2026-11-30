/**
 * The owner's side of the app. Every function here is called only after the caller's sign-in
 * token has been checked and found in app_admins. Nothing in it is reachable by an angler.
 */
import { conditionSchema, evaluate, OPS, RULE_TAGS, type EngineContext, type Rule } from "@recommender/engine";
import { z } from "zod";
import type { Queryable } from "./db";
import { loadRuleset } from "./ruleset";


/** True for a user the app_admins table names. There is no other way to be the owner. */
export async function isAdmin(q: Queryable, userId: string): Promise<boolean> {
  return Boolean((await q.query("select 1 from public.app_admins where user_id = $1", [userId])).rowCount);
}

export interface AdminRule {
  code: string; stage: string; priority: number; tags: string[]; source_note: string; enabled: boolean; version: number;
  when: unknown; recommend: unknown; lakes: string[]; species: string; updated_at: string;
}
const ruleRow = (r: Record<string, unknown>): AdminRule => ({ ...(r as unknown as AdminRule), priority: Number(r.priority), version: Number(r.version), updated_at: new Date(r.updated_at as string).toISOString() });
const RULE_COLUMNS = `code, stage, priority, tags, source_note, enabled, version, "when", recommend, lakes, species, updated_at`;

/** Every rule, in code order (R2 before R10). */
export async function listRules(q: Queryable): Promise<AdminRule[]> {
  const { rows } = await q.query(`select ${RULE_COLUMNS} from public.rules`);
  return rows.map(ruleRow).sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true }));
}

const snapshotOf = (r: AdminRule) => ({ priority: r.priority, when: r.when, recommend: r.recommend, tags: r.tags, source_note: r.source_note, enabled: r.enabled });
type Change = "edited" | "enabled" | "disabled" | "restored" | "before";

/** Keeps one version of a rule. The first time a rule changes, what it was before is kept too. */
async function record(q: Queryable, before: AdminRule, after: AdminRule, change: Change, userId: string | null): Promise<void> {
  const insert = (r: AdminRule, c: Change, by: string | null) => q.query(
    "insert into public.rule_versions (rule_code, version, change, snapshot, changed_by) values ($1, $2, $3, $4::jsonb, $5) on conflict (rule_code, version) do nothing",
    [r.code, r.version, c, JSON.stringify(snapshotOf(r)), by]);
  if (!(await q.query("select 1 from public.rule_versions where rule_code = $1 limit 1", [before.code])).rowCount) await insert(before, "before", null);
  await insert(after, change, userId);
}
const oneRule = async (q: Queryable, code: string) => { const r = (await q.query(`select ${RULE_COLUMNS} from public.rules where code = $1`, [code])).rows[0]; return r ? ruleRow(r) : null; };

/**
 * Turns a rule on or off. The next recommendation reads the table, so it takes effect at once.
 * A change bumps the rule's version and is kept in its history; setting it to what it already is
 * changes nothing. Null when no rule has that code.
 */
export async function setRuleEnabled(q: Queryable, code: string, enabled: boolean, userId: string | null = null): Promise<AdminRule | null> {
  const before = await oneRule(q, code);
  if (!before) return null;
  if (before.enabled === enabled) return before;
  const after = ruleRow((await q.query(`update public.rules set enabled = $2, version = version + 1 where code = $1 returning ${RULE_COLUMNS}`, [code, enabled])).rows[0]!);
  await record(q, before, after, enabled ? "enabled" : "disabled", userId);
  return after;
}

export interface RuleEdit { priority: number; tags: string[]; source_note: string; when: unknown; recommend: Record<string, unknown> }
const editSchema = z.object({
  priority: z.number().int(), tags: z.array(z.enum(RULE_TAGS)).min(1).max(2), source_note: z.string().trim().min(1),
  when: conditionSchema, recommend: z.record(z.unknown()),
}).strict();
const FIELD_ERROR: Record<string, string> = {
  priority: "Priority: enter a whole number.",
  tags: "Evidence: choose one or two of science, reports and lore.",
  source_note: "Source: say where the rule comes from.",
  when: `When: that is not a condition the engine can read. Each test needs a field, an op (${OPS.join(", ")}) and either a value or a threshold.`,
  recommend: "Recommends: this must be an object, in braces.",
};

/** Checks an edit against the engine's own schema for a rule, and says what is wrong in words. A rule's code and stage cannot be edited. */
export function ruleEdit(raw: unknown): { ok: true; value: RuleEdit } | { ok: false; error: string } {
  const parsed = editSchema.safeParse(raw);
  if (parsed.success) return { ok: true, value: raw as RuleEdit };
  const field = String(parsed.error.issues[0]?.path[0] ?? "");
  return { ok: false, error: FIELD_ERROR[field] ?? "Send priority, tags, source_note, when and recommend, and nothing else." };
}

/** The thresholds a condition reads, by name, without any dotted key ("temp_band_f.min" is temp_band_f). */
export function thresholdsIn(when: unknown): string[] {
  const out = new Set<string>();
  const walk = (c: unknown) => {
    if (!c || typeof c !== "object") return;
    const o = c as Record<string, unknown>;
    if (typeof o.threshold === "string") out.add(o.threshold.split(".")[0]!);
    for (const key of ["all", "any"]) if (Array.isArray(o[key])) (o[key] as unknown[]).forEach(walk);
    if (o.not) walk(o.not);
  };
  walk(when);
  return [...out];
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Saves an edit to a rule as a new version. A condition that reads a threshold that does not exist is refused: the engine would skip the rule in silence. */
export async function updateRule(q: Queryable, code: string, raw: unknown, userId: string | null): Promise<{ ok: true; rule: AdminRule } | { ok: false; error: string }> {
  const checked = ruleEdit(raw);
  if (!checked.ok) return checked;
  const edit = { ...checked.value, source_note: checked.value.source_note.trim() };
  const before = await oneRule(q, code);
  if (!before) return { ok: false, error: "No rule with that code." };
  const names = thresholdsIn(edit.when);
  if (names.length) {
    const have = new Set((await q.query("select name from public.thresholds where name = any($1)", [names])).rows.map((r) => r.name as string));
    const missing = names.find((n) => !have.has(n));
    if (missing) return { ok: false, error: `When: there is no threshold named ${missing}.` };
  }
  if (before.priority === edit.priority && same(before.tags, edit.tags) && before.source_note === edit.source_note && same(before.when, edit.when) && same(before.recommend, edit.recommend)) return { ok: true, rule: before };
  const after = ruleRow((await q.query(
    `update public.rules set priority = $2, tags = $3, source_note = $4, "when" = $5::jsonb, recommend = $6::jsonb, version = version + 1 where code = $1 returning ${RULE_COLUMNS}`,
    [code, edit.priority, edit.tags, edit.source_note, JSON.stringify(edit.when), JSON.stringify(edit.recommend)])).rows[0]!);
  await record(q, before, after, "edited", userId);
  return { ok: true, rule: after };
}

export interface RuleVersion { version: number; change: Change; snapshot: ReturnType<typeof snapshotOf>; changed_by: string | null; changed_at: string }
/** A rule's versions, newest first, with who made each change. */
export async function ruleHistory(q: Queryable, code: string): Promise<RuleVersion[]> {
  const { rows } = await q.query(
    `select v.version, v.change, v.snapshot, u.email as changed_by, v.changed_at from public.rule_versions v left join auth.users u on u.id = v.changed_by
     where v.rule_code = $1 order by v.version desc`, [code]);
  return rows.map((r) => ({ version: Number(r.version), change: r.change as Change, snapshot: r.snapshot as RuleVersion["snapshot"], changed_by: (r.changed_by as string | null) ?? null, changed_at: new Date(r.changed_at as string).toISOString() }));
}

/** Puts an older version of a rule back. Nothing is rewound: the old contents become a new version, and the ones between stay in the history. */
export async function restoreRule(q: Queryable, code: string, version: number, userId: string | null): Promise<{ ok: true; rule: AdminRule } | { ok: false; error: string }> {
  const before = await oneRule(q, code);
  if (!before) return { ok: false, error: "No rule with that code." };
  const kept = (await q.query("select snapshot from public.rule_versions where rule_code = $1 and version = $2", [code, version])).rows[0];
  if (!kept) return { ok: false, error: "That version is not in this rule's history." };
  const s = kept.snapshot as RuleVersion["snapshot"];
  const after = ruleRow((await q.query(
    `update public.rules set priority = $2, tags = $3, source_note = $4, "when" = $5::jsonb, recommend = $6::jsonb, enabled = $7, version = version + 1 where code = $1 returning ${RULE_COLUMNS}`,
    [code, s.priority, s.tags, s.source_note, JSON.stringify(s.when), JSON.stringify(s.recommend), s.enabled])).rows[0]!);
  await record(q, before, after, "restored", userId);
  return { ok: true, rule: after };
}

const sampleSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date: use YYYY-MM-DD."),
  clarity: z.enum(["clear", "stained", "murky", "unknown"]).optional(), sky: z.enum(["bright", "overcast", "low_light"]).optional(),
  wind_calm: z.boolean().optional(), mode: z.enum(["offshore", "staging"]).optional(),
  break_depth_ft: z.number().min(0).max(400).optional(), lure_depth_ft: z.number().min(0).max(400).optional(), lines_available: z.number().int().min(1).max(12).optional(),
  upwelling_likely: z.boolean().optional(),
}).strict();
export type Sample = z.infer<typeof sampleSchema>;
export interface TestRun {
  status: string; depth_ft: { min: number; max: number } | null; spread_speed_mph: { min: number; max: number } | null; lines: number;
  setups: { rank: number; lure_type: string; lure_name: string; finish_name: string }[]; fired: string[]; skipped: { code: string; reason: string }[]; notes: string[];
  /** What happened to the rule being looked at, when one was named. */
  rule: { code: string; fired: boolean; why: string | null } | null;
}

/**
 * Runs a sample through the engine with the saved rules, and, when a draft is given, again with
 * that one rule replaced by the draft. Nothing is saved. The sample is conditions the owner
 * types in, with no live data: a break depth stands in for a measured profile.
 */
export async function testRules(q: Queryable, sample: Sample, draft: { code: string; edit: unknown } | null, focus?: string | null): Promise<{ saved: TestRun; draft: TestRun | null }> {
  const parsed = sampleSchema.safeParse(sample);
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message.includes("YYYY") ? "Date: use YYYY-MM-DD." : "That sample has a value the engine cannot read.");
  const ruleset = await loadRuleset(q);
  const s = parsed.data;
  const context: EngineContext = {
    date: s.date, shore: "east", temp_source_level: s.break_depth_ft !== undefined ? 4 : 5,
    ...(s.clarity ? { clarity: s.clarity } : {}), ...(s.sky ? { sky: s.sky } : {}), ...(s.wind_calm !== undefined ? { wind_calm: s.wind_calm } : {}), ...(s.mode ? { mode: s.mode } : {}),
    ...(s.break_depth_ft !== undefined ? { break_depth_ft: s.break_depth_ft } : {}), ...(s.lure_depth_ft !== undefined ? { lure_depth_ft: s.lure_depth_ft } : {}),
    ...(s.lines_available ? { lines_available: s.lines_available } : {}), ...(s.upwelling_likely !== undefined ? { upwelling_likely: s.upwelling_likely } : {}),
  };
  const code = draft?.code ?? focus ?? null;
  const run = (rules: Rule[]): TestRun => {
    const r = evaluate(context, rules, ruleset.thresholds, ruleset.catalog);
    const skip = r.skipped.find((x) => x.code === code), off = code ? rules.find((x) => x.code === code)?.enabled === false : false;
    return {
      status: r.status, depth_ft: r.depth_ft, spread_speed_mph: r.spread_speed_mph, lines: r.lines,
      setups: r.setups.map((x) => ({ rank: x.rank, lure_type: x.lure_type, lure_name: x.lure_name, finish_name: x.finish_name })),
      fired: r.fired.map((f) => f.code), skipped: r.skipped, notes: r.notes,
      rule: code ? { code, fired: r.fired.some((f) => f.code === code), why: r.fired.some((f) => f.code === code) ? null : off ? "the rule is turned off" : skip?.reason ?? "it was not reached for this sample" } : null,
    };
  };
  let withDraft: TestRun | null = null;
  if (draft) {
    const checked = ruleEdit(draft.edit);
    if (!checked.ok) throw new Error(checked.error);
    if (!ruleset.rules.some((r) => r.code === draft.code)) throw new Error("No rule with that code.");
    withDraft = run(ruleset.rules.map((r) => (r.code === draft.code ? { ...r, ...checked.value, tags: checked.value.tags as Rule["tags"], when: checked.value.when as Rule["when"] } : r)));
  }
  return { saved: run(ruleset.rules), draft: withDraft };
}

export interface AdminThreshold { name: string; value: number | { min: number; max: number } | null; unit: string; is_owner_estimate: boolean; note: string; updated_at: string }
const thresholdRow = (r: Record<string, unknown>): AdminThreshold => ({ ...(r as unknown as AdminThreshold), updated_at: new Date(r.updated_at as string).toISOString() });

export async function listThresholds(q: Queryable): Promise<AdminThreshold[]> {
  return (await q.query("select name, value, unit, is_owner_estimate, note, updated_at from public.thresholds order by name")).rows.map(thresholdRow);
}

type Checked = { ok: true; value: AdminThreshold["value"] } | { ok: false; error: string };
/** A threshold is one number, a low and a high number, or empty. Nothing else is stored. */
export function thresholdValue(raw: unknown): Checked {
  if (raw === null) return { ok: true, value: null };
  if (typeof raw === "number") return Number.isFinite(raw) ? { ok: true, value: raw } : { ok: false, error: "Enter a number, or a low and a high number." };
  if (typeof raw === "object" && !Array.isArray(raw)) {
    const o = raw as Record<string, unknown>;
    if (Object.keys(o).length === 2 && typeof o.min === "number" && typeof o.max === "number" && Number.isFinite(o.min) && Number.isFinite(o.max)) {
      return o.min <= o.max ? { ok: true, value: { min: o.min, max: o.max } } : { ok: false, error: "The low end must not be above the high end." };
    }
  }
  return { ok: false, error: "Enter a number, or a low and a high number." };
}

/** Saves a threshold's value. It keeps its shape: a range stays a range and a number a number, because the rules read them differently. */
export async function setThreshold(q: Queryable, name: string, raw: unknown): Promise<{ ok: true; threshold: AdminThreshold } | { ok: false; error: string }> {
  const checked = thresholdValue(raw);
  if (!checked.ok) return checked;
  const had = (await q.query("select value from public.thresholds where name = $1", [name])).rows[0];
  if (!had) return { ok: false, error: "No threshold with that name." };
  const wasRange = had.value !== null && typeof had.value === "object", isRange = checked.value !== null && typeof checked.value === "object";
  if (had.value !== null && checked.value !== null && wasRange !== isRange) return { ok: false, error: wasRange ? "This threshold is a range: give a low and a high number." : "This threshold is one number, not a range." };
  const { rows } = await q.query("update public.thresholds set value = $2::jsonb where name = $1 returning name, value, unit, is_owner_estimate, note, updated_at", [name, JSON.stringify(checked.value)]);
  return { ok: true, threshold: thresholdRow(rows[0]!) };
}

export interface AdminConflict { rule_code: string; finish_name: string; port: string; hits: number; passes: number; anglers: number; last_seen_at: string }
/**
 * Where anglers' own logs have hits on a finish a rule excludes, summed by rule, finish and port.
 * It says how many anglers, never which: the owner reviews the rule, not the angler.
 */
export async function listConflicts(q: Queryable): Promise<AdminConflict[]> {
  const { rows } = await q.query(
    `select c.rule_code, c.finish_name, p.name as port, sum(c.hits)::int as hits, sum(c.passes)::int as passes, count(distinct c.user_id)::int as anglers, max(c.last_seen_at) as last_seen_at
     from public.rule_conflicts c join public.ports p on p.id = c.port_id group by c.rule_code, c.finish_name, p.name order by max(c.last_seen_at) desc`);
  return rows.map((r) => ({ ...(r as unknown as AdminConflict), last_seen_at: new Date(r.last_seen_at as string).toISOString() }));
}

export interface AdminAudit { rule_code: string; conditions: { lure_type?: string; month?: number; depth_band_ft?: string }; expected: string; observed: string; passes: number; anglers: number; built_at: string }
/**
 * Where the combined figures from app anglers disagree with a rule, from last night's rebuild
 * (docs/ACCOUNTS-PRIVACY.md). It names no angler. The owner decides; no rule changes itself.
 */
export async function listAudit(q: Queryable): Promise<AdminAudit[]> {
  const { rows } = await q.query("select rule_code, conditions, expected, observed, passes, anglers, built_at from public.rule_audit order by rule_code, passes desc");
  return rows.map((r) => ({ ...(r as unknown as AdminAudit), built_at: new Date(r.built_at as string).toISOString() }));
}

export interface AdminSubmission { id: string; raw_name: string; lure_type: string; size_text: string | null; color_text: string | null; times_logged: number; anglers: number; status: "new" | "approved" | "merged" | "rejected"; merged_into: string | null; merged_name: string | null; built_at: string }
export interface AdminModel { id: string; name: string; lure_type: string }

/** The catalog review queue: lures anglers who said yes logged that the catalog lacks, most anglers first. It names no angler. */
export async function listSubmissions(q: Queryable): Promise<AdminSubmission[]> {
  const { rows } = await q.query(
    `select s.id, s.raw_name, s.lure_type, s.size_text, s.color_text, s.times_logged, s.anglers, s.status, s.merged_into, s.built_at,
            case when m.id is not null then k.name || ' ' || m.name end as merged_name
     from public.catalog_submissions s left join public.models m on m.id = s.merged_into left join public.makers k on k.id = m.maker_id
     order by (s.status = 'new') desc, s.anglers desc, s.times_logged desc, s.raw_name`);
  return rows.map((r) => ({ ...(r as unknown as AdminSubmission), built_at: new Date(r.built_at as string).toISOString() }));
}

/** Catalog models a queued lure can be merged into, named by maker. */
export async function listModels(q: Queryable): Promise<AdminModel[]> {
  const { rows } = await q.query(`select m.id, k.name || ' ' || m.name as name, m.lure_type from public.models m join public.makers k on k.id = m.maker_id
    where m.active and not m.is_generic and m.name not like '%(placeholder)%' order by k.name, m.name`);
  return rows as unknown as AdminModel[];
}

/**
 * The owner's decision on a queued lure. Approving marks it for the catalog file, which the owner
 * fills in and approves as before: nothing is added to the catalog here. Merging says it is a
 * catalog lure under another name. New puts it back in the queue.
 */
export async function decideSubmission(q: Queryable, id: string, status: AdminSubmission["status"], mergedInto: string | null): Promise<{ ok: true; submission: AdminSubmission } | { ok: false; error: string }> {
  if (!["new", "approved", "merged", "rejected"].includes(status)) return { ok: false, error: "Choose approve, merge, reject or new." };
  if (status === "merged" && !mergedInto) return { ok: false, error: "Choose the catalog lure it is." };
  if (mergedInto && !(await q.query("select 1 from public.models where id = $1", [mergedInto])).rowCount) return { ok: false, error: "That catalog lure is not in the catalog." };
  const done = await q.query(
    `update public.catalog_submissions set status = $2, merged_into = $3, decided_at = case when $2 = 'new' then null else now() end where id = $1 returning id`,
    [id, status, status === "merged" ? mergedInto : null]);
  if (!done.rowCount) return { ok: false, error: "No such lure in the queue. It may have left it at the last rebuild." };
  return { ok: true, submission: (await listSubmissions(q)).find((x) => x.id === id)! };
}
