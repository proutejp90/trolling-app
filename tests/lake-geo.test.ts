/** The lake map's frame for each lake (docs/LAKES-WALLEYE-SPEC.md, 2). */
import { describe, expect, it } from "vitest";
import { MICHIGAN_LAKE, frameFor, glBounds, latDegrees, outlinePath, shoreRings, viewingLine, type MapLake } from "../src/lib/lake-geo";
import { MAP, latLines, project, unproject } from "../src/lib/lake-map";
import { LAKE_OUTLINE } from "../src/lib/lake-outline";

const ERIE: MapLake = { id: "erie", name: "Lake Erie", bounds: { south: 41.3, north: 43.0, west: -83.6, east: -78.8 } };
const HURON: MapLake = { id: "huron", name: "Lake Huron", bounds: { south: 43.0, north: 46.4, west: -84.75, east: -79.6 } };
const ST_CLAIR: MapLake = { id: "st_clair", name: "Lake St. Clair", bounds: { south: 42.25, north: 42.75, west: -83.0, east: -82.35 } };

describe("the lake map's frame", () => {
  it("Lake Michigan keeps its board: the same frame, outline, latitude lines and bounds as before", () => {
    const f = frameFor(MICHIGAN_LAKE);
    expect([f.width, f.height]).toEqual([MAP.width, MAP.height]);
    expect(f.project(43.2342, -86.2484)).toEqual(project(43.2342, -86.2484));
    expect(f.unproject(100, 200)).toEqual(unproject(100, 200));
    expect(outlinePath(MICHIGAN_LAKE)).toBe(LAKE_OUTLINE);
    expect(latDegrees(MICHIGAN_LAKE)).toEqual([42, 43, 44, 45]);
    expect(latLines().map((l) => l.y)).toEqual(latDegrees(MICHIGAN_LAKE).map((lat) => f.project(lat, -86).y));
    expect(glBounds(MICHIGAN_LAKE)).toEqual({ fit: [[-88.15, 41.6], [-84.7, 46.15]], max: [[-91, 40.5], [-82, 47.5]] });
  });

  it("every lake's card is as tall as Lake Michigan's, with the lake in its middle", () => {
    for (const lake of [ERIE, HURON, ST_CLAIR]) {
      const f = frameFor(lake), b = lake.bounds;
      expect([f.width, f.height]).toEqual([MAP.width, MAP.height]);
      const nw = f.project(b.north, b.west), se = f.project(b.south, b.east);
      // The whole box is inside the card, and sits in its middle both ways.
      expect(nw.x).toBeGreaterThan(0); expect(nw.y).toBeGreaterThan(0);
      expect(se.x).toBeLessThan(f.width); expect(se.y).toBeLessThan(f.height);
      expect(Math.abs(nw.x - (f.width - se.x))).toBeLessThan(1);
      expect(Math.abs(nw.y - (f.height - se.y))).toBeLessThan(1);
    }
    // A lake taller than the card's shape is fitted to the card's height instead of its width.
    const tall: MapLake = { id: "tall", name: "Tall Lake", bounds: { south: 41, north: 47, west: -83, east: -82 } };
    const t = frameFor(tall);
    expect(t.height).toBe(MAP.height);
    expect(t.project(47, -83).y).toBeGreaterThan(0); expect(t.project(41, -82).y).toBeLessThan(MAP.height);
    expect(Math.abs(t.project(44, -83).x - (MAP.width - t.project(44, -82).x))).toBeLessThan(1);
  });

  it("another lake is fitted to the card's width from its bounds and keeps its shape", () => {
    const f = frameFor(ERIE);
    expect(f.width).toBe(366);
    // Lake Erie is wide and short: it sits in the middle of a card as tall as Lake Michigan's.
    expect(f.height).toBe(MAP.height);
    expect(f.project(43.1, -81).y).toBeGreaterThan(40);
    expect(Math.abs(f.project(43.1, -81).y - (MAP.height - f.project(41.2, -81).y))).toBeLessThan(1);
    // The box's corners sit a small margin inside the card.
    const nw = f.project(43.0, -83.6), se = f.project(41.3, -78.8);
    expect(nw.x).toBeGreaterThan(0); expect(nw.y).toBeGreaterThan(0);
    expect(se.x).toBeLessThan(f.width); expect(se.y).toBeLessThan(f.height);
    // A mile north and a mile east are the same number of pixels at the lake's middle.
    const mid = 42.15, dLat = 1 / 69.05, dLon = 1 / (69.17 * Math.cos((mid * Math.PI) / 180));
    const a = f.project(mid, -81), n = f.project(mid + dLat * 10, -81), e = f.project(mid, -81 + dLon * 10);
    expect(Math.abs((a.y - n.y) - (e.x - a.x))).toBeLessThan(0.5);
    // And back.
    const back = f.unproject(a.x, a.y);
    expect(back.lat).toBeCloseTo(mid, 2); expect(back.lon).toBeCloseTo(-81, 2);
  });

  it("each lake has a shoreline that sits on its own box", () => {
    for (const lake of [HURON, ERIE, ST_CLAIR]) {
      const rings = shoreRings(lake), b = lake.bounds;
      expect(rings.length).toBeGreaterThan(0);
      expect(rings[0]![0]).toEqual(rings[0]!.at(-1));
      for (const [lon, lat] of rings.flat()) {
        expect(lon).toBeGreaterThan(b.west - 0.15); expect(lon).toBeLessThan(b.east + 0.15);
        expect(lat).toBeGreaterThan(b.south - 0.15); expect(lat).toBeLessThan(b.north + 0.15);
      }
      const path = outlinePath(lake);
      expect(path.startsWith("M")).toBe(true);
      expect(path.split("M").length - 1).toBe(rings.length);
    }
    expect(shoreRings({ ...ERIE, id: "superior" })).toEqual([]);
  });

  it("latitude lines are the whole degrees inside the lake", () => {
    expect(latDegrees(ERIE)).toEqual([42]);
    expect(latDegrees(HURON)).toEqual([44, 45, 46]);
    expect(latDegrees(ST_CLAIR)).toEqual([]);
  });

  it("MapLibre is fitted to the lake's box and may pan a little past it", () => {
    const g = glBounds(ERIE);
    expect(g.fit).toEqual([[-83.6, 41.3], [-78.8, 43.0]]);
    expect(g.max[0][0]).toBeLessThan(-83.6); expect(g.max[1][0]).toBeGreaterThan(-78.8);
    expect(g.max[0][1]).toBeLessThan(41.3); expect(g.max[1][1]).toBeGreaterThan(43.0);
    expect(g.max[0][0]).toBeGreaterThan(-86);
    // The card is taller than Lake Erie. The pan limit holds everything the card shows with the lake fitted, with
    // room for the map's own padding: cut closer, MapLibre zooms in to stay inside it and the lake runs off the card.
    for (const lake of [ERIE, HURON, ST_CLAIR]) {
      const f = frameFor(lake), m = glBounds(lake).max;
      expect(m[1][1] - m[0][1]).toBeGreaterThan((f.height / f.pxPerLat) * 1.3);
      expect(m[0][1]).toBeLessThan(f.unproject(0, f.height).lat - 0.2); expect(m[1][1]).toBeGreaterThan(f.unproject(0, 0).lat + 0.2);
    }
  });

  it("the viewing bar shows only while the map is on a lake the current port is not on", () => {
    expect(viewingLine(ERIE, "michigan")).toBe("Viewing Lake Erie. Tap a port to switch.");
    expect(viewingLine(ERIE, "erie")).toBeNull();
    expect(viewingLine(MICHIGAN_LAKE, null)).toBeNull();
  });
});
