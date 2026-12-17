/** Home's season cards as seeded (docs/SEASON-CARD.md): built from charter_months, one row read per port and month. */
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { rebuildSeasonCards, seasonCard } from "../src/server/season-card";

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("season cards", () => {
  let db: pg.Client;
  beforeAll(async () => { db = new pg.Client({ connectionString: url }); await db.connect(); });
  afterAll(async () => { await db.end(); });

  it("rebuilds twelve cards for each of the ten ports", async () => {
    expect(await rebuildSeasonCards(db)).toBe(120);
  });
  it("reads Grand Haven in May by name, the spec's worked example", async () => {
    const c = await seasonCard(db, "Grand Haven", 5);
    expect(c?.state === "normal" && c.rows.map((r) => [r.name, Math.round(r.rate), r.peak])).toEqual([["Chinook", 25, true], ["Coho", 7, false], ["Lake trout", 4, false]]);
    expect(c).toMatchObject({ from_year: 2016, to_year: 2025, sentence: "Best chinook month of the year here." });
  });
  it("reads by the port's id too", async () => {
    const id = (await db.query("select id from public.ports where name = 'Ludington'")).rows[0].id as string;
    const c = await seasonCard(db, id, 8);
    expect(c?.state === "normal" && c.rows.filter((r) => r.peak).map((r) => r.name)).toEqual(["Chinook", "Coho"]);
  });
  it("December is the thin card; a port with no charter data has none", async () => {
    expect(await seasonCard(db, "St. Joseph", 12)).toMatchObject({ state: "thin", line: "Too few charter trips in December to say." });
    const other = (await db.query("select p.name from public.ports p where not exists (select 1 from public.charter_months c where c.port_id = p.id) limit 1")).rows[0]?.name as string | undefined;
    if (other) expect(await seasonCard(db, other, 6)).toBeNull();
    expect(await seasonCard(db, "Nowhere", 6)).toBeNull();
  });
  it("the floors are the owner's thresholds: raising the hours floor thins a month", async () => {
    await db.query("update public.thresholds set value = '100000'::jsonb where name = 'season_min_hours'");
    try {
      await rebuildSeasonCards(db);
      expect((await seasonCard(db, "Grand Haven", 5))?.state).toBeUndefined();
    } finally {
      await db.query("update public.thresholds set value = '1000'::jsonb where name = 'season_min_hours'");
      await rebuildSeasonCards(db);
    }
    expect((await seasonCard(db, "Grand Haven", 5))?.state).toBe("normal");
  });
});
