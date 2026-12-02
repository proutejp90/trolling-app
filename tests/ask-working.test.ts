import { describe, expect, it } from "vitest";
import { summarizeWorking, todayLine } from "../src/server/ask/working";

const row = (date: string, lure: [number, number] | null, water: [number, number] | null, lures: string[], colors: string[], port = "Ludington") => ({
  port, report_date: date, species: "chinook", distance_mi: port === "Ludington" ? 0 : 12,
  lure_depth_min_ft: lure?.[0] ?? null, lure_depth_max_ft: lure?.[1] ?? null, water_depth_min_ft: water?.[0] ?? null, water_depth_max_ft: water?.[1] ?? null,
  lures, colors, water_temp_f: null, break_depth_ft: null, notes: null,
});

describe("get_whats_working (docs/ASK-TERN.md, 1)", () => {
  const rows = [
    row("2026-10-10", [50, 70], [100, 140], ["spoons", "Flasher and fly"], ["green glow", "Blue"]),
    row("2026-10-06", [60, 80], [120, 160], ["Spoons"], ["Green Glow"]),
    row("2026-10-02", [55, 55], null, ["J-plug"], []),
    row("2026-09-30", null, [90, 110], ["spoons"], ["green glow"], "Manistee"),
  ];
  const w = summarizeWorking({ port: "Ludington", windowDays: 21, rows, shared: null, floor: 5, now: new Date("2026-10-14T14:00:00Z") });
  it("sums the reports: depth, water and the 10 ft bands, as counts", () => {
    expect(w.reports).toBe(4);
    expect(w.ports).toEqual(["Ludington", "Manistee"]);
    expect(w.depth_ft).toEqual({ min: 50, max: 80 });
    expect(w.water_ft).toEqual({ min: 90, max: 160 });
    expect(w.bands).toEqual([{ from: 50, to: 60, reports: 2 }, { from: 60, to: 70, reports: 2 }, { from: 70, to: 80, reports: 1 }]);
    expect(w.newest).toBe("2026-10-10");
    expect(w.days_back).toBe(14); // the oldest report is from 30 September
  });
  it("counts each lure and color once a report, whatever the case", () => {
    expect(w.lures.map((l) => [l.name, l.reports])).toEqual([["Spoons", 3], ["Flasher and fly", 1], ["J-plug", 1]]);
    expect(w.colors.map((c) => [c.name, c.reports])).toEqual([["Green glow", 3], ["Blue", 1]]);
  });
  it("leaves shared catches out below the floor, and says how many anglers it takes", () => {
    expect(w.shared).toBeNull();
    expect(w.shared_note).toBe("No shared catches here this week: fewer than 5 anglers have shared.");
    const few = summarizeWorking({ port: "Ludington", windowDays: 21, rows, shared: { state: "few", reporters: 3 }, floor: 5, now: new Date("2026-10-14T14:00:00Z") });
    expect(few.shared).toBeNull();
    const many = summarizeWorking({ port: "Ludington", windowDays: 21, rows, floor: 5, now: new Date("2026-10-14T14:00:00Z"),
      shared: { state: "report", anglers: 6, catches: 14, depth: [{ band: 60, n: 9 }], lure_types: [{ name: "spoon", n: 10 }], species: [{ name: "chinook", n: 14 }], speeds: null } });
    expect(many.shared).toMatchObject({ anglers: 6, catches: 14 });
    expect(many.shared_note).toBeNull();
  });
  it("with no reports, says so and names the window", () => {
    const none = summarizeWorking({ port: "Ludington", windowDays: 21, rows: [], shared: null, floor: 5, now: new Date("2026-10-14T14:00:00Z") });
    expect(none).toMatchObject({ reports: 0, depth_ft: null, bands: [], lures: [] });
    expect(none.missing).toEqual(["No reports from Ludington in the last 21 days."]);
  });
  it("ties the band to today's break in one line", () => {
    expect(todayLine(w, 50)).toBe("Today's break is at 50 ft, the top of the band.");
    expect(todayLine(w, 65)).toBe("Today's break is at 65 ft, inside the band.");
    expect(todayLine(w, 30)).toBe("Today's break is at 30 ft, above the band.");
    expect(todayLine(w, 95)).toBe("Today's break is at 95 ft, below the band.");
    expect(todayLine(w, null)).toBeNull();
  });
});
