import { describe, expect, it } from "vitest";
import { compassDeg, glanceLine, lakeRanges, sortPorts, sourceLine, type ListPort } from "@/lib/lake-list";

const port = (name: string, surface_f: number | null, wind_mph: number | null, extra: Partial<ListPort> = {}): ListPort => ({
  name, surface_f, surface_source: surface_f === null ? null : "Measured", wind_mph, wind_from: wind_mph === null ? null : "SW",
  wind_source: wind_mph === null ? null : "Measured", break_ft: null, ...extra,
});
// North to south, as the server sends them.
const PORTS = [port("Leland", 40.1, 18), port("Ludington", 42.2, 12), port("Muskegon", null, 9), port("Holland", 43.9, null), port("St. Joseph", 45, 12)];

describe("sortPorts", () => {
  it("keeps the server's north-to-south order", () => {
    expect(sortPorts(PORTS, "north").map((p) => p.name)).toEqual(["Leland", "Ludington", "Muskegon", "Holland", "St. Joseph"]);
  });
  it("puts the warmest water first and ports with no reading last", () => {
    expect(sortPorts(PORTS, "warm").map((p) => p.name)).toEqual(["St. Joseph", "Holland", "Ludington", "Leland", "Muskegon"]);
  });
  it("puts the lightest wind first, ties in north-to-south order, no reading last", () => {
    expect(sortPorts(PORTS, "calm").map((p) => p.name)).toEqual(["Muskegon", "Ludington", "St. Joseph", "Leland", "Holland"]);
  });
  it("never changes the list it was given", () => {
    const before = PORTS.map((p) => p.name);
    sortPorts(PORTS, "warm");
    expect(PORTS.map((p) => p.name)).toEqual(before);
  });
});

describe("lakeRanges", () => {
  it("gives the lowest and highest surface and wind, rounded, and Mixed when no port has a break", () => {
    expect(lakeRanges(PORTS)).toEqual({ surface: { min: 40, max: 45 }, wind: { min: 9, max: 18 }, break: "mixed" });
  });
  it("gives the break's range when any port has one", () => {
    const withBreak = [port("A", 60, 5, { break_ft: { min: 40, max: 50 } }), port("B", 61, 6, { break_ft: { min: 55, max: 70 } }), port("C", 62, 7)];
    expect(lakeRanges(withBreak).break).toEqual({ min: 40, max: 70 });
  });
  it("is empty when nothing reports", () => {
    expect(lakeRanges([port("A", null, null)])).toEqual({ surface: null, wind: null, break: "mixed" });
  });
});

describe("glanceLine", () => {
  it("names the warmest and the calmest port", () => {
    expect(glanceLine(PORTS)).toBe("Warmest water at St. Joseph, lightest wind at Muskegon.");
  });
  it("says one half when the other has no readings", () => {
    expect(glanceLine([port("A", 50, null), port("B", 52, null)])).toBe("Warmest water at B.");
    expect(glanceLine([port("A", null, 8), port("B", null, 4)])).toBe("Lightest wind at B.");
  });
  it("says nothing with fewer than two readings to compare", () => {
    expect(glanceLine([port("A", 50, 4)])).toBeNull();
    expect(glanceLine([port("A", null, null), port("B", null, null)])).toBeNull();
  });
});

describe("sourceLine", () => {
  it("says where the water and the wind came from", () => {
    expect(sourceLine(port("A", 50, 8))).toBe("Water and wind measured");
    expect(sourceLine(port("A", 50, 8, { wind_source: "Forecast" }))).toBe("Water measured · wind forecast");
    expect(sourceLine(port("A", 50, 8, { surface_source: "Modeled", wind_source: "Forecast" }))).toBe("Water modeled · wind forecast");
    expect(sourceLine(port("A", null, 8))).toBe("Wind measured");
    expect(sourceLine(port("A", null, null))).toBe("No readings yet");
  });
});

describe("compassDeg", () => {
  it("turns a compass point into degrees, and anything else into null", () => {
    expect(compassDeg("N")).toBe(0);
    expect(compassDeg("SW")).toBe(225);
    expect(compassDeg("WNW")).toBe(292.5);
    expect(compassDeg(null)).toBeNull();
    expect(compassDeg("calm")).toBeNull();
  });
});
