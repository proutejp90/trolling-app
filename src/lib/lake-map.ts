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

/** The least distance between two labels, so they never overlap. */
export const LABEL_GAP = 21;
/** The board's label column; it moves right when a port's dot would sit in it (Leland, on the Leelanau shore). */
const LABEL_X = 159.7, DOT_CLEARANCE = 19.5;

export interface PlacedLabel { labelX: number; labelY: number; leader: string }
/** One column of labels right of the shore, north to south; each steps down when it would crowd the one above, and its leader bends to reach it. */
export function layoutLabels<T extends { name: string; x: number; y: number }>(ports: readonly T[]): (T & PlacedLabel)[] {
  const sorted = [...ports].sort((a, b) => a.y - b.y);
  const labelX = round1(Math.max(LABEL_X, ...sorted.map((p) => p.x + DOT_CLEARANCE)));
  const ELBOW_X = round1(labelX - 14), LEADER_END_X = round1(labelX - 6);
  const out: (T & PlacedLabel)[] = [];
  let last = -Infinity;
  for (const p of sorted) {
    const labelY = round1(Math.max(p.y, last + LABEL_GAP));
    last = labelY;
    out.push({ ...p, labelX, labelY, leader: `M${(p.x + 6).toFixed(1)} ${p.y.toFixed(1)} L${ELBOW_X} ${p.y.toFixed(1)} L${LEADER_END_X} ${labelY.toFixed(1)}` });
  }
  // Labels pushed off the bottom move back up as a block.
  const over = (out.at(-1)?.labelY ?? 0) - (MAP.height - 12);
  if (over > 0) {
    let floor = MAP.height - 12;
    for (let i = out.length - 1; i >= 0; i--) {
      const l = out[i]!, y = round1(Math.min(l.labelY, floor));
      out[i] = { ...l, labelY: y, leader: `M${(l.x + 6).toFixed(1)} ${l.y.toFixed(1)} L${ELBOW_X} ${l.y.toFixed(1)} L${LEADER_END_X} ${y.toFixed(1)}` };
      floor = y - LABEL_GAP;
    }
  }
  return out;
}

export function latLines(): { y: number; label: string }[] {
  return [42, 43, 44, 45].map((lat) => ({ y: round1(Y_45N + (45 - lat) * PX_PER_LAT), label: `${lat}°N` }));
}

/** A distance in statute miles as pixels: a degree of latitude is 69.05 miles. */
export const scaleBarPx = (miles: number) => (miles / 69.05) * PX_PER_LAT;

/** A port page's address: "Grand Haven" is grand-haven, "St. Joseph" is st-joseph. */
export const portSlug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
