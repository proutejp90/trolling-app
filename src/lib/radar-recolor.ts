/**
 * Recolouring live radar (docs/WEATHER-RADAR.md, Drawing the radar, 6). The Mesonet's tiles carry
 * Access-Control-Allow-Origin: *, so the phone can read their pixels: each colour is read back to dBZ through the
 * palette, returns below radar_light_dbz are dropped, and the rest take a seven-step ramp from Waterline's tokens.
 * Pure, so the screens and their tests share it.
 */
import { indexDbz, PALETTE_INDEX } from "./radar-palette";

export type Rgb = readonly [number, number, number];

/** viz-1 to viz-5 from light to heavy, then warn for storms, then alert for the strongest cores. */
export const RAMP_STEPS = 7;
/** How far above radar_heavy_dbz the last step starts. */
const CORE_DBZ = 10;

/** The ramp step (0 to 6) for a return, or null below radar_light_dbz. Light to heavy is split into five equal steps. */
export function rampStep(dbz: number, light: number, heavy: number): number | null {
  if (dbz < light) return null;
  if (dbz >= heavy + CORE_DBZ) return 6;
  if (dbz >= heavy) return 5;
  return Math.min(4, Math.floor(((dbz - light) / (heavy - light)) * 5));
}

/** Each palette colour (0xRRGGBB) to its ramp colour, or null where it is dropped. Built once per theme and thresholds. */
export function buildLut(ramp: readonly Rgb[], light: number, heavy: number): Map<number, Rgb | null> {
  const lut = new Map<number, Rgb | null>();
  for (const [colour, i] of PALETTE_INDEX) {
    const step = rampStep(indexDbz(i), light, heavy);
    lut.set(colour, step === null ? null : ramp[step]!);
  }
  return lut;
}

/** Recolours RGBA pixels in place: ramp colours at full alpha, everything else (weak, unknown or empty) cleared. */
export function recolor(data: Uint8ClampedArray, lut: ReadonlyMap<number, Rgb | null>): void {
  for (let p = 0; p < data.length; p += 4) {
    if (data[p + 3] === 0) continue;
    const c = lut.get((data[p]! << 16) | (data[p + 1]! << 8) | data[p + 2]!);
    if (!c) { data[p + 3] = 0; continue; }
    data[p] = c[0]; data[p + 1] = c[1]; data[p + 2] = c[2]; data[p + 3] = 255;
  }
}
