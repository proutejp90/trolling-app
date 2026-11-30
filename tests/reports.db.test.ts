/** Phase 4 ingest against Postgres: the two bulletins the spec names, replayed from fixtures, with a stub model. */
import { readFileSync } from "node:fs";
import pg from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ingestReports } from "../src/server/jobs/reports";
import type { ExtractCall, ExtractedRow } from "../src/server/reports/extract";

const url = process.env.DATABASE_URL;
const expected = JSON.parse(readFileSync("fixtures/reports/expected-rows.json", "utf8")) as { reports: { id: string; report_date: string; rows: (Partial<ExtractedRow> & { port: string })[] }[] };

/** Answers as a careful reader would for the spec's ports, and with nothing for the rest. */
const stub: ExtractCall = async ({ user }) => {
  const port = /^Port: (.+)$/m.exec(user)![1], date = /^Report date: (.+)$/m.exec(user)![1];
  const rows = expected.reports.find((r) => r.report_date === date)!.rows.filter((r) => r.port === port).map((r) => ({
    species: "chinook", fished_from: "boat", water_depth_min_ft: null, water_depth_max_ft: null, lure_depth_min_ft: null, lure_depth_max_ft: null, lures: [], colors: [], water_temp_f: null, break_depth_ft: null, notes: null, ...r, port: undefined,
  })).map((r) => JSON.parse(JSON.stringify(r)));
  return { rows };
};

