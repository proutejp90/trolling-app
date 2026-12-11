/** The lake map's stored copy against Postgres: the job fills a row a lake, a visitor reads it, and anything else is built live. */
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LAKE_OVERVIEW_MAX_AGE_MIN, lakeOverview, lakeOverviewFor, storeLakeOverviews } from "../src/server/lake";

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("the lake map's stored copy", () => {
  let db: pg.Client;
  const now = new Date("2026-08-20T14:05:00Z");
  const later = (min: number) => new Date(now.getTime() + min * 60_000);
  /** The same client, counting what is asked of it. */
  const counting = () => {
    const texts: string[] = [];
    return { texts, q: { query: ((text: string, params?: unknown[]) => { texts.push(String(text)); return db.query(text, params as unknown[]); }) as typeof db.query } };
  };

  beforeAll(async () => {
    db = new pg.Client({ connectionString: url });
    await db.connect();
    await db.query("begin");
    await db.query("update public.lakes set active = true, admin_only = (id = 'huron') where id in ('michigan', 'erie', 'huron')");
    await db.query("delete from public.lake_overviews");
  });
  afterAll(async () => { await db.query("rollback"); await db.end(); });

  it("the job stores a row for every lake visitors can see, and none for a lake in testing or off", async () => {
    const out = await storeLakeOverviews({ db, now, call: null, model: null });
    expect(out.lakes.map((l) => l.lake).sort()).toEqual(["erie", "michigan"]);
    const rows = (await db.query("select lake_id, built_at, jsonb_array_length(ports) as n from public.lake_overviews order by lake_id")).rows;
    expect(rows.map((r) => r.lake_id)).toEqual(["erie", "michigan"]);
    expect(rows.every((r) => new Date(r.built_at).getTime() === now.getTime())).toBe(true);
    expect(Number(rows[1]!.n)).toBe(out.lakes.find((l) => l.lake === "michigan")!.ports);
    expect(Number(rows[1]!.n)).toBeGreaterThan(1);
  });

  it("a visitor's map reads the stored row with one query, and gets what a live build gives", async () => {
    const live = await lakeOverview({ db, now, call: null, model: null }, { lake: "michigan" });
    const c = counting();
    const stored = await lakeOverviewFor({ db: c.q, now: later(10), call: null, model: null }, { lake: "michigan" });
    expect(c.texts.length).toBe(1);
    expect(stored).toEqual(live);
  });

  it("the job run again replaces the row", async () => {
    await storeLakeOverviews({ db, now: later(30), call: null, model: null });
    const rows = (await db.query("select built_at from public.lake_overviews where lake_id = 'michigan'")).rows;
    expect(rows.length).toBe(1);
    expect(new Date(rows[0]!.built_at).getTime()).toBe(later(30).getTime());
    await storeLakeOverviews({ db, now, call: null, model: null });
  });

  it("a row older than the limit is not used: the map is built live", async () => {
    const c = counting();
    const out = await lakeOverviewFor({ db: c.q, now: later(LAKE_OVERVIEW_MAX_AGE_MIN + 1), call: null, model: null }, { lake: "michigan" });
    expect(c.texts.length).toBeGreaterThan(10);
    expect(out.ports.length).toBeGreaterThan(1);
  });

  it("an admin's map is always built live, so a lake in testing shows its ports", async () => {
    const c = counting();
    const out = await lakeOverviewFor({ db: c.q, now: later(5), call: null, model: null }, { lake: "huron", admin: true });
    expect(c.texts.some((t) => /lake_overviews/.test(t))).toBe(false);
    expect(out.ports.length).toBeGreaterThan(0);
  });

  it("a lake with no row, or a store that cannot be read, is built live", async () => {
    await db.query("delete from public.lake_overviews where lake_id = 'erie'");
    expect((await lakeOverviewFor({ db, now: later(5), call: null, model: null }, { lake: "erie" })).ports.length).toBeGreaterThan(0);
    const broken = { query: ((text: string, params?: unknown[]) => (/lake_overviews/.test(String(text)) ? Promise.reject(new Error("relation does not exist")) : db.query(text, params as unknown[]))) as typeof db.query };
    expect((await lakeOverviewFor({ db: broken, now: later(5), call: null, model: null }, { lake: "michigan" })).ports.length).toBeGreaterThan(1);
  });
});
