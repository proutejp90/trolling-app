/**
 * Where a boat is against the Ontario line and the Lake Erie state lines (docs/LAKES-WALLEYE-SPEC.md, 9). The app
 * says a line is near and links to the agency. It never states a limit, a season or a licence rule.
 */
import { ONTARIO_LINE, STATE_LINES, type BorderLine, type Side } from "./border-lines";
import type { LakeBounds } from "./lake-geo";

export interface Point { lat: number; lon: number }
const MILES_PER_LAT = 69.05;

/** The nearest spot on a line: how far it is in miles, and which side of the line the point is on. */
export function against(p: Point, line: BorderLine): { miles: number; side: Side } {
  const k = Math.cos((p.lat * Math.PI) / 180) * MILES_PER_LAT;
  // Flat miles around the point: fine for a few miles, which is all the reminder needs.
  const xy = line.points.map(([lon, lat]) => [(lon - p.lon) * k, (lat - p.lat) * MILES_PER_LAT] as const);
  let best = Infinity, cross = 0;
  for (let i = 0; i + 1 < xy.length; i++) {
    const [ax, ay] = xy[i]!, [bx, by] = xy[i + 1]!, dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
    const t = len === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len));
    const d = Math.hypot(ax + t * dx, ay + t * dy);
    // The point is left of a segment when the segment turns counter-clockwise toward it.
    if (d < best) { best = d; cross = dx * -ay - dy * -ax; }
  }
  return { miles: best, side: cross > 0 ? line.left : line.right };
}

/** The line a boat is within `miles` of, named for the water on its far side. The Ontario line comes first. */
export function lineNear(p: Point, miles: number): Side | null {
  const ontario = against(p, ONTARIO_LINE);
  if (ontario.miles <= miles) return ONTARIO_LINE.left;
  for (const line of STATE_LINES) {
    const at = against(p, line);
    if (at.miles <= miles) return at.side === line.left ? line.right : line.left;
  }
  return null;
}

/** The one-line reminder, in the spec's words for Ontario and the same words for a state. */
export const borderNotice = (side: Side) => `Near the ${side.name} line. ${side.name} licence and limits apply across it.`;

const BOX = { west: -84.9, east: -78.7, south: 41.3, north: 46.6 };
/** `ON` for a position on Ontario's side of the line, within the stretch of border the app knows. Otherwise nothing. */
export function jurisdictionAt(lat: number | null | undefined, lon: number | null | undefined): "ON" | null {
  if (lat == null || lon == null || lon < BOX.west || lon > BOX.east || lat < BOX.south || lat > BOX.north) return null;
  return against({ lat, lon }, ONTARIO_LINE).side.code === "ON" ? "ON" : null;
}

/** The part of the Ontario line that crosses a lake's box, as [longitude, latitude] points. Lake Michigan has none. */
export function ontarioLineIn(bounds: LakeBounds, margin = 0.15): [number, number][] {
  const inside = ([lon, lat]: [number, number]) => lon >= bounds.west - margin && lon <= bounds.east + margin && lat >= bounds.south - margin && lat <= bounds.north + margin;
  const pts = ONTARIO_LINE.points, keep = pts.map(inside);
  // A point just outside the box is kept when its neighbour is inside, so the line runs off the card's edge.
  return pts.filter((_, i) => keep[i] || keep[i - 1] || keep[i + 1]);
}

/**
 * The Ontario line as the lake map draws it: a path through the card's own points, and where its one label sits.
 * The label goes on Ontario's side of the line, east of the card's middle and clear of the ports' labels. Nothing on Lake Michigan.
 */
export function ontarioMark(lake: { id: string; bounds: LakeBounds }, project: (lat: number, lon: number) => { x: number; y: number }, card: { width: number; height: number }): { d: string; label: { x: number; y: number } } | null {
  if (lake.id === "michigan") return null;
  const pts = ontarioLineIn(lake.bounds).map(([lon, lat]) => project(lat, lon));
  if (pts.length < 2) return null;
  const round = (v: number) => Math.round(v * 10) / 10;
  const inside = (p: { x: number; y: number }) => p.x >= 30 && p.x <= card.width - 30 && p.y >= 16 && p.y <= card.height - 16;
  // The spot on the line nearest a point well east of the card's middle: the ports' labels fill the middle column,
  // and Ontario is east or north of every lake here.
  const tx = card.width * 0.8, ty = card.height / 2;
  let best = Infinity, spot = pts[0]!, nx = 0, ny = -1;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!, b = pts[i + 1]!, dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy;
    if (len2 === 0) continue;
    const t = Math.max(0, Math.min(1, ((tx - a.x) * dx + (ty - a.y) * dy) / len2));
    const p = { x: a.x + t * dx, y: a.y + t * dy }, far = Math.hypot(p.x - tx, p.y - ty);
    // Ontario is on the left of the line as it is listed. On a screen, where y grows downward, that is this normal.
    if (far < best && inside(p)) { best = far; spot = p; const len = Math.sqrt(len2); nx = dy / len; ny = -dx / len; }
  }
  if (best === Infinity) return null;
  return {
    d: `M${pts.map((p) => `${round(p.x)} ${round(p.y)}`).join(" L")}`,
    label: { x: round(spot.x + nx * 12 - 22), y: round(spot.y + ny * 12 + 4) },
  };
}
