import { describe, expect, it } from "vitest";
import { evidenceShare, speedRows, speedView, waterColumn, type ColumnInput } from "../src/lib/water-column";

const setup = (lure_type: string, depth: [number, number], speed: [number, number], rank: number) => ({ rank, lure_type, depth_ft: { min: depth[0], max: depth[1] }, speed_mph: { min: speed[0], max: speed[1] } });
const profile = [{ depth_ft: 0, temp_f: 68 }, { depth_ft: 20, temp_f: 66.4 }, { depth_ft: 45, temp_f: 60 }, { depth_ft: 55, temp_f: 48 }, { depth_ft: 100, temp_f: 43.6 }];
const base: ColumnInput = {
  setups: [setup("flasher_fly", [45, 65], [1.8, 2.2], 1), setup("flasher_fly", [45, 65], [1.8, 2.2], 2), setup("meat_rig", [65, 85], [1.8, 2.2], 3), setup("meat_rig", [65, 85], [1.8, 2.2], 4)],
  profile, break_ft: { min: 45, max: 55 }, source: { kind: "model", point: "mid", age_hours: 6.2, forecast: false }, depth_kind: "model",
};

describe("waterColumn", () => {
  it("gives each lure type one bar from its shallowest to its deepest setup, in setup order, with the top pick marked", () => {
    const c = waterColumn(base);
    expect(c.lures).toEqual([
      { type: "flasher_fly", name: "Flasher and fly", min: 45, max: 65, top: true, lane: 0, lines: 2 },
      { type: "meat_rig", name: "Meat rig", min: 65, max: 85, top: false, lane: 0, lines: 2 },
    ]);
    expect(c.lanes).toBe(1); // they only meet at 65 ft, so they stack in one column
  });
  it("ticks the depth axis every 30 ft to a little past the deepest setup or break", () => {
    expect(waterColumn(base).depth_ticks).toEqual([0, 30, 60, 90]);
    expect(waterColumn({ ...base, setups: [setup("spoon", [20, 40], [2.4, 3], 1)], break_ft: { min: 91, max: 97 } }).depth_ticks).toEqual([0, 30, 60, 90, 120]);
    expect(waterColumn({ ...base, setups: [setup("spoon", [150, 190], [2.4, 3], 1)], break_ft: null }).depth_ticks).toEqual([0, 60, 120, 180, 240]); // never more than five
  });
  it("keeps the profile to the depths drawn, with its surface temperature and a temperature axis in round tens", () => {
    const c = waterColumn(base);
    expect(c.profile).toEqual(profile.slice(0, 4).concat([{ depth_ft: 90, temp_f: 44.6 }])); // cut at the last tick, where the line is read off between two readings
    expect(c.surface_f).toBe(68);
    expect(c.temp_axis).toEqual({ min: 40, max: 70 });
    expect(c.break_ft).toEqual({ min: 45, max: 55 });
  });
  it("splits into side-by-side lanes, one per lure type, when any two ranges overlap", () => {
    const c = waterColumn({ ...base, setups: [setup("spoon", [40, 60], [2.4, 3], 1), setup("plug", [50, 80], [2, 2.6], 2), setup("meat_rig", [85, 95], [1.8, 2.2], 3)] });
    expect(c.lanes).toBe(3);
    expect(c.lures.map((l) => l.lane)).toEqual([0, 1, 2]);
  });
  it("with no profile keeps the lures, drops the break, and says where depth came from", () => {
    const c = waterColumn({ ...base, profile: null, break_ft: { min: 45, max: 55 }, source: null, depth_kind: "default" });
    expect(c.profile).toBeNull();
    expect(c.break_ft).toBeNull();
    expect(c.temp_axis).toBeNull();
    expect(c.lures).toHaveLength(2);
    expect(c.source_line).toBe("Depth from month defaults.");
    expect(waterColumn({ ...base, profile: null, source: null, depth_kind: "report" }).source_line).toBe("Depth from a recent fishing report.");
    expect(waterColumn({ ...base, profile: null, source: null, depth_kind: "break" }).source_line).toBe("Depth from the break depth you gave.");
    expect(waterColumn({ ...base, profile: null, source: null, depth_kind: "lure" }).source_line).toBe("Depth is the lure depth you gave.");
  });
  it("names the source of the profile, and whether it is modeled, forecast or measured", () => {
    expect(waterColumn(base).source_line).toBe("Profile: NOAA lake model, mid point, run 6 h ago. Modeled, not measured.");
    expect(waterColumn({ ...base, source: { kind: "model", point: "off", age_hours: 0.4, forecast: true } }).source_line).toBe("Profile: NOAA lake model, offshore point, forecast for this time, run under an hour ago. Modeled, not measured.");
    expect(waterColumn({ ...base, source: { kind: "buoy", station: "Muskegon Buoy", age_minutes: 20 } }).source_line).toBe("Profile: Muskegon Buoy, measured 20 minutes ago.");
    expect(waterColumn({ ...base, source: { kind: "probe", minutes_ago: 40 } }).source_line).toBe("Profile: your probe, measured 40 minutes ago.");
  });
  it("has nothing to draw with no setups", () => expect(waterColumn({ ...base, setups: [] }).lures).toEqual([]));
});

