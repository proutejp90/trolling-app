/**
 * The lake map's arithmetic (docs/PORT-MAP-REPORTS.md, 3.1). An equirectangular frame fitted to the owner's
 * board: 366 × 470, 96.95 px a degree of latitude, 45°N at y = 122.1. Every position comes from a port's own
 * latitude and longitude; nothing is placed by hand.
 */
export const MAP = { width: 366, height: 470 } as const;
const PX_PER_LAT = 96.95, Y_45N = 122.1;
/** A degree of longitude at the lake's middle latitude, from the board's own port dots. */
const PX_PER_LON = 69.1, X_REF = 140.2, LON_REF = -86.249;
const round1 = (v: number) => Math.round(v * 10) / 10;

export function project(lat: number, lon: number): { x: number; y: number } {
  return { x: round1(X_REF + (lon - LON_REF) * PX_PER_LON), y: round1(Y_45N + (45 - lat) * PX_PER_LAT) };
}

/** The other way: a point in the board's frame back to latitude and longitude. */
export function unproject(x: number, y: number): { lat: number; lon: number } {
  return { lat: 45 - (y - Y_45N) / PX_PER_LAT, lon: LON_REF + (x - X_REF) / PX_PER_LON };
}

/**
 * The lake as GeoJSON for MapLibre: the board's Natural Earth outline taken back to longitude and latitude. The first
 * ring is the shore; the rest are islands, holes in the water, as the outline's even-odd fill draws them.
 */
export function lakeGeoJSON(outline: string): { type: "Feature"; properties: Record<string, never>; geometry: { type: "Polygon"; coordinates: [number, number][][] } } {
  const rings = outline.split("M").filter((part) => part.trim()).map((part) => {
    const pts = [...part.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => { const g = unproject(Number(m[1]), Number(m[2])); return [Math.round(g.lon * 1e4) / 1e4, Math.round(g.lat * 1e4) / 1e4] as [number, number]; });
    if (pts.length && (pts[0]![0] !== pts.at(-1)![0] || pts[0]![1] !== pts.at(-1)![1])) pts.push(pts[0]!);
    return pts;
  });
  return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: rings } };
}

/** The least distance between two labels, so they never overlap. */
export const LABEL_GAP = 21;
/** The board's label column; it moves right when a port's dot would sit in it (Leland, on the Leelanau shore). */
const LABEL_X = 159.7, DOT_CLEARANCE = 19.5;

export interface PlacedLabel { labelX: number; labelY: number; leader: string }
/** One column of labels right of the shore, north to south; each steps down when it would crowd the one above, and its leader bends to reach it. */
export function layoutLabels<T extends { name: string; x: number; y: number }>(ports: readonly T[], frame: { minLabelX?: number; height?: number } = {}): (T & PlacedLabel)[] {
  const sorted = [...ports].sort((a, b) => a.y - b.y);
  const height = frame.height ?? MAP.height;
  const labelX = round1(Math.max(frame.minLabelX ?? LABEL_X, ...sorted.map((p) => p.x + DOT_CLEARANCE)));
  const ELBOW_X = round1(labelX - 14), LEADER_END_X = round1(labelX - 6);
  const out: (T & PlacedLabel)[] = [];
  let last = -Infinity;
  for (const p of sorted) {
    const labelY = round1(Math.max(p.y, last + LABEL_GAP));
    last = labelY;
    out.push({ ...p, labelX, labelY, leader: `M${(p.x + 6).toFixed(1)} ${p.y.toFixed(1)} L${ELBOW_X} ${p.y.toFixed(1)} L${LEADER_END_X} ${labelY.toFixed(1)}` });
  }
  // Labels pushed off the bottom move back up as a block.
  const over = (out.at(-1)?.labelY ?? 0) - (height - 12);
  if (over > 0) {
    let floor = height - 12;
    for (let i = out.length - 1; i >= 0; i--) {
      const l = out[i]!, y = round1(Math.min(l.labelY, floor));
      out[i] = { ...l, labelY: y, leader: `M${(l.x + 6).toFixed(1)} ${l.y.toFixed(1)} L${ELBOW_X} ${l.y.toFixed(1)} L${LEADER_END_X} ${y.toFixed(1)}` };
      floor = y - LABEL_GAP;
    }
  }
  return out;
}

/**
 * A port's tap area where ports sit close together (Saginaw Bay, western Lake Erie): its own label row, from just left
 * of the name to the card's edge, so no port's area lies over another's. Rows are LABEL_GAP apart.
 */
export function labelHit(p: { labelX: number; labelY: number }, width: number): { x: number; y: number; width: number; height: number } {
  return { x: round1(p.labelX - 8), y: round1(p.labelY - LABEL_GAP / 2), width: Math.max(40, round1(width - p.labelX + 8)), height: LABEL_GAP };
}

export function latLines(): { y: number; label: string }[] {
  return [42, 43, 44, 45].map((lat) => ({ y: round1(Y_45N + (45 - lat) * PX_PER_LAT), label: `${lat}°N` }));
}

