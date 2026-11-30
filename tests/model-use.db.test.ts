/**
 * Phase 2b acceptance: the lake model in the fallback ladder (G24 to G27), against Postgres.
 * Model rows are hand-built in the job's shape; buoy data comes from the recorded fixtures.
 */
import { readFileSync } from "node:fs";
import pg from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { stations } from "../seed/stations";
import { loadConditions, tripMoment } from "../src/server/conditions";
import { recordModelChecks, storeModel, type ModelUpload } from "../src/server/jobs/model";
import { refreshConditions, storeReadings } from "../src/server/jobs/refresh";
import { steepestDropM } from "../src/server/model";
import { recommend } from "../src/server/recommend";
import { loadRuleset } from "../src/server/ruleset";
import { parseSeagullObs } from "../src/server/sources/seagull";
import { hourly } from "../src/server/sources/types";

const url = process.env.DATABASE_URL;
const FT = 3.28084;

/**
 * A 20-layer column: `surfaceC` down to the break, 6 °C below it. At the default surface
 * temperature the water cools through 55 °F exactly halfway across the step, so the band
 * starts at the break, as in the spec's scenarios.
 */
function column(bottomM: number, breakM: number, surfaceC = 19.56) {
  const profile = Array.from({ length: 20 }, (_, k) => {
    const depth = Math.round(((k + 0.5) / 20) * bottomM * 100) / 100;
    return { depth_m: depth, temp_c: depth < breakM ? surfaceC : 6 };
  });
  const k = profile.findIndex((p) => p.temp_c === 6);
  const mid = k > 0 ? Math.round(((profile[k - 1]!.depth_m + profile[k]!.depth_m) / 2) * 100) / 100 : null;
  return { profile, surface_temp_c: surfaceC, break_depth_m: mid, band_depth_m: mid };
}

