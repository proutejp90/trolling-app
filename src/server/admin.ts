/**
 * The owner's side of the app. Every function here is called only after the caller's sign-in
 * token has been checked and found in app_admins. Nothing in it is reachable by an angler.
 */
interface Queryable { query: (text: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[]; rowCount?: number | null }> }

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

/**
 * Turns a rule on or off. The next recommendation reads the table, so it takes effect at once.
 * A change bumps the rule's version; setting it to what it already is changes nothing. Null when no rule has that code.
 */
export async function setRuleEnabled(q: Queryable, code: string, enabled: boolean): Promise<AdminRule | null> {
  const { rows } = await q.query(
    `update public.rules set enabled = $2, version = version + (case when enabled is distinct from $2 then 1 else 0 end) where code = $1 returning ${RULE_COLUMNS}`, [code, enabled]);
  return rows[0] ? ruleRow(rows[0]) : null;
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
