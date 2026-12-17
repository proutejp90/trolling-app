/**
 * The radar card's summary line (docs/WEATHER-RADAR.md, 3 and 4): reading the Mesonet's tile colours, the tile
 * arithmetic, sampling around a port, the rules that pick the line, and its words.
 */
import { describe, expect, it } from "vitest";
import { liveDbz, forecastPixel, forecastLayer, liveLayer, FORECAST_MINUTES } from "@/server/sources/mesonet";
import { decideLine, sampleAround, type FrameSample } from "@/server/radar";
import { tilesWithin, worldPx, latLonAt, compass } from "@/lib/radar-tiles";
import { radarLine } from "@/lib/radar";
import { thresholds } from "../seed/thresholds";

const rgb = (hex: string) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)] as const;

describe("the Mesonet's colours", () => {
  it("reads live radar by its palette index: index 1 is -32 dBZ and each step is half a dBZ", () => {
    // Entries from the Mesonet's own n0q palette (USCOMP/n0q_0.png).
    expect(liveDbz(133, 113, 143)).toBe(-32);
    expect(liveDbz(255, 172, 0)).toBe(45);
    expect(liveDbz(111, 214, 232)).toBe(17.5);
  });

  it("reads index 0, and any colour not in the palette, as no return", () => {
    expect(liveDbz(0, 0, 0)).toBeNull();
    expect(liveDbz(1, 2, 3)).toBeNull();
  });

  it("reads the forecast's colour as its precipitation type and the lower edge of its 2.5 dBZ step", () => {
    expect(forecastPixel(...rgb("#228a44"))).toEqual({ type: "rain", dbz: 27.5 });
    expect(forecastPixel(...rgb("#5ab769"))).toEqual({ type: "rain", dbz: 20 });
    expect(forecastPixel(...rgb("#ffe81a"))).toEqual({ type: "rain", dbz: 40 });
    expect(forecastPixel(...rgb("#b4dae6"))).toEqual({ type: "snow", dbz: 0 });
    expect(forecastPixel(...rgb("#8d003b"))).toEqual({ type: "snow", dbz: 40 });
    expect(forecastPixel(...rgb("#67000d"))).toEqual({ type: "frzr", dbz: 52.5 });
    expect(forecastPixel(...rgb("#3f007d"))).toEqual({ type: "icep", dbz: 52.5 });
    expect(forecastPixel(1, 2, 3)).toBeNull();
  });

  it("names the forecast layer by the four-digit minute and the run's own time, never 0", () => {
    expect(forecastLayer(new Date("2026-12-05T20:00:00Z"), 60)).toBe("hrrr::REFP-F0060-202612052000");
    expect(forecastLayer(new Date("2026-12-05T20:00:00Z"), 1080)).toBe("hrrr::REFP-F1080-202612052000");
    expect(liveLayer(new Date("2026-12-05T22:30:00Z"))).toBe("ridge::USCOMP-N0Q-202612052230");
  });

  it("samples the slider's 24 frames: every 30 minutes for 6 hours, then hourly to 18", () => {
    expect(FORECAST_MINUTES).toHaveLength(24);
    expect(FORECAST_MINUTES.slice(0, 3)).toEqual([30, 60, 90]);
    expect(FORECAST_MINUTES[11]).toBe(360);
    expect(FORECAST_MINUTES.slice(12, 14)).toEqual([420, 480]);
    expect(FORECAST_MINUTES.at(-1)).toBe(1080);
  });
});

describe("tiles around a port", () => {
  it("puts a point on the right zoom-7 tile and back again", () => {
    const p = worldPx(43.227, -86.341, 7); // Muskegon
    expect(Math.floor(p.x / 256)).toBe(33);
    expect(Math.floor(p.y / 256)).toBe(46);
    const back = latLonAt(p.x, p.y, 7);
    expect(back.lat).toBeCloseTo(43.227, 4);
    expect(back.lon).toBeCloseTo(-86.341, 4);
  });

  it("lists every tile the circle touches, once", () => {
    expect(tilesWithin(43.227, -86.341, 10, 7)).toEqual([{ z: 7, x: 33, y: 46 }]);
    const wide = tilesWithin(45.023, -85.763, 25, 7); // Leland, near a tile edge
    expect(new Set(wide.map((t) => `${t.x}/${t.y}`)).size).toBe(wide.length);
    expect(wide.length).toBeGreaterThan(1);
  });

  it("names the eight compass points", () => {
    expect([0, 44, 46, 90, 180, 270, 315, 359].map(compass)).toEqual(["north", "northeast", "northeast", "east", "south", "west", "northwest", "north"]);
  });
});