describe("speedRows", () => {
  it("is one row per lure type with its speed range, only when the spread has two or more types", () => {
    expect(speedRows([setup("spoon", [40, 60], [2.4, 3.2], 1), setup("flasher_fly", [50, 70], [1.8, 3], 2), setup("spoon", [40, 60], [2.6, 3], 3)])).toEqual([
      { key: "spoon", label: "Spoon", min: 2.4, max: 3.2 }, { key: "flasher_fly", label: "Flasher and fly", min: 1.8, max: 3 },
    ]);
    expect(speedRows(base.setups.slice(0, 2))).toBeNull();
    expect(speedRows([])).toBeNull();
  });
});

describe("speedView (docs/MOBILE-POLISH.md, 3)", () => {
  it("when every lure type has the same range, says it in one line instead of a chart", () => {
    expect(speedView([setup("plug", [60, 80], [1, 1.5], 1), setup("meat_rig", [60, 80], [1, 1.5], 2)], { min: 1, max: 1.5 })).toEqual({ kind: "line", text: "Whole spread 1.0–1.5 mph" });
    // With no spread speed given, the shared range is the line.
    expect(speedView([setup("plug", [60, 80], [1.8, 2.2], 1), setup("meat_rig", [60, 80], [1.8, 2.2], 2)], null)).toEqual({ kind: "line", text: "Whole spread 1.8–2.2 mph" });
  });
  it("draws the chart only when the ranges differ; one lure type needs neither", () => {
    expect(speedView([setup("spoon", [40, 60], [2.4, 3.2], 1), setup("flasher_fly", [50, 70], [1.8, 3], 2)], { min: 2.4, max: 3 })).toEqual({
      kind: "chart", rows: [{ key: "spoon", label: "Spoon", min: 2.4, max: 3.2 }, { key: "flasher_fly", label: "Flasher and fly", min: 1.8, max: 3 }],
    });
    expect(speedView(base.setups.slice(0, 2), null)).toBeNull();
  });
});

describe("evidenceShare", () => {
  it("counts the reasons that carry each tag, always in the same order, zeros included", () => {
    expect(evidenceShare([{ tags: ["lore"] }, { tags: ["science", "lore"] }, { tags: ["lore"] }, { tags: ["reports"] }])).toEqual({
      total: 4, rows: [{ tag: "science", label: "Science", count: 1 }, { tag: "reports", label: "Reports", count: 1 }, { tag: "lore", label: "Experience", count: 3 }, { tag: "your_log", label: "Your log", count: 0 }],
    });
    expect(evidenceShare([]).total).toBe(0);
  });
});