describe.skipIf(!url)("lake model in the recommendation", () => {
  let db: pg.Client, muskegon: string, ludington: string;
  const clear = () => db.query("truncate public.observations, public.forecasts, public.marine_forecasts, public.recommendations, public.model_points cascade");
  const hour = (d: Date) => new Date(Math.round(d.getTime() / 3_600_000) * 3_600_000);

  /** Three sample points for a port, with one profile each at every time given. */
  async function model(port: string, runAt: Date, times: { at: Date; breakFt: number; surfaceC?: number }[], where = { lat: 43.2, lon: -86.42 }) {
    const bottoms = { near: 60 / FT, mid: 200 / FT, off: 250 / FT };
    const upload: ModelUpload = {
      run_at: runAt.toISOString(),
      points: (["near", "mid", "off"] as const).map((label, i) => ({ port_id: port, label, lat: where.lat, lon: where.lon - i * 0.03, node_index: 100 + i, bottom_depth_m: Math.round(bottoms[label] * 100) / 100 })),
      profiles: times.flatMap((t) => (["near", "mid", "off"] as const).map((label) => ({
        port_id: port, label, valid_at: hour(t.at).toISOString(), is_forecast: t.at > runAt, ...column(bottoms[label], Math.min(t.breakFt / FT, bottoms[label] * 0.8), t.surfaceC),
      }))),
    };
    await storeModel(db, upload, runAt);
  }
  const answers = { clarity: "clear" as const, sky: "bright" as const, wind: "breezy" as const };

  beforeAll(async () => {
    db = new pg.Client({ connectionString: url });
    await db.connect();
    const ids = (await db.query("select name, id from public.ports where name in ('Muskegon', 'Ludington')")).rows;
    muskegon = ids.find((r) => r.name === "Muskegon").id; ludington = ids.find((r) => r.name === "Ludington").id;
  });
  afterAll(async () => { await clear(); await db.end(); });
  beforeEach(async () => { vi.stubGlobal("fetch", () => { throw new Error("a test tried to reach the network"); }); await clear(); });
  afterEach(() => { vi.unstubAllGlobals(); delete process.env.FIXTURES; });

  it("G24: with the buoys out, a May day uses the modeled profile, fires R05, and is medium confidence", async () => {
    const now = new Date("2026-05-10T14:00:00Z");
    process.env.FIXTURES = "replay:winter";
    expect((await refreshConditions(db, now)).errors).toEqual([]);
    await model(muskegon, new Date(now.getTime() - 3 * 3_600_000), [{ at: now, breakFt: 40 }]);

    const r = await recommend({ port: "Muskegon", date: "2026-05-10", answers }, { db, now });
    expect(r).toMatchObject({ status: "ok", temp_source_level: "1m", confidence: "medium" });
    expect(r.engine.fired.map((f) => f.code)).toContain("R05");
    // The mid point sits over 200 ft, 10 ft a layer: the break is 35 to 45 ft and the range runs 20 ft below it.
    expect(r.conditions.model).toMatchObject({ point: "mid", is_forecast: false, age_hours: 3 });
    expect(r.conditions.model!.points.find((p) => p.label === "mid")).toMatchObject({ water_depth_ft: 200, layer_ft: 10, break_ft: { min: 35, max: 45 } });
    expect(r.engine.depth_ft).toEqual({ min: 35, max: 65 });
    // Labeled modeled everywhere it is said.
    expect(r.confidence_reason).toBe("Depth comes from NOAA's lake model, run 3 hours ago. It is modeled, not measured.");
    expect(r.conditions.messages[0]).toBe("Measured water data is unavailable until buoys return. Depth comes from NOAA's lake model.");
    expect(r.sources).toMatchObject({ depth: "NOAA's lake model", depth_kind: "model" });
    expect(r.prefilled.find((p) => p.field === "depth")).toMatchObject({ source: "Modeled" });
    expect(r.prefilled.find((p) => p.field === "water_point")).toMatchObject({ value: "mid", source: "Default" });
    expect(r.conditions.temp_station).toBeNull(); // no buoy is credited with a modeled number
  });

  it("uses the sample point the angler fishes", async () => {
    const now = new Date("2026-05-10T14:00:00Z");
    await model(muskegon, new Date(now.getTime() - 3 * 3_600_000), [{ at: now, breakFt: 40 }]);
    const near = await recommend({ port: "Muskegon", date: "2026-05-10", answers: { ...answers, water_point: "near" } }, { db, now });
    expect(near.conditions.model!.point).toBe("near");
    expect(near.prefilled.find((p) => p.field === "water_point")).toMatchObject({ value: "near", source: "Your answer", data_value: "mid" });
    // 60 ft of water is 3 ft a layer, so the range is tighter than at the mid point.
    expect(near.engine.depth_ft!.max - near.engine.depth_ft!.min).toBeLessThan(30);
  });

  it("G25: a buoy profile beats the model, and the difference between them is recorded", async () => {
    const now = new Date("2026-07-15T16:00:00Z");
    const fixture = JSON.parse(readFileSync("fixtures/ludington-july-2026.json", "utf8"));
    const metas = stations.filter((s) => s.source === "seagull").map((s) => s.meta as never);
    const buoy = (await db.query("select id, lat, lon from public.stations where source = 'seagull' and external_id = '62'")).rows[0];
    const readings = hourly(parseSeagullObs(fixture.body, metas).get(62)!);
    await storeReadings(db, buoy.id, readings);
    const newest = readings.filter((x) => x.observed_at <= now && (x.temp_profile?.length ?? 0) >= 3).at(-1)!;
    const measured = steepestDropM(newest.temp_profile!)!;
    // The model, at a point beside the buoy, puts the break 12 ft deeper than the buoy measures it.
    const modeledFt = measured * FT + 12;
    await model(ludington, new Date(now.getTime() - 3 * 3_600_000), [...new Set([newest.observed_at, now].map((t) => hour(t).getTime()))].map((t) => ({ at: new Date(t), breakFt: modeledFt })), { lat: Number(buoy.lat), lon: Number(buoy.lon) });

    const r = await recommend({ port: "Ludington", date: "2026-07-15", answers }, { db, now });
    expect(r).toMatchObject({ temp_source_level: 1, confidence: "high" }); // confidence follows the buoy
    expect(r.sources.depth).toBe("the Ludington buoy temperature profile");
    expect(r.conditions.model).not.toBeNull(); // still shown on the Conditions screen, labeled modeled

    const thresholds = (await loadRuleset(db)).thresholds;
    expect(await recordModelChecks(db, thresholds, now)).toBeGreaterThanOrEqual(1);
    const check = (await db.query("select c.* from public.model_checks c join public.model_points mp on mp.id = c.model_point_id where mp.label = 'mid'")).rows[0];
    expect(check.measured_source).toBe("buoy");
    expect(Number(check.measured_break_m)).toBeCloseTo(measured, 1);
    const diffFt = (Number(check.modeled_break_m) - Number(check.measured_break_m)) * FT;
    expect(diffFt).toBeGreaterThan(7); // 12 ft, within one 10 ft model layer
    expect(diffFt).toBeLessThan(17);
    // Running the check again adds nothing.
    expect(await recordModelChecks(db, thresholds, now)).toBe(0);
    // A sample point more than five miles from the buoy is not compared with it.
    await db.query("truncate public.model_checks");
    await db.query("update public.model_points set lat = lat + 0.2");
    expect(await recordModelChecks(db, thresholds, now)).toBe(0);
  });

  it("G26: a run older than a day is skipped, the ladder falls to the next level, and the result says so", async () => {
    const now = new Date("2026-05-10T14:00:00Z");
    await model(muskegon, new Date(now.getTime() - 27 * 3_600_000), [{ at: now, breakFt: 40 }]);
    const r = await recommend({ port: "Muskegon", date: "2026-05-10", answers }, { db, now });
    expect(r.temp_source_level).toBe(5);
    expect(r.conditions.model).toBeNull();
    expect(r.conditions.messages).toContain("NOAA's lake model was last run 27 hours ago, so it was not used.");
    expect(r.confidence).toBe("low");
  });

  it("a run fifteen hours old is still used, and the result says how old it is", async () => {
    // The limit was 12 hours until the job that reads the model proved able to miss a turn. An older run still forecasts this hour.
    const now = new Date("2026-05-10T14:00:00Z");
    await model(muskegon, new Date(now.getTime() - 15 * 3_600_000), [{ at: now, breakFt: 40 }]);
    const r = await recommend({ port: "Muskegon", date: "2026-05-10", answers }, { db, now });
    expect(r.temp_source_level).toBe("1m");
    expect(r.conditions.model).toMatchObject({ age_hours: 15 });
    expect(r.confidence_reason).toMatch(/NOAA's lake model.*15 hours ago.*modeled/);
  });

  it("G27: three days ahead uses the forecast profile for that time, labeled forecast, with today's break beside it", async () => {
    const now = new Date("2026-05-10T14:00:00Z");
    const port = (await loadRuleset(db)).ports.find((p) => p.name === "Muskegon")!;
    const trip = tripMoment(port, "2026-05-13", "first_light", now)!;
    await model(muskegon, new Date(now.getTime() - 3 * 3_600_000), [{ at: now, breakFt: 40 }, { at: trip, breakFt: 60 }]);
    const r = await recommend({ port: "Muskegon", date: "2026-05-13", answers }, { db, now });
    expect(r).toMatchObject({ status: "ok", temp_source_level: "1m", confidence: "medium" });
    expect(r.day).toMatchObject({ kind: "forecast", time_window: "first_light" });
    expect(r.conditions.model).toMatchObject({ is_forecast: true, break_today_ft: { min: 35, max: 45 } });
    expect(r.conditions.model!.points.find((p) => p.label === "mid")!.break_ft).toEqual({ min: 55, max: 65 });
    expect(r.engine.depth_ft).toEqual({ min: 55, max: 85 });
    expect(r.confidence_reason).toBe("Depth comes from NOAA's lake model forecast for this time. It is modeled, not measured.");
    expect(r.conditions.messages[0]).toBe("Water temperature is NOAA's lake model forecast for that day. It is modeled, not measured.");
    // Six days ahead is beyond the forecast horizon: month defaults, whatever the model holds.
    const beyond = await recommend({ port: "Muskegon", date: "2026-05-16", answers }, { db, now });
    expect(beyond).toMatchObject({ temp_source_level: 5, confidence: "low" });
  });

  it("forecast waves: the refresh reads them for each sample point and the panel shows the trip day", async () => {
    const now = new Date("2026-11-28T17:00:00Z");
    // Muskegon's real sample points, so the recorded grid cells under them are the ones fetched.
    await storeModel(db, {
      run_at: "2026-11-28T12:00:00Z", profiles: [],
      points: [["near", 43.2291, -86.37961, 18.8], ["mid", 43.2254, -86.4328, 35.4], ["off", 43.2228, -86.48999, 61.1]].map(([label, lat, lon, m]) => ({ port_id: muskegon, label: label as "near", lat: lat as number, lon: lon as number, node_index: 1, bottom_depth_m: m as number })),
    }, now);
    process.env.FIXTURES = "replay:november";
    expect((await refreshConditions(db, now)).errors).toEqual([]);
    const stored = (await db.query("select mp.label, count(*)::int as n, max(mp.nws->>'grid_id') as grid from public.wave_forecasts w join public.model_points mp on mp.id = w.model_point_id group by 1 order by 1")).rows;
    expect(stored.map((r) => r.label)).toEqual(["mid", "near", "off"]);
    for (const r of stored) expect(r.n).toBeGreaterThan(48);
    expect(stored.find((r) => r.label === "off").grid).toBe("MKX"); // the offshore point is across the forecast offices' line

    const ruleset = await loadRuleset(db);
    const port = ruleset.ports.find((p) => p.name === "Muskegon")!;
    const panel = (await loadConditions(db, port, "2026-11-28", "now", now, ruleset.thresholds)).forecast_panel;
    expect(panel.forecast_waves).toMatchObject({ point: "mid", water_depth_ft: 116 });
    expect(panel.forecast_waves!.hours.length).toBeGreaterThan(8);
    for (const h of panel.forecast_waves!.hours) expect(new Date(h.valid_at).toLocaleDateString("en-CA", { timeZone: "America/Detroit" })).toBe("2026-11-28");
    expect((await loadConditions(db, port, "2026-11-28", "now", now, ruleset.thresholds, "off")).forecast_panel.forecast_waves!.point).toBe("off");
    // A second refresh updates the same hours: no duplicates.
    const before = (await db.query("select count(*)::int as n from public.wave_forecasts")).rows[0].n;
    await refreshConditions(db, now);
    expect((await db.query("select count(*)::int as n from public.wave_forecasts")).rows[0].n).toBe(before);
    // A port with no sample points has no forecast waves, and says nothing.
    expect((await loadConditions(db, ruleset.ports.find((p) => p.name === "Holland")!, "2026-11-28", "now", now, ruleset.thresholds)).forecast_panel.forecast_waves).toBeNull();
  });

  it("a break depth the angler gives beats the model", async () => {
    const now = new Date("2026-05-10T14:00:00Z");
    await model(muskegon, new Date(now.getTime() - 3 * 3_600_000), [{ at: now, breakFt: 40 }]);
    const r = await recommend({ port: "Muskegon", date: "2026-05-10", answers: { ...answers, break_depth_ft: 70 } }, { db, now });
    expect(r).toMatchObject({ temp_source_level: 4, confidence: "low" });
    expect(r.engine.depth_ft).toEqual({ min: 70, max: 90 });
    expect(r.sources.depth_kind).toBe("break");
  });

  it("in August the water fished settles offshore or staging, so it is not asked", async () => {
    const now = new Date("2026-08-10T14:00:00Z");
    await model(muskegon, new Date(now.getTime() - 3 * 3_600_000), [{ at: now, breakFt: 50 }]);
    const mid = await recommend({ port: "Muskegon", date: "2026-08-10", answers }, { db, now });
    expect(mid.questions).toEqual([]);
    expect(mid.engine.mode).toBe("offshore"); // 200 ft of water
    const near = await recommend({ port: "Muskegon", date: "2026-08-10", answers: { ...answers, water_point: "near" } }, { db, now });
    expect(near.engine.mode).toBe("staging"); // 60 ft of water, under the 70 ft line
    // The angler's own choice still wins.
    expect((await recommend({ port: "Muskegon", date: "2026-08-10", answers: { ...answers, water_point: "near", mode: "offshore" } }, { db, now })).engine.mode).toBe("offshore");
  });

  it("reads an upwelling from the model: no extra shift, and the result records it", async () => {
    const now = new Date("2026-08-10T14:00:00Z");
    // Yesterday warm with the cold layer at 50 ft; today 10 °F colder at the surface with it at 20 ft.
    await model(muskegon, new Date(now.getTime() - 3 * 3_600_000), [{ at: new Date(now.getTime() - 24 * 3_600_000), breakFt: 50, surfaceC: 25 }, { at: now, breakFt: 20 }]);
    const r = await recommend({ port: "Muskegon", date: "2026-08-10", answers }, { db, now });
    expect(r.conditions.model!.upwelling).toBe(true);
    expect(r.engine.upwelling_likely).toBe(true);
    expect(r.engine.fired.find((f) => f.code === "R08")?.note).toMatch(/modeled profile/);
    expect(r.engine.depth_ft).toEqual({ min: 15, max: 45 }); // the model's own break, not shifted again
  });

  it("G28: model break 50 ft, the angler's probe 48 ft: the probe is level 0, confidence is high, and the check is stored", async () => {
    const { applyOps, syncInput } = await import("../src/server/log/sync");
    const { randomUUID } = await import("node:crypto");
    const now = new Date("2026-05-10T14:00:00Z"), user = randomUUID();
    await db.query("delete from auth.users where email = 'model-probe-test@example.com'");
    await db.query("insert into auth.users (id, email) values ($1, 'model-probe-test@example.com')", [user]);
    try {
      const where = { lat: 43.2, lon: -86.42 };
      await model(muskegon, new Date("2026-05-10T11:00:00Z"), [{ at: now, breakFt: 50 }], where);
      const takenAt = new Date(now.getTime() - 20 * 60_000).toISOString();
      const sent = await applyOps(db, user, syncInput.parse({ ops: [{ type: "probe", id: randomUUID(), taken_at: takenAt, lat: where.lat, lon: where.lon - 0.03, break_depth_ft: 48 }] }).ops, now);
      expect(sent.results[0]).toMatchObject({ status: "saved" });

      const r = await recommend({ port: "Muskegon", date: "2026-05-10", position: where, answers }, { db, now, store: false, user: { id: user } });
      expect(r.temp_source_level).toBe(0);
      expect(r.engine.depth_ft).toEqual({ min: 48, max: 68 });
      expect(r.confidence).toBe("high");
      expect(r.sources.depth_kind).toBe("probe");
      // Without the reading the same request is the model's, at medium.
      const plain = await recommend({ port: "Muskegon", date: "2026-05-10", answers }, { db, now, store: false });
      expect(plain.temp_source_level).toBe("1m");
      expect(plain.confidence).toBe("medium");

      const checks = (await db.query("select measured_source, measured_break_m::float as measured, modeled_break_m::float as modeled from public.model_checks where measured_source = 'probe'")).rows;
      expect(checks.length).toBeGreaterThanOrEqual(1);
      expect(checks[0]!.measured * FT).toBeCloseTo(48, 0);
      // The model's break is a layer's midpoint, so it is near 50 ft, not on it.
      expect(Math.abs(checks[0]!.modeled * FT - 50)).toBeLessThan(8);
    } finally {
      await db.query("delete from auth.users where id = $1", [user]);
    }
  });

  it("with a buoy reporting, the surface temperature shown is the buoy's measurement, even when the model sets the depth", async () => {
    const now = new Date("2026-05-10T14:00:00Z");
    const muskegonPort = (await loadRuleset(db)).ports.find((p) => p.name === "Muskegon")!;
    await model(muskegon, new Date("2026-05-10T11:00:00Z"), [{ at: now, breakFt: 40, surfaceC: 9.3 }]);
    const modeledOnly = await loadConditions(db, muskegonPort, "2026-05-10", "now", now, (await loadRuleset(db)).thresholds);
    expect(modeledOnly).toMatchObject({ temp_source_level: "1m", surface_source: "Modeled", surface_station: null });
    expect(modeledOnly.water_temp_surface_f).toBeCloseTo(48.7, 0);

    // The buoy off Muskegon reports 5.6 °C (42.1 °F) at the surface, 80 minutes ago. No thermistor string, so no depth from it.
    const buoy = (await db.query("select s.id, s.name from public.stations s join public.port_stations ps on ps.station_id = s.id where ps.port_id = $1 and s.source = 'ndbc' and ps.distance_mi between 1 and 10 order by ps.distance_mi limit 1", [muskegon])).rows[0];
    await storeReadings(db, buoy.id, [{ observed_at: new Date(now.getTime() - 80 * 60_000), wind_dir_deg: 217, wind_speed_ms: 4.8, wave_height_m: 0.6, air_temp_c: 6, water_temp_c: 5.6, temp_profile: null }]);
    const c = await loadConditions(db, muskegonPort, "2026-05-10", "now", now, (await loadRuleset(db)).thresholds);
    expect(c.temp_source_level).toBe("1m");                    // depth is still the model's
    expect(c.water_temp_surface_f).toBe(42.1);                 // the water's temperature is the buoy's
    expect(c).toMatchObject({ surface_source: "Measured", surface_station: { name: buoy.name, age_minutes: 80 } });
    expect(c.readings.find((r) => r.station === buoy.name)!.used_for).toContain("water");
    expect(c.messages).toContain("No buoy nearby reports temperature at depth, so depth comes from NOAA's lake model. It is modeled, not measured.");

    // Past the limit for a station to count as reporting, the model's surface temperature is shown again, and labeled.
    const later = new Date(now.getTime() + 45 * 60_000);
    await model(muskegon, new Date("2026-05-10T11:00:00Z"), [{ at: later, breakFt: 40, surfaceC: 9.3 }]);
    expect(await loadConditions(db, muskegonPort, "2026-05-10", "now", later, (await loadRuleset(db)).thresholds)).toMatchObject({ surface_source: "Modeled", surface_station: null });

    // Tomorrow is a forecast day: a buoy reading says nothing about it.
    const tomorrow = tripMoment(muskegonPort, "2026-05-11", "midday", now)!;
    await model(muskegon, new Date("2026-05-10T11:00:00Z"), [{ at: now, breakFt: 40, surfaceC: 9.3 }, { at: tomorrow, breakFt: 40, surfaceC: 9.3 }]);
    expect(await loadConditions(db, muskegonPort, "2026-05-11", "midday", now, (await loadRuleset(db)).thresholds)).toMatchObject({ surface_source: "Modeled" });
  });
});
