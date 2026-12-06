/**
 * The Radar side's arithmetic (docs/WEATHER-RADAR.md, 3 and 5, build step 3): which frames the loop shows, where each
 * sits on the slider and what it is called, the map's view as it is pinched and panned, and the tiles that view needs.
 * Pure, so the screen and its tests share it.
 */
import { LAKE_OUTLINE } from "./lake-outline";
import { unproject } from "./lake-map";
import { shortClock } from "./radar";
import { pxPerMile, TILE, worldPx } from "./radar-tiles";

/** The map on the page: the full card width on a 390px phone, about 300px tall. */
export const MAP_W = 342, MAP_H = 300;
/** The view is kept in whole-world pixels at this zoom, the closest the tiles go. */
export const LOOP_Z = 9;
/** Framed to about 60 miles across at first. */
const START_MILES = 60;
/** NOAA's mosaic, as the Mesonet draws it, is a grid of 0.005° cells: about 1.8 by 2.5 tile pixels at zoom 9 over the
 *  lake, which is as fine as its tiles get (zoom 10 and 11 tiles only repeat each cell over more pixels). */
const DATA_CELL_DEG = 0.005;
/** Zoom stops where one cell would be drawn taller than this many screen pixels: past it the map only shows bigger
 *  squares, not more weather (Drawing the radar, 5). */
export const MAX_CELL_PX = 4;
/** The past hour: every second 5-minute frame, six plus the newest. */
const PAST_FRAMES = 6, STEP_MIN = 10;
/** Observed frames take the left 30% of the track once forecast frames follow (never drawn to time scale). */
const OBSERVED_SHARE = 0.3;

export function liveFrames(valid: Date): Date[] {
  return Array.from({ length: PAST_FRAMES + 1 }, (_, i) => new Date(valid.getTime() - (PAST_FRAMES - i) * STEP_MIN * 60000));
}

/** Frame indices in the order to load them: the shown one, then outward around the loop, the next to play first. */
export function loadOrder(n: number, index: number): number[] {
  const out = [index];
  for (let d = 1; out.length < n; d++) {
    const ahead = (index + d) % n, behind = (index - d + n) % n;
    if (!out.includes(ahead)) out.push(ahead);
    if (out.length < n && !out.includes(behind)) out.push(behind);
  }
  return out;
}

export interface SliderStop { at: Date; kind: "observed" | "forecast"; pos: number }

export function sliderStops(observed: Date[], forecast: Date[]): SliderStop[] {
  const share = forecast.length ? OBSERVED_SHARE : 1;
  const obs = observed.map((at, i) => ({ at, kind: "observed" as const, pos: observed.length > 1 ? (i / (observed.length - 1)) * share : share }));
  const fc = forecast.map((at, i) => ({ at, kind: "forecast" as const, pos: share + ((i + 1) / forecast.length) * (1 - share) }));
  return [...obs, ...fc];
}

export function nearestStop(stops: SliderStop[], pos: number): number {
  let best = 0;
  stops.forEach((s, i) => { if (Math.abs(s.pos - pos) < Math.abs(stops[best]!.pos - pos)) best = i; });
  return best;
}

/** The labels under the track: −1 hr and Now, and +6 h and +18 h where forecast frames reach them. */
export function sliderLabels(stops: SliderStop[]): { text: string; pos: number }[] {
  const obs = stops.filter((s) => s.kind === "observed");
  const now = obs.at(-1);
  if (!now) return [];
  const out = [{ text: "−1 hr", pos: obs[0]!.pos }, { text: "Now", pos: now.pos }];
  for (const h of [6, 18]) {
    const s = stops.find((x) => x.kind === "forecast" && x.at.getTime() - now.at.getTime() >= h * 3600000 - 60000);
    if (s) out.push({ text: `+${h} h`, pos: s.pos });
  }
  return out;
}

const clock = (d: Date, timeZone: string) => d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone });

/** What a screen reader hears at each step. */
export function stepText(s: SliderStop, timeZone: string, runAt: string | null): string {
  return s.kind === "observed" ? `${clock(s.at, timeZone)}, observed` : `${clock(s.at, timeZone)}, forecast${runAt ? `, ${shortClock(runAt, timeZone)} model run` : ""}`;
}

/** The frame's time under the map. */
export function frameCaption(s: SliderStop, timeZone: string, runAt: string | null): string {
  return s.kind === "observed" ? `Radar ${clock(s.at, timeZone)} · Observed` : `Forecast for ${clock(s.at, timeZone)}${runAt ? ` · from the ${shortClock(runAt, timeZone)} model run` : ""}`;
}

