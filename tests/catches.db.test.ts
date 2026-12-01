/**
 * Shared catch reports (docs/BUILD-SPEC.md, "Shared catch reports"; docs/PORT-MAP-REPORTS.md, 5): a share is
 * written only from a logged fish while sharing is on, in coarse terms, and a port's totals show only behind the
 * privacy floors.
 */
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { deleteAccount, deleteLog, saveSharedReports } from "../src/server/account";
import { catchReport, deleteShares } from "../src/server/catches";
import { applyOps, syncInput } from "../src/server/log/sync";

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("shared catch reports", () => {
  let db: pg.Client;
  const now = new Date("2026-08-10T15:00:00Z");
  const users = Array.from({ length: 7 }, () => randomUUID());
  let lure: { id: string; finish: string; pattern: string };
  const wipe = async () => {
    await db.query("delete from public.shared_catches where port_id in (select id from public.ports where name in ('Ludington', 'Pentwater', 'Manistee'))");
    await db.query("delete from auth.users where email like 'catch-test-%'");
  };
  beforeAll(async () => {
    db = new pg.Client({ connectionString: url }); await db.connect();
    lure = (await db.query(`select s.id, c.id as finish, c.pattern_id as pattern from public.model_sizes s join public.models m on m.id = s.model_id
      join public.colorways c on c.model_id = s.model_id and c.approved and c.pattern_id is not null where m.lure_type = 'spoon' and s.active limit 1`)).rows[0];
  });
  afterAll(async () => { await wipe(); await db.end(); });
  beforeEach(async () => {
    await wipe();
    for (const [i, u] of users.entries()) await db.query("insert into auth.users (id, email) values ($1, $2)", [u, `catch-test-${i}@example.com`]);
  });

  /** One trip at a port with one pass each, as the phone sends them. Returns the pass ids. */
  async function log(user: string, port: string, passes: { at: string; outcome?: string; depth?: number; speed?: number; water?: number; species?: string }[]) {
    const trip = randomUUID();
    const ids = passes.map(() => randomUUID());
    const { results } = await applyOps(db, user, syncInput.parse({ ops: [
      { type: "trip", id: trip, port, started_at: passes[0]!.at, ended_at: null, lines: ["Port rigger"], clarity: "clear", speed_source: "gps" },
      ...passes.map((p, i) => ({
        type: "pass", id: ids[i], trip_id: trip, line_name: "Port rigger", started_at: p.at, ended_at: p.at, lure_type: "spoon", lure_id: lure.id, finish_id: lure.finish,
        attractor_id: null, attractor_finish_id: null, leader_in: null, lure_depth_ft: p.depth ?? 62, speed_mph: p.speed ?? 2.53, speed_source: "gps", clarity: "clear",
        water_depth_ft: p.water ?? 120, lat: 43.95, lon: -86.55, outcome: p.outcome ?? "landed", hit_at: p.outcome === "no_hit" ? null : p.at, species: p.species ?? "chinook",
      })),
    ] }).ops, now);
    expect(results.every((r) => r.status === "saved")).toBe(true);
    return ids;
  }
  const share = (u: string, at = new Date(now.getTime() - 72 * 3_600_000)) => saveSharedReports(db, u, "yes", at);
  const rows = async () => (await db.query("select * from public.shared_catches where port_id = (select id from public.ports where name = 'Ludington')")).rows;
  const TWO_DAYS_AGO = "2026-08-08T12:30:00Z";

  it("writes a share only from a fish logged while sharing is on, in coarse terms and with no user id", async () => {
    await share(users[0]!);
    await log(users[0]!, "Ludington", [{ at: TWO_DAYS_AGO, depth: 62, speed: 2.53, water: 120 }, { at: TWO_DAYS_AGO, outcome: "no_hit" }]);
    await log(users[1]!, "Ludington", [{ at: TWO_DAYS_AGO }]); // never said yes
    const got = await rows();
    expect(got).toHaveLength(1);
    const r = got[0]!;
    expect({ zone: r.zone, date: r.catch_date.toISOString().slice(0, 10), window: r.time_window, depth: r.depth_band, speed: Number(r.speed_band), type: r.lure_type, pattern: r.pattern_id, colorway: r.colorway_id })
      .toEqual({ zone: "mid", date: "2026-08-08", window: "morning", depth: 60, speed: 2.4, type: "spoon", pattern: lure.pattern, colorway: lure.finish });
    // Nothing in the row is the angler's id, and no column holds a position or an exact depth or time.
    expect(JSON.stringify(r)).not.toContain(users[0]);
    const cols = (await db.query("select column_name from information_schema.columns where table_schema = 'public' and table_name = 'shared_catches'")).rows.map((c) => c.column_name);
    for (const banned of ["user_id", "lat", "lon", "lure_depth_ft", "speed_mph", "notes", "started_at", "hit_at"]) expect(cols).not.toContain(banned);
  });

  it("shares nothing caught before sharing was turned on, and nothing new once it is off", async () => {
    await saveSharedReports(db, users[0]!, "yes", new Date("2026-08-09T00:00:00Z"));
    await log(users[0]!, "Ludington", [{ at: TWO_DAYS_AGO }]);
    expect(await rows()).toHaveLength(0);
    await log(users[0]!, "Ludington", [{ at: "2026-08-09T12:00:00Z" }]);
    expect(await rows()).toHaveLength(1);
    await saveSharedReports(db, users[0]!, "no", now);
    await log(users[0]!, "Ludington", [{ at: "2026-08-10T12:00:00Z" }]);
    // Off stops new shares at once; what was shared stays until the angler deletes it.
    expect(await rows()).toHaveLength(1);
  });

  it("follows the pass: an edit to no hit or a deleted pass takes its share away", async () => {
    await share(users[0]!);
    const [a, b] = await log(users[0]!, "Ludington", [{ at: TWO_DAYS_AGO }, { at: TWO_DAYS_AGO }]);
    expect(await rows()).toHaveLength(2);
    const trip = (await db.query("select trip_id from public.passes where id = $1", [a])).rows[0].trip_id;
    await applyOps(db, users[0]!, syncInput.parse({ ops: [{ type: "pass", id: a, trip_id: trip, line_name: "Port rigger", started_at: TWO_DAYS_AGO, ended_at: TWO_DAYS_AGO, lure_type: "spoon", lure_id: lure.id, finish_id: lure.finish,
      attractor_id: null, attractor_finish_id: null, leader_in: null, lure_depth_ft: 62, speed_mph: 2.5, speed_source: "gps", clarity: "clear", outcome: "no_hit", hit_at: null, species: null }] }).ops, now);
    expect(await rows()).toHaveLength(1);
    await applyOps(db, users[0]!, syncInput.parse({ ops: [{ type: "pass_delete", id: b }] }).ops, now);
    expect(await rows()).toHaveLength(0);
  });

  it("caps one angler's shares at max_shares_per_day", async () => {
    await db.query("update public.thresholds set value = '2' where name = 'max_shares_per_day'");
    try {
      await share(users[0]!);
      await log(users[0]!, "Ludington", [{ at: TWO_DAYS_AGO }, { at: TWO_DAYS_AGO }, { at: TWO_DAYS_AGO }]);
      expect(await rows()).toHaveLength(2);
    } finally { await db.query("update public.thresholds set value = '30' where name = 'max_shares_per_day'"); }
  });

  it("four anglers show no anglers' catches; a fifth makes them appear", async () => {
    for (const u of users.slice(0, 4)) { await share(u); await log(u, "Ludington", [{ at: TWO_DAYS_AGO }]); }
    const few = await catchReport(db, { port: "Ludington", nearby: false, userId: users[0]!, now });
    expect(few.state).toBe("few");
    expect(few).toMatchObject({ reporters: 4, needed: 5 });
    for (const k of ["depth", "lure_types", "patterns", "speeds", "species"]) expect(few).not.toHaveProperty(k);
    await share(users[4]!); await log(users[4]!, "Ludington", [{ at: TWO_DAYS_AGO }]);
    const full = await catchReport(db, { port: "Ludington", nearby: false, userId: users[0]!, now });
    expect(full.state).toBe("report");
    if (full.state !== "report") return;
    expect({ anglers: full.anglers, catches: full.catches, newest: full.newest }).toEqual({ anglers: 5, catches: 5, newest: "2026-08-08" });
    expect(full.depth).toEqual([{ band: 60, n: 5 }]);
    expect(full.lure_types).toEqual([{ name: "spoon", n: 5 }]);
    expect(full.species).toEqual([{ name: "chinook", n: 5 }]);
    expect(full.patterns).toHaveLength(1);
    expect(full.speeds).toEqual([{ band: 2.4, n: 5 }]);
  });

  it("a catch made 3 hours ago is in no total", async () => {
    for (const u of users.slice(0, 5)) { await share(u); await log(u, "Ludington", [{ at: TWO_DAYS_AGO }]); }
    await log(users[0]!, "Ludington", [{ at: new Date(now.getTime() - 3 * 3_600_000).toISOString(), depth: 15 }]);
    expect(await rows()).toHaveLength(6);
    const r = await catchReport(db, { port: "Ludington", nearby: false, userId: users[0]!, now });
    expect(r.state === "report" && r.catches).toBe(5);
    expect(r.state === "report" && r.depth.map((d) => d.band)).toEqual([60]);
  });

  it("an angler who doesn't share sees lure types and depths but no pattern names or speeds", async () => {
    for (const u of users.slice(0, 5)) { await share(u); await log(u, "Ludington", [{ at: TWO_DAYS_AGO }]); }
    for (const who of [users[6]!, null]) {
      const r = await catchReport(db, { port: "Ludington", nearby: false, userId: who, now });
      expect(r.state).toBe("report");
      if (r.state !== "report") continue;
      expect(r.sharer).toBe(false);
      expect(r.patterns).toBeNull();
      expect(r.speeds).toBeNull();
      expect(r.lure_types.length).toBeGreaterThan(0);
      const name = (await db.query("select canonical_name from public.patterns where id = $1", [lure.pattern])).rows[0].canonical_name;
      expect(JSON.stringify(r)).not.toContain(name);
    }
  });

  it("counts each angler once per pattern per day", async () => {
    for (const u of users.slice(0, 5)) { await share(u); await log(u, "Ludington", [{ at: TWO_DAYS_AGO }]); }
    await log(users[0]!, "Ludington", [{ at: TWO_DAYS_AGO }, { at: TWO_DAYS_AGO }]);
    const r = await catchReport(db, { port: "Ludington", nearby: false, userId: users[0]!, now });
    if (r.state !== "report") throw new Error("expected a report");
    expect(r.catches).toBe(7);
    expect(r.patterns).toEqual([{ id: lure.pattern, name: expect.any(String), base_color: expect.anything(), n: 5 }]);
    expect(r.pattern_total).toBe(5);
  });

  it("deleting past shares takes them out of the totals in the same request", async () => {
    for (const u of users.slice(0, 5)) { await share(u); await log(u, "Ludington", [{ at: TWO_DAYS_AGO }]); }
    expect(await deleteShares(db, users[0]!)).toBe(1);
    const r = await catchReport(db, { port: "Ludington", nearby: false, userId: users[0]!, now });
    expect(r).toMatchObject({ state: "few", reporters: 4 });
  });

  it("Delete my log and Delete my account take the angler's shares too", async () => {
    await share(users[0]!); await log(users[0]!, "Ludington", [{ at: TWO_DAYS_AGO }]);
    await share(users[1]!); await log(users[1]!, "Ludington", [{ at: TWO_DAYS_AGO }]);
    await deleteLog(db, users[0]!);
    expect(await rows()).toHaveLength(1);
    await deleteAccount(db, users[1]!);
    expect(await rows()).toHaveLength(0);
  });

  it("With nearby adds only neighbors that meet the floor on their own", async () => {
    for (const u of users.slice(0, 5)) { await share(u); await log(u, "Ludington", [{ at: TWO_DAYS_AGO }]); await log(u, "Pentwater", [{ at: TWO_DAYS_AGO, depth: 22 }]); }
    await log(users[0]!, "Manistee", [{ at: TWO_DAYS_AGO, depth: 102 }]);
    const r = await catchReport(db, { port: "Ludington", nearby: true, userId: users[0]!, now });
    if (r.state !== "report") throw new Error("expected a report");
    expect(r.ports).toEqual(["Ludington", "Pentwater"]);
    expect(r.depth).toEqual([{ band: 20, n: 5 }, { band: 60, n: 5 }]);
  });

  it("no client role can read a single shared row", async () => {
    await share(users[0]!); await log(users[0]!, "Ludington", [{ at: TWO_DAYS_AGO }]);
    for (const role of ["anon", "authenticated"]) {
      await db.query("begin");
      try {
        await db.query(`set local role ${role}`);
        await expect(db.query("select * from public.shared_catches")).rejects.toThrow(/permission denied/);
      } finally { await db.query("rollback"); }
    }
  });

  it("hidden rows count nowhere", async () => {
    for (const u of users.slice(0, 5)) { await share(u); await log(u, "Ludington", [{ at: TWO_DAYS_AGO }]); }
    await db.query("update public.shared_catches set hidden = true where id = (select id from public.shared_catches limit 1)");
    expect(await catchReport(db, { port: "Ludington", nearby: false, userId: null, now })).toMatchObject({ state: "few", reporters: 4 });
  });
});
