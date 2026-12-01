/**
 * A readable lake map (docs/PORT-MAP-REPORTS.md, 3.3): the temperature scale fitted to most of the water in steps of
 * whole degrees, the break shown only to a fishable depth, the grid blended into a smooth field clipped to the
 * shore, and a reading where the angler taps.
 */
import { describe, expect, it } from "vitest";
import {
  bandColor, breakBand, breakStops, fieldImage, latFromMercY, mercY, nearestCell, readout, sampleField, surfaceGrid, tempBand, tempScale, tempStops,
} from "../src/lib/lake-map";

describe("the temperature scale", () => {
  it("fits the middle 90% of the water, so a few cold squares by the shore don't take the colours", () => {
    // 2 cold squares, 36 between 42 and 52: the 5th to 95th percentile is 42 to 52.
    const temps = [34, 36, ...Array.from({ length: 36 }, (_, i) => 42 + (i % 11)), 53];
    const s = tempScale(temps);
    expect(s).toEqual({ lo: 42, hi: 52, step: 2, bands: 5, below: true, above: true });
  });

  it("uses 1 °F steps when the spread is small, larger steps when it is wide, never more than seven colours", () => {
    expect(tempScale([45, 46, 47, 48, 49, 50])).toMatchObject({ lo: 45, hi: 50, step: 1, bands: 5, below: false, above: false });
    expect(tempScale(Array.from({ length: 30 }, (_, i) => 40 + i))).toMatchObject({ step: 5, bands: 6 });
    expect(tempScale(Array.from({ length: 50 }, (_, i) => 30 + i)).bands).toBeLessThanOrEqual(7);
  });

  it("one temperature everywhere is one colour", () => {
    expect(tempScale([48, 48, 48])).toEqual({ lo: 48, hi: 49, step: 1, bands: 1, below: false, above: false });
  });

  it("a temperature falls in its band; past either end it takes the end colour", () => {
    const s = { lo: 42, hi: 52, step: 2, bands: 5, below: true, above: true };
    expect([34, 42, 43.9, 44, 49, 51.9, 52, 60].map((t) => tempBand(t, s))).toEqual([1, 1, 1, 2, 4, 5, 5, 5]);
  });

  it("the stops are labelled at every boundary, with ≤ and ≥ at the ends when water lies past them", () => {
    expect(tempStops({ lo: 42, hi: 52, step: 2, bands: 5, below: true, above: true })).toEqual(["≤42°", "44°", "46°", "48°", "50°", "≥52°"]);
    expect(tempStops({ lo: 45, hi: 50, step: 1, bands: 5, below: false, above: false })).toEqual(["45°", "46°", "47°", "48°", "49°", "50°"]);
  });

  it("the bands spread across the seven-colour ramp, coolest to warmest", () => {
    expect([1, 2, 3, 4, 5].map((b) => bandColor(b, 5))).toEqual([1, 3, 4, 6, 7]);
    expect([1, 2, 3, 4, 5, 6, 7].map((b) => bandColor(b, 7))).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(bandColor(1, 1)).toBe(4);
  });
});

describe("the break, to a fishable depth", () => {
  const s = { cap_ft: 150, step_ft: 30 };
  it("five bands of 30 ft to 150 ft; deeper, mixed or none is grey (0)", () => {
    expect([12, 30, 31, 75, 150, 151, 400, null].map((f) => breakBand(f, s))).toEqual([1, 1, 2, 3, 5, 0, 0, 0]);
  });
  it("labels every 30 ft", () => {
    expect(breakStops(s)).toEqual(["0", "30", "60", "90", "120", "150"]);
  });
});

describe("the smooth field", () => {
  // Four squares in a block, 0.05° apart: 40, 50 on the south row; 44, 54 on the north.
  const cells: [number, number, number, number | null][] = [
    [43.225, -86.775, 40, 30], [43.225, -86.725, 50, 60],
    [43.275, -86.775, 44, null], [43.275, -86.725, 54, null],
  ];
  const grid = surfaceGrid(cells, 0.05);

  it("at a square's centre the value is the square's own", () => {
    expect(sampleField(grid, 43.225, -86.775, (c) => c[2])).toBeCloseTo(40);
    expect(sampleField(grid, 43.275, -86.725, (c) => c[2])).toBeCloseTo(54);
  });

  it("between centres it is blended from the four around it", () => {
    expect(sampleField(grid, 43.25, -86.75, (c) => c[2])).toBeCloseTo(47);
    expect(sampleField(grid, 43.225, -86.75, (c) => c[2])).toBeCloseTo(45);
  });

  it("a point near the shore with only some squares around it uses those; far from any square it is empty", () => {
    expect(sampleField(grid, 43.2, -86.8, (c) => c[2])).toBeCloseTo(40);
    expect(sampleField(grid, 44.5, -86.75, (c) => c[2])).toBeNull();
  });

  it("for the break, a point mostly among mixed squares is mixed; mostly among breaks, it is blended from the breaks", () => {
    expect(sampleField(grid, 43.27, -86.75, (c) => c[3])).toBeNull();
    expect(sampleField(grid, 43.23, -86.75, (c) => c[3])).toBeCloseTo(45);
  });

  it("the picture's rows are spaced as the map projects them, so it lines up with the shore", () => {
    expect(latFromMercY(mercY(44.1))).toBeCloseTo(44.1, 6);
    const px = fieldImage(grid, { west: -86.8, east: -86.7, south: 43.2, north: 43.3 }, 4, 4, (c) => c[2], (v) => (v === null ? null : [Math.round(v), 0, 0]));
    expect(px).toHaveLength(4 * 4 * 4);
    // Top-left pixel: near the north-west square (44); bottom-right: near the south-east (50).
    expect(px[0]).toBeGreaterThanOrEqual(43);
    expect(px[0]).toBeLessThanOrEqual(46);
    expect(px[3]).toBe(255);
    expect(px[(3 * 4 + 3) * 4]).toBeGreaterThanOrEqual(48);
  });
});

describe("the reading where the angler taps", () => {
  const cells: [number, number, number, number | null][] = [[43.225, -86.775, 48, 60], [43.275, -86.775, 46, null], [43.325, -86.775, 45, 210]];
  const s = { cap_ft: 150, step_ft: 30 };
  it("takes the square under the finger", () => {
    expect(nearestCell(cells, 0.05, 43.23, -86.78)).toEqual(cells[0]);
    expect(nearestCell(cells, 0.05, 45, -86.78)).toBeNull();
  });
  it("says the temperature and the break in words", () => {
    expect(readout(cells[0]!, s, true)).toBe("48 °F · break at 60 ft");
    expect(readout(cells[1]!, s, true)).toBe("46 °F · mixed, no break");
    expect(readout(cells[2]!, s, true)).toBe("45 °F · no break above 150 ft");
    expect(readout(cells[1]!, s, false)).toBe("46 °F");
    // The grid keeps tenths for the smooth map; the reading says whole degrees.
    expect(readout([43.2, -86.7, 47.6, null], s, false)).toBe("48 °F");
  });
});