/** A distance in statute miles as pixels: a degree of latitude is 69.05 miles. */
export const scaleBarPx = (miles: number) => (miles / 69.05) * PX_PER_LAT;

/** A port page's address: "Grand Haven" is grand-haven, "St. Joseph" is st-joseph. */
export const portSlug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");


// ---- The surface temperature fill (docs/PORT-MAP-REPORTS.md, 3.1 and 3.3) ----------------------------------------

/** [lat, lon, °F, break ft or null]. A break deeper than the scale's cap is kept as it is and shown as none. */
export type SurfaceCell = [number, number, number, number | null];

/**
 * The temperature scale (3.3): fitted to the middle 90% of the water, from the 5th to the 95th percentile rounded out
 * to whole degrees, in steps of 1, 2, 3 or 5 °F so there are never more than seven colours. Water past either end
 * takes the end colour, and the key marks that end with ≤ or ≥.
 */
export interface TempScale { lo: number; hi: number; step: number; bands: number; below: boolean; above: boolean }
export const TEMP_COLOURS = 7;
export function tempScale(temps: number[]): TempScale {
  const sorted = [...temps].sort((a, b) => a - b);
  const at = (p: number) => sorted[Math.round(p * (sorted.length - 1))]!;
  const lo = Math.floor(at(0.05)), top = Math.ceil(at(0.95)), span = top - lo;
  if (span <= 0) return { lo, hi: lo + 1, step: 1, bands: 1, below: sorted[0]! < lo, above: sorted.at(-1)! > lo + 1 };
  const step = [1, 2, 3, 5].find((s) => Math.ceil(span / s) <= TEMP_COLOURS) ?? Math.ceil(span / TEMP_COLOURS);
  const bands = Math.ceil(span / step), hi = lo + bands * step;
  return { lo, hi, step, bands, below: sorted[0]! < lo, above: sorted.at(-1)! > hi };
}
/** Which band (1 to bands) a temperature falls in; past either end, the end band. */
export const tempBand = (t: number, s: TempScale) => Math.min(s.bands, Math.max(1, Math.floor((t - s.lo) / s.step) + 1));
/** The band's colour on the seven-colour temperature ramp (--temp-1 to --temp-7), spread coolest to warmest. */
export const bandColor = (band: number, bands: number) => (bands <= 1 ? 4 : 1 + Math.round(((band - 1) * (TEMP_COLOURS - 1)) / (bands - 1)));
/** The key's labels, one at every boundary. */
export function tempStops(s: TempScale): string[] {
  return Array.from({ length: s.bands + 1 }, (_, i) => {
    const v = s.lo + i * s.step;
    return `${i === 0 && s.below ? "≤" : i === s.bands && s.above ? "≥" : ""}${v}°`;
  });
}

/** The break to a fishable depth (3.3): five bands of cap/5 ft down to break_max_ft. Deeper, mixed or none is band 0, grey. */
export interface BreakScale { cap_ft: number; step_ft: number }
export const BREAK_BANDS = 5;
export const breakBand = (ft: number | null, s: BreakScale) => (ft === null || ft > s.cap_ft ? 0 : Math.min(BREAK_BANDS, Math.max(1, Math.ceil(ft / s.step_ft - 1e-9))));
export const breakStops = (s: BreakScale) => Array.from({ length: BREAK_BANDS + 1 }, (_, i) => String(i * s.step_ft));

// ---- The smooth field: the grid blended between square centres -----------------------------------------------

export interface SurfaceGrid { cellDeg: number; at: Map<number, SurfaceCell> }
/** A square's key from its row and column: columns are within ±5000 of zero anywhere on the lake. */
const key = (r: number, c: number) => r * 10_000 + c;
const rowOf = (lat: number, d: number) => Math.round(lat / d - 0.5);
export function surfaceGrid(cells: SurfaceCell[], cellDeg: number): SurfaceGrid {
  const at = new Map<number, SurfaceCell>();
  for (const c of cells) at.set(key(rowOf(c[0], cellDeg), rowOf(c[1], cellDeg)), c);
  return { cellDeg, at };
}

/**
 * A value at any point, blended from the four square centres around it, using only the squares that exist (the shore
 * leaves some out). Where the value is null (a mixed column) the point is null when most of its weight is null. With
 * no square around it, the nearest within two squares; beyond that, nothing.
 */
