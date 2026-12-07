/** New ports with no shared data, against Postgres: a Lake Erie port walks down the order in section 11 of the lakes spec. */
import pg from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FALLBACK_PROMPT, PATTERN_LABEL } from "../src/lib/port-fallback";
import { catchReport } from "../src/server/catches";

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("the new-port fallback order", () => {
  let db: pg.Client;
  const now = new Date("2026-08-10T15:00:00Z");
  const wipe = async () => {
    await db.query("delete from public.shared_catches where source_key like 'fallback-test-%'");
    await db.query("delete from public.reports where source_url like 'https://example.com/fallback-test%'");
  };
  beforeAll(async () => { db = new pg.Client({ connectionString: url }); await db.connect(); });
  afterAll(async () => { await db.end(); });
  beforeEach(async () => { await wipe(); await db.query("update public.lakes set active = true, admin_only = true where id = 'erie'"); });
  afterEach(async () => { await wipe(); await db.query("update public.lakes set active = false, admin_only = false where id = 'erie'"); });

  /** `anglers` different anglers each share one walleye at a port, two days ago. */
  const share = async (port: string, anglers: number, from = 0) => {
    for (let i = from; i < from + anglers; i++) await db.query(
      `insert into public.shared_catches (port_id, catch_date, time_window, species, depth_band, lure_type, reporter_hash, source_key, visible_at)
       select id, '2026-08-08', 'morning', 'walleye', 20, 'crankbait', $2, $3, '2026-08-08T18:00:00Z' from public.ports where name = $1`, [port, `fallback-angler-${i}`, `fallback-test-${port}-${i}`]);
  };
  const report = (port = "Luna Pier") => catchReport(db, { port, nearby: false, userId: null, now });

  it("4: nothing anywhere is the starting pattern, labeled, with the prompt", async () => {
    const r = await report();
    expect(r.state).toBe("few");
    expect(r.fallback).toEqual({ level: "pattern", label: PATTERN_LABEL, prompt: FALLBACK_PROMPT });
  });
  it("3: a recent DNR report for the port is shown, labeled with the agency and date", async () => {
    const id = (await db.query("insert into public.reports (source, source_url, report_date, raw_text, fetched_at) values ('michigan_dnr', 'https://example.com/fallback-test', '2026-08-05', 'x', now()) returning id")).rows[0].id;
    await db.query(`insert into public.report_rows (report_id, port_id, species, source_paragraph, passed_validation, review_status, fished_from, presentation)
                    select $1, id, 'walleye', 'Walleye were caught off Stony Point on crawler harnesses.', true, 'auto', 'boat', 'harness' from public.ports where name = 'Luna Pier'`, [id]);
    const r = await report();
    expect(r.fallback).toEqual({ level: "report", label: "Michigan DNR report, Aug 5", prompt: FALLBACK_PROMPT });
    expect(r.state === "few" && r.dnr).toEqual({ report_date: "2026-08-05", text: "Walleye were caught off Stony Point on crawler harnesses." });
  });
  it("2: five anglers across the basin show the basin's figures and no other level's", async () => {
    await share("Luna Pier", 2); await share("Bolles Harbor", 3, 2);
    const r = await report();
    expect(r.fallback).toEqual({ level: "basin", label: "Across the Western Basin", prompt: FALLBACK_PROMPT });
    expect(r.state).toBe("report");
    if (r.state !== "report") return;
    expect({ anglers: r.anglers, catches: r.catches }).toEqual({ anglers: 5, catches: 5 });
    expect(r.ports.sort()).toEqual(["Bolles Harbor", "Lake Erie Metropark", "Luna Pier", "Sterling State Park"]);
    expect(r.species).toEqual([{ name: "walleye", n: 5 }]);
    // With nearby asks for the same thing: the basin's ports and nothing added.
    const near = await catchReport(db, { port: "Luna Pier", nearby: true, userId: null, now });
    expect(near.state === "report" && near.ports.length).toBe(4);
  });
  it("2: four anglers across the basin are not enough", async () => {
    await share("Luna Pier", 2); await share("Bolles Harbor", 2, 2);
    expect((await report()).fallback?.level).toBe("pattern");
  });
  it("1: five anglers at the port show the port's own figures, with no label", async () => {
    await share("Luna Pier", 5); await share("Bolles Harbor", 3, 5);
    const r = await report();
    expect(r.fallback).toEqual({ level: "port", label: null, prompt: null });
    expect(r.state === "report" && { anglers: r.anglers, ports: r.ports }).toEqual({ anglers: 5, ports: ["Luna Pier"] });
  });
  it("a Lake Michigan port has no fallback at all", async () => {
    const r = await report("Ludington");
    expect(r).not.toHaveProperty("fallback");
  });
});