describe("sampling the pixels within a radius", () => {
  // One blank tile with a small block of colour painted at a chosen place.
  const z = 7;
  const tileAt = (lat: number, lon: number, value: [number, number, number]) => {
    const p = worldPx(lat, lon, z);
    const tx = Math.floor(p.x / 256), ty = Math.floor(p.y / 256);
    const px = new Uint8Array(256 * 256 * 4);
    const cx = Math.floor(p.x) - tx * 256, cy = Math.floor(p.y) - ty * 256;
    for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) { const i = (y * 256 + x) * 4; px.set([...value, 255], i); }
    return { key: `${z}/${tx}/${ty}`, px };
  };
  const decode = (r: number) => (r === 250 ? { dbz: 50, type: "rain" as const } : r === 100 ? { dbz: 25, type: "snow" as const } : null);

  it("finds the strongest return within the radius and its type", () => {
    const t = tileAt(43.227, -86.341, [100, 0, 0]);
    const s = sampleAround(new Map([[t.key, t.px]]), 43.227, -86.341, 10, z, decode, 45);
    expect(s.maxDbz).toBe(25);
    expect(s.type).toBe("snow");
    expect(s.nearestHeavy).toBeNull();
  });

  it("ignores a return beyond the radius", () => {
    const t = tileAt(43.6, -86.341, [250, 0, 0]); // about 26 miles north of Muskegon
    const s = sampleAround(new Map([[t.key, t.px]]), 43.227, -86.341, 10, z, decode, 45);
    expect(s.maxDbz).toBeNull();
  });

  it("gives the nearest heavy return's distance and direction", () => {
    const t = tileAt(43.227, -86.62, [250, 0, 0]); // about 14 miles west of Muskegon
    const s = sampleAround(new Map([[t.key, t.px]]), 43.227, -86.341, 25, z, decode, 45);
    expect(s.nearestHeavy?.bearing).toBe("west");
    expect(s.nearestHeavy?.miles).toBeGreaterThan(12);
    expect(s.nearestHeavy?.miles).toBeLessThan(16);
  });
});

describe("picking the summary line", () => {
  const num = (name: string) => Number(thresholds.find((t) => t.name === name)?.value);
  const run = new Date("2026-12-05T15:00:00Z");
  const now = new Date("2026-12-05T16:00:00Z");
  const frames = (values: [number | null, FrameSample["type"]][]): FrameSample[] =>
    values.map(([maxDbz, type], i) => ({ valid: new Date(run.getTime() + (i + 1) * 3_600_000).toISOString(), maxDbz, type }));
  const base = { now, runAt: run, liveAt: new Date("2026-12-05T15:55:00Z"), lightDbz: num("radar_light_dbz"), heavyDbz: num("radar_heavy_dbz") };

  it("has its four thresholds in the seed", () => {
    expect([num("radar_near_miles"), num("radar_storm_miles"), num("radar_light_dbz"), num("radar_heavy_dbz")]).toEqual([10, 25, 20, 45]);
  });

  it("is dry for the hours the run still covers when no frame reaches light rain", () => {
    const f = decideLine({ ...base, frames: frames(Array.from({ length: 18 }, () => [15, "rain"])), live: null });
    expect(f).toMatchObject({ kind: "dry", hours: 17, at: null, source: "model" });
  });

  it("names the first frame at or above light rain, and its type", () => {
    const f = decideLine({ ...base, frames: frames([[null, null], [null, null], [22, "rain"], [30, "rain"]]), live: null });
    expect(f).toMatchObject({ kind: "rain", at: "2026-12-05T18:00:00.000Z" });
    expect(decideLine({ ...base, frames: frames([[null, null], [null, null], [22, "snow"]]), live: null })).toMatchObject({ kind: "snow", at: "2026-12-05T18:00:00.000Z" });
  });

  it("counts freezing rain as rain and ice pellets as snow", () => {
    expect(decideLine({ ...base, frames: frames([[null, null], [25, "frzr"]]), live: null })).toMatchObject({ kind: "rain" });
    expect(decideLine({ ...base, frames: frames([[null, null], [25, "icep"]]), live: null })).toMatchObject({ kind: "snow" });
  });

  it("names storms at the first heavy frame, even after light rain begins", () => {
    const f = decideLine({ ...base, frames: frames([[null, null], [25, "rain"], [30, "rain"], [47.5, "rain"]]), live: null });
    expect(f).toMatchObject({ kind: "storms", at: "2026-12-05T19:00:00.000Z" });
  });

  it("skips frames already past", () => {
    const f = decideLine({ ...base, now: new Date("2026-12-05T16:20:00Z"), frames: frames([[50, "rain"], [null, null], [null, null]]), live: null });
    expect(f?.kind).toBe("dry");
  });

  it("puts storms near now first, from live radar, with how far and which way", () => {
    const f = decideLine({ ...base, frames: frames([[25, "rain"]]), live: { miles: 14.2, bearing: "west" } });
    expect(f).toMatchObject({ kind: "storms_near", source: "live", storm_miles: 14, storm_bearing: "west" });
  });

  it("has nothing to say with no run and no live radar", () => {
    expect(decideLine({ ...base, runAt: null, liveAt: null, frames: [], live: null })).toBeNull();
  });
});

