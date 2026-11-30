/**
 * The arithmetic behind every chart: scales, ticks, line gaps, ranges and bins. Pure functions,
 * so a chart never works a number out while it draws.
 */
export interface Range { min: number; max: number }
const tidy = (v: number) => Number(v.toPrecision(12));

/** Maps a value in a domain onto pixels. The range may run either way: a depth axis points down. */
export function scale(domain: readonly [number, number], range: readonly [number, number]): (v: number) => number {
  const [d0, d1] = domain, [r0, r1] = range;
  return d1 === d0 ? () => r0 : (v) => r0 + ((v - d0) / (d1 - d0)) * (r1 - r0);
}

/**
 * Round tick values that cover a span, never more than `maxTicks` (five, by the charting rules).
 * `step` fixes the spacing, for an axis with a stated one (depth, every 30 ft).
 */
export function niceTicks(min: number, max: number, maxTicks = 5, step?: number): number[] {
  if (max < min) [min, max] = [max, min];
  if (min === max) { if (min === 0) return [0, 1]; const pad = 10 ** Math.floor(Math.log10(Math.abs(min))); min -= pad; max += pad; maxTicks = 3; }
  const span = max - min;
  const candidates = step ? [step] : (() => {
    const mag = 10 ** Math.floor(Math.log10(span / (maxTicks - 1)));
    return [1, 2, 2.5, 5, 10, 20, 25, 50].map((m) => m * mag);
  })();
  for (const s of candidates) {
    const first = Math.floor(tidy(min / s)) * s, last = Math.ceil(tidy(max / s)) * s;
    const count = Math.round((last - first) / s) + 1;
    if (count <= maxTicks || step) return Array.from({ length: count }, (_, i) => tidy(first + i * s));
  }
  return [min, max];
}

/**
 * A line as the runs of readings it can honestly join. It breaks at a missing value, and where
 * two readings are further apart than `maxGap`. A lone reading is its own run, drawn as a dot.
 */
export function lineSegments<P extends { x: number; y: number | null }>(points: readonly P[], maxGap = Infinity): P[][] {
  const out: P[][] = [];
  let run: P[] = [];
  for (const p of points) {
    if (p.y === null || (run.length && p.x - run.at(-1)!.x > maxGap)) { if (run.length) out.push(run); run = []; }
    if (p.y !== null) run.push(p);
  }
  if (run.length) out.push(run);
  return out;
}

/** Where every range overlaps. Null when they do not all meet. */
export function rangeOverlap(ranges: readonly Range[]): Range | null {
  if (!ranges.length) return null;
  const min = Math.max(...ranges.map((r) => r.min)), max = Math.min(...ranges.map((r) => r.max));
  return min <= max ? { min, max } : null;
}

/** Ranges that only touch share one lane, stacked. If any two overlap, each takes its own lane, in order, so no bar is drawn over another. */
export function laneFor(ranges: readonly Range[]): { lanes: number; lane: number[] } {
  const overlap = ranges.some((a, i) => ranges.some((b, j) => i < j && a.min < b.max && b.min < a.max));
  return overlap ? { lanes: ranges.length, lane: ranges.map((_, i) => i) } : { lanes: 1, lane: ranges.map(() => 0) };
}

/** The lower edge of the band a value falls in. Worked in hundredths, so 2.4 lands in the 2.4 band. */
export function bandFloor(value: number, width: number): number {
  const w = Math.round(width * 100);
  return (Math.floor(Math.round(value * 100) / w) * w) / 100;
}

/** Which of the five ramp steps a value takes, by its share of the largest. Nothing (null) takes none: 0. */
export function heatStep(value: number | null, max: number, steps = 5): number {
  if (value === null) return 0;
  if (max <= 0) return 1;
  return Math.min(steps, Math.max(1, Math.ceil((value / max) * steps)));
}

/** Items gathered into a grid of bands. Every band between the least and the most is a row or column, so the axes have no holes. */
export function heatBins<T>(items: readonly T[], by: { row: (i: T) => number; rowWidth: number; col: (i: T) => number; colWidth: number; sum: (a: T, b: T) => T }): { rows: number[]; cols: number[]; cells: { row: number; col: number; item: T }[] } {
  if (!items.length) return { rows: [], cols: [], cells: [] };
  const cells = new Map<string, { row: number; col: number; item: T }>();
  for (const item of items) {
    const row = bandFloor(by.row(item), by.rowWidth), col = bandFloor(by.col(item), by.colWidth), key = `${row}/${col}`;
    const had = cells.get(key);
    cells.set(key, { row, col, item: had ? by.sum(had.item, item) : item });
  }
  const list = [...cells.values()].sort((a, b) => a.row - b.row || a.col - b.col);
  const span = (values: number[], width: number) => {
    const lo = Math.min(...values), hi = Math.max(...values);
    return Array.from({ length: Math.round((hi - lo) / width) + 1 }, (_, i) => tidy(Math.round((lo + i * width) * 100) / 100));
  };
  return { rows: span(list.map((c) => c.row), by.rowWidth), cols: span(list.map((c) => c.col), by.colWidth), cells: list };
}

/** The mark nearest a tap, by its position along the axis. -1 with no marks. */
export function nearestIndex(positions: readonly number[], at: number): number {
  let best = -1;
  positions.forEach((p, i) => { if (best < 0 || Math.abs(p - at) < Math.abs(positions[best]! - at)) best = i; });
  return best;
}

/** Where a label's left edge goes so it sits centred on a mark and stays inside the chart. */
export function clampLabel(at: number, labelWidth: number, chartWidth: number): number {
  return Math.max(0, Math.min(chartWidth - labelWidth, at - labelWidth / 2));
}

/** Every other label, counted back from the last, which always shows. */
export function everyOther(labels: readonly string[]): string[] {
  return labels.map((l, i) => ((labels.length - 1 - i) % 2 === 0 ? l : ""));
}

/**
 * A smooth line through every point, as an SVG path. Each stretch is a cubic curve whose control
 * points sit a third of the way along, at the heights of the two points it joins pulled toward
 * their neighbours' slope, and held between those two heights: the line never swings above a
 * reading or below one, so it never shows a wind that was not forecast.
 */
export function smoothPath(points: readonly { x: number; y: number }[]): string {
  if (!points.length) return "";
  const r = (v: number) => Math.round(v * 10) / 10;
  let d = `M${r(points[0]!.x)} ${r(points[0]!.y)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i]!, p1 = points[i]!, p2 = points[i + 1]!, p3 = points[i + 2] ?? p2;
    const lo = Math.min(p1.y, p2.y), hi = Math.max(p1.y, p2.y), hold = (y: number) => Math.min(hi, Math.max(lo, y));
    const c1 = { x: p1.x + (p2.x - p1.x) / 3, y: hold(p1.y + (p2.y - p0.y) / 6) };
    const c2 = { x: p2.x - (p2.x - p1.x) / 3, y: hold(p2.y - (p3.y - p1.y) / 6) };
    d += ` C${r(c1.x)} ${r(c1.y)} ${r(c2.x)} ${r(c2.y)} ${r(p2.x)} ${r(p2.y)}`;
  }
  return d;
}
