/**
 * Web Mercator tile arithmetic for the radar (docs/WEATHER-RADAR.md, 5): the Mesonet's tiles are 256px squares in the
 * usual z/x/y scheme. Shared by the conditions job, which samples them, and the card, which draws them.
 */
import { distanceMi } from "../../seed/geo";

export const TILE = 256;

/** The Iowa Environmental Mesonet, which republishes NOAA's radar and the HRRR model as tiles. */
export const MESONET = "https://mesonet.agron.iastate.edu";
export const TILE_BASE = `${MESONET}/cache/tile.py/1.0.0`;
/** The newest live mosaic's time, as {"meta": {"valid": ...}}. Readable from the phone (it allows any origin). */
export const LIVE_TIME_URL = `${MESONET}/data/gis/images/4326/USCOMP/n0q_0.json`;
export const stamp = (d: Date) => d.toISOString().slice(0, 16).replace(/[-T:]/g, "");
/** The live mosaic at one time (the Mesonet keeps a frame every 5 minutes). */
export const liveLayer = (at: Date) => `ridge::USCOMP-N0Q-${stamp(at)}`;
export const tileUrl = (layer: string, t: { z: number; x: number; y: number }) => `${TILE_BASE}/${layer}/${t.z}/${t.x}/${t.y}.png`;

/** A point's position in whole-world pixels at a zoom. */
export function worldPx(lat: number, lon: number, z: number): { x: number; y: number } {
  const size = TILE * 2 ** z;
  const s = Math.sin((lat * Math.PI) / 180);
  return { x: ((lon + 180) / 360) * size, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size };
}

/** The point at a whole-world pixel. */
export function latLonAt(x: number, y: number, z: number): { lat: number; lon: number } {
  const size = TILE * 2 ** z;
  const n = Math.PI - (2 * Math.PI * y) / size;
  return { lat: (180 / Math.PI) * Math.atan(Math.sinh(n)), lon: (x / size) * 360 - 180 };
}

/** Pixels per mile at a latitude and zoom. */
export function pxPerMile(lat: number, z: number): number {
  const a = worldPx(lat, 0, z), b = worldPx(lat, 1, z);
  return (b.x - a.x) / distanceMi(lat, 0, lat, 1);
}

export interface TileRef { z: number; x: number; y: number }
export const tileKey = (t: TileRef) => `${t.z}/${t.x}/${t.y}`;

/** Every tile the circle of `miles` around the point touches, once each. */
export function tilesWithin(lat: number, lon: number, miles: number, z: number): TileRef[] {
  const c = worldPx(lat, lon, z), r = miles * pxPerMile(lat, z) * 1.05;
  const out: TileRef[] = [];
  for (let ty = Math.floor((c.y - r) / TILE); ty <= Math.floor((c.y + r) / TILE); ty++)
    for (let tx = Math.floor((c.x - r) / TILE); tx <= Math.floor((c.x + r) / TILE); tx++) out.push({ z, x: tx, y: ty });
  return out;
}

const POINTS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"] as const;
/** The nearest of the eight compass points to a bearing in degrees. */
export const compass = (deg: number): string => POINTS[Math.round((((deg % 360) + 360) % 360) / 45) % 8]!;

/** The bearing from one point to another, in degrees from north. */
export function bearingDeg(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const r = (d: number) => (d * Math.PI) / 180;
  const y = Math.sin(r(bLon - aLon)) * Math.cos(r(bLat));
  const x = Math.cos(r(aLat)) * Math.sin(r(bLat)) - Math.sin(r(aLat)) * Math.cos(r(bLat)) * Math.cos(r(bLon - aLon));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}