export function sampleField(g: SurfaceGrid, lat: number, lon: number, value: (c: SurfaceCell) => number | null): number | null {
  const fr = lat / g.cellDeg - 0.5, fc = lon / g.cellDeg - 0.5, r0 = Math.floor(fr), c0 = Math.floor(fc), dr = fr - r0, dc = fc - c0;
  let sum = 0, wv = 0, wn = 0;
  for (const [r, c, w] of [[r0, c0, (1 - dr) * (1 - dc)], [r0 + 1, c0, dr * (1 - dc)], [r0, c0 + 1, (1 - dr) * dc], [r0 + 1, c0 + 1, dr * dc]] as const) {
    const cell = g.at.get(key(r, c));
    if (!cell || w <= 0) continue;
    const v = value(cell);
    if (v === null) wn += w; else { sum += v * w; wv += w; }
  }
  if (wv + wn > 1e-9) return wv >= wn && wv > 0 ? sum / wv : null;
  // Off the squares' centres: the nearest square within two.
  const rr = Math.round(fr), cc = Math.round(fc);
  let best: SurfaceCell | null = null, bestD = Infinity;
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
    const cell = g.at.get(key(rr + i, cc + j));
    const d = (rr + i - fr) ** 2 + (cc + j - fc) ** 2;
    if (cell && d < bestD) { best = cell; bestD = d; }
  }
  return best ? value(best) : null;
}

/** Web Mercator's y for a latitude, and back: MapLibre stretches a picture evenly in this y, not in latitude. */
export const mercY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
export const latFromMercY = (y: number) => (360 / Math.PI) * Math.atan(Math.exp(y)) - 90;

export interface FieldBounds { west: number; east: number; south: number; north: number }
/** The field as RGBA pixels, w × h (a colour without its own alpha is opaque), north row first, rows spaced in Mercator so the picture lines up with the shore. */
export function fieldImage(g: SurfaceGrid, b: FieldBounds, w: number, h: number, value: (c: SurfaceCell) => number | null, color: (v: number | null) => readonly number[] | null): Uint8ClampedArray<ArrayBuffer> {
  const px = new Uint8ClampedArray(new ArrayBuffer(w * h * 4)), yN = mercY(b.north), yS = mercY(b.south);
  for (let y = 0; y < h; y++) {
    const lat = latFromMercY(yN + ((yS - yN) * (y + 0.5)) / h);
    for (let x = 0; x < w; x++) {
      const lon = b.west + ((b.east - b.west) * (x + 0.5)) / w;
      // A point with no square near it stays clear; a mixed point gets whatever the caller paints null.
      if (sampleField(g, lat, lon, () => 0) === null) continue;
      const rgb = color(sampleField(g, lat, lon, value));
      if (!rgb) continue;
      const i = (y * w + x) * 4;
      px[i] = rgb[0]!; px[i + 1] = rgb[1]!; px[i + 2] = rgb[2]!; px[i + 3] = rgb[3] ?? 255;
    }
  }
  return px;
}

/** The square under a tap, or null off the grid. */
export function nearestCell(cells: SurfaceCell[], cellDeg: number, lat: number, lon: number): SurfaceCell | null {
  return surfaceGrid(cells, cellDeg).at.get(key(rowOf(lat, cellDeg), rowOf(lon, cellDeg))) ?? null;
}
/** A tapped square in words: its temperature, and its break when the grid carries breaks. */
export function readout(c: SurfaceCell, s: BreakScale, hasBreaks: boolean): string {
  const f = Math.round(c[2]);
  if (!hasBreaks) return `${f} °F`;
  const brk = c[3] === null ? "mixed, no break" : c[3] > s.cap_ft ? `no break above ${s.cap_ft} ft` : `break at ${c[3]} ft`;
  return `${f} °F · ${brk}`;
}

/** The squares in the board's frame, for the SVG map: each one's temperature colour (s, 1 to 7) and break band (b, 0 to 5). */
export function surfaceRects(cells: SurfaceCell[], cellDeg: number, temp: TempScale, brk: BreakScale, place: (lat: number, lon: number) => { x: number; y: number } = project) {
  const half = cellDeg / 2, r2 = (n: number) => Math.round(n * 100) / 100;
  return cells.map((cell) => {
    const [lat, lon, t] = cell;
    const nw = place(lat + half, lon - half), se = place(lat - half, lon + half);
    return { x: nw.x, y: nw.y, w: r2(se.x - nw.x), h: r2(se.y - nw.y), s: bandColor(tempBand(t, temp), temp.bands), t, b: breakBand(cell[3], brk) };
  });
}

/** The map's name for a screen reader, saying what the water's colour shows when the fill is on. */
export type LakeLayer = "temp" | "break";
type LabelSurface = { temp_scale: TempScale; break_scale: BreakScale } | null;
export function mapLabel(ports: number, selected: string | null, surface: LabelSurface, layer: LakeLayer = "temp", lake = "Lake Michigan"): string {
  const shade = !surface ? ""
    : layer === "break" ? ` The water is shaded by the modeled depth of the break, in ${surface.break_scale.step_ft} ft steps to ${surface.break_scale.cap_ft} ft; mixed water, or no break above ${surface.break_scale.cap_ft} ft, is grey.`
      : ` The water is shaded by modeled surface temperature in ${surface.temp_scale.step} °F steps, from ${surface.temp_scale.lo} to ${surface.temp_scale.hi} °F.`;
  return `Map of ${lake} with ${ports} ports and each one's surface temperature.${shade}${selected ? ` ${selected} is selected.` : ""} The list view has every port.`;
}
