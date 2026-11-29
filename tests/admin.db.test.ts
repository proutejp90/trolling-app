/** Phase 6, part one: the owner's admin functions. Only an admin gets in; a disabled rule changes the next recommendation with no deploy. */
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { isAdmin, listConflicts, listRules, listThresholds, setRuleEnabled, setThreshold, thresholdValue } from "../src/server/admin";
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
