/** Phase 5: everything an angler logged comes back named, and only their own (G23). */
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { logCsv, statsBy } from "../src/lib/log-stats";
import { loadLogData, minPersonalPasses } from "../src/server/log/data";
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
