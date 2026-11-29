/** Phase 5: the angler's own probe reading as level 0 (G17, G18), and whose reading it is (G23). */
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { applyOps, syncInput } from "../src/server/log/sync";
import { probeBreakFt } from "../src/server/log/probe";
import { recommend } from "../src/server/recommend";

const url = process.env.DATABASE_URL;

describe("break depth from a probe reading", () => {
  it("is the depth the angler gave, or the steepest drop in the profile they took", () => {
    expect(probeBreakFt({ break_depth_ft: 62, profile: null })).toBe(62);
    // 68, 66, 64 down to 50 ft, then 52 at 70: the break is between 50 and 70.
    expect(probeBreakFt({ break_depth_ft: null, profile: [{ depth_ft: 10, temp_f: 68 }, { depth_ft: 30, temp_f: 66 }, { depth_ft: 50, temp_f: 64 }, { depth_ft: 70, temp_f: 52 }, { depth_ft: 90, temp_f: 48 }] })).toBe(60);
    // A given break wins over the profile; a single point says nothing about a break.
    expect(probeBreakFt({ break_depth_ft: 45, profile: [{ depth_ft: 10, temp_f: 68 }, { depth_ft: 70, temp_f: 52 }] })).toBe(45);
    expect(probeBreakFt({ break_depth_ft: null, profile: [{ depth_ft: 40, temp_f: 55 }] })).toBeNull();
    // Entered out of order, it reads the same.
    expect(probeBreakFt({ break_depth_ft: null, profile: [{ depth_ft: 70, temp_f: 52 }, { depth_ft: 50, temp_f: 64 }, { depth_ft: 30, temp_f: 66 }] })).toBe(60);
  });
});

