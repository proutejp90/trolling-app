/** Phase 5: everything an angler logged comes back named, and only their own (G23). */
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { logCsv, statsBy } from "../src/lib/log-stats";
import { depthSpeedGrid, lureTypeBars } from "../src/lib/log-charts";
import { loadLogData, loadPersonalResults, loadProgress, logThresholds, minPersonalPasses } from "../src/server/log/data";
import { applyOps, syncInput } from "../src/server/log/sync";

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("log data", () => {
  let db: pg.Client;
  const A = randomUUID(), B = randomUUID();
  const now = new Date("2026-08-10T15:00:00Z");
  const wipe = () => db.query("delete from auth.users where email like 'data-test-%'");
  beforeAll(async () => { db = new pg.Client({ connectionString: url }); await db.connect(); });
  afterAll(async () => { await wipe(); await db.end(); });
  beforeEach(async () => {
    await wipe();
    await db.query("insert into auth.users (id, email) values ($1, 'data-test-a@example.com'), ($2, 'data-test-b@example.com')", [A, B]);
  });
  const send = (user: string, ops: unknown[]) => applyOps(db, user, syncInput.parse({ ops }).ops, now);

  async function seed(user: string, port: string) {
    const lure = (await db.query(`select s.id, (select c.id from public.colorways c where c.model_id = s.model_id and c.approved limit 1) as finish
      from public.model_sizes s join public.models m on m.id = s.model_id where m.lure_type = 'spoon' and s.active limit 1`)).rows[0];
    const trip = randomUUID(), pass = randomUUID(), probe = randomUUID(), note = randomUUID();
    const { results } = await send(user, [
      { type: "trip", id: trip, port, started_at: "2026-08-10T10:00:00Z", ended_at: "2026-08-10T14:00:00Z", lines: ["Port rigger"], clarity: "clear", speed_source: "gps" },
      { type: "pass", id: pass, trip_id: trip, line_name: "Port rigger", started_at: "2026-08-10T10:10:00Z", ended_at: "2026-08-10T10:40:00Z", lure_type: "spoon", lure_id: lure.id, finish_id: lure.finish,
        attractor_id: null, attractor_finish_id: null, leader_in: null, lure_depth_ft: 62, speed_mph: 2.5, speed_source: "gps", clarity: "clear", lat: 43.95, lon: -86.55, outcome: "landed", hit_at: "2026-08-10T10:38:00Z", species: "chinook" },
      { type: "probe", id: probe, trip_id: trip, taken_at: "2026-08-10T10:05:00Z", lat: 43.95, lon: -86.55, break_depth_ft: 60, profile: null, speed_at_ball_mph: 2.4, ball_depth_ft: 60, surface_speed_mph: 2.6 },
      { type: "note", id: note, subject_type: "port", port, subject_id: null, body: `Notes at ${port}.`, pinned: true, written_at: "2026-08-10T14:10:00Z" },
    ]);
    expect(results.map((r) => r.status)).toEqual(["saved", "saved", "saved", "saved"]);
    return { trip, pass, probe, note };
  }

  it("returns the angler's trips, passes, readings and notes with ports, lures and colors named", async () => {
    const ids = await seed(A, "Ludington");
    const data = await loadLogData(db, A);
    expect(data.trips).toEqual([expect.objectContaining({ id: ids.trip, port: "Ludington", started_at: "2026-08-10T10:00:00.000Z", lines: ["Port rigger"] })]);
    expect(data.passes).toEqual([expect.objectContaining({ id: ids.pass, trip_id: ids.trip, port: "Ludington", lure_depth_ft: 62, speed_mph: 2.5, outcome: "landed", species: "chinook" })]);
    expect(typeof data.passes[0]!.lure_name).toBe("string");
    expect(typeof data.passes[0]!.finish_name).toBe("string");
    expect(data.probes).toEqual([expect.objectContaining({ id: ids.probe, port: "Ludington", break_depth_ft: 60, speed_at_ball_mph: 2.4 })]);
    expect(data.notes).toEqual([expect.objectContaining({ id: ids.note, subject_type: "port", subject: "Ludington", port: "Ludington", body: "Notes at Ludington.", pinned: true })]);
    expect(statsBy(data.passes, "lure_type")[0]).toMatchObject({ key: "spoon", passes: 1, hits: 1, hours: 0.5 });
    expect(logCsv(data).split("\r\n").filter((l) => /^(trip|pass|probe|note),/.test(l))).toHaveLength(4);
  });

  it("G23: nothing of another angler's comes back", async () => {
    const mine = await seed(A, "Ludington");
    await seed(B, "Muskegon");
    const data = await loadLogData(db, A);
    expect([data.trips.length, data.passes.length, data.probes.length, data.notes.length]).toEqual([1, 1, 1, 1]);
    expect(JSON.stringify(data)).not.toContain("Muskegon");
    expect(data.trips[0]!.id).toBe(mine.trip);
    expect(await loadLogData(db, randomUUID())).toEqual({ trips: [], passes: [], probes: [], notes: [] });
  });

  it("reads how many passes the personal results stage waits for", async () => {
    expect(await minPersonalPasses(db)).toBe(20);
  });
});

