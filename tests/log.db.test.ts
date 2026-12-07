/** Phase 5 log API against Postgres: entries from the phone's queue, saved once, readable only by their angler. */
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { applyOps, getTrip, listTrips, syncInput } from "../src/server/log/sync";

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("log sync", () => {
  let db: pg.Client;
  const anglerA = randomUUID(), anglerB = randomUUID();
  const now = new Date("2026-08-20T15:00:00Z");
  const wipe = () => db.query("delete from auth.users where email like 'log-test-%'");
  beforeAll(async () => { db = new pg.Client({ connectionString: url }); await db.connect(); });
  afterAll(async () => { await wipe(); await db.end(); });
  beforeEach(async () => {
    await wipe();
    await db.query("insert into auth.users (id, email) values ($1, 'log-test-a@example.com'), ($2, 'log-test-b@example.com')", [anglerA, anglerB]);
  });

  const trip = (over: object = {}) => ({ type: "trip", id: randomUUID(), port: "Ludington", started_at: "2026-08-20T10:00:00Z", lines: ["Port rigger", "Starboard diver"], clarity: "clear", speed_source: "gps", ...over });
  const pass = (tripId: string, over: object = {}) => ({
    type: "pass", id: randomUUID(), trip_id: tripId, line_name: "Port rigger", started_at: "2026-08-20T10:05:00Z", ended_at: "2026-08-20T10:50:00Z",
    lure_type: "spoon", lure_depth_ft: 60, speed_mph: 2.4, speed_source: "gps", water_depth_ft: 140, lat: 43.95, lon: -86.55, outcome: "no_hit", ...over,
  });
  const send = (user: string, ops: unknown[], opts = {}) => applyOps(db, user, syncInput.parse({ ops }).ops, now, opts);
  const statuses = (r: { results: { status: string }[] }) => r.results.map((x) => x.status);

  it("saves a trip and its passes, and a retry of the same entries makes no second copy", async () => {
    const t = trip(), p1 = pass(t.id), p2 = pass(t.id, { line_name: "Starboard diver", lure_type: "flasher_fly", leader_in: 24, outcome: "hit", hit_at: "2026-08-20T10:31:00Z", ended_at: "2026-08-20T10:31:00Z" });
    const first = await send(anglerA, [t, p1, p2]);
    expect(statuses(first)).toEqual(["saved", "saved", "saved"]);
    expect(first.results.map((r) => r.id)).toEqual([t.id, p1.id, p2.id]);
    // The phone never heard back, so it sends everything again.
    expect(statuses(await send(anglerA, [t, p1, p2]))).toEqual(["saved", "saved", "saved"]);

    const trips = await listTrips(db, anglerA);
    expect(trips).toHaveLength(1);
    expect(trips[0]).toMatchObject({ id: t.id, port: "Ludington", lines: ["Port rigger", "Starboard diver"], clarity: "clear", passes: 2, hits: 1, ended_at: null });
    const full = await getTrip(db, anglerA, t.id);
    expect(full!.passes).toHaveLength(2);
    expect(full!.passes[0]).toMatchObject({ id: p1.id, line_name: "Port rigger", lure_type: "spoon", lure_depth_ft: 60, speed_mph: 2.4, water_depth_ft: 140, outcome: "no_hit" });
    expect(full!.passes[1]).toMatchObject({ id: p2.id, outcome: "hit", leader_in: 24 });
    expect(new Date(full!.passes[1]!.hit_at!).toISOString()).toBe("2026-08-20T10:31:00.000Z");
  });

  it("saves a trip of 18 rods: a trip's lines are not held to 12", async () => {
    const lines = Array.from({ length: 18 }, (_, i) => `Rigger #${i + 1}`);
    const t = trip({ lines });
    expect(statuses(await send(anglerA, [t]))).toEqual(["saved"]);
    expect((await listTrips(db, anglerA))[0]!.lines).toEqual(lines);
  });

  it("a later entry for the same pass replaces the earlier one: hit, then landed with the species", async () => {
    const t = trip(), p = pass(t.id, { outcome: "hit", hit_at: "2026-08-20T10:50:00Z" });
    await send(anglerA, [t, p]);
    await send(anglerA, [{ ...p, outcome: "landed", species: "chinook" }, { ...t, ended_at: "2026-08-20T14:00:00Z", notes: "Slow after nine." }]);
    const full = (await getTrip(db, anglerA, t.id))!;
    expect(full.passes).toHaveLength(1);
    expect(full.passes[0]).toMatchObject({ outcome: "landed", species: "chinook" });
    expect(full.notes).toBe("Slow after nine.");
    expect(new Date(full.ended_at!).toISOString()).toBe("2026-08-20T14:00:00.000Z");
    // Lost is an outcome too.
    await send(anglerA, [{ ...p, outcome: "lost", species: null }]);
    expect((await getTrip(db, anglerA, t.id))!.passes[0]).toMatchObject({ outcome: "lost", species: null });
  });

  it("an undone Fish on removes the pass, and removing it twice is not an error", async () => {
    const t = trip(), p = pass(t.id, { outcome: "hit" });
    await send(anglerA, [t, p]);
    expect(statuses(await send(anglerA, [{ type: "pass_delete", id: p.id }]))).toEqual(["saved"]);
    expect(statuses(await send(anglerA, [{ type: "pass_delete", id: p.id }]))).toEqual(["saved"]);
    expect((await getTrip(db, anglerA, t.id))!.passes).toEqual([]);
  });

  it("one angler cannot read, change, add to or delete from another angler's log", async () => {
    const t = trip(), p = pass(t.id);
    await send(anglerA, [t, p]);
    expect(await listTrips(db, anglerB)).toEqual([]);
    expect(await getTrip(db, anglerB, t.id)).toBeNull();
    const tried = await send(anglerB, [{ ...t, notes: "mine now" }, pass(t.id), { ...p, outcome: "landed" }, { type: "pass_delete", id: p.id }]);
    expect(tried.results.map((r) => [r.status, r.reason])).toEqual([["refused", "unknown_trip"], ["refused", "unknown_trip"], ["refused", "unknown_trip"], ["saved", undefined]]);
    const full = (await getTrip(db, anglerA, t.id))!;
    expect(full.notes).toBeNull();
    expect(full.passes).toHaveLength(1);
    expect(full.passes[0]!.outcome).toBe("no_hit");
    // A pass id cannot be moved onto the other angler's own trip either.
    const tb = trip();
    const moved = await send(anglerB, [tb, { ...p, trip_id: tb.id }]);
    expect(moved.results[1]).toMatchObject({ status: "refused" });
    expect((await getTrip(db, anglerA, t.id))!.passes).toHaveLength(1);
  });

  it("one bad entry is refused with a reason and the rest are still saved", async () => {
    const t = trip(), p = pass(t.id);
    const r = await send(anglerA, [
      t,
      pass(t.id, { outcome: "caught" }),                       // not an outcome
      pass(t.id, { lure_depth_ft: 9000 }),                      // not a depth
      pass(t.id, { ended_at: "2026-08-20T09:00:00Z" }),         // ends before it starts
      pass(t.id, { started_at: "2026-08-25T10:00:00Z", ended_at: "2026-08-25T11:00:00Z" }), // days in the future
      pass(randomUUID()),                                       // a trip that was never sent
      trip({ port: "Atlantis" }),
      { type: "trip", id: "not-a-uuid" },
      p,
    ]);
    expect(r.results.map((x) => [x.status, x.reason])).toEqual([
      ["saved", undefined], ["refused", "invalid"], ["refused", "invalid"], ["refused", "invalid"], ["refused", "invalid"],
      ["refused", "unknown_trip"], ["refused", "unknown_port"], ["refused", "invalid"], ["saved", undefined],
    ]);
    expect((await getTrip(db, anglerA, t.id))!.passes).toHaveLength(1);
  });

  it("a lure or recommendation the server does not know is dropped from the pass, not the pass with it", async () => {
    const t = trip(), p = pass(t.id, { lure_id: randomUUID(), recommendation_id: randomUUID(), outcome: "hit" });
    const r = await send(anglerA, [t, p]);
    expect(r.results[1]).toMatchObject({ status: "saved", note: "references_dropped" });
    expect((await getTrip(db, anglerA, t.id))!.passes[0]).toMatchObject({ lure_id: null, recommendation_id: null, outcome: "hit" });
  });

  it("keeps how a lure got to depth with the pass, and gives it back; a pass without one keeps the fields empty", async () => {
    const t = trip(), plain = pass(t.id);
    const led = pass(t.id, { line_name: "Port board", delivery_method: "snap_weight", lead_ft: 50, weight_oz: 2, board: "inline", board_position: "outside" });
    const cored = pass(t.id, { line_name: "Starboard board", delivery_method: "lead_core", leadcore_colors: 3, lead_ft: 30, board: "mast", board_position: "inside" });
    const dived = pass(t.id, { line_name: "Diver", delivery_method: "mini_diver", diver_model: "Jet 30", diver_setting: 2.5, lead_ft: 80.5, board: "none" });
    expect(statuses(await send(anglerA, [t, plain, led, cored, dived]))).toEqual(["saved", "saved", "saved", "saved", "saved"]);
    const kept = (await getTrip(db, anglerA, t.id))!.passes;
    const of = (id: string) => kept.find((p) => p.id === id)!;
    expect(of(led.id)).toMatchObject({ delivery_method: "snap_weight", lead_ft: 50, weight_oz: 2, leadcore_colors: null, diver_model: null, diver_setting: null, board: "inline", board_position: "outside" });
    expect(of(cored.id)).toMatchObject({ delivery_method: "lead_core", leadcore_colors: 3, lead_ft: 30, board: "mast", board_position: "inside" });
    expect(of(dived.id)).toMatchObject({ delivery_method: "mini_diver", diver_model: "Jet 30", diver_setting: 2.5, lead_ft: 80.5, board: "none", board_position: null });
    expect(of(plain.id)).toMatchObject({ delivery_method: null, lead_ft: null, weight_oz: null, board: null });
  });

  it("refuses a delivery method that is not one of the seven, and a board that is not a board", async () => {
    const t = trip();
    const r = await send(anglerA, [t, pass(t.id, { delivery_method: "planer" }), pass(t.id, { delivery_method: "flat_line", board: "big" }), pass(t.id, { delivery_method: "flat_line", lead_ft: 60 })]);
    expect(statuses(r)).toEqual(["saved", "refused", "refused", "saved"]);
  });

  it("keeps a real lure and finish from the catalog", async () => {
    const { rows } = await db.query("select s.id as lure_id, c.id as finish_id from public.model_sizes s join public.models m on m.id = s.model_id join public.colorways c on c.model_id = m.id where m.lure_type = 'spoon' limit 1");
    const t = trip(), p = pass(t.id, rows[0]);
    expect(statuses(await send(anglerA, [t, p]))).toEqual(["saved", "saved"]);
    expect((await getTrip(db, anglerA, t.id))!.passes[0]).toMatchObject(rows[0]);
  });

  it("copies the conditions in effect into a pass that has just been fished, and never rewrites them", async () => {
    const calls: string[] = [];
    const snapshot = async (portId: string, at: Date) => { calls.push(at.toISOString()); return { wind_dir_deg: 200, sky: "bright", water_temp_surface_f: 61, temp_source_level: 2 }; };
    const t = trip({ started_at: "2026-08-20T13:00:00Z" });
    const recent = pass(t.id, { started_at: "2026-08-20T13:30:00Z", ended_at: "2026-08-20T14:30:00Z" });
    const own = pass(t.id, { started_at: "2026-08-20T13:30:00Z", ended_at: "2026-08-20T14:30:00Z", conditions_snapshot: { sky: "overcast", from: "phone" } });
    const old = pass(t.id, { started_at: "2026-08-18T10:00:00Z", ended_at: "2026-08-18T11:00:00Z" });
    await send(anglerA, [t, recent, own, old], { snapshot });
    const byId = async () => Object.fromEntries((await getTrip(db, anglerA, t.id))!.passes.map((p) => [p.id, p.conditions_snapshot]));
    expect((await byId())[recent.id]).toMatchObject({ sky: "bright", water_temp_surface_f: 61, temp_source_level: 2 });
    // What the phone sent is kept as sent; what it did not send is filled from the cache.
    expect((await byId())[own.id]).toEqual({ wind_dir_deg: 200, water_temp_surface_f: 61, temp_source_level: 2, sky: "overcast", from: "phone" });
    // Two days old when it synced: the cache no longer holds that morning, so nothing is invented.
    expect((await byId())[old.id]).toEqual({});
    expect(calls).toHaveLength(2);

    // The pass is edited later, when conditions have changed. Its snapshot stays as first stored.
    await send(anglerA, [{ ...recent, outcome: "landed" }], { snapshot: async () => ({ sky: "low_light" }) });
    expect((await byId())[recent.id]).toMatchObject({ sky: "bright" });
  });

  it("lists the newest trip first", async () => {
    const a = trip({ started_at: "2026-08-18T10:00:00Z" }), b = trip({ started_at: "2026-08-20T10:00:00Z" });
    await send(anglerA, [a, b]);
    expect((await listTrips(db, anglerA)).map((t) => t.id)).toEqual([b.id, a.id]);
  });
});

