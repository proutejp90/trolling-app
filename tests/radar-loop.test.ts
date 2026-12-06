/** The Radar side's arithmetic (docs/WEATHER-RADAR.md, 3 and 5, build step 3): frames, slider, map view, tiles. */
import { describe, expect, it } from "vitest";
import {
  cellPx, clampView, frameCaption, initialView, lakeBounds, lakePath, liveFrames, loadOrder, nearestStop, panView, sliderLabels, sliderStops,
  stepText, tilesForView, viewBox, zoomView, LOOP_Z, MAP_H, MAP_W, MAX_CELL_PX,
} from "@/lib/radar-loop";
import { pxPerMile, worldPx } from "@/lib/radar-tiles";

const TZ = "America/Detroit";
const MUSKEGON = { lat: 43.2342, lon: -86.3473 };
const valid = new Date("2026-10-14T13:55:00Z");

describe("the live loop's frames", () => {
  it("are the newest frame and six more, every second 5-minute frame back an hour, oldest first", () => {
    const f = liveFrames(valid);
    expect(f.map((d) => d.toISOString().slice(11, 16))).toEqual(["12:55", "13:05", "13:15", "13:25", "13:35", "13:45", "13:55"]);
  });
  it("load the shown frame first, then outward from it around the loop, the next frame to play before the one behind", () => {
    expect(loadOrder(7, 6)).toEqual([6, 0, 5, 1, 4, 2, 3]);
    expect(loadOrder(7, 3)).toEqual([3, 4, 2, 5, 1, 6, 0]);
    expect(loadOrder(1, 0)).toEqual([0]);
  });
});

describe("the slider", () => {
  const obs = liveFrames(valid);
  it("spreads observed frames over the whole track while there are no forecast frames, Now at the right", () => {
    const s = sliderStops(obs, []);
    expect(s).toHaveLength(7);
    expect(s[0]!.pos).toBe(0);
    expect(s[6]!.pos).toBe(1);
    expect(s.every((x) => x.kind === "observed")).toBe(true);
    expect(sliderLabels(s).map((l) => [l.text, l.pos])).toEqual([["−1 hr", 0], ["Now", 1]]);
  });
  it("gives observed frames the left 30% once forecast frames follow, not drawn to time scale", () => {
    const fc = [30, 60, 360, 1080].map((m) => new Date(valid.getTime() + m * 60000));
    const s = sliderStops(obs, fc);
    expect(s[6]!.pos).toBeCloseTo(0.3);
    expect(s[7]!.kind).toBe("forecast");
    expect(s[7]!.pos).toBeGreaterThan(0.3);
    expect(s.at(-1)!.pos).toBe(1);
    expect(sliderLabels(s).map((l) => l.text)).toEqual(["−1 hr", "Now", "+6 h", "+18 h"]);
  });
  it("snaps a drag to the nearest frame", () => {
    const s = sliderStops(obs, []);
    expect(nearestStop(s, 0.02)).toBe(0);
    expect(nearestStop(s, 0.9)).toBe(5);
    expect(nearestStop(s, 2)).toBe(6);
  });
  it("says each step's time and whether it was observed or forecast", () => {
    const s = sliderStops(obs, [new Date("2026-10-14T18:00:00Z")]);
    expect(stepText(s[5]!, TZ, null)).toBe("9:45 AM, observed");
    expect(stepText(s[7]!, TZ, "2026-10-14T14:00:00Z")).toBe("2:00 PM, forecast, 10 AM model run");
    expect(frameCaption(s[6]!, TZ, null)).toBe("Radar 9:55 AM · Observed");
    expect(frameCaption(s[7]!, TZ, "2026-10-14T14:00:00Z")).toBe("Forecast for 2:00 PM · from the 10 AM model run");
  });
});