/** The map's view: its centre and width in world pixels at LOOP_Z; the height follows the map's shape. */
export interface View { cx: number; cy: number; w: number; minW: number }
export interface Bounds { minX: number; minY: number; maxX: number; maxY: number }

/** One radar cell's size in world pixels at LOOP_Z: wide by the longitude step, tall by the latitude step, which
 *  Mercator stretches by 1/cos(latitude). */
export function cellPx(lat: number): { w: number; h: number } {
  const perDeg = (TILE * 2 ** LOOP_Z) / 360;
  return { w: perDeg * DATA_CELL_DEG, h: (perDeg * DATA_CELL_DEG) / Math.cos((lat * Math.PI) / 180) };
}

export function initialView(lat: number, lon: number): View {
  const c = worldPx(lat, lon, LOOP_Z), ppm = pxPerMile(lat, LOOP_Z);
  // The closest view: the map's width, MAP_W screen pixels, holds MAP_W / MAX_CELL_PX cells.
  return { cx: c.x, cy: c.y, w: START_MILES * ppm, minW: (cellPx(lat).h * MAP_W) / MAX_CELL_PX };
}

export const viewBox = (v: View) => { const h = (v.w * MAP_H) / MAP_W; return `${v.cx - v.w / 2} ${v.cy - h / 2} ${v.w} ${h}`; };

/** The lake's box in world pixels at LOOP_Z, from the shoreline the lake map draws. */
export function lakeBounds(): Bounds {
  const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const m of LAKE_OUTLINE.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)) {
    const g = unproject(Number(m[1]), Number(m[2])), p = worldPx(g.lat, g.lon, LOOP_Z);
    b.minX = Math.min(b.minX, p.x); b.maxX = Math.max(b.maxX, p.x); b.minY = Math.min(b.minY, p.y); b.maxY = Math.max(b.maxY, p.y);
  }
  return b;
}

/** The shoreline in world pixels at LOOP_Z, for the map's water and shore. */
export function lakePath(): string {
  return LAKE_OUTLINE.replace(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g, (_, bx: string, by: string) => {
    const g = unproject(Number(bx), Number(by)), p = worldPx(g.lat, g.lon, LOOP_Z);
    return `${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
  });
}

/** Keeps the width between the radar's detail (minW) and the lake's width, and the centre inside the lake's box. */
export function clampView(v: View, b: Bounds): View {
  const w = Math.min(Math.max(v.w, v.minW), b.maxX - b.minX);
  return { ...v, w, cx: Math.min(Math.max(v.cx, b.minX), b.maxX), cy: Math.min(Math.max(v.cy, b.minY), b.maxY) };
}

/** Zooms by a factor (below 1 is closer) about a point, which stays under the fingers. */
export function zoomView(v: View, factor: number, anchor: { x: number; y: number }, b: Bounds): View {
  const w = clampView({ ...v, w: v.w * factor }, b).w, k = w / v.w;
  return clampView({ ...v, w, cx: anchor.x + (v.cx - anchor.x) * k, cy: anchor.y + (v.cy - anchor.y) * k }, b);
}

/** Moves the view by world pixels. */
export const panView = (v: View, dx: number, dy: number, b: Bounds): View => clampView({ ...v, cx: v.cx + dx, cy: v.cy + dy }, b);

export interface LoopTile { z: number; x: number; y: number; left: number; top: number; size: number }

/** The tiles in view, at the zoom whose pixels best match the screen's, placed in LOOP_Z world pixels. */
export function tilesForView(v: View): LoopTile[] {
  const scale = v.w / MAP_W; // world pixels per screen pixel
  const z = Math.max(LOOP_Z - 3, LOOP_Z - Math.max(0, Math.floor(Math.log2(scale)))), f = 2 ** (LOOP_Z - z), size = TILE * f;
  const h = (v.w * MAP_H) / MAP_W, x0 = v.cx - v.w / 2, y0 = v.cy - h / 2;
  const out: LoopTile[] = [];
  for (let ty = Math.floor(y0 / size); ty <= Math.floor((y0 + h) / size); ty++)
    for (let tx = Math.floor(x0 / size); tx <= Math.floor((x0 + v.w) / size); tx++) out.push({ z, x: tx, y: ty, left: tx * size, top: ty * size, size });
  return out;
}
