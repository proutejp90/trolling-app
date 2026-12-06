/**
 * Recolouring live radar on the phone (docs/WEATHER-RADAR.md, Drawing the radar, 6): each tile pixel's colour is read
 * back to dBZ through the Mesonet's palette, returns below radar_light_dbz are dropped, and the rest take a ramp from
 * Waterline's tokens.
 */
import { describe, expect, it } from "vitest";
import { liveDbz as serverDbz } from "@/server/sources/mesonet";
import { liveDbz, N0Q_PALETTE } from "@/lib/radar-palette";
import { buildLut, rampStep, recolor, RAMP_STEPS, type Rgb } from "@/lib/radar-recolor";

/** The palette's colour for a dBZ: index i is (i - 1) / 2 - 32 dBZ. */
const colourAt = (dbz: number): Rgb => { const i = (dbz + 32) * 2 + 1, c = parseInt(N0Q_PALETTE.slice(i * 6, i * 6 + 6), 16); return [c >> 16, (c >> 8) & 255, c & 255]; };
const RAMP: Rgb[] = [[1, 1, 1], [2, 2, 2], [3, 3, 3], [4, 4, 4], [5, 5, 5], [6, 6, 6], [7, 7, 7]];

describe("the live palette", () => {
  it("is one table, shared by the phone and the conditions job", () => {
    const cs: [number, number, number][] = [[133, 113, 143], [255, 172, 0], [111, 214, 232], [0, 0, 0], [1, 2, 3]];
    for (const c of cs) expect(liveDbz(...c)).toBe(serverDbz(...c));
    expect(liveDbz(...colourAt(20))).toBe(20);
  });
});

describe("the ramp", () => {
  it("has seven steps: five from light to heavy, then storms, then the strongest cores", () => {
    expect(RAMP_STEPS).toBe(7);
    expect([19.5, 20, 24.5, 25, 30, 39.5, 44.5, 45, 54.5, 55, 70].map((d) => rampStep(d, 20, 45))).toEqual([null, 0, 0, 1, 2, 3, 4, 5, 5, 6, 6]);
  });
  it("moves with the thresholds the owner sets", () => {
    expect(rampStep(22, 25, 50)).toBeNull();
    expect(rampStep(25, 25, 50)).toBe(0);
    expect(rampStep(50, 25, 50)).toBe(5);
  });
});

describe("recolouring a tile", () => {
  const px = (...cs: [number, number, number, number][]) => new Uint8ClampedArray(cs.flat());
  it("drops returns below radar_light_dbz, paints the rest from the ramp, and clears colours not in the palette", () => {
    const lut = buildLut(RAMP, 20, 45);
    const data = px([...colourAt(17.5), 255], [...colourAt(20), 255], [...colourAt(47), 255], [...colourAt(60), 255], [1, 2, 3, 255], [0, 0, 0, 0]);
    recolor(data, lut);
    const out = [...data];
    expect(out.slice(0, 4)[3]).toBe(0); // 17.5 dBZ: gone
    expect(out.slice(4, 8)).toEqual([1, 1, 1, 255]); // 20 dBZ: the ramp's first step
    expect(out.slice(8, 12)).toEqual([6, 6, 6, 255]); // 47 dBZ: storms
    expect(out.slice(12, 16)).toEqual([7, 7, 7, 255]); // 60 dBZ: the strongest
    expect(out.slice(16, 20)[3]).toBe(0); // not a radar colour
    expect(out.slice(20, 24)[3]).toBe(0); // nothing stays nothing
  });
});
