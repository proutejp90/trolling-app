/** The lake map's arithmetic (docs/PORT-MAP-REPORTS.md, 3.1): where a port sits, where its label goes, and the map's furniture. */
import { describe, expect, it } from "vitest";
import { LABEL_GAP, MAP, lakeGeoJSON, latLines, layoutLabels, portSlug, project, scaleBarPx, unproject } from "../src/lib/lake-map";
import { LAKE_OUTLINE } from "../src/lib/lake-outline";

const ports = [
  { name: "Leland", lat: 45.023, lon: -85.763 }, { name: "Frankfort", lat: 44.631, lon: -86.249 }, { name: "Manistee", lat: 44.252, lon: -86.345 },
  { name: "Ludington", lat: 43.955, lon: -86.469 }, { name: "Pentwater", lat: 43.782, lon: -86.443 }, { name: "Muskegon", lat: 43.227, lon: -86.341 },
  { name: "Grand Haven", lat: 43.058, lon: -86.253 }, { name: "Holland", lat: 42.773, lon: -86.213 }, { name: "South Haven", lat: 42.403, lon: -86.288 },
  { name: "St. Joseph", lat: 42.116, lon: -86.489 },
];

describe("the lake map", () => {
  it("places a port by its latitude and longitude in the board's frame", () => {
    expect(project(44.631, -86.249)).toEqual({ x: 140.2, y: 157.9 });
    expect(project(43.955, -86.469)).toEqual({ x: 125, y: 223.4 });
    expect(MAP).toEqual({ width: 366, height: 470 });
  });
  it("keeps the board's column when no dot is in the way", () => {
    expect(layoutLabels([{ name: "Frankfort", ...project(44.631, -86.249) }])[0]!.labelX).toBe(159.7);
  });
  it("puts every label in one column, north to south, at least 21 px apart, each joined to its dot", () => {
    const labels = layoutLabels(ports.map((p) => ({ ...p, ...project(p.lat, p.lon) })));
    expect(labels.map((l) => l.name)).toEqual(ports.map((p) => p.name));
    for (let i = 1; i < labels.length; i++) expect(labels[i]!.labelY - labels[i - 1]!.labelY).toBeGreaterThanOrEqual(LABEL_GAP);
    // One column, clear of every dot: Leland, the furthest east, pushes it right of the board's 159.7.
    const column = labels[0]!.labelX;
    expect(column).toBe(193.3);
    for (const l of labels) {
      expect(l.labelX).toBe(column);
      expect(l.labelX - l.x).toBeGreaterThanOrEqual(19.5);
      expect(l.leader.startsWith(`M${(l.x + 6).toFixed(1)} ${l.y.toFixed(1)}`)).toBe(true);
      expect(l.leader.endsWith(`L${(column - 6).toFixed(1)} ${l.labelY.toFixed(1)}`)).toBe(true);
      expect(l.labelY).toBeLessThanOrEqual(MAP.height - 12);
    }
    // Pentwater sits only 17 px below Ludington, so its label steps down and its leader bends.
    const pent = labels.find((l) => l.name === "Pentwater")!;
    expect(pent.labelY).toBeGreaterThan(pent.y);
  });
  it("has latitude lines at whole degrees and a 25 mile scale bar", () => {
    expect(latLines().map((l) => l.label)).toEqual(["42°N", "43°N", "44°N", "45°N"]);
    expect(latLines()[0]!.y).toBeCloseTo(413, 0);
    expect(scaleBarPx(25)).toBeCloseTo(35.1, 1);
  });
  it("takes the outline back to latitude and longitude for MapLibre: the shore, then its islands as holes", () => {
    const back = unproject(140.2, 157.9);
    expect(back.lat).toBeCloseTo(44.631, 2);
    expect(back.lon).toBeCloseTo(-86.249, 2);
    const lake = lakeGeoJSON(LAKE_OUTLINE);
    expect(lake.geometry.coordinates).toHaveLength(8);
    const shore = lake.geometry.coordinates[0]!;
    expect(shore[0]).toEqual(shore.at(-1));
    const lons = shore.map((p) => p[0]), lats = shore.map((p) => p[1]);
    // Lake Michigan: about 88.1 to 84.7 °W and 41.6 to 46.1 °N.
    expect(Math.min(...lons)).toBeGreaterThan(-88.3); expect(Math.max(...lons)).toBeLessThan(-84.5);
    expect(Math.min(...lats)).toBeGreaterThan(41.4); expect(Math.max(...lats)).toBeLessThan(46.3);
  });
  it("lays labels out in any frame, for the MapLibre map's own size", () => {
    const pts = [{ name: "A", x: 100, y: 300 }, { name: "B", x: 110, y: 305 }];
    const out = layoutLabels(pts, { minLabelX: 140, height: 320 });
    expect(out.map((l) => [l.labelX, l.labelY])).toEqual([[140, 287], [140, 308]]);
  });
  it("names each port's page by a slug", () => {
    expect(ports.map((p) => portSlug(p.name))).toEqual(["leland", "frankfort", "manistee", "ludington", "pentwater", "muskegon", "grand-haven", "holland", "south-haven", "st-joseph"]);
  });
});

describe("the surface temperature fill", () => {
  it("the SVG map's cells are squares in the board's frame, each with its temperature colour and break band", async () => {
    const { surfaceRects, project } = await import("../src/lib/lake-map");
    const temp = { lo: 50, hi: 60, step: 2, bands: 5, below: false, above: false }, brk = { cap_ft: 150, step_ft: 30 };
    const [r, mixed, deep] = surfaceRects([[43.225, -86.725, 55, 45], [43.275, -86.725, 59, null], [43.325, -86.725, 50, 300]], 0.05, temp, brk);
    const nw = project(43.25, -86.75), se = project(43.2, -86.7);
    expect(r).toEqual({ x: nw.x, y: nw.y, w: Math.round((se.x - nw.x) * 100) / 100, h: Math.round((se.y - nw.y) * 100) / 100, s: 4, t: 55, b: 2 });
    expect([mixed!.s, mixed!.b, deep!.s, deep!.b]).toEqual([7, 0, 1, 0]);
  });
});
