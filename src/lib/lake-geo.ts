/**
 * The lake map for any lake (docs/LAKES-WALLEYE-SPEC.md, 2): one lake at a time, framed to its bounds. Lake Michigan
 * keeps the frame and outline of the owner's board (lake-map.ts, lake-outline.ts), so its map is drawn as it always
 * was. Every other lake is fitted to the same 366-wide card from its bounds in `lakes` and Natural Earth's shoreline.
 */
import { MAP, lakeGeoJSON, project, unproject } from "./lake-map";
import { LAKE_OUTLINE } from "./lake-outline";
import { SHORES } from "./lake-shores";

export interface LakeBounds { south: number; north: number; west: number; east: number }
/** A lake as the map needs it: its name and its box, from the `lakes` table. */
export interface MapLake { id: string; name: string; bounds: LakeBounds }
export const MICHIGAN_LAKE: MapLake = { id: "michigan", name: "Lake Michigan", bounds: { south: 41.5, north: 46.2, west: -88.2, east: -84.75 } };

export interface LakeFrame {
  width: number; height: number;
  project: (lat: number, lon: number) => { x: number; y: number };
  unproject: (x: number, y: number) => { lat: number; lon: number };
  /** Pixels in a degree of latitude, for the scale bar. */
  pxPerLat: number;
}
const round1 = (v: number) => Math.round(v * 10) / 10;
/** The least height of a fitted lake's card, in the frame's own pixels. */
const MIN_CARD_HEIGHT = 300;
/** Room around a fitted lake, in degrees, so the shore never touches the card's edge. */
const MARGIN_DEG = 0.1;

/**
 * The SVG map's frame. Lake Michigan's is the board's. Another lake's is equirectangular, as wide as the card, with a
 * degree of longitude narrowed by the cosine of the lake's middle latitude so the lake keeps its shape.
 */
export function frameFor(lake: MapLake): LakeFrame {
  if (lake.id === "michigan") return { width: MAP.width, height: MAP.height, project, unproject, pxPerLat: 96.95 };
  const b = lake.bounds, west = b.west - MARGIN_DEG, north = b.north + MARGIN_DEG;
  const pxPerLon = MAP.width / (b.east - b.west + 2 * MARGIN_DEG);
  const pxPerLat = pxPerLon / Math.cos((((b.south + b.north) / 2) * Math.PI) / 180);
  // A wide, short lake (Lake Erie) sits in the middle of a card tall enough for its ports' labels and the map's chips.
  const fitted = Math.round((b.north - b.south + 2 * MARGIN_DEG) * pxPerLat), height = Math.max(fitted, MIN_CARD_HEIGHT), top = (height - fitted) / 2;
  return {
    width: MAP.width, height, pxPerLat,
    project: (lat, lon) => ({ x: round1((lon - west) * pxPerLon), y: round1(top + (north - lat) * pxPerLat) }),
    unproject: (x, y) => ({ lat: north - (y - top) / pxPerLat, lon: west + x / pxPerLon }),
  };
}

/** The lake's shore and islands as rings of [longitude, latitude], or none when the app has no shoreline for it. */
export function shoreRings(lake: MapLake): [number, number][][] {
  return lake.id === "michigan" ? lakeGeoJSON(LAKE_OUTLINE).geometry.coordinates : SHORES[lake.id] ?? [];
}

/** The shore as an SVG path in the lake's frame: the first ring is the shore, the rest islands (even-odd). */
export function outlinePath(lake: MapLake, frame: LakeFrame = frameFor(lake)): string {
  if (lake.id === "michigan") return LAKE_OUTLINE;
  return shoreRings(lake).map((ring) => `M${ring.map(([lon, lat]) => { const p = frame.project(lat, lon); return `${p.x} ${p.y}`; }).join(" L")} Z`).join(" ");
}

/** The whole degrees of latitude that cross the lake. */
export function latDegrees(lake: MapLake): number[] {
  if (lake.id === "michigan") return [42, 43, 44, 45];
  const out: number[] = [];
  for (let lat = Math.ceil(lake.bounds.south + 1e-9); lat < lake.bounds.north; lat++) out.push(lat);
  return out;
}

/** What MapLibre fits the lake to, and how far it may pan: the lake's box, and the box with a small margin. */
export function glBounds(lake: MapLake): { fit: [[number, number], [number, number]]; max: [[number, number], [number, number]] } {
  // Lake Michigan's are the numbers its map has always used.
  if (lake.id === "michigan") return { fit: [[-88.15, 41.6], [-84.7, 46.15]], max: [[-91, 40.5], [-82, 47.5]] };
  const b = lake.bounds, lonPad = (b.east - b.west) * 0.35, latPad = (b.north - b.south) * 0.35;
  return { fit: [[b.west, b.south], [b.east, b.north]], max: [[b.west - lonPad, b.south - latPad], [b.east + lonPad, b.north + latPad]] };
}

/** The MapLibre card's shape for a fitted lake: its frame's. */
export function cardShape(lake: MapLake): string {
  const f = frameFor(lake);
  return `${f.width} / ${f.height}`;
}
/** Room kept clear at the foot of a fitted lake's card for the reading chip and the attribution. */
export const CARD_FOOT = 44;

/**
 * The bar under the map while it shows a lake the current port is not on (2): "Viewing Lake Erie. Tap a port to
 * switch." Null when the map shows the current port's lake, or there is no current port to compare with.
 */
export function viewingLine(viewed: MapLake, currentLake: string | null): string | null {
  return currentLake && currentLake !== viewed.id ? `Viewing ${viewed.name}. Tap a port to switch.` : null;
}
