/**
 * A port's marine zone (docs/LAKES-WALLEYE-SPEC.md, 5): the National Weather Service gives a port whose pin is on the
 * water its marine zone, and one whose pin is on land its county's. The land ones take the zone whose water is
 * nearest. Outlines as recorded from api.weather.gov on 2026-12-09, thinned.
 */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { walleyePorts } from "../seed/walleye/ports";
import { isMarineZone, MARINE_AREA, nearestMarineZone, parseMarineZones, parseZoneOutline, type ZoneOutline } from "../src/server/sources/nws";

const body = (path: string) => JSON.parse((JSON.parse(readFileSync(path, "utf8")) as { body: string }).body) as unknown;
const outlines = (area: string): ZoneOutline[] => parseMarineZones(body(`fixtures/erie/nws/zones/${area}.json`)).map((z) => ({ ...z, points: parseZoneOutline(body(`fixtures/erie/nws/zone/${z.id}.json`)) }));

describe("which zone is a marine zone", () => {
  it("knows a Great Lakes marine zone from a county's land zone", () => {
    for (const z of ["LMZ847", "LEZ444", "LHZ422", "LCZ460"]) expect(isMarineZone(z), z).toBe(true);
    for (const z of ["MIZ083", "MIZ076", "OHZ003", "LAZ012", "", null, undefined, "LEZ44"]) expect(isMarineZone(z), String(z)).toBe(false);
  });
  it("has a marine area for every lake the app covers", () => {
    expect(MARINE_AREA).toEqual({ michigan: "LM", huron: "LH", erie: "LE", st_clair: "LC" });
  });
});

describe("the zone lists and outlines as recorded", () => {
  it("lists Lake Erie's and Lake Huron's marine zones with their offices, and every one has an outline on file", () => {
    const le = parseMarineZones(body("fixtures/erie/nws/zones/LE.json")), lh = parseMarineZones(body("fixtures/erie/nws/zones/LH.json"));
    expect(le).toHaveLength(21);
    expect(lh).toHaveLength(16);
    expect(le.find((z) => z.id === "LEZ444")).toMatchObject({ office: "DTX", name: expect.stringContaining("Michigan Waters of Lake Erie") });
    expect(lh.find((z) => z.id === "LHZ422")).toMatchObject({ office: "DTX", name: expect.stringContaining("Inner Saginaw Bay") });
    const files = new Set(readdirSync("fixtures/erie/nws/zone").map((f) => f.replace(".json", "")));
    for (const z of [...le, ...lh]) expect(files.has(z.id), z.id).toBe(true);
    expect(parseZoneOutline(body("fixtures/erie/nws/zone/LEZ444.json")).length).toBeGreaterThan(100);
  });
  it("reads an outline as latitude then longitude, and nothing from a zone with no outline", () => {
    const [lat, lon] = parseZoneOutline(body("fixtures/erie/nws/zone/LEZ444.json"))[0]!;
    expect(lat).toBeGreaterThan(41); expect(lat).toBeLessThan(43);
    expect(lon).toBeLessThan(-82);
    expect(parseZoneOutline({ geometry: null })).toEqual([]);
    expect(parseZoneOutline({})).toEqual([]);
  });
});

describe("the nearest marine zone to a port on land", () => {
  const erie = outlines("LE"), huron = outlines("LH");
  const zoneFor = (name: string) => {
    const p = walleyePorts.find((x) => x.name === name)!;
    return nearestMarineZone(p.lat, p.lon, p.lake === "erie" ? erie : huron);
  };
  it("every Michigan port on Lake Erie is on the Michigan waters of Lake Erie, forecast by Detroit", () => {
    for (const name of ["Luna Pier", "Bolles Harbor", "Sterling State Park", "Lake Erie Metropark"]) {
      const z = zoneFor(name)!;
      expect(z, name).toMatchObject({ id: "LEZ444", office: "DTX" });
      expect(z.miles, name).toBeLessThan(5);
    }
  });
  it("Saginaw Bay's ports split between the inner and the outer bay, and Tawas is on the open shore north of it", () => {
    const got = Object.fromEntries(walleyePorts.filter((p) => p.lake === "huron").map((p) => [p.name, zoneFor(p.name)?.id]));
    // Port Austin is the corner where the outer bay's zone (LHZ421) meets the open shore's (LHZ441): both touch the harbor,
    // and which is a few yards nearer depends on how finely the outline is drawn. Either is a right answer.
    const { "Port Austin": corner, ...rest } = got;
    expect(["LHZ421", "LHZ441"]).toContain(corner);
    expect(rest).toEqual({
      "Bay City": "LHZ422", Quanicassee: "LHZ422", Sebewaing: "LHZ422", Standish: "LHZ422",
      "Au Gres": "LHZ421", Caseville: "LHZ421", Tawas: "LHZ349",
    });
    for (const p of walleyePorts.filter((x) => x.lake === "huron")) expect(zoneFor(p.name)!.miles, p.name).toBeLessThan(1);
    // Au Gres and Standish are forecast on land by Gaylord, and on the water by Detroit.
    expect(zoneFor("Au Gres")!.office).toBe("DTX");
    expect(zoneFor("Tawas")!.office).toBe("APX");
  });
  it("a point far from any water has no marine zone, and no outlines means none", () => {
    expect(nearestMarineZone(42.73, -84.55, [...erie, ...huron])).toBeNull(); // Lansing
    expect(nearestMarineZone(41.8, -83.45, [])).toBeNull();
  });
});
