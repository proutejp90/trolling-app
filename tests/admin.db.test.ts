/** Phase 6, part one: the owner's admin functions. Only an admin gets in; a disabled rule changes the next recommendation with no deploy. */
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { isAdmin, listConflicts, listRules, listThresholds, restoreRule, ruleEdit, ruleHistory, setRuleEnabled, setThreshold, testRules, thresholdsIn, thresholdValue, updateRule } from "../src/server/admin";
import { recommend } from "../src/server/recommend";

const url = process.env.DATABASE_URL;

describe("thresholdValue", () => {
  it("takes a number, a range, or nothing, and refuses anything else", () => {
    expect(thresholdValue(20)).toEqual({ ok: true, value: 20 });
    expect(thresholdValue({ min: 42, max: 55 })).toEqual({ ok: true, value: { min: 42, max: 55 } });
    expect(thresholdValue(null)).toEqual({ ok: true, value: null });
    expect(thresholdValue({ min: 60, max: 55 })).toEqual({ ok: false, error: "The low end must not be above the high end." });
    for (const bad of ["20", NaN, Infinity, { min: 1 }, { min: "1", max: 2 }, [1, 2], true, { min: 1, max: 2, extra: 3 }]) expect(thresholdValue(bad).ok).toBe(false);
  });
});

describe.skipIf(!url)("admin", () => {
  let db: pg.Client;
  const owner = randomUUID(), angler = randomUUID();
  const now = new Date("2026-08-10T15:00:00Z");
  const restore: { rules: { code: string; enabled: boolean; version: number }[]; thresholds: { name: string; value: unknown }[] } = { rules: [], thresholds: [] };
  beforeAll(async () => {
    db = new pg.Client({ connectionString: url }); await db.connect();
    restore.rules = (await db.query("select code, enabled, version from public.rules")).rows;
    restore.thresholds = (await db.query("select name, value from public.thresholds")).rows;
  });
  afterAll(async () => {
    for (const r of restore.rules) await db.query("update public.rules set enabled = $2, version = $3 where code = $1", [r.code, r.enabled, r.version]);
    for (const t of restore.thresholds) await db.query("update public.thresholds set value = $2::jsonb where name = $1", [t.name, JSON.stringify(t.value)]);
    await db.query("delete from auth.users where email like 'admin-test-%'");
    await db.end();
  });
  beforeEach(async () => {
    await db.query("delete from auth.users where email like 'admin-test-%'");
    await db.query("truncate public.observations, public.model_points cascade");
    await db.query("insert into auth.users (id, email) values ($1, 'admin-test-owner@example.com'), ($2, 'admin-test-angler@example.com')", [owner, angler]);
    await db.query("insert into public.app_admins (user_id) values ($1)", [owner]);
  });
  const ask = () => recommend({ port: "Muskegon", date: "2026-08-10", time_of_day: "day", answers: { clarity: "clear", sky: "bright", wind: "breezy", mode: "offshore" } }, { db, now, store: false });

  it("knows the owner from everyone else", async () => {
    expect(await isAdmin(db, owner)).toBe(true);
    expect(await isAdmin(db, angler)).toBe(false);
    expect(await isAdmin(db, randomUUID())).toBe(false);
  });

  it("lists every rule with what it says, its tags and whether it is on", async () => {
    const rules = await listRules(db);
    expect(rules.length).toBeGreaterThan(15);
    expect(rules.find((r) => r.code === "R11")).toMatchObject({ code: "R11", stage: "color", enabled: true, tags: expect.any(Array), source_note: expect.any(String), when: expect.any(Object), recommend: expect.any(Object), version: expect.any(Number) });
    expect(rules.map((r) => r.code)).toEqual([...rules.map((r) => r.code)].sort((a, b) => a.localeCompare(b, "en", { numeric: true })));
  });

  it("a disabled rule stops firing in the next recommendation, with no deploy, and comes back when enabled", async () => {
    const before = await ask();
    const fired = before.engine.fired.find((f) => f.stage === "color" || f.stage === "presentation")!;
    const v = (await listRules(db)).find((r) => r.code === fired.code)!.version;
    expect(await setRuleEnabled(db, fired.code, false)).toMatchObject({ code: fired.code, enabled: false, version: v + 1 });
    const after = await ask();
    expect(after.engine.fired.map((f) => f.code)).not.toContain(fired.code);
    expect(await setRuleEnabled(db, fired.code, true)).toMatchObject({ enabled: true, version: v + 2 });
    expect((await ask()).engine.fired.map((f) => f.code)).toContain(fired.code);
    // Setting it to what it already is changes nothing, version included. A code that does not exist is not found.
    expect(await setRuleEnabled(db, fired.code, true)).toMatchObject({ version: v + 2 });
    expect(await setRuleEnabled(db, "R999", false)).toBeNull();
  });

  it("lists thresholds with the owner's estimates marked, and saves a new value the next recommendation reads", async () => {
    const all = await listThresholds(db);
    expect(all.find((t) => t.name === "murky_factor")).toMatchObject({ is_owner_estimate: true });
    expect(all.find((t) => t.name === "upwelling_wind_hours")).toMatchObject({ is_owner_estimate: true });
    expect(all.find((t) => t.name === "min_personal_passes")).toMatchObject({ value: 20, unit: "passes" });
    expect(await setThreshold(db, "default_lines", 6)).toMatchObject({ ok: true, threshold: { name: "default_lines", value: 6 } });
    expect((await ask()).engine.lines).toBe(6);
    expect(await setThreshold(db, "temp_band_f", { min: 44, max: 56 })).toMatchObject({ ok: true, threshold: { value: { min: 44, max: 56 } } });
    expect(await setThreshold(db, "default_lines", "six")).toEqual({ ok: false, error: "Enter a number, or a low and a high number." });
    expect(await setThreshold(db, "no_such_threshold", 1)).toEqual({ ok: false, error: "No threshold with that name." });
    // A number cannot replace a range, or a range a number: the rules read them differently.
    expect(await setThreshold(db, "temp_band_f", 50)).toEqual({ ok: false, error: "This threshold is a range: give a low and a high number." });
    expect(await setThreshold(db, "default_lines", { min: 1, max: 2 })).toEqual({ ok: false, error: "This threshold is one number, not a range." });
  });

  it("lists what anglers' logs and the rules disagree on, without saying whose log", async () => {
    const port = (await db.query("select id from public.ports where name = 'Muskegon'")).rows[0].id;
    const finish = (await db.query("select id, maker_color_name from public.colorways limit 1")).rows[0];
    await db.query("insert into public.rule_conflicts (rule_code, finish_id, finish_name, user_id, port_id, hits, passes) values ('R11', $1, $2, $3, $4, 3, 6)", [finish.id, finish.maker_color_name, angler, port]);
    const list = await listConflicts(db);
    expect(list).toEqual([expect.objectContaining({ rule_code: "R11", finish_name: finish.maker_color_name, port: "Muskegon", hits: 3, passes: 6, anglers: 1 })]);
    expect(JSON.stringify(list)).not.toContain(angler);
  });
});

