/** W1 ports and stations (docs/LAKES-WALLEYE-SPEC.md, sections 1, 3 and 16 step 4): seeded, unconfirmed, and out of sight while their lakes are off. */
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { walleyePorts } from "../seed/walleye/ports";
import { walleyeStations } from "../seed/walleye/stations";
import { lakeAt, portListed, portWorked, readLakes, stationWorked } from "../src/server/lakes";
import { portsAndLakes } from "../src/server/ports";
import { loadRuleset } from "../src/server/ruleset";

const url = process.env.DATABASE_URL;

describe("which lake a point is on", () => {
  const lakes = [
    { id: "huron", lat_min: 43.0, lat_max: 46.4, lon_min: -84.75, lon_max: -79.6 },
    { id: "st_clair", lat_min: 42.25, lat_max: 42.75, lon_min: -83.0, lon_max: -82.35 },
    { id: "erie", lat_min: 41.3, lat_max: 43.0, lon_min: -83.6, lon_max: -78.8 },
  ];
  it("picks the smallest box, so Lake St. Clair is not read as Lake Erie", () => {
    expect(lakeAt(lakes, 42.45, -82.7)).toBe("st_clair");
    expect(lakeAt(lakes, 41.83, -83.19)).toBe("erie");
    expect(lakeAt(lakes, 43.98, -83.6)).toBe("huron");
    expect(lakeAt(lakes, 43.2, -86.3)).toBeNull();
    expect(lakeAt(lakes.filter((l) => l.id !== "erie"), 41.83, -83.19)).toBeNull();
  });
});

describe.skipIf(!url)("W1 ports and stations", () => {
  let db: pg.Client;
  beforeAll(async () => { db = new pg.Client({ connectionString: url }); await db.connect(); await db.query("begin"); });
  afterAll(async () => { await db.query("rollback"); await db.end(); });

  it("holds the twelve ports as the state's launch listing has them, each a Michigan walleye port in its basin", async () => {
    const { rows } = await db.query("select name, state, lake, basin, lat::float8 as lat, lon::float8 as lon, jurisdiction, target_species, shore, coords_source from public.ports where coords_source is not null order by name");
    expect(rows.length).toBe(12);
    for (const p of walleyePorts) {
      const row = rows.find((r) => r.name === p.name);
      expect(row, p.name).toMatchObject({ state: "MI", lake: p.lake, basin: p.basin, lat: p.lat, lon: p.lon, jurisdiction: "MI", target_species: ["walleye"], shore: null });
      expect(row.coords_source).toBe(`Michigan DNR boating access site ${p.site}, ${p.site_name}`);
    }
    // Every port sits inside its own lake's box.
    const lakes = await readLakes(db);
    for (const p of walleyePorts) expect(lakeAt(lakes, p.lat, p.lon), p.name).toBe(p.lake);
  });

  it("no port's coordinates are confirmed until the owner checks them", async () => {
    expect((await db.query("select count(*)::int as n from public.ports where coords_confirmed_at is not null")).rows[0].n).toBe(0);
  });

  it("holds the NDBC stations near them, and links each port to stations on its own lake only", async () => {
    const { rows } = await db.query("select external_id, name, lake, lat::float8 as lat, lon::float8 as lon from public.stations where source = 'ndbc' and lake <> 'michigan'");
    expect(rows.length).toBe(walleyeStations.length);
    for (const s of walleyeStations) expect(rows.find((r) => r.external_id === s.external_id), s.external_id).toMatchObject({ name: s.name, lake: s.lake, lat: s.lat, lon: s.lon });
    const links = (await db.query(
      `select p.name, count(*)::int as n, min(ps.distance_mi)::float8 as nearest, bool_and(s.lake = p.lake) as same_lake
       from public.ports p join public.port_stations ps on ps.port_id = p.id join public.stations s on s.id = ps.station_id
       where p.coords_source is not null group by p.name`)).rows;
    expect(links.length).toBe(12);
    for (const l of links) { expect(l.n, l.name).toBeGreaterThan(0); expect(l.nearest, l.name).toBeLessThan(25); expect(l.same_lake, l.name).toBe(true); }
    expect((await db.query("select count(*)::int as n from public.port_stations ps join public.ports p on p.id = ps.port_id join public.stations s on s.id = ps.station_id where s.lake <> p.lake")).rows[0].n).toBe(0);
  });

  const lakesOf = async (where: string, table = "ports") => (await db.query(`select distinct lake from public.${table} where ${where} order by lake`)).rows.map((r) => r.lake);

  it("while Lake Huron and Lake Erie are off, nobody is shown the ports and no job works for them", async () => {
    expect(await lakesOf(portListed())).toEqual(["michigan"]);
    expect(await lakesOf(portWorked())).toEqual(["michigan"]);
    expect(await lakesOf(stationWorked(), "stations")).toEqual(["michigan"]);
    expect((await db.query(`select count(*)::int as n from public.ports p where ${portWorked("p.")}`)).rows[0].n).toBe((await db.query("select count(*)::int as n from public.ports where lake = 'michigan' and active")).rows[0].n);
    // The recommendation knows no such port, so asking for one by name gets nothing.
    expect((await loadRuleset(db)).ports.every((p) => p.lake === "michigan")).toBe(true);
    for (const who of [{}, { admin: true }]) {
      const offered = await portsAndLakes(who);
      expect(offered.lakes.map((l) => l.id)).toEqual(["michigan"]);
      expect(offered.ports.every((p) => p.lake === "michigan")).toBe(true);
    }
  });

  it("a lake in testing is worked by the jobs and still listed for nobody but an admin", async () => {
    await db.query("update public.lakes set active = true, admin_only = true where id = 'erie'");
    expect(await lakesOf(portListed())).toEqual(["michigan"]);
    expect(await lakesOf(portWorked())).toEqual(["erie", "michigan"]);
    expect(await lakesOf(stationWorked(), "stations")).toEqual(["erie", "michigan"]);
    expect((await loadRuleset(db)).ports.some((p) => p.name === "Luna Pier")).toBe(true);
    await db.query("update public.lakes set active = false, admin_only = false where id = 'erie'");
  });
});
