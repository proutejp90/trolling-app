/**
 * Station discovery, from Seagull's own lists as recorded on 2026-11-28 at 23:13 UTC. That evening the
 * Muskegon and Ludington summer buoys were out of the water and a different buoy was covering Muskegon.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { inLakeMichigan, metaFor, parseDatasets, parseLatest, parseParameters } from "../src/server/sources/seagull-live";
import { parseSeagullObs } from "../src/server/sources/seagull";

const body = (name: string) => (JSON.parse(readFileSync(`fixtures/discovery/seagull/${name}.json`, "utf8")) as { body: string }).body;
const datasets = parseDatasets(body("datasets")), params = parseParameters(body("parameters"));
const byId = (id: number) => datasets.find((d) => d.dataset_id === id)!;

describe("Seagull station list", () => {
  it("lists every public dataset with a position, whatever its status", () => {
    expect(datasets.length).toBeGreaterThan(100);
    expect(byId(274)).toMatchObject({ name: "Muskegon", lat: 43.1841, lon: -86.3578, collection_status: "active" });
    // The summer buoys are still listed, marked as out of the water.
    expect(byId(49)).toMatchObject({ name: "Muskegon Buoy", collection_status: "inactive" });
    expect(byId(62)).toMatchObject({ name: "Ludington buoy", collection_status: "inactive" });
    expect(byId(634).ndbc_id).toBe("45214");
  });

  it("keeps Lake Michigan and leaves the other lakes out", () => {
    expect(inLakeMichigan(43.1841, -86.3578)).toBe(true);   // off Muskegon
    expect(inLakeMichigan(44.53926, -88.004022)).toBe(true); // Green Bay
    expect(inLakeMichigan(41.7, -83.26)).toBe(false);        // Lake Erie
    expect(inLakeMichigan(44.0, -82.5)).toBe(false);         // Lake Huron
    expect(datasets.some((d) => !inLakeMichigan(d.lat, d.lon))).toBe(true);
  });

  it("works out which parameter is which from its name, never from a fixed id", () => {
    const meta = metaFor(byId(274), params);
    expect(meta.dataset_id).toBe(274);
    for (const key of ["wind_dir", "wind_speed", "wave_height", "wave_period", "surface_temp"] as const) expect(meta.params[key], key).toEqual(expect.any(Number));
    expect(meta.params.air_temp).toBeNull(); // this buoy carries no air thermometer
    expect(meta.params.temps[0]).toEqual({ depth_m: 0, id: meta.params.surface_temp });
    // A buoy with a thermistor string: every depth, shallowest first, none above the surface.
    const sheldon = metaFor(byId(3), params);
    expect(sheldon.params.temps.length).toBeGreaterThanOrEqual(6);
    expect(sheldon.params.temps.map((t) => t.depth_m)).toEqual([...sheldon.params.temps.map((t) => t.depth_m)].sort((a, b) => a - b));
    expect(new Set(sheldon.params.temps.map((t) => t.depth_m)).size).toBe(sheldon.params.temps.length);
    expect(metaFor(byId(49), params).params.temps.every((t) => t.depth_m >= 0)).toBe(true);
    // A shore station with wind and no water sensors.
    expect(metaFor(byId(199), params).params).toMatchObject({ wave_height: null, surface_temp: null, temps: [] });
    expect(metaFor(byId(199), params).params.wind_speed).toEqual(expect.any(Number));
  });
});

describe("Seagull latest readings", () => {
  const known = new Set([...params.values()].flat().map((p) => p.id));
  const latest = parseLatest(body("latest"), known);
  const minutesOld = (id: number) => Math.round((Date.parse("2026-11-28T23:13:40Z") - latest.newest.get(id)!.getTime()) / 60_000);

  it("says when each dataset last reported, by the time on the data", () => {
    expect(minutesOld(274)).toBe(52);
    // "Active" on the list, but silent for five days: the data's own time is what counts.
    expect(byId(699).collection_status).toBe("active");
    expect(minutesOld(699)).toBeGreaterThan(5 * 24 * 60);
  });

  it("marks readings that failed quality control so they are skipped", () => {
    const meta = metaFor(byId(634), params);
    const at = Math.round(latest.newest.get(634)!.getTime() / 1000);
    expect(latest.failed.has(`634/${meta.params.surface_temp}/${at}`)).toBe(true);
    expect(latest.failed.has(`634/${meta.params.wind_speed}/${at}`)).toBe(false);
    expect(latest.failed.size).toBeGreaterThan(10);
  });

  it("counts a parameter id that is not on the parameter list and reads nothing from it", () => {
    const one = new Set([metaFor(byId(274), params).params.wind_speed!]);
    const partial = parseLatest(body("latest"), one);
    expect(partial.unknown).toBeGreaterThan(0);
    expect(parseLatest(body("latest"), known).unknown).toBeLessThan(partial.unknown);
  });
});

describe("Seagull history for a discovered buoy", () => {
  const meta274 = metaFor(byId(274), params), meta199 = metaFor(byId(199), params);
  it("reads wind with its direction, waves with their period, and water temperature in metric", () => {
    const readings = parseSeagullObs(body("obs"), [meta274, meta199]).get(274)!;
    const last = readings.at(-1)!;
    expect(last.observed_at.toISOString()).toBe("2026-11-28T22:22:01.000Z");
    expect(last).toMatchObject({ wind_dir_deg: 240, wind_speed_ms: 8, wave_height_m: 1.27, wave_period_s: 5.68, water_temp_c: 5.88 });
    expect(readings.length).toBeGreaterThan(5);
  });

  it("leaves out a value the latest list flagged as failed, and keeps the rest of that reading", () => {
    const at = Date.parse("2026-11-28T22:22:01Z") / 1000;
    const failed = new Set([`274/${meta274.params.surface_temp}/${at}`]);
    const last = parseSeagullObs(body("obs"), [meta274], failed).get(274)!.at(-1)!;
    expect(last.water_temp_c).toBeNull();
    expect(last.wind_speed_ms).toBe(8);
  });
});
