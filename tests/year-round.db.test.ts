/**
 * Year-round recommendations against Postgres (docs/YEAR-ROUND.md): the season is decided on the cached
 * surface temperature, and every seeded port gets a setup on every date. Rows are hand-built; nothing is fetched.
 */
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { isBodyBait } from "@recommender/engine";
import { storeModel, type ModelUpload } from "../src/server/jobs/model";
import { recommend } from "../src/server/recommend";
import { loadRuleset } from "../src/server/ruleset";

const url = process.env.DATABASE_URL;
const answers = { clarity: "clear" as const, sky: "overcast" as const, wind: "breezy" as const };
const cOf = (f: number) => (f - 32) * 5 / 9;

describe.skipIf(!url)("year-round recommendations", () => {
  let db: pg.Client, port: string, station: string;
  const clear = () => db.query("truncate public.observations, public.forecasts, public.marine_forecasts, public.recommendations, public.model_points cascade");

  /** One surface reading at noon UTC on each of the days before `now`, newest first, in °F. */
  async function surface(now: Date, temps_f: number[]) {
    for (const [i, f] of temps_f.entries()) {
      await db.query("insert into public.observations (station_id, observed_at, water_temp_c) values ($1, $2, $3)", [station, new Date(now.getTime() - (i * 24 + 2) * 3_600_000), cOf(f).toFixed(1)]);
    }
  }
  async function model(now: Date, at: Date, surfaceF: number) {
    const FT = 3.28084, bottoms = { near: 40 / FT, mid: 200 / FT, off: 250 / FT };
    const upload: ModelUpload = {
      run_at: now.toISOString(),
      points: (["near", "mid", "off"] as const).map((label, i) => ({ port_id: port, label, lat: 43.06, lon: -86.26 - i * 0.03, node_index: 200 + i, bottom_depth_m: Math.round(bottoms[label] * 100) / 100 })),
      profiles: (["near", "mid", "off"] as const).map((label) => ({
        port_id: port, label, valid_at: new Date(Math.round(at.getTime() / 3_600_000) * 3_600_000).toISOString(), is_forecast: at > now,
        profile: Array.from({ length: 20 }, (_, k) => ({ depth_m: Math.round(((k + 0.5) / 20) * bottoms[label] * 100) / 100, temp_c: Math.round(cOf(surfaceF) * 100) / 100 })),
        surface_temp_c: Math.round(cOf(surfaceF) * 100) / 100, break_depth_m: null, band_depth_m: null,
      })),
    };
    await storeModel(db, upload, now);
  }

  beforeAll(async () => {
    db = new pg.Client({ connectionString: url });
    await db.connect();
    port = (await db.query("select id from public.ports where name = 'Grand Haven'")).rows[0].id;
    station = (await db.query("select station_id from public.port_stations ps join public.stations s on s.id = ps.station_id where ps.port_id = $1 and s.source <> 'nws' order by ps.distance_mi limit 1", [port])).rows[0].station_id;
  });
  afterAll(async () => { await clear(); await db.end(); });
  beforeEach(clear);

  it("every date of the year returns a recommendation for every seeded port, and none is out of season", async () => {
    const { ports } = await loadRuleset(db);
    expect(ports.length).toBeGreaterThan(0);
    const now = new Date("2026-01-01T15:00:00Z");
    for (const p of ports) {
      for (let d = new Date("2026-01-01T12:00:00Z"); d.getUTCFullYear() === 2026; d = new Date(d.getTime() + 86_400_000)) {
        const date = d.toISOString().slice(0, 10);
        // A break depth stands in for the temperature data a summer month needs. Cold water never needs it.
        const r = await recommend({ port: p.name, date, answers: { ...answers, break_depth_ft: 50, mode: "offshore" } }, { db, now, store: false });
        expect(r.status, `${p.name} ${date}`).toBe("ok");
        expect(r.engine.setups.length, `${p.name} ${date}`).toBeGreaterThan(0);
        expect(r.season.targets.length).toBeGreaterThan(0);
      }
    }
  }, 240_000);

  it("January at Grand Haven: brown trout first, body baits lead, no salmon plug, no meat rig, and the cold-water notice", async () => {
    const { catalog } = await loadRuleset(db);
    const r = await recommend({ port: "Grand Haven", date: "2027-01-15", answers }, { db, now: new Date("2027-01-15T15:00:00Z"), store: false });
    expect(r.status).toBe("ok");
    expect(r.season).toMatchObject({ cold: true, basis: "dates", period: "winter" });
    expect(r.season.targets[0]).toBe("Brown trout");
    expect(r.season.line).toMatch(/calendar decided/);
    const lure = (id: string) => catalog.lures.find((l) => l.id === id)!;
    expect(r.engine.setups[0]!.lure_type).toBe("plug");
    for (const s of r.engine.setups) {
      expect(["plug", "spoon"]).toContain(s.lure_type);
      if (s.lure_type === "plug") expect(isBodyBait(lure(s.lure_id)), s.lure_name).toBe(true);
    }
    expect(r.notices.cold_water).toMatch(/dangerous within minutes.*life jacket.*plan/);
    expect(r.notices.ice).toMatch(/cannot see ice/);
    expect(r.notices).toMatchObject({ regulations: true, alerts_first: true });
    // The templates speak: the agent's prompt is written for Chinook.
    expect(r.agent_available).toBe(false);
    expect(r.explanation.conditions_summary).toMatch(/trout have moved shallow/);
    expect(r.confidence_reason).toMatch(/cold-water rules/);
    expect(r.reports).toEqual([]);
  });

  it("March 20: lure depth no deeper than 15 ft", async () => {
    const r = await recommend({ port: "Grand Haven", date: "2027-03-20", answers }, { db, now: new Date("2027-03-20T15:00:00Z"), store: false });
    expect(r.engine.depth_ft!.max).toBeLessThanOrEqual(15);
    expect(r.engine.depth_source).toBe("C02");
  });

  it("early May: a 48 °F week gets the cold-water rules and a 52 °F week the Chinook rules, and the screen says what decided it", async () => {
    const now = new Date("2027-05-04T15:00:00Z");
    await surface(now, [48, 48, 47, 49, 48, 48, 48]);
    const cold = await recommend({ port: "Grand Haven", date: "2027-05-04", answers }, { db, now, store: false });
    expect(cold.season).toMatchObject({ cold: true, basis: "measured", temp_f: 48 });
    expect(cold.season.station?.days).toBe(7);
    expect(cold.season.line).toMatch(/^Cold-water rules apply\. The surface at .+ averaged 48 °F over the last 7 days, below the 50 °F line\.$/);
    expect(cold.engine.fired.map((f) => f.code)).toContain("C01");
    expect(cold.notices.cold_water).not.toBeNull();
    // No ice sentence in May.
    expect(cold.notices.ice).toBeNull();

    await clear();
    await surface(now, [52, 52, 52, 52, 52, 52, 52]);
    const warm = await recommend({ port: "Grand Haven", date: "2027-05-04", answers }, { db, now, store: false });
    expect(warm.season).toMatchObject({ cold: false, basis: "measured", temp_f: 52, period: "chinook" });
    expect(warm.season.line).toMatch(/^Chinook rules apply\. .* averaged 52 °F .* not below the 50 °F line\.$/);
    expect(warm.engine.fired.map((f) => f.code)).toContain("R01");
    expect(warm.notices).toEqual({ cold_water: null, ice: null, regulations: false, alerts_first: false });
  });

  it("one cold day in a week that averages 53 °F does not switch the rules", async () => {
    const now = new Date("2027-05-04T15:00:00Z");
    await surface(now, [44, 55, 54, 55, 54, 55, 54]);
    const r = await recommend({ port: "Grand Haven", date: "2027-05-04", answers }, { db, now, store: false });
    expect(r.season).toMatchObject({ cold: false, basis: "measured", temp_f: 53 });
    // The surface today is under the line, so the standing notice still shows.
    expect(r.notices.cold_water).not.toBeNull();
  });

  it("a July day with a 45 °F surface after an upwelling still gets the Chinook rules", async () => {
    const now = new Date("2027-07-14T15:00:00Z");
    await surface(now, [45, 45, 45, 45, 45, 45, 45]);
    const r = await recommend({ port: "Grand Haven", date: "2027-07-14", answers }, { db, now, store: false });
    expect(r.season).toMatchObject({ cold: false, basis: "summer_guard" });
    expect(r.season.line).toMatch(/Chinook rules apply\. The surface is 45 °F, but from June 1 to September 30/);
    expect(r.engine.fired.map((f) => f.code)).toContain("R02");
    expect(r.notices.cold_water).not.toBeNull();
  });

  it("with too few days from a station, the lake model decides and the screen says it is modeled", async () => {
    const now = new Date("2027-11-20T15:00:00Z");
    await surface(now, [41, 41]);
    await model(now, now, 53);
    const r = await recommend({ port: "Grand Haven", date: "2027-11-20", answers: { ...answers, break_depth_ft: 60 } }, { db, now, store: false });
    expect(r.season).toMatchObject({ cold: false, basis: "modeled", temp_f: 53 });
    expect(r.season.line).toMatch(/NOAA's lake model decided.*53 °F.*modeled, not measured/);
  });

  it("a day ahead uses the model's forecast, and in cold water fishes the near point at about half its depth", async () => {
    const now = new Date("2027-11-10T15:00:00Z"), trip = new Date("2027-11-12T12:00:00Z");
    await model(now, trip, 46);
    const r = await recommend({ port: "Grand Haven", date: "2027-11-12", time_window: "first_light", answers }, { db, now, store: false });
    expect(r.conditions.model?.point).toBe("near");
    expect(r.season).toMatchObject({ cold: true, basis: "modeled", temp_f: 46 });
    expect(r.engine.depth_source).toBe("C03");
    expect(r.engine.depth_ft).toEqual({ min: 16, max: 24 });
  });

  it("no temperature from any source: the dates decide and the screen says so", async () => {
    const r = await recommend({ port: "Grand Haven", date: "2027-04-10", answers }, { db, now: new Date("2027-04-10T15:00:00Z"), store: false });
    expect(r.season).toMatchObject({ cold: true, basis: "dates", temp_f: null });
    expect(r.season.line).toMatch(/No surface temperature is available for this date, so the calendar decided/);
  });

  it("every seeded lure is marked a stand-in, the house plugs included, so a real lure from the catalog file leads it", async () => {
    const { catalog } = await loadRuleset(db);
    expect(catalog.lures.length).toBeGreaterThan(0);
    for (const l of catalog.lures) expect(l.is_placeholder, l.name).toBe(true);
  });
});