describe.skipIf(!url)("probe readings", () => {
  let db: pg.Client;
  const A = randomUUID(), B = randomUUID();
  const now = new Date("2026-07-15T16:00:00Z"); // noon at Ludington, in season
  const here = { lat: 43.96, lon: -86.55 };     // a few miles off Ludington
  const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000).toISOString();
  const wipe = () => db.query("delete from auth.users where email like 'probe-test-%'");
  beforeAll(async () => { db = new pg.Client({ connectionString: url }); await db.connect(); });
  afterAll(async () => { await wipe(); await db.end(); });
  beforeEach(async () => {
    await wipe();
    // No buoy shows a profile: the cache is empty.
    await db.query("truncate public.observations, public.model_points cascade");
    await db.query("insert into auth.users (id, email) values ($1, 'probe-test-a@example.com'), ($2, 'probe-test-b@example.com')", [A, B]);
  });
  const probe = (over: object = {}) => ({ type: "probe", id: randomUUID(), taken_at: minutesAgo(40), lat: here.lat + 1 / 69, lon: here.lon, break_depth_ft: 62, ...over }); // one mile north
  const send = (user: string, ops: unknown[]) => applyOps(db, user, syncInput.parse({ ops }).ops, now);
  const ask = (user: string | null, extra: object = {}) =>
    recommend({ port: "Ludington", date: "2026-07-15", position: here, answers: { clarity: "clear", sky: "bright", wind: "breezy" }, ...extra }, { db, now, store: false, ...(user ? { user: { id: user } } : {}) });

  it("G17: a reading with the break at 62 ft, 40 minutes ago and a mile away, is level 0 and sets the depth", async () => {
    expect((await send(A, [probe()])).results[0]).toMatchObject({ status: "saved" });
    const r = await ask(A);
    expect(r.temp_source_level).toBe(0);
    expect(r.engine.fired.map((f) => f.code)).toContain("R05");
    expect(r.engine.depth_ft).toEqual({ min: 62, max: 82 });
    expect(r.sources).toMatchObject({ depth_kind: "probe", depth: "your own probe reading" });
    expect(r.probe).toMatchObject({ used: true, break_depth_ft: 62, minutes_ago: 40 });
    expect(r.confidence).toBe("high");
    expect(r.confidence_reason).toMatch(/^Depth comes from your own probe reading, taken 40 minutes ago\./);
    expect(r.prefilled.find((p) => p.field === "depth")).toMatchObject({ value: "62 to 82 ft down", source: "Your probe" });
    expect(r.status).toBe("ok");
  });

  it("G18: the same reading five hours old is ignored, the ladder falls to the next level, and the result says it expired", async () => {
    await send(A, [probe({ taken_at: minutesAgo(300) })]);
    const r = await ask(A);
    expect(r.temp_source_level).not.toBe(0);
    expect(r.probe).toMatchObject({ used: false, reason: "expired" });
    expect(r.conditions.messages).toContain("Your probe reading from 5 hours ago has expired, so it was not used.");
    expect(r.sources.depth_kind).not.toBe("probe");
    expect(r.confidence).not.toBe("high");
  });

  it("a reading taken more than five miles from the boat is not used, and the result says so", async () => {
    await send(A, [probe({ lat: here.lat + 12 / 69 })]);
    const r = await ask(A);
    expect(r.temp_source_level).not.toBe(0);
    expect(r.probe).toMatchObject({ used: false, reason: "too_far" });
    expect(r.conditions.messages).toContain("Your probe reading was taken 12 miles from here, so it was not used.");
    // With no position from the phone there is nothing to measure against, so the reading's age alone decides.
    expect((await ask(A, { position: undefined })).temp_source_level).toBe(0);
  });

  it("the newest reading is the one used, and a full profile sets the depth where the water turns cold", async () => {
    await send(A, [probe({ taken_at: minutesAgo(90), break_depth_ft: 40 }), probe({
      taken_at: minutesAgo(10), break_depth_ft: null,
      profile: [{ depth_ft: 10, temp_f: 68 }, { depth_ft: 30, temp_f: 66 }, { depth_ft: 50, temp_f: 64 }, { depth_ft: 70, temp_f: 52 }, { depth_ft: 90, temp_f: 48 }],
    })]);
    const r = await ask(A);
    expect(r.temp_source_level).toBe(0);
    expect(r.probe).toMatchObject({ used: true, break_depth_ft: 60, minutes_ago: 10 });
    expect(r.engine.depth_ft!.min).toBeGreaterThanOrEqual(50);
    expect(r.engine.depth_ft!.min).toBeLessThanOrEqual(70);
  });

  it("a break depth typed for this request wins over the stored reading, and a past or future day never uses it", async () => {
    await send(A, [probe()]);
    const typed = await ask(A, { answers: { clarity: "clear", sky: "bright", wind: "breezy", break_depth_ft: 45 } });
    expect(typed.temp_source_level).toBe(4);
    expect(typed.engine.depth_ft).toEqual({ min: 45, max: 65 });
    const tomorrow = await ask(A, { date: "2026-07-16" });
    expect(tomorrow.temp_source_level).not.toBe(0);
    expect(tomorrow.probe).toBeNull();
  });

  it("G23: one angler's reading never reaches another angler, or a visitor who is not signed in", async () => {
    await send(A, [probe()]);
    for (const who of [B, null]) {
      const r = await ask(who);
      expect(r.temp_source_level).not.toBe(0);
      expect(r.probe).toBeNull();
      expect(JSON.stringify(r)).not.toContain("probe reading");
    }
  });

  it("readings sync like the rest of the log: once, checked, and only onto the angler's own trip", async () => {
    const tripA = { type: "trip", id: randomUUID(), port: "Ludington", started_at: minutesAgo(120), lines: ["Port rigger"] };
    await send(A, [tripA]);
    const full = probe({ trip_id: tripA.id, speed_at_ball_mph: 2.3, surface_speed_mph: 2.6, ball_depth_ft: 65, profile: [{ depth_ft: 20, temp_f: 66 }, { depth_ft: 60, temp_f: 54 }] });
    expect((await send(A, [full, full])).results.map((r) => r.status)).toEqual(["saved", "saved"]);
    const rows = (await db.query("select break_depth_ft::float, speed_at_ball_mph::float, ball_depth_ft::float, profile, trip_id from public.probe_readings where user_id = $1", [A])).rows;
    expect(rows).toEqual([{ break_depth_ft: 62, speed_at_ball_mph: 2.3, ball_depth_ft: 65, profile: [{ depth_ft: 20, temp_f: 66 }, { depth_ft: 60, temp_f: 54 }], trip_id: tripA.id }]);
    const bad = await send(B, [
      probe({ trip_id: tripA.id }),                                             // another angler's trip
      { ...full, trip_id: null, break_depth_ft: 70 },                                          // another angler's reading
      probe({ break_depth_ft: null }),                                          // neither a break nor a profile
      probe({ profile: Array.from({ length: 7 }, (_, i) => ({ depth_ft: i * 10, temp_f: 60 })) }), // more than six depths
      probe({ break_depth_ft: 900 }),
      { type: "probe_delete", id: full.id },                                    // not theirs to remove
    ]);
    expect(bad.results.map((r) => [r.status, r.reason])).toEqual([["refused", "unknown_trip"], ["refused", "taken"], ["refused", "invalid"], ["refused", "invalid"], ["refused", "invalid"], ["saved", undefined]]);
    expect((await db.query("select break_depth_ft::float as b from public.probe_readings where id = $1", [full.id])).rows).toEqual([{ b: 62 }]);
    await send(A, [{ type: "probe_delete", id: full.id }]);
    expect((await db.query("select 1 from public.probe_readings where user_id = $1", [A])).rowCount).toBe(0);
    expect((await ask(A)).probe).toBeNull();
  });
});

describe("the explanation of a setup built on the angler's own reading", async () => {
  const { checkAgentOutput } = await import("../src/server/agent/checks");
  const { recommend: build } = await import("../src/server/recommend");
  it("is refused unless it says the reading is the angler's own", async () => {
    const r = await build({ port: "Ludington", date: "2026-07-15", answers: { clarity: "clear", sky: "bright", wind: "breezy", break_depth_ft: 62 } }, { db: null, now: new Date("2026-07-15T16:00:00Z") });
    const words = { ...r.explanation, confidence_reason: "Depth comes from your own probe reading, taken 40 minutes ago." };
    const problems = (reason: string) => checkAgentOutput({ ...words, confidence_reason: reason } as never, r.engine, r.conditions, "2026-07-15", [], [words.confidence_reason], { ownReading: true }).problems.filter((p) => p.includes("probe"));
    expect(problems(words.confidence_reason)).toEqual([]);
    expect(problems("Depth comes from a temperature reading taken 40 minutes ago.")).toHaveLength(1);
    expect(problems("Depth comes from the buoy.")).toHaveLength(1);
  });
});
