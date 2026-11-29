/** Phase 5b: the personal results stage through the whole stack. The angler's own log re-orders what the rules allow, and only theirs (G23). */
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { loadProgress } from "../src/server/log/data";
import { personalPasses } from "../src/server/log/personal";
import { applyOps, syncInput } from "../src/server/log/sync";
import { cacheKey, recommend } from "../src/server/recommend";

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("personal results", () => {
  let db: pg.Client;
  const A = randomUUID(), B = randomUUID();
  const now = new Date("2026-08-10T15:00:00Z");
  const wipe = async () => { await db.query("delete from auth.users where email like 'own-test-%'"); await db.query("select public.refresh_personal_results()"); };
  beforeAll(async () => { db = new pg.Client({ connectionString: url }); await db.connect(); });
  afterAll(async () => { await wipe(); await db.end(); });
  beforeEach(async () => {
    await wipe();
    await db.query("truncate public.observations, public.model_points cascade");
    await db.query("insert into auth.users (id, email) values ($1, 'own-test-a@example.com'), ($2, 'own-test-b@example.com')", [A, B]);
  });
  const input = { port: "Muskegon", date: "2026-08-10", time_of_day: "day" as const, answers: { clarity: "clear" as const, sky: "bright" as const, wind: "breezy" as const, mode: "offshore" as const } };
  const ask = (user: string | null, store = false) => recommend(input, { db, now, store, ...(user ? { user: { id: user } } : {}) });
  const send = (user: string, ops: unknown[]) => applyOps(db, user, syncInput.parse({ ops }).ops, now);
  /** A trip with `count` half-hour passes on one setup, the first `hits` of them hits. */
  async function log(user: string, port: string, day: string, count: number, hits: number, setup: { lure_type: string; lure_id?: string | null; finish_id?: string | null; depth: number; speed?: number }) {
    const trip = { type: "trip", id: randomUUID(), port, started_at: `${day}T08:00:00Z`, ended_at: `${day}T23:00:00Z`, lines: ["Port rigger"] };
    const passes = Array.from({ length: count }, (_, i) => {
      const start = new Date(Date.parse(trip.started_at) + i * 30 * 60_000);
      return { type: "pass", id: randomUUID(), trip_id: trip.id, line_name: "Port rigger", started_at: start.toISOString(), ended_at: new Date(start.getTime() + 30 * 60_000).toISOString(),
        lure_type: setup.lure_type, lure_id: setup.lure_id ?? null, finish_id: setup.finish_id ?? null, lure_depth_ft: setup.depth, speed_mph: setup.speed ?? null, outcome: i < hits ? "landed" : "no_hit" };
    });
    const { results } = await send(user, [trip, ...passes]);
    expect(results.every((r) => r.status === "saved")).toBe(true);
  }

  it("with a log of 30 passes the first-ranked setup changes to the angler's best option and shows its counts; with 10, nothing changes", async () => {
    const rules = await ask(null);
    expect(rules.engine.personal).toBeNull();
    const type = rules.engine.setups[0]!.lure_type, mine = rules.engine.setups.filter((s) => s.lure_type === type);
    const first = mine[0]!, second = mine[1]!;
    const depth = Math.round((rules.engine.depth_ft!.min + rules.engine.depth_ft!.max) / 2);
    const on = (s: typeof first) => ({ lure_type: s.lure_type, lure_id: s.lure_id, finish_id: s.finish_id, depth });

    // Ten passes: fewer than the stage needs. The spread is the rules' own, and the result says how many more it wants.
    await log(A, "Muskegon", "2026-08-05", 10, 6, on(second));
    const few = await ask(A);
    expect(few.engine.setups).toEqual(rules.engine.setups);
    expect(few.engine.personal).toMatchObject({ status: "too_few", passes: 10, needed: 10 });
    expect(few.explanation).toEqual(rules.explanation);

    // Thirty: 6 hits in 14 on the second choice, 1 in 6 on the rules' first.
    await log(A, "Muskegon", "2026-08-06", 4, 0, on(second));
    await log(A, "Muskegon", "2026-08-07", 6, 1, on(first));
    await log(A, "Muskegon", "2026-08-08", 10, 0, { lure_type: type, depth });
    const own = await ask(A);
    expect(own.engine.personal).toMatchObject({ status: "applied", passes: 30, best: { finish_id: second.finish_id, hits: 6, passes: 14 }, first: { hits: 1, passes: 6 } });
    expect(own.engine.setups[0]).toMatchObject({ rank: 1, lure_type: type, finish_id: second.finish_id, finish_name: second.finish_name });
    expect(own.engine.setups.map((s) => s.lure_type)).toEqual(rules.engine.setups.map((s) => s.lure_type)); // each type keeps its lines
    expect(own.engine.depth_ft).toEqual(rules.engine.depth_ft);
    // The reason is tagged Your log and states the counts. It sits with that lure type's reasons.
    const reasons = own.explanation.groups.find((g) => g.lure_type === type)!.reasons;
    expect(reasons.at(-1)).toEqual({ text: `Your log: 6 hits in 14 passes on ${second.finish_name} at this depth, here, around this time of year. The rules' first choice, ${first.finish_name}, has 1 hit in 6 passes.`, rule_codes: [], tags: ["your_log"] });
    expect(own.traits[second.finish_id]).toBeDefined(); // the promoted finish can still be drawn

    // G23: another angler, and an angler who is not signed in, get the rules' spread.
    expect((await ask(B)).engine.setups).toEqual(rules.engine.setups);
    expect((await ask(null)).engine.setups).toEqual(rules.engine.setups);
    // A result the log shaped is never shared from the cache: its key carries the angler.
    expect(cacheKey(input, now, A)).not.toBe(cacheKey(input, now, null));
  });

  it("chooses passes at the port and its neighbours, within a month either side of the date in any year, and nobody else's", async () => {
    const port = (await db.query("select id from public.ports where name = 'Ludington'")).rows[0].id;
    const setup = { lure_type: "spoon", depth: 60 };
    await log(A, "Ludington", "2026-08-08", 3, 0, setup);  // here, this month
    await log(A, "Pentwater", "2025-07-20", 2, 0, setup);  // a neighbour, last season, three weeks earlier in the year
    await log(A, "St. Joseph", "2026-08-08", 4, 0, setup); // too far
    await log(A, "Ludington", "2026-06-01", 5, 0, setup);  // too early in the year
    await log(B, "Ludington", "2026-08-08", 6, 0, setup);  // someone else's
    expect(await personalPasses(db, A, port, "2026-08-10", 30)).toHaveLength(5);
    expect(await personalPasses(db, B, port, "2026-08-10", 30)).toHaveLength(6);
    expect(await personalPasses(db, randomUUID(), port, "2026-08-10", 30)).toEqual([]);
    // The progress meters on My data count by the same rule.
    expect((await loadProgress(db, A, now, 30)).find((p) => p.port === "Ludington")).toEqual({ port: "Ludington", passes: 5 });
  });

  it("G21: hits on a finish a rule excludes leave it excluded, say so with the counts, and are kept for the owner", async () => {
    const rules = await ask(null);
    const out = rules.engine.excluded_finishes.find((e) => /^[0-9a-f-]{36}$/.test(e.finish_id));
    expect(out).toBeDefined();
    const lure = rules.engine.setups.find((s) => s.lure_id === out!.lure_id) ?? rules.engine.setups[0]!;
    const depth = Math.round((rules.engine.depth_ft!.min + rules.engine.depth_ft!.max) / 2);
    await log(A, "Muskegon", "2026-08-05", 6, 3, { lure_type: lure.lure_type, lure_id: out!.lure_id, finish_id: out!.finish_id, depth });
    await log(A, "Muskegon", "2026-08-06", 24, 0, { lure_type: lure.lure_type, depth });
    const own = await ask(A, true);
    expect(own.engine.setups.some((s) => s.finish_id === out!.finish_id)).toBe(false);
    expect(own.engine.notes).toContain(`Your log has 3 hits in 6 passes on ${out!.name}. Rule ${out!.rule_code} keeps it out at this depth, so it is not in the spread.`);
    const kept = (await db.query("select rule_code, finish_name, hits, passes from public.rule_conflicts where user_id = $1", [A])).rows;
    expect(kept).toEqual([{ rule_code: out!.rule_code, finish_name: out!.name, hits: 3, passes: 6 }]);
    // Asked again, the row is brought up to date, not doubled. And the angler's passes are not stored with the recommendation.
    await ask(A, true);
    expect((await db.query("select count(*)::int as n from public.rule_conflicts where user_id = $1", [A])).rows[0].n).toBe(1);
    const stored = (await db.query("select context from public.recommendations where user_id = $1 order by created_at desc limit 1", [A])).rows[0];
    if (stored) expect(JSON.stringify(stored.context)).not.toContain("personal_passes");
  });
});
