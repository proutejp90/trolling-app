/** The DNR ingest for the walleye ports, against Postgres: the two recorded bulletins, a stub model, the walleye lakes in testing. */
import pg from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { walleyePorts } from "../seed/walleye/ports";
import { ingestReports } from "../src/server/jobs/reports";
import type { ExtractCall } from "../src/server/reports/extract";

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("DNR report ingest for walleye ports", () => {
  let db: pg.Client;
  const now = new Date("2026-08-20T13:10:00Z");
  const calls: { place: string; target?: string }[] = [];
  /** One walleye row for every walleye paragraph, carrying the place it was read under; nothing for a salmon paragraph. */
  const stub: ExtractCall = async ({ user, target }) => {
    const place = /^Port: (.+)$/m.exec(user)![1]!;
    calls.push({ place, target });
    if (target !== "walleye") return { rows: [] };
    return { rows: [{ species: "walleye", fished_from: "boat", water_depth_min_ft: null, water_depth_max_ft: null, lure_depth_min_ft: null, lure_depth_max_ft: null, lures: ["crawler harness"], colors: [], water_temp_f: null, break_depth_ft: null, notes: place, presentation: "harness", lead_ft: null, weight: null }] };
  };
  beforeAll(async () => { db = new pg.Client({ connectionString: url }); await db.connect(); });
  afterAll(async () => { await db.query("truncate public.reports cascade"); await db.end(); });
  beforeEach(async () => {
    vi.stubGlobal("fetch", () => { throw new Error("a test tried to reach the network"); });
    process.env.FIXTURES = "replay:reports"; calls.length = 0;
    await db.query("truncate public.reports cascade");
    await db.query("update public.lakes set active = true, admin_only = true where id in ('huron', 'erie')");
  });
  afterEach(async () => { vi.unstubAllGlobals(); delete process.env.FIXTURES; await db.query("update public.lakes set active = false, admin_only = false where id in ('huron', 'erie')"); });

  const rows = async (date: string) => (await db.query(
    `select p.name as port, rr.species, rr.presentation, rr.notes, rr.passed_validation, rr.source_paragraph from public.report_rows rr
     join public.reports r on r.id = rr.report_id join public.ports p on p.id = rr.port_id where r.report_date = $1 and rr.species = 'walleye' order by p.name, rr.notes`, [date])).rows;

  it("the seed's report places are the ones in the database", async () => {
    const got = (await db.query("select name, report_places from public.ports where lake in ('huron', 'erie') order by name")).rows;
    expect(got).toEqual([...walleyePorts].sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({ name: p.name, report_places: p.report_places })));
    expect((await db.query("select count(*)::int as n from public.ports where lake = 'michigan' and report_places <> '{}'")).rows[0].n).toBe(0);
  });

  it("July 15, 2026: each port gets its paragraph's rows, and an area paragraph is read once for all its ports", async () => {
    const summary = await ingestReports(db, now, { call: stub, ids: ["MIDNR-420a592"] });
    expect(summary.errors).toEqual([]);
    const got = await rows("2026-07-15");
    expect(got.map((r) => [r.port, r.notes])).toEqual([
      ["Au Gres", "Tawas/Au Gres"], ["Bay City", "Lower Saginaw Bay"], ["Bolles Harbor", "Lake Erie"], ["Caseville", "Caseville"], ["Lake Erie Metropark", "Lake Erie"],
      ["Luna Pier", "Lake Erie"], ["Quanicassee", "Quanicassee"], ["Sebewaing", "Sebewaing"], ["Standish", "Tawas/Au Gres"], ["Sterling State Park", "Lake Erie"], ["Tawas", "Tawas/Au Gres"],
    ]);
    expect(got.every((r) => r.presentation === "harness" && r.passed_validation)).toBe(true);
    expect(got.find((r) => r.port === "Luna Pier")!.source_paragraph).toMatch(/^Walleye fishing continued to be slow/);
    const walleye = calls.filter((c) => c.target === "walleye").map((c) => c.place).sort();
    expect(walleye).toEqual(["Caseville", "Lake Erie", "Lower Saginaw Bay", "Quanicassee", "Sebewaing", "Tawas/Au Gres"]);
    // The Lake Michigan ports are still read, with the salmon prompt.
    expect(calls.filter((c) => c.target === undefined).length).toBeGreaterThan(5);
  });

  it("with the walleye lakes off, no walleye paragraph is read and no walleye row is stored", async () => {
    await db.query("update public.lakes set active = false, admin_only = false where id in ('huron', 'erie')");
    await ingestReports(db, now, { call: stub, ids: ["MIDNR-420a592"] });
    expect(calls.filter((c) => c.target === "walleye")).toEqual([]);
    expect(await rows("2026-07-15")).toEqual([]);
  });

  it("reading the same report again replaces a port's rows and does not double them", async () => {
    await ingestReports(db, now, { call: stub, ids: ["MIDNR-425abbc"] });
    await ingestReports(db, now, { call: stub, ids: ["MIDNR-425abbc"], reextract: true });
    const got = await rows("2026-08-19");
    expect(got.map((r) => [r.port, r.notes])).toEqual([
      ["Bolles Harbor", "Lake Erie"], ["Caseville", "Eastern Saginaw Bay"], ["Lake Erie Metropark", "Lake Erie"], ["Luna Pier", "Lake Erie"],
      ["Quanicassee", "Eastern Saginaw Bay"], ["Sebewaing", "Eastern Saginaw Bay"], ["Sterling State Park", "Lake Erie"],
    ]);
  });
});
