/**
 * The radar summary line, worked out from tiles (docs/WEATHER-RADAR.md, 4). Pure: the job fetches, this decides.
 */
import { distanceMi } from "../../seed/geo";
import { bearingDeg, compass, latLonAt, pxPerMile, TILE, worldPx } from "@/lib/radar-tiles";
import type { RadarFacts } from "@/lib/radar";
import type { Precip } from "./sources/mesonet";

export type Decode = (r: number, g: number, b: number) => { dbz: number; type: Precip | null } | null;
export interface Sample { maxDbz: number | null; type: Precip | null; nearestHeavy: { miles: number; bearing: string } | null }

/**
 * The strongest return within `miles` of the point and its type, and the nearest return at or above `heavyDbz`.
 * `tiles` holds each tile's RGBA pixels by "z/x/y"; a missing tile reads as no return.
 */
export function sampleAround(tiles: Map<string, Uint8Array>, lat: number, lon: number, miles: number, z: number, decode: Decode, heavyDbz: number): Sample {
  const c = worldPx(lat, lon, z), r = miles * pxPerMile(lat, z) * 1.05;
  const out: Sample = { maxDbz: null, type: null, nearestHeavy: null };
  let heavyMi = Infinity, heavyAt: { lat: number; lon: number } | null = null;
  for (let wy = Math.floor(c.y - r); wy <= Math.ceil(c.y + r); wy++) {
    for (let wx = Math.floor(c.x - r); wx <= Math.ceil(c.x + r); wx++) {
      const px = tiles.get(`${z}/${Math.floor(wx / TILE)}/${Math.floor(wy / TILE)}`);
      if (!px) continue;
      const i = ((wy - Math.floor(wy / TILE) * TILE) * TILE + (wx - Math.floor(wx / TILE) * TILE)) * 4;
      if (px[i + 3] === 0) continue;
      const v = decode(px[i]!, px[i + 1]!, px[i + 2]!);
      if (!v) continue;
      const at = latLonAt(wx + 0.5, wy + 0.5, z);
      const d = distanceMi(lat, lon, at.lat, at.lon);
      if (d > miles) continue;
      if (out.maxDbz === null || v.dbz > out.maxDbz) { out.maxDbz = v.dbz; out.type = v.type; }
      if (v.dbz >= heavyDbz && d < heavyMi) { heavyMi = d; heavyAt = at; }
    }
  }
  if (heavyAt) out.nearestHeavy = { miles: heavyMi, bearing: compass(bearingDeg(lat, lon, heavyAt.lat, heavyAt.lon)) };
  return out;
}

export interface FrameSample { valid: string; maxDbz: number | null; type: Precip | null }

/**
 * Picks the line. Storms near now, from live radar, comes first. Then the forecast frames still ahead: storms at the
 * first heavy frame, else rain or snow at the first frame at or above light rain, else dry for the hours the run still
 * covers. Freezing rain counts as rain and ice pellets as snow.
 */
export function decideLine(input: {
  frames: FrameSample[]; live: { miles: number; bearing: string } | null; now: Date; runAt: Date | null; liveAt: Date | null; lightDbz: number; heavyDbz: number;
}): RadarFacts | null {
  const { frames, live, now, runAt, liveAt, lightDbz, heavyDbz } = input;
  const base = { run_at: runAt?.toISOString() ?? null, live_at: liveAt?.toISOString() ?? null, at: null, hours: null, storm_miles: null, storm_bearing: null };
  if (live) return { ...base, kind: "storms_near", source: "live", storm_miles: Math.round(live.miles), storm_bearing: live.bearing };
  if (!runAt) return null;
  const ahead = frames.filter((f) => new Date(f.valid).getTime() >= now.getTime()).sort((a, b) => a.valid.localeCompare(b.valid));
  if (!ahead.length) return null;
  const heavy = ahead.find((f) => f.maxDbz !== null && f.maxDbz >= heavyDbz);
  if (heavy) return { ...base, kind: "storms", source: "model", at: new Date(heavy.valid).toISOString() };
  const light = ahead.find((f) => f.maxDbz !== null && f.maxDbz >= lightDbz);
  if (light) return { ...base, kind: light.type === "snow" || light.type === "icep" ? "snow" : "rain", source: "model", at: new Date(light.valid).toISOString() };
  const hours = Math.min(18, Math.floor((new Date(ahead.at(-1)!.valid).getTime() - now.getTime()) / 3_600_000));
  return hours >= 1 ? { ...base, kind: "dry", source: "model", hours } : null;
}