describe.skipIf(!url)("DNR report ingest", () => {
  let db: pg.Client;
  const now = new Date("2026-08-20T13:10:00Z");
  beforeAll(async () => { db = new pg.Client({ connectionString: url }); await db.connect(); });
  afterAll(async () => { await db.query("truncate public.reports cascade"); await db.end(); });
  beforeEach(async () => { vi.stubGlobal("fetch", () => { throw new Error("a test tried to reach the network"); }); process.env.FIXTURES = "replay:reports"; await db.query("truncate public.reports cascade"); });
  afterEach(() => { vi.unstubAllGlobals(); delete process.env.FIXTURES; });

  const rowsFor = async (port: string, date: string) => (await db.query(
    `select rr.*, r.report_date::text as report_date, r.source_url from public.report_rows rr join public.reports r on r.id = rr.report_id join public.ports p on p.id = rr.port_id
     where p.name = $1 and r.report_date = $2`, [port, date])).rows;

  it("the July 15 and Aug. 19, 2026 bulletins parse to the expected rows", async () => {
    const summary = await ingestReports(db, now, { call: stub, ids: ["MIDNR-425abbc", "MIDNR-420a592"] });
    expect(summary.errors).toEqual([]);
    expect(summary.reports.map((r) => r.report_date).sort()).toEqual(["2026-07-15", "2026-08-19"]);
    for (const report of expected.reports) {
      for (const { port, ...want } of report.rows) {
        const got = await rowsFor(port, report.report_date);
        expect(got, `${port} ${report.report_date}`).toHaveLength(1);
        for (const [field, value] of Object.entries(want)) expect(Array.isArray(value) ? got[0][field] : (typeof value === "number" ? Number(got[0][field]) : got[0][field]), `${port} ${field}`).toEqual(value);
        expect(got[0]).toMatchObject({ passed_validation: true, review_status: "auto" });
        expect(got[0].source_url).toBe(`https://content.govdelivery.com/bulletins/gd/${report.id}`);
      }
    }
    // The source paragraph is kept beside each row, word for word, for the review queue.
    expect((await rowsFor("Muskegon", "2026-08-19"))[0].source_paragraph).toMatch(/^Boat anglers caught fair numbers of Chinook salmon/);
    // Only ports the app covers get rows, and only where the report has a paragraph for them.
    const ports = (await db.query("select distinct p.name from public.report_rows rr join public.ports p on p.id = rr.port_id order by 1")).rows.map((r) => r.name);
    expect(ports).toEqual(["Grand Haven", "Leland", "Ludington", "Muskegon"]);
    // The whole report's text is stored once, for audit.
    const report = (await db.query("select raw_text, source from public.reports where report_date = '2026-08-19'")).rows[0];
    expect(report.source).toBe("michigan_dnr");
    expect(report.raw_text).toContain("Southwest Lower Peninsula | Muskegon: Boat anglers caught fair numbers");
  });

  it("a paragraph with no salmon content yields no Chinook rows", async () => {
    const summary = await ingestReports(db, now, { call: stub, ids: ["MIDNR-425abbc"] });
    // Manistee has a paragraph in the report; the reader found nothing to extract from it.
    expect(summary.reports[0]!.ports.find((p) => p.port === "Manistee")).toEqual({ port: "Manistee", rows: 0, passed: 0 });
    expect(await rowsFor("Manistee", "2026-08-19")).toEqual([]);
  });

  it("a row that fails a check is stored for review and kept out of recommendations", async () => {
    const bad: ExtractCall = async ({ user }) => (/Port: Muskegon/.test(user)
      ? { rows: [{ species: "chinook", fished_from: "boat", water_depth_min_ft: 90, water_depth_max_ft: 170, lure_depth_min_ft: 50, lure_depth_max_ft: 100, lures: [], colors: [], water_temp_f: 54, break_depth_ft: null, notes: null }] }
      : { rows: [] });
    await ingestReports(db, now, { call: bad, ids: ["MIDNR-425abbc"] });
    const row = (await rowsFor("Muskegon", "2026-08-19"))[0];
    expect(row.passed_validation).toBe(false); // 54 °F is not in the paragraph
    expect(row.notes).toMatch(/Failed checks: 54 is not in the paragraph/);
    expect((await db.query("select count(*)::int as n from public.usable_report_rows")).rows[0].n).toBe(0);
  });

  it("the weekly run reads the newest report it has not stored, once", async () => {
    const first = await ingestReports(db, now, { call: stub, limit: 1 });
    expect(first.reports.map((r) => r.report_date)).toEqual(["2026-08-19"]); // the day before the test clock
    expect(first.listed).toBeGreaterThan(40);
    // A second run does not read it again. It moves on to the week before, which this test set does not hold:
    // that is reported as an error for that report, and nothing is made up for it.
    const second = await ingestReports(db, now, { call: stub, limit: 1 });
    expect(second.reports.map((r) => r.report_date)).toEqual(["2026-08-12"]);
    expect(second.errors).toHaveLength(1);
    expect(second.errors[0]).toMatch(/^Report 2026-08-12: No fixture/);
    expect((await db.query("select report_date::text from public.reports")).rows).toEqual([{ report_date: "2026-08-19" }]);
  });

  it("catches up a report a run missed, newest first, within the season so far", async () => {
    // On Sept. 30 the reports from Aug. 26 on are stored, and Aug. 19 was missed: the run goes back for it.
    const newer = ["MIDNR-42d38b0", "MIDNR-42c1dbe", "MIDNR-42aff44", "MIDNR-4292fc6", "MIDNR-4280cb4", "MIDNR-426de2b"];
    for (const id of newer) await db.query("insert into public.reports (source, source_url, report_date, raw_text, fetched_at) values ('michigan_dnr', $1, '2026-09-01', 'stored', now())", [`https://content.govdelivery.com/bulletins/gd/${id}`]);
    const late = await ingestReports(db, new Date("2026-09-30T13:10:00Z"), { call: stub, limit: 1 });
    expect(late.reports.map((r) => r.report_date)).toEqual(["2026-08-19"]);
    expect((await db.query("select count(*)::int as n from public.reports where report_date = '2026-08-19'")).rows[0].n).toBe(1);
  });

  it("reads nothing older than the catch-up window, as when the DNR suspends the report for winter", async () => {
    // The last report of 2026 is Nov. 4; 120 days on, in March, there is nothing left to catch up.
    const winter = await ingestReports(db, new Date("2027-03-20T13:10:00Z"), { call: stub });
    expect(winter).toMatchObject({ reports: [], skipped: "No new report since the last one stored." });
    expect((await db.query("select count(*)::int as n from public.reports")).rows[0].n).toBe(0);
  });

  it("does nothing, and stores nothing, without a model", async () => {
    const summary = await ingestReports(db, now, { call: null });
    expect(summary.skipped).toMatch(/No model is configured/);
    expect((await db.query("select count(*)::int as n from public.reports")).rows[0].n).toBe(0);
  });

  it("one port's failed extraction does not lose the others", async () => {
    const flaky: ExtractCall = async (args) => { if (/Port: Leland/.test(args.user)) throw new Error("model timed out"); return stub(args); };
    const summary = await ingestReports(db, now, { call: flaky, ids: ["MIDNR-425abbc"] });
    expect(summary.reports[0]!.ports.find((p) => p.port === "Leland")).toMatchObject({ rows: 0, error: "model timed out" });
    expect(await rowsFor("Muskegon", "2026-08-19")).toHaveLength(1);
  });

  it("reading a report again replaces its rows instead of doubling them", async () => {
    await ingestReports(db, now, { call: stub, ids: ["MIDNR-425abbc"] });
    await ingestReports(db, now, { call: stub, ids: ["MIDNR-425abbc"] });
    expect(await rowsFor("Muskegon", "2026-08-19")).toHaveLength(1);
    expect((await db.query("select count(*)::int as n from public.reports")).rows[0].n).toBe(1);
  });
});
