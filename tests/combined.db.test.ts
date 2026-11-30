/** Combined figures against the database (docs/ACCOUNTS-PRIVACY.md): who counts, the nightly rebuild, and what a request reads. */
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { deleteAccount, saveImproveApp } from "../src/server/account";
import { appStatsFor, rebuildCombined } from "../src/server/jobs/combined";
import { decideSubmission } from "../src/server/admin";
import { applyOps, syncInput } from "../src/server/log/sync";

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("combined figures", () => {
  let db: pg.Client;
  const now = new Date("2026-08-10T15:00:00Z");
  let lure: { id: string; finish: string; pattern: string };
  const anglers = Array.from({ length: 7 }, (_, i) => ({ id: randomUUID(), email: `combined-test-${i}@example.com` }));
  const wipe = () => db.query("delete from auth.users where email like 'combined-test-%'");
  beforeAll(async () => {
    db = new pg.Client({ connectionString: url }); await db.connect();
    lure = (await db.query(`select s.id, c.id as finish, c.pattern_id as pattern from public.model_sizes s join public.models m on m.id = s.model_id
      join public.colorways c on c.model_id = s.model_id and c.approved and c.pattern_id is not null where m.lure_type = 'spoon' and s.active limit 1`)).rows[0];
  });
  afterAll(async () => { await wipe(); await db.query("delete from public.catalog_stats; delete from public.rule_audit"); await db.end(); });
  beforeEach(async () => {
    await wipe();
    for (const a of anglers) await db.query("insert into auth.users (id, email) values ($1, $2)", [a.id, a.email]);
  });

  /** One trip of `n` passes on the spoon, the first `hits` of them hits, at 55 ft in clear water on a bright day. */
  async function fish(user: string, n: number, hits: number) {
    const trip = randomUUID();
    const passes = Array.from({ length: n }, (_, i) => ({
      type: "pass", id: randomUUID(), trip_id: trip, line_name: "Port rigger", started_at: `2026-07-1${i % 9}T10:00:00Z`, ended_at: `2026-07-1${i % 9}T10:30:00Z`,
      lure_type: "spoon", lure_id: lure.id, finish_id: lure.finish, attractor_id: null, attractor_finish_id: null, leader_in: null, lure_depth_ft: 55, speed_mph: 2.5, speed_source: "gps",
      clarity: "clear", sky: "bright", lat: 43.95, lon: -86.55, outcome: i < hits ? "landed" : "no_hit", hit_at: i < hits ? `2026-07-1${i % 9}T10:20:00Z` : null, species: i < hits ? "chinook" : null,
    }));
    const { results } = await applyOps(db, user, syncInput.parse({ ops: [
      { type: "trip", id: trip, port: "Ludington", started_at: "2026-07-10T09:00:00Z", ended_at: "2026-07-19T14:00:00Z", lines: ["Port rigger"], clarity: "clear", speed_source: "gps" }, ...passes,
    ] }).ops, now);
    expect(results.every((r) => r.status === "saved")).toBe(true);
  }
  const broad = async () => (await db.query(`select passes, hits, anglers from public.catalog_stats where pattern_id = $1 and lure_type = 'spoon'
    and period = 'any' and depth_band = 'any' and light = 'any' and clarity = 'any' and temp_band = 'any'`, [lure.pattern])).rows[0] ?? null;

  it("counts only anglers who said yes: one who said No, or never answered, adds to no figure", async () => {
    for (const a of anglers.slice(0, 5)) { await saveImproveApp(db, a.id, "yes", now); await fish(a.id, 4, 1); }
    await saveImproveApp(db, anglers[5]!.id, "no", now); await fish(anglers[5]!.id, 4, 4);
    await fish(anglers[6]!.id, 4, 4); // never answered
    const out = await rebuildCombined(db, now);
    expect(out).toMatchObject({ passes_read: 20, anglers: 5 });
    expect(await broad()).toEqual({ passes: 20, hits: 5, anglers: 5 });
  });

  it("a figure from four anglers is not stored; switching one of five from Yes to No removes it at the next rebuild", async () => {
    for (const a of anglers.slice(0, 4)) { await saveImproveApp(db, a.id, "yes", now); await fish(a.id, 4, 1); }
    await rebuildCombined(db, now);
    expect(await broad()).toBeNull();
    await saveImproveApp(db, anglers[4]!.id, "yes", now); await fish(anglers[4]!.id, 4, 1);
    await rebuildCombined(db, now);
    expect(await broad()).toEqual({ passes: 20, hits: 5, anglers: 5 });
    await saveImproveApp(db, anglers[4]!.id, "no", now);
    await rebuildCombined(db, now);
    expect(await broad()).toBeNull();
  });

  it("a deleted account's passes leave every figure at the next rebuild", async () => {
    for (const a of anglers.slice(0, 6)) { await saveImproveApp(db, a.id, "yes", now); await fish(a.id, 4, 1); }
    await rebuildCombined(db, now);
    expect(await broad()).toMatchObject({ anglers: 6 });
    await deleteAccount(db, anglers[0]!.id);
    await rebuildCombined(db, now);
    expect(await broad()).toMatchObject({ anglers: 5, passes: 20 });
  });

  it("no combined table has a column for an angler", async () => {
    const { rows } = await db.query(`select table_name, column_name from information_schema.columns where table_schema = 'public' and table_name in ('catalog_stats', 'rule_audit')`);
    expect(rows.length).toBeGreaterThan(10);
    expect(rows.filter((r) => /user|angler_id|email|lat|lon|port/.test(r.column_name))).toEqual([]);
    const fks = await db.query(`select 1 from pg_constraint where contype = 'f' and confrelid = 'auth.users'::regclass and conrelid in ('public.catalog_stats'::regclass, 'public.rule_audit'::regclass)`);
    expect(fks.rowCount).toBe(0);
  });

  it("a request reads the narrowest figure that fits its conditions, and none under the group-size rule", async () => {
    for (const a of anglers.slice(0, 5)) { await saveImproveApp(db, a.id, "yes", now); await fish(a.id, 4, 1); }
    await rebuildCombined(db, now);
    const fits = await appStatsFor(db, { month: 7, depth_ft: 50, sky: "bright", clarity: "clear", temp_f: null });
    expect(fits).toContainEqual({ lure_type: "spoon", pattern_id: lure.pattern, hits: 5, passes: 20, anglers: 5 });
    expect(await appStatsFor(db, { month: 1, depth_ft: 150, sky: "overcast", clarity: "murky", temp_f: 40 })).toContainEqual(expect.objectContaining({ pattern_id: lure.pattern, passes: 20 }));
    await db.query("update public.thresholds set value = '6' where name = 'min_anglers_stat'");
    try { expect(await appStatsFor(db, { month: 7, depth_ft: 50, sky: null, clarity: null, temp_f: null })).toEqual([]); }
    finally { await db.query("update public.thresholds set value = '5' where name = 'min_anglers_stat'"); }
  });
  /** One trip of passes on a lure the catalog lacks, typed as given. */
  async function typed(user: string, name: string, n = 1, over: { size?: string; color?: string } = {}) {
    const trip = randomUUID();
    const passes = Array.from({ length: n }, (_, i) => ({
      type: "pass", id: randomUUID(), trip_id: trip, line_name: "Port rigger", started_at: `2026-07-1${i % 9}T10:00:00Z`, ended_at: `2026-07-1${i % 9}T10:30:00Z`,
      lure_type: "spoon", lure_id: null, finish_id: null, attractor_id: null, attractor_finish_id: null, leader_in: null, lure_depth_ft: 55, speed_mph: 2.5, speed_source: "gps",
      lure_name_text: name, lure_size_text: over.size ?? null, lure_color_text: over.color ?? null, lat: 43.95, lon: -86.55, outcome: "no_hit", hit_at: null, species: null,
    }));
    const { results } = await applyOps(db, user, syncInput.parse({ ops: [
      { type: "trip", id: trip, port: "Ludington", started_at: "2026-07-10T09:00:00Z", ended_at: "2026-07-19T14:00:00Z", lines: ["Port rigger"], clarity: "clear", speed_source: "gps" }, ...passes,
    ] }).ops, now);
    expect(results.every((r) => r.status === "saved")).toBe(true);
  }
  const queue = async () => (await db.query("select raw_name, lure_type, size_text, color_text, times_logged, anglers, status from public.catalog_submissions order by raw_name")).rows;

  it("lures typed by anglers who said yes join the review queue with counts and no angler; a No adds nothing", async () => {
    await db.query("delete from public.catalog_submissions");
    for (const a of anglers.slice(0, 3)) await saveImproveApp(db, a.id, "yes", now);
    await saveImproveApp(db, anglers[3]!.id, "no", now);
    await typed(anglers[0]!.id, "Northern King NK28", 2, { color: "Blue Dolphin" });
    await typed(anglers[1]!.id, "northern king  nk28", 1, { color: "blue dolphin" });
    await typed(anglers[3]!.id, "Secret Spoon", 4);
    await typed(anglers[4]!.id, "Never Answered", 1);
    const out = await rebuildCombined(db, now);
    expect(out.submissions).toBe(1);
    expect(await queue()).toEqual([{ raw_name: "Northern King NK28", lure_type: "spoon", size_text: null, color_text: "Blue Dolphin", times_logged: 3, anglers: 2, status: "new" }]);
    const cols = (await db.query("select column_name from information_schema.columns where table_schema = 'public' and table_name = 'catalog_submissions'")).rows.map((r) => r.column_name);
    expect(cols.filter((c) => /user|email|angler_id|lat|lon/.test(c))).toEqual([]);
  });

  it("the owner's decision survives the nightly rebuild, and a lure nobody who said yes logs any more leaves the queue", async () => {
    await db.query("delete from public.catalog_submissions");
    await saveImproveApp(db, anglers[0]!.id, "yes", now);
    await typed(anglers[0]!.id, "Dreamweaver SS", 1);
    await rebuildCombined(db, now);
    const id = (await db.query("select id from public.catalog_submissions")).rows[0].id;
    const model = (await db.query("select id from public.models limit 1")).rows[0].id;
    expect(await decideSubmission(db, id, "merged", null)).toEqual({ ok: false, error: "Choose the catalog lure it is." });
    expect((await decideSubmission(db, id, "merged", model)).ok).toBe(true);
    await rebuildCombined(db, now);
    expect((await db.query("select status, merged_into from public.catalog_submissions")).rows).toEqual([{ status: "merged", merged_into: model }]);
    await saveImproveApp(db, anglers[0]!.id, "no", now);
    await rebuildCombined(db, now);
    expect(await queue()).toEqual([]);
  });
});