describe.skipIf(!url)("personal results for the log's charts", () => {
  let db: pg.Client;
  const A = randomUUID(), B = randomUUID();
  const now = new Date("2026-08-10T15:00:00Z");
  const wipe = async () => { await db.query("delete from auth.users where email like 'chart-test-%'"); await db.query("select public.refresh_personal_results()"); };
  beforeAll(async () => { db = new pg.Client({ connectionString: url }); await db.connect(); });
  afterAll(async () => { await wipe(); await db.end(); });
  beforeEach(async () => {
    await wipe();
    await db.query("insert into auth.users (id, email) values ($1, 'chart-test-a@example.com'), ($2, 'chart-test-b@example.com')", [A, B]);
  });
  const send = (user: string, ops: unknown[]) => applyOps(db, user, syncInput.parse({ ops }).ops, now);
  const trip = (port: string, day: string) => ({ type: "trip", id: randomUUID(), port, started_at: `${day}T10:00:00Z`, ended_at: `${day}T14:00:00Z`, lines: ["Port rigger"] });
  const pass = (t: { id: string; started_at: string }, i: number, over: object = {}) => {
    const start = new Date(Date.parse(t.started_at) + i * 30 * 60_000);
    return { type: "pass", id: randomUUID(), trip_id: t.id, line_name: "Port rigger", started_at: start.toISOString(), ended_at: new Date(start.getTime() + 30 * 60_000).toISOString(), lure_type: "spoon", lure_depth_ft: 62, speed_mph: 2.5, outcome: "no_hit", ...over };
  };

  it("the view is brought up to date when passes sync, and the charts' sums are the view's own", async () => {
    const t = trip("Ludington", "2026-08-08");
    const passes = [pass(t, 0, { outcome: "landed" }), pass(t, 1, { outcome: "lost" }), pass(t, 2), pass(t, 3, { lure_type: "plug", lure_depth_ft: 34, speed_mph: 2.1, outcome: "hit" }), pass(t, 4, { lure_type: "plug", lure_depth_ft: 38, speed_mph: 2.0 })];
    await send(A, [t, ...passes]);
    const rows = await loadPersonalResults(db, A);
    // Straight from the view, with no refresh asked for by hand.
    const view = (await db.query("select lure_type, sum(passes)::int as passes, sum(hits)::int as hits, sum(hours)::float as hours from private.personal_results where user_id = $1 group by 1 order by 1", [A])).rows;
    expect(view).toEqual([{ lure_type: "plug", passes: 2, hits: 1, hours: 1 }, { lure_type: "spoon", passes: 3, hits: 2, hours: 1.5 }]);
    expect(lureTypeBars(rows, {}, 5).map((b) => ({ lure_type: b.key, passes: b.passes, hits: b.hits, hours: b.hours })).sort((a, b) => a.lure_type.localeCompare(b.lure_type))).toEqual(view);
    // The grid's cells are the view's depth and speed bands.
    const cells = (await db.query("select depth_band, speed_band::float as speed_band, sum(hits)::int as hits, sum(passes)::int as passes from private.personal_results where user_id = $1 group by 1, 2 order by 1, 2", [A])).rows;
    const grid = depthSpeedGrid(rows, {}, 5);
    expect(grid.cells.map((c) => `${c.row} ${c.col} ${c.text}`)).toEqual(cells.map((c) => `${c.depth_band} to ${c.depth_band + 10} ft ${Number(c.speed_band).toFixed(1)} ${c.hits}/${c.passes}`));
    expect(rows.every((r) => r.port === "Ludington" && r.month === 8)).toBe(true);
    // Removing a pass brings the view up to date too.
    await send(A, [{ type: "pass_delete", id: passes[0]!.id }]);
    expect(lureTypeBars(await loadPersonalResults(db, A), {}, 5).find((b) => b.key === "spoon")).toMatchObject({ passes: 2, hits: 1 });
  });

  it("G23: one angler's rows never hold another's", async () => {
    const mine = trip("Ludington", "2026-08-08"), theirs = trip("Muskegon", "2026-08-08");
    await send(A, [mine, pass(mine, 0)]);
    await send(B, [theirs, pass(theirs, 0), pass(theirs, 1)]);
    expect((await loadPersonalResults(db, A)).map((r) => [r.port, r.passes])).toEqual([["Ludington", 1]]);
    expect(await loadPersonalResults(db, randomUUID())).toEqual([]);
  });

  it("counts toward personal results the way the stage will select: this port and its neighbours, within a month of today", async () => {
    const here = trip("Ludington", "2026-08-08"), near = trip("Pentwater", "2026-07-20"), far = trip("St. Joseph", "2026-08-01"), old = trip("Ludington", "2026-06-01");
    await send(A, [here, near, far, old, pass(here, 0), pass(here, 1), pass(near, 0), pass(far, 0), pass(old, 0), pass(old, 1), pass(old, 2)]);
    const limits = await logThresholds(db);
    expect(limits).toEqual({ min_personal_passes: 20, min_option_passes: 5, neighbor_miles: 30 });
    const progress = await loadProgress(db, A, now, limits.neighbor_miles);
    // Ludington and Pentwater are neighbours (under 30 miles): each counts the other's passes. June's are more than a month back.
    expect(progress).toEqual([{ port: "Ludington", passes: 3 }, { port: "Pentwater", passes: 3 }, { port: "St. Joseph", passes: 1 }]);
    expect(await loadProgress(db, B, now, limits.neighbor_miles)).toEqual([]);
  });
});
