import { describe, expect, it } from "vitest";
import { bandFloor, clampLabel, everyOther, heatBins, heatStep, laneFor, lineSegments, nearestIndex, niceTicks, rangeOverlap, scale, smoothPath } from "../src/lib/chart-math";

describe("scale", () => {
  it("maps a value in a domain onto pixels, either way up", () => {
    const y = scale([0, 100], [200, 0]);
    expect([y(0), y(50), y(100)]).toEqual([200, 100, 0]);
    expect(scale([40, 70], [0, 160])(55)).toBe(80);
  });
  it("puts everything at the start of the range when the domain has no width", () => expect(scale([5, 5], [10, 90])(5)).toBe(10));
});

describe("niceTicks", () => {
  it("chooses round steps and never more than five ticks", () => {
    expect(niceTicks(0, 22)).toEqual([0, 10, 20, 30]);
    expect(niceTicks(0, 100)).toEqual([0, 25, 50, 75, 100]);
    expect(niceTicks(41.8, 68.2)).toEqual([40, 50, 60, 70]);
    expect(niceTicks(0, 3)).toEqual([0, 1, 2, 3]);
    expect(niceTicks(1.8, 3)).toEqual([1.5, 2, 2.5, 3]);
    for (const [lo, hi] of [[0, 7], [0, 9], [3, 977], [0, 0.4], [12, 13], [0, 47]] as const) {
      const t = niceTicks(lo, hi);
      expect(t.length).toBeLessThanOrEqual(5);
      expect(t.length).toBeGreaterThanOrEqual(2);
      expect(t[0]!).toBeLessThanOrEqual(lo);
      expect(t.at(-1)!).toBeGreaterThanOrEqual(hi);
    }
  });
  it("still gives an axis when every value is the same, and takes a fixed step when asked", () => {
    expect(niceTicks(5, 5)).toEqual([4, 5, 6]);
    expect(niceTicks(0, 0)).toEqual([0, 1]);
    expect(niceTicks(0, 95, 5, 30)).toEqual([0, 30, 60, 90, 120]);
  });
  it("has no floating-point dust in its labels", () => expect(niceTicks(0, 0.6)).toEqual([0, 0.2, 0.4, 0.6]));
});

describe("lineSegments", () => {
  const p = (x: number, y: number | null) => ({ x, y });
  it("breaks the line at a missing value instead of joining across it", () => {
    expect(lineSegments([p(0, 5), p(1, 6), p(2, null), p(3, 7), p(4, 8)])).toEqual([[p(0, 5), p(1, 6)], [p(3, 7), p(4, 8)]]);
  });
  it("breaks it where readings are further apart than the gap allowed", () => {
    expect(lineSegments([p(0, 5), p(1, 6), p(5, 7), p(6, 8)], 2)).toEqual([[p(0, 5), p(1, 6)], [p(5, 7), p(6, 8)]]);
  });
  it("keeps a lone reading as its own segment, so it can be drawn as a dot", () => {
    expect(lineSegments([p(0, null), p(1, 6), p(2, null)])).toEqual([[p(1, 6)]]);
    expect(lineSegments([])).toEqual([]);
  });
});

describe("rangeOverlap and lanes", () => {
  it("is where every range overlaps, or nothing when they do not all meet", () => {
    expect(rangeOverlap([{ min: 1.8, max: 3 }, { min: 2.4, max: 3.2 }, { min: 2, max: 3.5 }])).toEqual({ min: 2.4, max: 3 });
    expect(rangeOverlap([{ min: 1.8, max: 2.2 }, { min: 2.4, max: 3 }])).toBeNull();
    expect(rangeOverlap([{ min: 2, max: 2.4 }, { min: 2.4, max: 3 }])).toEqual({ min: 2.4, max: 2.4 });
    expect(rangeOverlap([])).toBeNull();
  });
  it("stacks ranges that only meet in one lane, and gives each its own lane when any two overlap", () => {
    expect(laneFor([{ min: 20, max: 40 }, { min: 40, max: 60 }, { min: 70, max: 90 }])).toEqual({ lanes: 1, lane: [0, 0, 0] });
    expect(laneFor([{ min: 40, max: 60 }, { min: 50, max: 80 }, { min: 90, max: 100 }])).toEqual({ lanes: 3, lane: [0, 1, 2] });
    expect(laneFor([{ min: 40, max: 60 }])).toEqual({ lanes: 1, lane: [0] });
  });
});