describe("log sync input", () => {
  it("takes at most 200 entries and at least one", () => {
    expect(syncInput.safeParse({ ops: [] }).success).toBe(false);
    expect(syncInput.safeParse({ ops: Array.from({ length: 201 }, () => ({ type: "pass_delete", id: randomUUID() })) }).success).toBe(false);
    expect(syncInput.safeParse({ ops: [{ type: "pass_delete", id: randomUUID() }], user_id: randomUUID() }).success).toBe(false);
  });
});

describe.skipIf(!url)("conditions snapshot for a pass", () => {
  it("reads wind, sky, surface temperature and the source level from the cache, and nothing else", async () => {
    const { snapshotFromCache } = await import("../src/server/log/snapshot");
    const db = new pg.Client({ connectionString: url }); await db.connect();
    try {
      const port = (await db.query("select id from public.ports where name = 'Ludington'")).rows[0].id;
      const at = new Date("2026-08-20T15:00:00Z");
      const snap = (await snapshotFromCache(db, at)(port))!;
      expect(Object.keys(snap).sort()).toEqual(["observations_at", "sky", "sky_cover_pct", "sky_source", "taken_at", "temp_source_level", "temp_station", "water_temp_surface_f", "wind_dir_deg", "wind_source", "wind_speed_mph"]);
      expect(snap.taken_at).toBe(at.toISOString());
      expect([1, "1m", 2, 5]).toContain(snap.temp_source_level);
      expect(JSON.stringify(snap).length).toBeLessThan(4000);
      expect(await snapshotFromCache(db, at)(randomUUID())).toBeNull();
    } finally { await db.end(); }
  });
});

describe("log routes", () => {
  it("answer 401 to anyone who is not signed in, before reading the request", async () => {
    const sync = await import("../src/app/api/log/sync/route");
    const trips = await import("../src/app/api/log/trips/route");
    const one = await import("../src/app/api/log/trips/[id]/route");
    const anon = (init: RequestInit = {}) => new Request("https://example.com/api/log", init);
    expect((await sync.POST(anon({ method: "POST", body: "{}" }))).status).toBe(401);
    expect((await sync.POST(anon({ method: "POST", body: "{}", headers: { authorization: "Bearer made-up" } }))).status).toBe(401);
    expect((await trips.GET(anon())).status).toBe(401);
    expect((await one.GET(anon(), { params: Promise.resolve({ id: randomUUID() }) })).status).toBe(401);
  });
});
