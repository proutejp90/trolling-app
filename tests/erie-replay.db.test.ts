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

  it("each port's pin is on land, so it takes the marine zone whose water is nearest, with that zone's forecast text", async () => {
    const rows = (await db.query("select p.name, p.marine_zone, p.nws->>'marine_office' as office, m.zone, m.forecast_text from public.ports p left join public.marine_forecasts m on m.port_id = p.id where p.lake = 'erie' order by p.name")).rows;
    expect(rows.map((r) => [r.name, r.marine_zone, r.office, r.zone])).toEqual(["Bolles Harbor", "Lake Erie Metropark", "Luna Pier", "Sterling State Park"].map((n) => [n, "LEZ444", "DTX", "LEZ444"]));
    for (const r of rows) expect(r.forecast_text, r.name).toMatch(/Michigan Waters of Lake Erie/i);
  });

  it("a port stored earlier under its county's land zone is moved to the marine zone at the next run, and its old text goes", async () => {
    const port = (await db.query("select id, nws from public.ports where name = 'Luna Pier'")).rows[0];
    await db.query("update public.ports set marine_zone = 'MIZ083', nws = nws - 'marine_office' where id = $1", [port.id]);
    await db.query("update public.marine_forecasts set zone = 'MIZ083', forecast_text = 'Monroe County land forecast' where port_id = $1", [port.id]);
    process.env.FIXTURES = "replay:erie";
    let again: RefreshSummary;
    try { again = await refreshConditions(db, now); } finally { delete process.env.FIXTURES; }
    expect(again.errors).toEqual([]);
    const after = (await db.query("select p.marine_zone, p.nws->>'marine_office' as office, p.nws->>'grid_id' as grid, m.zone, m.forecast_text from public.ports p left join public.marine_forecasts m on m.port_id = p.id where p.id = $1", [port.id])).rows[0];
    expect(after).toMatchObject({ marine_zone: "LEZ444", office: "DTX", grid: "DTX", zone: "LEZ444" });
    expect(after.forecast_text).not.toMatch(/Monroe County/);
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
