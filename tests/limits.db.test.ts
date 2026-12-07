/**
 * Lakes and walleye, step 12 (docs/LAKES-WALLEYE-SPEC.md, 8 and 9): a port's agency link, Lake Erie's seasonal
 * notices, the border reminder's distance, and the tag on a catch logged across the Ontario line.
 */
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { inSeason, portLimits } from "../src/server/limits";
import { applyOps, syncInput } from "../src/server/log/sync";

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("limits links, lake notices and the Ontario line", () => {
  let db: pg.Client;
  const angler = randomUUID();
  const july = new Date("2026-07-15T15:00:00Z"), december = new Date("2026-12-07T15:00:00Z");
  const wipe = async () => {
    await db.query("delete from auth.users where email = 'limits-test@example.com'");
    await db.query("delete from public.ports where name like 'Limits Test %'");
    await db.query("delete from public.regulation_links where notes = 'limits test'");
  };
  beforeAll(async () => {
    db = new pg.Client({ connectionString: url }); await db.connect();
    await wipe();
    await db.query("insert into auth.users (id, email) values ($1, 'limits-test@example.com')", [angler]);
    await db.query(`insert into public.ports (name, state, lake, lat, lon, basin, jurisdiction, target_species, time_zone) values
      ('Limits Test West', 'OH', 'erie', 41.60, -83.10, 'erie_west', 'OH', '{walleye}', 'America/New_York'),
      ('Limits Test Central', 'OH', 'erie', 41.55, -81.60, 'erie_central', 'OH', '{walleye}', 'America/New_York'),
      ('Limits Test Bay', 'MI', 'huron', 43.64, -83.85, 'saginaw_inner', 'MI', '{walleye}', 'America/Detroit')`);
  });
  afterAll(async () => { await wipe(); await db.end(); });

  it("seeds Ontario's pages for the three lakes the line crosses, and Lake Erie's two notices, and no limit", async () => {
    const { rows } = await db.query("select lake, url, notes from public.regulation_links where jurisdiction = 'ON' and species is null order by lake");
    expect(rows.map((r) => r.lake)).toEqual(["erie", "huron", "st_clair"]);
    expect(rows[0].url).toBe("https://www.ontario.ca/document/ontario-fishing-regulations-summary/fisheries-management-zone-19");
    expect(rows[2].url).toBe(rows[0].url);
    expect(rows[1].url).toBe("https://www.ontario.ca/document/ontario-fishing-regulations-summary");
    // A note names a page. It never carries a number of fish, rods or inches.
    for (const r of rows) expect(r.notes.replace(/Zone 19/g, "")).not.toMatch(/\d/);
    const notices = await db.query("select basin, kind, season_start, season_end, url from public.lake_notices where lake = 'erie' and basin in ('erie_west', 'erie_central') order by kind");
    expect(notices.rows).toEqual([
      { basin: "erie_west", kind: "algae", season_start: "07-01", season_end: "10-31", url: "https://coastalscience.noaa.gov/science-areas/habs/hab-forecasts/lake-erie/" },
      { basin: "erie_central", kind: "low_oxygen", season_start: "06-01", season_end: "10-31", url: "https://coastalscience.noaa.gov/forecasting-and-modeling/lake-erie-hypoxia-forecast" },
    ]);
  });

  it("a Lake Michigan port gets no link, no notice and no border, in any month", async () => {
    for (const now of [july, december]) expect(await portLimits(db, "Ludington", now)).toEqual({ link: null, notices: [], border: null });
    expect(await portLimits(db, "No Such Port", july)).toEqual({ link: null, notices: [], border: null });
  });

  it("shows a basin's notice in its season only, in the spec's words", async () => {
    expect((await portLimits(db, "Limits Test West", july)).notices).toEqual([{ kind: "algae", text: "Algae bloom forecast active", url: "https://coastalscience.noaa.gov/science-areas/habs/hab-forecasts/lake-erie/" }]);
    expect((await portLimits(db, "Limits Test Central", july)).notices.map((n) => n.text)).toEqual(["Low oxygen forecast near the bottom"]);
    expect((await portLimits(db, "Limits Test West", december)).notices).toEqual([]);
    // June: low oxygen has started, algae has not.
    const june = new Date("2026-06-10T15:00:00Z");
    expect((await portLimits(db, "Limits Test West", june)).notices).toEqual([]);
    expect((await portLimits(db, "Limits Test Central", june)).notices).toHaveLength(1);
    expect((await portLimits(db, "Limits Test Bay", july)).notices).toEqual([]);
    expect(inSeason("01-05", "11-01", "02-01")).toBe(true);
    expect(inSeason("07-01", "07-01", "10-31")).toBe(true);
    expect(inSeason("11-01", "07-01", "10-31")).toBe(false);
  });

  it("gives the port its own agency's link when one is stored, and the border its distance and Ontario's page", async () => {
    const before = await portLimits(db, "Limits Test West", july);
    expect(before.link).toBeNull();
    expect(before.border).toEqual({ miles: 2, links: { ON: "https://www.ontario.ca/document/ontario-fishing-regulations-summary/fisheries-management-zone-19", MI: "https://www.michigan.gov/dnrdigests" } });
    await db.query("insert into public.regulation_links (jurisdiction, lake, species, url, notes) values ('OH', 'erie', 'walleye', 'https://example.com/ohio-walleye', 'limits test'), ('OH', 'erie', null, 'https://example.com/ohio', 'limits test')");
    const after = await portLimits(db, "Limits Test West", july);
    expect(after.link).toEqual({ url: "https://example.com/ohio-walleye", jurisdiction: "OH" });
    expect(after.border!.links.OH).toBe("https://example.com/ohio-walleye");
    expect((await portLimits(db, "Limits Test Bay", july)).border!.links.ON).toBe("https://www.ontario.ca/document/ontario-fishing-regulations-summary");
  });

  it("tags a catch logged across the line ON from its position, and leaves the rest alone", async () => {
    const trip = { type: "trip", id: randomUUID(), port: "Limits Test West", started_at: "2026-07-15T10:00:00Z", lines: ["Port board"] };
    const pass = (lat: number | null, lon: number | null) => ({ type: "pass", id: randomUUID(), trip_id: trip.id, line_name: "Port board", started_at: "2026-07-15T10:05:00Z", ended_at: "2026-07-15T10:50:00Z", lure_type: "spoon", lure_depth_ft: 20, speed_mph: 2, speed_source: "gps", water_depth_ft: 30, lat, lon, outcome: "landed", hit_at: "2026-07-15T10:40:00Z", species: "walleye" });
    const across = pass(42.0, -82.6), home = pass(41.6, -83.1), nowhere = pass(null, null);
    const out = await applyOps(db, angler, syncInput.parse({ ops: [trip, across, home, nowhere] }).ops, july);
    expect(out.results.map((r) => r.status)).toEqual(["saved", "saved", "saved", "saved"]);
    const tag = async (id: string) => (await db.query("select jurisdiction from public.passes where id = $1", [id])).rows[0].jurisdiction;
    expect([await tag(across.id), await tag(home.id), await tag(nowhere.id)]).toEqual(["ON", null, null]);
    // The pass is sent again from this side of the line: the tag follows the position.
    await applyOps(db, angler, syncInput.parse({ ops: [{ ...across, lat: 41.6, lon: -83.1 }] }).ops, july);
    expect(await tag(across.id)).toBeNull();
  });
});