describe("heat binning", () => {
  it("floors a value into its band without a rounding hair putting 2.4 mph in the band below", () => {
    expect([bandFloor(2.4, 0.2), bandFloor(2.59, 0.2), bandFloor(62, 10), bandFloor(60, 10), bandFloor(0, 10)]).toEqual([2.4, 2.4, 60, 60, 0]);
  });
  it("puts a value on one of five steps by its share of the largest, and nothing on none", () => {
    expect([heatStep(0, 4), heatStep(0.1, 4), heatStep(0.8, 4), heatStep(1.7, 4), heatStep(2.5, 4), heatStep(3.3, 4), heatStep(4, 4)]).toEqual([1, 1, 1, 3, 4, 5, 5]);
    expect(heatStep(3, 0)).toBe(1);
    expect(heatStep(null, 4)).toBe(0);
  });
  it("bins items into a grid of row and column bands, every band between the least and most, with sums", () => {
    const grid = heatBins(
      [{ depth: 62, speed: 2.5, passes: 2, hits: 2 }, { depth: 65, speed: 2.41, passes: 1, hits: 0 }, { depth: 34, speed: 2.1, passes: 6, hits: 3 }],
      { row: (i) => i.depth, rowWidth: 10, col: (i) => i.speed, colWidth: 0.2, sum: (a, b) => ({ ...a, passes: a.passes + b.passes, hits: a.hits + b.hits }) },
    );
    expect(grid.rows).toEqual([30, 40, 50, 60]);
    expect(grid.cols).toEqual([2, 2.2, 2.4]);
    expect(grid.cells).toEqual([
      { row: 30, col: 2, item: expect.objectContaining({ passes: 6, hits: 3 }) },
      { row: 60, col: 2.4, item: expect.objectContaining({ passes: 3, hits: 2 }) },
    ]);
  });
  it("is empty with nothing to bin", () => expect(heatBins([], { row: () => 0, rowWidth: 10, col: () => 0, colWidth: 1, sum: (a) => a })).toEqual({ rows: [], cols: [], cells: [] }));
});

describe("reading a chart by touch", () => {
  it("finds the mark nearest a tap", () => {
    expect(nearestIndex([10, 30, 50], 34)).toBe(1);
    expect(nearestIndex([10, 30, 50], 41)).toBe(2);
    expect(nearestIndex([10, 30, 50], -20)).toBe(0);
    expect(nearestIndex([], 5)).toBe(-1);
  });
  it("keeps the label inside the chart", () => {
    expect(clampLabel(160, 120, 326)).toBe(100); // centred
    expect(clampLabel(10, 120, 326)).toBe(0);
    expect(clampLabel(320, 120, 326)).toBe(206);
    expect(clampLabel(50, 400, 326)).toBe(0); // wider than the chart: start at the edge
  });
  it("shows every other date label, always keeping the last", () => {
    expect(everyOther(["a", "b", "c", "d", "e"])).toEqual(["a", "", "c", "", "e"]);
    expect(everyOther(["a", "b", "c", "d"])).toEqual(["", "b", "", "d"]);
    expect(everyOther(["a"])).toEqual(["a"]);
  });
});

describe("smoothPath", () => {
  it("draws a curve through every point, and never above the highest or below the lowest of the two it joins", () => {
    const pts = [{ x: 0, y: 10 }, { x: 10, y: 30 }, { x: 20, y: 30 }, { x: 30, y: 5 }];
    const d = smoothPath(pts);
    expect(d.startsWith("M0 10")).toBe(true);
    const segs = [...d.matchAll(/C([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+)/g)].map((m) => m.slice(1).map(Number));
    expect(segs.map((s) => [s[4], s[5]])).toEqual([[10, 30], [20, 30], [30, 5]]);
    segs.forEach((s, i) => { const lo = Math.min(pts[i]!.y, pts[i + 1]!.y), hi = Math.max(pts[i]!.y, pts[i + 1]!.y); for (const y of [s[1]!, s[3]!]) { expect(y).toBeGreaterThanOrEqual(lo); expect(y).toBeLessThanOrEqual(hi); } });
  });
  it("is a point for one reading and nothing for none", () => {
    expect(smoothPath([{ x: 4, y: 9 }])).toBe("M4 9");
    expect(smoothPath([])).toBe("");
  });
});
