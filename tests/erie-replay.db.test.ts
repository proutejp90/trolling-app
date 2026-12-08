/**
 * One Lake Erie date, replayed (docs/LAKES-WALLEYE-SPEC.md, 12; fixtures/README.md, `erie`): the refresh job reads the
 * recorded NDBC and National Weather Service answers for the four Michigan ports on Lake Erie, and a walleye
 * recommendation is built on what it stored. No test reaches the network.
 */
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { refreshConditions, type RefreshSummary } from "../src/server/jobs/refresh";
import { recommend } from "../src/server/recommend";
import { addWalleyeLures, removeMaker } from "./walleye-lures";

const url = process.env.DATABASE_URL;
export const ERIE_NOW = "2026-12-08T19:06:00Z";
const MAKER = "Erie Replay Test Co.";

describe.skipIf(!url)("the Lake Erie replay fixture", () => {
  let db: pg.Client;
  let summary: RefreshSummary;
  const now = new Date(ERIE_NOW);
  beforeAll(async () => {
    db = new pg.Client({ connectionString: url }); await db.connect();
    vi.stubGlobal("fetch", () => { throw new Error("a test tried to reach the network"); });
    await addWalleyeLures(db, MAKER, "Replay");
    // Lake Erie alone, as it was recorded: Lake Michigan's ports have no answers in this set.
    await db.query("update public.lakes set active = (id = 'erie'), admin_only = false where id in ('erie', 'michigan')");
    await db.query("truncate public.observations, public.forecasts, public.marine_forecasts, public.recommendations cascade");
    process.env.FIXTURES = "replay:erie";
    try { summary = await refreshConditions(db, now); } finally { delete process.env.FIXTURES; }
  }, 120_000);
  afterAll(async () => {
    vi.unstubAllGlobals();
    await db.query("update public.lakes set active = (id = 'michigan'), admin_only = false where id in ('erie', 'michigan')");
    await db.query("truncate public.observations, public.forecasts, public.marine_forecasts, public.recommendations cascade");
    // The replay looked up the Lake Erie ports' forecast grid and marine zone; a lake that is off has none.
    await db.query("update public.ports set marine_zone = null, nws = null where lake <> 'michigan'");
    await removeMaker(db, MAKER);
    await db.end();
  });

  it("fills the cache for the four Lake Erie ports with no error: a forecast each, and the stations that answer in December", () => {
    expect(summary.errors).toEqual([]);
    expect(summary.forecasts.map((f) => f.port).sort()).toEqual(["Bolles Harbor", "Lake Erie Metropark", "Luna Pier", "Sterling State Park"]);
    const by = new Map(summary.stations.map((s) => [s.id, s]));
    // The lights and the crib report all winter; the buoys came out in October and say nothing recent.
    for (const id of ["THLO1", "SBIO1", "TWCO1", "THRO1"]) expect(by.get(id)!.readings).toBeGreaterThan(0);
    for (const id of ["45165", "45200", "45201", "45202"]) expect(by.get(id)!.readings).toBe(0);
    expect(by.get("KTTF")!.readings).toBeGreaterThan(0);
  });

  it("a walleye recommendation at Luna Pier is built on it: wind and sky from the forecast, depth from the sonar marks", async () => {
    const rec = await recommend({ port: "Luna Pier", date: "2026-12-08", answers: { marks_depth_ft: 22 } }, { db, now, store: false, user: null });
    expect(rec.status).toBe("ok");
    expect(rec.engine.target).toBe("walleye");
    expect(rec.questions).toEqual([]);
    expect(rec.sources.depth).toBe("your sonar marks");
    expect(rec.engine.setups.length).toBeGreaterThan(0);
    for (const s of rec.engine.setups) expect(["crankbait", "crawler_harness", "spoon"]).toContain(s.lure_type);
    expect(rec.conditions.forecast_panel.hours.length).toBeGreaterThan(0);
  });
});