describe("the map's view", () => {
  const bounds = lakeBounds();
  it("opens about 60 miles across, centred on the port", () => {
    const v = initialView(MUSKEGON.lat, MUSKEGON.lon);
    const c = worldPx(MUSKEGON.lat, MUSKEGON.lon, LOOP_Z);
    expect(v.cx).toBeCloseTo(c.x);
    expect(v.cy).toBeCloseTo(c.y);
    expect(v.w / pxPerMile(MUSKEGON.lat, LOOP_Z)).toBeCloseTo(60, 0);
    const [x, y, w, h] = viewBox(v).split(" ").map(Number);
    expect(w! / h!).toBeCloseTo(MAP_W / MAP_H);
    expect(x! + w! / 2).toBeCloseTo(v.cx);
    expect(y! + h! / 2).toBeCloseTo(v.cy);
  });
  it("knows how big one radar cell is: the mosaic's 0.005° grid, about 1.8 by 2.5 tile pixels at zoom 9 here", () => {
    const c = cellPx(MUSKEGON.lat);
    expect(c.w).toBeCloseTo(1.82, 2);
    expect(c.h).toBeCloseTo(2.5, 1);
  });
  it("zooms in no further than a radar cell 4 screen pixels tall, about 30 miles across at Muskegon", () => {
    const v = initialView(MUSKEGON.lat, MUSKEGON.lon);
    const closest = zoomView(v, 0.01, { x: v.cx, y: v.cy }, bounds);
    expect(cellPx(MUSKEGON.lat).h * (MAP_W / closest.w)).toBeCloseTo(MAX_CELL_PX, 5);
    expect(closest.w / pxPerMile(MUSKEGON.lat, LOOP_Z)).toBeGreaterThan(28);
    expect(closest.w / pxPerMile(MUSKEGON.lat, LOOP_Z)).toBeLessThan(32);
    // Still room to zoom in from the opening view: about twice.
    expect(v.w / closest.w).toBeGreaterThan(1.8);
  });
  it("zooms about the pinch point, no closer than the radar's detail and no wider than the lake", () => {
    const v = initialView(MUSKEGON.lat, MUSKEGON.lon);
    const anchor = { x: v.cx + 100, y: v.cy };
    const z = zoomView(v, 0.5, anchor, bounds);
    expect(z.w).toBeCloseTo(v.w / 2);
    expect(z.cx).toBeCloseTo(v.cx + 50); // the point under the fingers stays put
    expect(zoomView(v, 100, anchor, bounds).w).toBeLessThanOrEqual(bounds.maxX - bounds.minX + 1e-6);
  });
  it("draws the shoreline in the same pixels as the view, inside the lake's box", () => {
    const xs = [...lakePath().matchAll(/(\d+\.\d) (\d+\.\d)/g)].map((m) => Number(m[1]));
    expect(xs.length).toBeGreaterThan(100);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(bounds.minX - 0.1);
    expect(Math.max(...xs)).toBeLessThanOrEqual(bounds.maxX + 0.1);
  });
  it("pans inside the lake's bounds only", () => {
    const v = initialView(MUSKEGON.lat, MUSKEGON.lon);
    const far = panView(v, 1e6, 1e6, bounds);
    expect(far.cx).toBeLessThanOrEqual(bounds.maxX);
    expect(far.cy).toBeLessThanOrEqual(bounds.maxY);
    expect(clampView({ ...v, cx: -1e9, cy: -1e9 }, bounds).cx).toBeGreaterThanOrEqual(bounds.minX);
  });
  it("asks for the tiles in view, at a coarser zoom when zoomed out so the count stays small", () => {
    const v = initialView(MUSKEGON.lat, MUSKEGON.lon);
    const near = tilesForView(v);
    expect(near.every((t) => t.z === LOOP_Z)).toBe(true);
    expect(near.length).toBeLessThanOrEqual(9);
    const wide = tilesForView(zoomView(v, 100, { x: v.cx, y: v.cy }, bounds));
    expect(wide[0]!.z).toBeLessThan(LOOP_Z);
    expect(wide.length).toBeLessThanOrEqual(16);
    // Each tile is placed and sized in the map's own pixels.
    const t = near[0]!;
    expect(t.size).toBe(256);
    expect(t.left).toBe(t.x * 256);
  });
});