describe("the line's words", () => {
  const tz = "America/Detroit";
  const facts = { run_at: "2026-12-05T15:00:00Z", live_at: "2026-12-05T15:55:00Z", at: null, hours: null, storm_miles: null, storm_bearing: null, source: "model" as const };

  it("says how long it stays dry, with the model run under it", () => {
    expect(radarLine({ ...facts, kind: "dry", hours: 18 }, tz)).toEqual({ kind: "dry", icon: "sun", line: "Dry for the next 18 hours", source: "Model forecast, 10 AM run" });
    expect(radarLine({ ...facts, kind: "dry", hours: 1 }, tz).line).toBe("Dry for the next hour");
  });

  it("never states a time without likely or possible", () => {
    expect(radarLine({ ...facts, kind: "rain", at: "2026-12-05T19:00:00Z" }, tz)).toMatchObject({ icon: "rain", line: "Rain likely around 2 PM" });
    expect(radarLine({ ...facts, kind: "snow", at: "2026-12-05T19:30:00Z" }, tz)).toMatchObject({ icon: "snow", line: "Snow likely around 2:30 PM" });
    expect(radarLine({ ...facts, kind: "storms", at: "2026-12-05T21:00:00Z" }, tz)).toMatchObject({ icon: "storm", line: "Storms possible around 4 PM" });
  });

  it("says storms near now from live radar, with how far and which way", () => {
    expect(radarLine({ ...facts, kind: "storms_near", source: "live", storm_miles: 14, storm_bearing: "west" }, tz)).toEqual({
      kind: "storms_near", icon: "storm", line: "Storms near now", source: "Live radar, heavy returns 14 mi west",
    });
  });
});

describe("the card's still", () => {
  it("centres the port in a 360 × 160 frame and places each tile that shows, once", async () => {
    const { stillFrame } = await import("@/lib/radar-still");
    const f = stillFrame(43.227, -86.341, { width: 360, height: 160, z: 9 });
    expect(f.port).toEqual({ x: 180, y: 80 });
    expect(f.tiles.length).toBeGreaterThan(0);
    expect(f.tiles.length).toBeLessThanOrEqual(6);
    for (const t of f.tiles) {
      expect(t.left).toBeLessThan(360);
      expect(t.left + 256).toBeGreaterThan(0);
      expect(t.top).toBeLessThan(160);
      expect(t.top + 256).toBeGreaterThan(0);
    }
    expect(new Set(f.tiles.map((t) => `${t.x}/${t.y}`)).size).toBe(f.tiles.length);
  });

  it("draws the shore in the same frame: Muskegon's port sits on it", async () => {
    const { stillFrame } = await import("@/lib/radar-still");
    const f = stillFrame(43.227, -86.341, { width: 360, height: 160, z: 9 });
    expect(f.lake.startsWith("M")).toBe(true);
    // Some shoreline point lies within a few pixels of the port.
    const pts = [...f.lake.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)].map((m) => [Number(m[1]), Number(m[2])] as const);
    const nearest = Math.min(...pts.map(([x, y]) => Math.hypot(x - 180, y - 80)));
    expect(nearest).toBeLessThan(25);
  });
});

describe("the radar card's still (docs/HOME-POLISH.md, 4)", () => {
  it("is loading until every tile is painted, and unavailable as soon as one fails", async () => {
    const { stillState } = await import("@/lib/radar-still");
    expect(stillState([])).toBe("loading");
    expect(stillState([undefined, { url: "blob:a" }])).toBe("loading");
    expect(stillState([{ url: "blob:a" }, { url: "blob:b" }])).toBe("shown");
    expect(stillState([{ url: "blob:a" }, { failed: true }])).toBe("unavailable");
    expect(stillState([undefined, { failed: true }])).toBe("unavailable");
  });
  it("names the last frame read, or says none was", async () => {
    const { lastRadarWords } = await import("@/lib/radar-still");
    expect(lastRadarWords("9:55 AM")).toBe("Last radar 9:55 AM");
    expect(lastRadarWords(null)).toBe("No radar read yet");
  });
});
