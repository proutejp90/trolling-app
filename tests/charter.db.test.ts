/**
 * The DNR's charter months as seeded (docs/CHARTER-MONTHS.md): loaded for the app's ten Lake Michigan ports,
 * read back as Usually, by month, on the catches answer and in Ask's get_season.
 */
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runLookup, newMemo } from "../src/server/ask/lookups";
import { catchReport } from "../src/server/catches";
import { charterUsual } from "../src/server/charter";

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("charter months", () => {
  let db: pg.Client;
  beforeAll(async () => { db = new pg.Client({ connectionString: url }); await db.connect(); });
  afterAll(async () => { await db.end(); });

  it("the seed holds months for each of the ten ports", async () => {
    const { rows } = await db.query("select p.name, count(*)::int as n from public.charter_months c join public.ports p on p.id = c.port_id group by 1");
    expect(rows.map((r) => r.name).sort()).toEqual(["Frankfort", "Grand Haven", "Holland", "Leland", "Ludington", "Manistee", "Muskegon", "Pentwater", "South Haven", "St. Joseph"]);
    for (const r of rows) expect(r.n).toBeGreaterThan(100);
  });

  it("Muskegon in August: the last ten years of the logs, with Chinook the top fish", async () => {
    const u = (await charterUsual(db, { name: "Muskegon" }))!;
    expect(u).toMatchObject({ from_year: 2016, to_year: 2025 });
    const aug = u.months.find((m) => m.month === 8)!;
    expect(aug.shown).toBe(true);
    expect(aug.species[0]).toMatchObject({ species: "chinook" });
    expect(aug.species[0]!.per100).toBeGreaterThan(5);
  });

  it("the catches answer carries it, with the port's month", async () => {
    const r = await catchReport(db, { port: "Muskegon", nearby: false, userId: null, now: new Date("2026-08-10T15:00:00Z") });
    expect(r.month).toBe(8);
    expect(r.usual?.months.some((m) => m.month === 8 && m.shown)).toBe(true);
  });

  it("Ask's get_season answers from it, and a group like salmon keeps Chinook and coho", async () => {
    const ctx = { db, now: new Date("2026-10-14T14:00:00Z"), user: null, timeZone: "America/Detroit", current: null, home: "Ludington" };
    const r = await runLookup("get_season", { port: "Ludington", species: "salmon", month: 8 }, ctx, newMemo(ctx));
    expect(r).toMatchObject({ data: { available: true, port: "Ludington", months: [{ month: 8 }] } });
    const fish = (r!.data as { months: { species: { species: string }[] }[] }).months[0]!.species.map((s) => s.species);
    expect(fish.length).toBeGreaterThan(0);
    expect(fish.every((f) => f === "chinook" || f === "coho")).toBe(true);
  });

  it("a walleye port has no charter months", async () => {
    const ctx = { db, now: new Date("2026-10-14T14:00:00Z"), user: null, timeZone: "America/Detroit", current: null, home: "Ludington" };
    const r = await runLookup("get_season", { port: "Nowhere Harbor", month: 8 }, ctx, newMemo(ctx));
    expect(r).toMatchObject({ data: { available: false, note: "No charter data for Nowhere Harbor." } });
  });
});