describe("ruleEdit", () => {
  const ok = { priority: 40, tags: ["science", "lore"], source_note: "A note.", when: { field: "sky", op: "eq", value: "bright" }, recommend: { rank_first_finishes: ["glow"] } };
  it("takes a whole edit and refuses a broken one in words", () => {
    expect(ruleEdit(ok)).toEqual({ ok: true, value: ok });
    expect(ruleEdit({ ...ok, tags: [] })).toEqual({ ok: false, error: "Evidence: choose one or two of science, reports and lore." });
    expect(ruleEdit({ ...ok, tags: ["science", "reports", "lore"] }).ok).toBe(false);
    expect(ruleEdit({ ...ok, tags: ["your_log"] }).ok).toBe(false); // a rule cannot carry the angler's tag
    expect(ruleEdit({ ...ok, priority: 4.5 })).toEqual({ ok: false, error: "Priority: enter a whole number." });
    expect(ruleEdit({ ...ok, source_note: "  " })).toEqual({ ok: false, error: "Source: say where the rule comes from." });
    expect(ruleEdit({ ...ok, when: { field: "sky", op: "is", value: "bright" } })).toEqual({ ok: false, error: "When: that is not a condition the engine can read. Each test needs a field, an op (eq, ne, in, not_in, gt, gte, lt, lte, contains) and either a value or a threshold." });
    expect(ruleEdit({ ...ok, when: { field: "sky", op: "eq", value: "bright", threshold: "x" } }).ok).toBe(false);
    expect(ruleEdit({ ...ok, recommend: ["glow"] })).toEqual({ ok: false, error: "Recommends: this must be an object, in braces." });
    expect(ruleEdit({ ...ok, code: "R99" }).ok).toBe(false); // nothing but the five fields
  });
  it("names the thresholds a condition reads, without their dotted keys", () => {
    expect(thresholdsIn({ all: [{ field: "a", op: "gt", threshold: "glow_lead_ft" }, { not: { any: [{ field: "t", op: "lt", threshold: "temp_band_f.min" }, { field: "x", op: "eq", value: 1 }] } }] })).toEqual(["glow_lead_ft", "temp_band_f"]);
  });
});

