/** Accounts and privacy: the angler's answers, Delete my log and Delete my account (docs/ACCOUNTS-PRIVACY.md). */
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PRIVACY_VERSION } from "../src/lib/privacy";
import { deleteAccount, deleteLog, readChoices, saveImproveApp } from "../src/server/account";
import { applyOps, syncInput } from "../src/server/log/sync";

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("accounts", () => {
  let db: pg.Client;
  const A = randomUUID(), B = randomUUID();
  const now = new Date("2026-08-10T15:00:00Z");
  const wipe = async () => {
    await db.query("delete from public.colorways where maker_color_name like 'Account test color %'");
    await db.query("delete from auth.users where email like 'account-test-%'");
  };
  beforeAll(async () => { db = new pg.Client({ connectionString: url }); await db.connect(); });
  afterAll(async () => { await wipe(); await db.end(); });
  beforeEach(async () => {
    await wipe();
    await db.query("insert into auth.users (id, email) values ($1, 'account-test-a@example.com'), ($2, 'account-test-b@example.com')", [A, B]);
  });

  /** A trip with a pass, a probe reading, a note, a recommendation and a rule conflict. */
  async function seed(user: string) {
    const lure = (await db.query(`select s.id, (select c.id from public.colorways c where c.model_id = s.model_id and c.approved limit 1) as finish
      from public.model_sizes s join public.models m on m.id = s.model_id where m.lure_type = 'spoon' and s.active limit 1`)).rows[0];
    const trip = randomUUID();
    const { results } = await applyOps(db, user, syncInput.parse({ ops: [
      { type: "trip", id: trip, port: "Ludington", started_at: "2026-08-10T10:00:00Z", ended_at: "2026-08-10T14:00:00Z", lines: ["Port rigger"], clarity: "clear", speed_source: "gps" },
      { type: "pass", id: randomUUID(), trip_id: trip, line_name: "Port rigger", started_at: "2026-08-10T10:10:00Z", ended_at: "2026-08-10T10:40:00Z", lure_type: "spoon", lure_id: lure.id, finish_id: lure.finish,
        attractor_id: null, attractor_finish_id: null, leader_in: null, lure_depth_ft: 62, speed_mph: 2.5, speed_source: "gps", clarity: "clear", lat: 43.95, lon: -86.55, outcome: "landed", hit_at: "2026-08-10T10:38:00Z", species: "chinook" },
      { type: "probe", id: randomUUID(), trip_id: trip, taken_at: "2026-08-10T10:05:00Z", lat: 43.95, lon: -86.55, break_depth_ft: 60, profile: null, speed_at_ball_mph: 2.4, ball_depth_ft: 60, surface_speed_mph: 2.6 },
      { type: "note", id: randomUUID(), subject_type: "port", port: "Ludington", subject_id: null, body: "A note.", pinned: true, written_at: "2026-08-10T14:10:00Z" },
    ] }).ops, now);
    expect(results.every((r) => r.status === "saved")).toBe(true);
    await db.query(`insert into public.recommendations (user_id, port_id, requested_for, context, engine_output, temp_source_level)
      select $1, id, '2026-08-10', '{}', '{}', 0 from public.ports limit 1`, [user]);
    await db.query(`insert into public.rule_conflicts (rule_code, finish_id, finish_name, user_id, port_id, hits, passes)
      select 'R01', $2, 'x', $1, (select id from public.ports limit 1), 1, 1`, [user, lure.finish]);
    await db.query(`insert into public.colorways (model_id, maker_color_name, submitted_by, approved, parse_status)
      select model_id, 'Account test color ' || $1, $1::uuid, false, 'needs_review' from public.model_sizes where id = $2`, [user, lure.id]);
    // A question asked in Ask Waypoint (docs/ASK-TERN.md, 5): deleted with the account.
    await db.query(`insert into public.ask_queries (user_id, question, normalized, kind, plan, lookups_used, answer, fast_path, check_status, created_at)
      values ($1, 'What worked for me in August?', 'what worked for me in august', 'log', '[]', '{get_my_log}', 'No passes.', false, 'template', $2)`, [user, now]);
    await saveImproveApp(db, user, "yes", now);
  }

  /** Every column in the database that holds a user id, and how many rows name this user. */
  async function rowsNaming(user: string) {
    const cols = (await db.query(`
      select n.nspname as schema, c.relname as tbl, a.attname as col
      from pg_constraint k join pg_class c on c.oid = k.conrelid join pg_namespace n on n.oid = c.relnamespace
      join pg_attribute a on a.attrelid = k.conrelid and a.attnum = any(k.conkey)
      where k.contype = 'f' and k.confrelid = 'auth.users'::regclass`)).rows as { schema: string; tbl: string; col: string }[];
    const found: Record<string, number> = {};
    for (const c of cols) {
      const n = Number((await db.query(`select count(*) from "${c.schema}"."${c.tbl}" where "${c.col}" = $1`, [user])).rows[0].count);
      if (n) found[`${c.tbl}.${c.col}`] = n;
    }
    const personal = Number((await db.query("select count(*) from private.personal_results where user_id = $1", [user])).rows[0].count);
    if (personal) found["personal_results.user_id"] = personal;
    const users = Number((await db.query("select count(*) from auth.users where id = $1", [user])).rows[0].count);
    if (users) found["auth.users"] = users;
    return found;
  }

  it("a new angler has no answer; answering records it with the privacy version and the time", async () => {
    expect(await readChoices(db, A)).toEqual({ improve_app: null, shared_reports: null, privacy_version_seen: null, answered_at: null, home_port: null, recaps: null, last_port_by_lake: {} });
    await saveImproveApp(db, A, "no", now);
    expect(await readChoices(db, A)).toEqual({ improve_app: "no", shared_reports: null, privacy_version_seen: PRIVACY_VERSION, answered_at: now.toISOString(), home_port: null, recaps: null, last_port_by_lake: {} });
    await saveImproveApp(db, A, "yes", new Date("2026-09-01T12:00:00Z"));
    expect((await readChoices(db, A)).improve_app).toBe("yes");
    expect(await readChoices(db, B)).toMatchObject({ improve_app: null });
  });

  it("Delete my log removes the log and keeps the account and its answers; nobody else's is touched", async () => {
    await seed(A); await seed(B);
    const before = await rowsNaming(B);
    const removed = await deleteLog(db, A);
    expect(removed).toEqual({ trips: 1, probes: 1, notes: 1, recommendations: 1 });
    expect(await rowsNaming(A)).toEqual({ "ask_queries.user_id": 1, "colorways.submitted_by": 1, "angler_choices.user_id": 1, "auth.users": 1 });  // Ask Waypoint questions go with the account, not the log (DECISIONS).
    expect(await rowsNaming(B)).toEqual(before);
  });

  it("Delete my account leaves no row with the angler's id anywhere, and a later sign-in starts empty", async () => {
    await seed(A); await seed(B);
    const before = await rowsNaming(B);
    expect(Object.keys(await rowsNaming(A)).length).toBeGreaterThan(5);
    expect(await deleteAccount(db, A)).toBe(true);
    expect(await rowsNaming(A)).toEqual({});
    expect(await rowsNaming(B)).toEqual(before);
    expect(await deleteAccount(db, A)).toBe(false);
    // The sign-in link for the same email makes a new user, with nothing behind it.
    const fresh = (await db.query("insert into auth.users (email) values ('account-test-a@example.com') returning id")).rows[0].id as string;
    expect(await rowsNaming(fresh)).toEqual({ "auth.users": 1 });
    expect(await readChoices(db, fresh)).toMatchObject({ improve_app: null });
  });
});
