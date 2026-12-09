/**
 * Station discovery against Postgres, replaying Seagull as recorded on 2026-11-28 at 23:13 UTC:
 * the Muskegon and Ludington summer buoys out of the water, another buoy covering Muskegon.
 */
import pg from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadConditions } from "../src/server/conditions";
import { refreshSeagull, type RefreshSummary } from "../src/server/jobs/refresh";
import { discoverStations, discoveryDue } from "../src/server/jobs/stations";
import { loadRuleset } from "../src/server/ruleset";

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("station discovery", () => {
  let db: pg.Client, muskegon: { id: string; name: string; shore: "east"; lat: number; lon: number; time_zone: string };
  const now = new Date("2026-11-28T23:13:40Z");
  const summary = (): RefreshSummary => ({ now: now.toISOString(), stations: [], forecasts: [], errors: [] });
  // Everything this test adds is a Seagull station the seed does not have. The seeded ones are left as they were.
  let seeded: string[] = [];
  const clean = async () => {
    await db.query("truncate public.observations, public.model_points cascade");
    await db.query("delete from public.stations where source = 'seagull' and not (external_id = any($1))", [seeded]);
    await db.query("update public.stations set meta = meta - 'discovered_at' where source = 'seagull'");
  };
  beforeAll(async () => {
    db = new pg.Client({ connectionString: url }); await db.connect();
    seeded = (await db.query("select external_id from public.stations where source = 'seagull' and not (meta ? 'discovered_at')")).rows.map((r) => r.external_id);
    const p = (await db.query("select id, name, shore, lat, lon, time_zone from public.ports where name = 'Muskegon'")).rows[0];
    muskegon = { ...p, lat: Number(p.lat), lon: Number(p.lon) };
  });
  afterAll(async () => { await clean(); await db.end(); });
  beforeEach(async () => { vi.stubGlobal("fetch", () => { throw new Error("a test tried to reach the network"); }); process.env.FIXTURES = "replay:discovery"; await clean(); });
  afterEach(() => { vi.unstubAllGlobals(); delete process.env.FIXTURES; });
  const thresholds = async () => (await loadRuleset(db)).thresholds;
  const station = async (id: string) => (await db.query("select s.*, (select distance_mi from public.port_stations ps where ps.station_id = s.id and ps.port_id = $2) as miles from public.stations s where source = 'seagull' and external_id = $1", [id, muskegon.id])).rows[0];

  it("stores every Lake Michigan station on Seagull's list and links each to the ports in range", async () => {
    expect(await discoveryDue(db, now)).toBe(true);
    const found = await discoverStations(db, now, await thresholds());
    expect(found.stored).toBeGreaterThan(60);
    expect(found.listed).toBeGreaterThan(found.stored); // another lake's station was on the list and left out
    const buoy = await station("274");
    expect(buoy).toMatchObject({ name: "Muskegon", lake: "michigan" });
    expect(Number(buoy.miles)).toBeLessThan(6);
    expect(buoy.meta.params.wind_dir).toEqual(expect.any(Number));
    // The summer buoy is still known, out of the water, with its thermistor string on record.
    expect(await station("49")).toMatchObject({ name: "Muskegon Buoy", has_temp_profile: true });
    // A station 100 miles away is stored and not linked to this port.
    expect((await station("698")).miles).toBeNull();
    // Discovery is daily: not due again until tomorrow, and running it twice adds nothing.
    expect(await discoveryDue(db, new Date(now.getTime() + 3_600_000))).toBe(false);
    expect(await discoveryDue(db, new Date(now.getTime() + 25 * 3_600_000))).toBe(true);
    const before = (await db.query("select count(*)::int as n from public.stations")).rows[0].n, links = (await db.query("select count(*)::int as n from public.port_stations")).rows[0].n;
    await discoverStations(db, now, await thresholds());
    expect((await db.query("select count(*)::int as n from public.stations")).rows[0].n).toBe(before);
    expect((await db.query("select count(*)::int as n from public.port_stations")).rows[0].n).toBe(links);
  });

  it("a place where water samples were taken is not a station: none is stored, and one stored before is removed", async () => {
    // Seagull lists each one-off sample as a dataset of type sampling_location (25 on Lake Michigan in this recording,
    // hundreds on Lake Erie). They never report. One is put in first, as an earlier discovery stored it, linked to a port.
    const old = (await db.query(
      `insert into public.stations (source, external_id, name, lake, lat, lon, has_temp_profile, seasonal, meta)
       values ('seagull', '375', 'GLAMR sample samp_2232', 'michigan', 42.77, -86.3, false, false, '{"platform_type":"sampling_location","params":{"temps":[]}}') returning id`)).rows[0].id;
    await db.query("insert into public.port_stations (port_id, station_id, distance_mi, rank) values ($1, $2, 30, 99)", [muskegon.id, old]);
    const found = await discoverStations(db, now, await thresholds());
    expect((await db.query("select count(*)::int as n from public.stations where source = 'seagull' and (meta->>'platform_type' = 'sampling_location' or name like 'GLAMR sample%')")).rows[0].n).toBe(0);
    expect((await db.query("select count(*)::int as n from public.port_stations where station_id = $1", [old])).rows[0].n).toBe(0);
    // The real stations are all still there: buoys, towers and fixed stations that measure something the app reads.
    expect(found.stored).toBe(101);
    const types = (await db.query("select meta->>'platform_type' as t, count(*)::int as n from public.stations where source = 'seagull' and meta ? 'discovered_at' group by 1 order by 1")).rows;
    expect(types).toEqual([{ t: "fixed", n: 8 }, { t: "moored_buoy", n: 71 }, { t: "tower", n: 22 }]);
  });

  it("with the summer buoys out, Muskegon shows the covering buoy's wind, waves and water, each with its name and age", async () => {
    const s = summary();
    await refreshSeagull(db, now, await thresholds(), s);
    expect(s.errors).toEqual([]);
    expect(s.discovery?.stored).toBeGreaterThan(60);
    expect(s.stations.find((x) => x.id === "274")).toMatchObject({ name: "Muskegon", newest: "2026-11-28T22:22:01.000Z" });
    // The summer buoy is on the list as out of the water, and nothing is asked of it.
    expect(s.stations.find((x) => x.id === "49")).toMatchObject({ readings: 0, note: "not reporting" });

    const c = await loadConditions(db, muskegon, "2026-11-28", "now", now, await thresholds());
    const buoy = c.readings.find((r) => r.station === "Muskegon")!;
    expect(buoy).toMatchObject({ in_range: true, age_minutes: 52, wind_dir_deg: 240, wind_speed_mph: 17.9, wave_height_ft: 4.2, water_temp_f: 42.6, sources: ["GLOS"] });
    expect(buoy.used_for).toContain("water");
    expect(c.temp_source_level).toBe(2);
    expect(c.temp_station).toMatchObject({ name: "Muskegon" });
    expect(c.water_temp_surface_f).toBe(42.6);
    expect(c.wind_source).toBe("Measured");
    expect(c.wind_calm).toBe(false);
    expect(c.forecast_panel.observed_waves).toMatchObject({ station: "Muskegon", height_ft: 4.2, period_s: 5.68, age_minutes: 52 });
  });

  it("a station whose newest reading is 3 hours old is not used", async () => {
    await refreshSeagull(db, now, await thresholds(), summary());
    const later = new Date(now.getTime() + 2.2 * 3_600_000); // the buoy's last word is now just over 3 hours old
    const c = await loadConditions(db, muskegon, "2026-11-28", "now", later, await thresholds());
    expect(c.temp_source_level).toBe(5);
    expect(c.temp_station).toBeNull();
    expect(c.wind_source).not.toBe("Measured");
    expect(c.readings.find((r) => r.station === "Muskegon")!.used_for).toEqual([]);
    expect(c.messages).toContain("No buoy within 25 miles has reported in the last 120 minutes. Results use month defaults.");
  });

  it("another lake's stations are stored only once that lake is on, under its name, and linked to its own ports alone", async () => {
    const erie = async () => (await db.query(
      `select s.lake, (select count(*)::int from public.port_stations ps join public.ports p on p.id = ps.port_id where ps.station_id = s.id and p.lake = 'erie') as erie_ports,
         (select count(*)::int from public.port_stations ps join public.ports p on p.id = ps.port_id where ps.station_id = s.id and p.lake <> 'erie') as other_ports
       from public.stations s where s.source = 'seagull' and s.external_id = '5'`)).rows[0];
    await discoverStations(db, now, await thresholds());
    expect(await erie()).toBeUndefined(); // TREC Tower, off Erie, Pennsylvania: Lake Erie is off
    await db.query("update public.lakes set active = true, admin_only = true where id = 'erie'");
    await db.query("insert into public.ports (name, state, lake, lat, lon, basin, jurisdiction, target_species) values ('Discovery Test Erie', 'PA', 'erie', 42.15, -80.1, 'erie_central', 'PA', '{walleye}')");
    try {
      await discoverStations(db, now, await thresholds());
      expect(await erie()).toEqual({ lake: "erie", erie_ports: 1, other_ports: 0 });
      expect((await db.query("select count(*)::int as n from public.stations where source = 'seagull' and lake = 'michigan'")).rows[0].n).toBeGreaterThan(60);
    } finally {
      await db.query("delete from public.ports where name = 'Discovery Test Erie'");
      await db.query("update public.lakes set active = false, admin_only = false where id = 'erie'");
    }
  });

  it("a dataset that appears on the list is read at the next cycle, with nothing seeded for it", async () => {
    // The buoy is taken off the books entirely, as if it had been deployed this morning.
    await db.query("delete from public.stations where source = 'seagull' and external_id = '274'");
    expect(await station("274")).toBeUndefined();
    await refreshSeagull(db, now, await thresholds(), summary());
    expect((await db.query("select count(*)::int as n from public.observations o join public.stations s on s.id = o.station_id where s.external_id = '274'")).rows[0].n).toBeGreaterThan(3);
  });
});