describe.skipIf(!url)("admin: editing a rule, its history, and the test panel", () => {
  let db: pg.Client;
  const owner = randomUUID();
  let keep: Record<string, unknown>[];
  beforeAll(async () => {
    db = new pg.Client({ connectionString: url }); await db.connect();
    keep = (await db.query(`select code, priority, "when", recommend, tags, source_note, enabled, version from public.rules`)).rows;
  });
  afterAll(async () => {
    await db.query("delete from public.rule_versions");
    for (const r of keep) await db.query(`update public.rules set priority = $2, "when" = $3::jsonb, recommend = $4::jsonb, tags = $5, source_note = $6, enabled = $7, version = $8 where code = $1`, [r.code, r.priority, JSON.stringify(r.when), JSON.stringify(r.recommend), r.tags, r.source_note, r.enabled, r.version]);
    await db.query("delete from auth.users where email = 'admin-test-editor@example.com'");
    await db.end();
  });
  beforeEach(async () => {
    await db.query("delete from public.rule_versions");
    for (const r of keep) await db.query(`update public.rules set priority = $2, "when" = $3::jsonb, recommend = $4::jsonb, tags = $5, source_note = $6, enabled = $7, version = $8 where code = $1`, [r.code, r.priority, JSON.stringify(r.when), JSON.stringify(r.recommend), r.tags, r.source_note, r.enabled, r.version]);
    await db.query("delete from auth.users where email = 'admin-test-editor@example.com'");
    await db.query("insert into auth.users (id, email) values ($1, 'admin-test-editor@example.com')", [owner]);
  });
  const context = { date: "2026-07-10", clarity: "clear" as const, sky: "bright" as const, break_depth_ft: 50 };

  it("saves an edit as a new version and keeps what the rule was before", async () => {
    const before = (await listRules(db)).find((r) => r.code === "R12")!;
    const edit = { priority: before.priority + 5, tags: ["lore"], source_note: "Owner's own note.", when: before.when, recommend: before.recommend };
    const saved = await updateRule(db, "R12", edit, owner);
    expect(saved).toMatchObject({ ok: true, rule: { code: "R12", priority: before.priority + 5, tags: ["lore"], source_note: "Owner's own note.", version: before.version + 1 } });
    const history = await ruleHistory(db, "R12");
    expect(history.map((h) => [h.version, h.change])).toEqual([[before.version + 1, "edited"], [before.version, "before"]]);
    expect(history[1]!.snapshot).toMatchObject({ priority: before.priority, tags: before.tags, source_note: before.source_note });
    expect(history[0]!.changed_by).toBe("admin-test-editor@example.com");
    // Saving the same thing again is not a new version.
    expect(await updateRule(db, "R12", edit, owner)).toMatchObject({ ok: true, rule: { version: before.version + 1 } });
    expect(await ruleHistory(db, "R12")).toHaveLength(2);
  });

  it("refuses an edit that reads a threshold that does not exist, and a rule that does not exist", async () => {
    const r = (await listRules(db)).find((x) => x.code === "R12")!;
    expect(await updateRule(db, "R12", { priority: r.priority, tags: r.tags, source_note: r.source_note, when: { field: "lure_depth_ft", op: "gt", threshold: "no_such_threshold" }, recommend: r.recommend }, owner))
      .toEqual({ ok: false, error: "When: there is no threshold named no_such_threshold." });
    expect(await updateRule(db, "R99", { priority: 1, tags: ["lore"], source_note: "x", when: { all: [] }, recommend: {} }, owner)).toEqual({ ok: false, error: "No rule with that code." });
    expect((await listRules(db)).find((x) => x.code === "R12")!.version).toBe(r.version);
  });

  it("records turning a rule off and on, and puts an older version back as a new one", async () => {
    const before = (await listRules(db)).find((r) => r.code === "R12")!;
    await setRuleEnabled(db, "R12", false, owner);
    await updateRule(db, "R12", { priority: 1, tags: ["lore"], source_note: "Changed.", when: before.when, recommend: before.recommend }, owner);
    expect((await ruleHistory(db, "R12")).map((h) => h.change)).toEqual(["edited", "disabled", "before"]);
    const restored = await restoreRule(db, "R12", before.version, owner);
    expect(restored).toMatchObject({ ok: true, rule: { priority: before.priority, tags: before.tags, source_note: before.source_note, enabled: true, version: before.version + 3 } });
    expect((await ruleHistory(db, "R12"))[0]).toMatchObject({ version: before.version + 3, change: "restored" });
    expect(await restoreRule(db, "R12", 999, owner)).toEqual({ ok: false, error: "That version is not in this rule's history." });
  });

  it("the test panel runs a sample through the saved rules, and through a draft without saving it", async () => {
    const saved = await testRules(db, context, null);
    expect(saved.saved.status).toBe("ok");
    expect(saved.saved.setups.length).toBeGreaterThan(0);
    expect(saved.draft).toBeNull();
    const target = saved.saved.fired.find((c) => /^R1\d$/.test(c))!;
    const rule = (await listRules(db)).find((r) => r.code === target)!;
    // A draft whose condition can never be met: the rule stops firing in the draft run only.
    const run = await testRules(db, context, { code: target, edit: { priority: rule.priority, tags: rule.tags, source_note: rule.source_note, when: { field: "sky", op: "eq", value: "never" }, recommend: rule.recommend } });
    expect(run.saved.fired).toContain(target);
    expect(run.draft!.fired).not.toContain(target);
    expect(run.draft!.rule).toEqual({ code: target, fired: false, why: "condition not met" });
    expect(run.saved.rule).toEqual({ code: target, fired: true, why: null });
    expect((await listRules(db)).find((r) => r.code === target)!.version).toBe(rule.version); // nothing was saved
    expect(await ruleHistory(db, target)).toEqual([]);
  });

  it("refuses a sample it cannot run, in words", async () => {
    await expect(testRules(db, { date: "July 10" } as never, null)).rejects.toThrow("Date: use YYYY-MM-DD.");
  });
});
