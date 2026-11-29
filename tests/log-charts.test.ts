import { describe, expect, it } from "vitest";
import { depthSpeedGrid, filterChoices, lureTypeBars, seasonColumns, tripTimeline, type PersonalRow } from "../src/lib/log-charts";

const row = (over: Partial<PersonalRow>): PersonalRow => ({ port: "Ludington", month: 7, depth_band: 60, speed_band: 2.4, lure_type: "spoon", lure_id: null, passes: 1, hits: 0, hours: 0.5, ...over });
const rows = [
  row({ lure_type: "flasher_fly", passes: 20, hits: 6, hours: 9.5 }), row({ lure_type: "flasher_fly", depth_band: 50, passes: 11, hits: 3, hours: 5 }),
  row({ lure_type: "spoon", passes: 14, hits: 2, hours: 7 }), row({ lure_type: "spoon", speed_band: 2.6, passes: 5, hits: 1, hours: 2.5 }),
  row({ lure_type: "plug", depth_band: 30, speed_band: 2, passes: 4, hits: 2, hours: 2 }),
  row({ lure_type: "plug", port: "Muskegon", month: 8, depth_band: 30, speed_band: 2, passes: 6, hits: 1, hours: 3 }),
];

describe("lureTypeBars", () => {
  it("sums the view's rows by lure type and ranks them by hits per hour, each with its counts in words", () => {
    expect(lureTypeBars(rows, {}, 5)).toEqual([
      { key: "flasher_fly", name: "Flasher and fly", passes: 31, hits: 9, hours: 14.5, rate: 0.62, few: false, label: "Flasher and fly · 9 hits in 31 passes, 14.5 h" },
      { key: "plug", name: "Plug", passes: 10, hits: 3, hours: 5, rate: 0.6, few: false, label: "Plug · 3 hits in 10 passes, 5.0 h" },
      { key: "spoon", name: "Spoon", passes: 19, hits: 3, hours: 9.5, rate: 0.32, few: false, label: "Spoon · 3 hits in 19 passes, 9.5 h" },
    ]);
  });
  it("filters by port and by month, and marks a lure type with fewer passes than an option needs", () => {
    const here = lureTypeBars(rows, { port: "Ludington" }, 5);
    expect(here.map((b) => [b.key, b.passes, b.few])).toEqual([["plug", 4, true], ["flasher_fly", 31, false], ["spoon", 19, false]]);
    expect(here[0]!.label).toBe("Plug · 2 hits in 4 passes, 2.0 h");
    expect(lureTypeBars(rows, { month: 8 }, 5).map((b) => b.key)).toEqual(["plug"]);
    expect(lureTypeBars(rows, { port: "Muskegon", month: 7 }, 5)).toEqual([]);
  });
  it("gives no rate with no time logged, and one hit is 'hit'", () => {
    expect(lureTypeBars([row({ passes: 1, hits: 1, hours: 0 })], {}, 5)[0]).toMatchObject({ rate: 0, label: "Spoon · 1 hit in 1 pass, 0.0 h", few: true });
  });
});

describe("depthSpeedGrid", () => {
  it("lays the view's depth bands down the side and speed bands across, every band between least and most", () => {
    const g = depthSpeedGrid(rows, { port: "Ludington" }, 5);
    expect(g.rows).toEqual(["30 to 40 ft", "40 to 50 ft", "50 to 60 ft", "60 to 70 ft"]);
    expect(g.cols).toEqual(["2.0", "2.2", "2.4", "2.6"]);
    expect(g.cells.map((c) => [c.row, c.col, c.text, c.few])).toEqual([
      ["30 to 40 ft", "2.0", "2/4", true], ["50 to 60 ft", "2.4", "3/11", false], ["60 to 70 ft", "2.4", "8/34", false], ["60 to 70 ft", "2.6", "1/5", false],
    ]);
  });
  it("steps each cell by its hits per hour against the highest, and reads out counts and hours on tap", () => {
    const g = depthSpeedGrid(rows, { port: "Ludington" }, 5);
    const at = (text: string) => g.cells.find((c) => c.text === text)!;
    expect(at("2/4").step).toBe(5); // 1.0 an hour, the highest
    expect(at("8/34").step).toBe(3); // 8 in 16.5 h
    expect(at("8/34").tap).toBe("60 to 70 ft at 2.4 to 2.6 mph: 8 hits in 34 passes, 16.5 h, 0.48 hits per hour");
    expect(at("2/4").tap).toMatch(/Few passes\.$/);
  });
  it("names the cell with the most hits in one sentence, with its counts, and never calls it best", () => {
    const g = depthSpeedGrid(rows, { port: "Ludington" }, 5);
    expect(g.most).toBe("Most hits: 60 to 70 ft at 2.4 to 2.6 mph, 8 hits in 34 passes.");
    expect(g.most).not.toMatch(/best|works/i);
    expect(depthSpeedGrid([row({ passes: 3, hits: 0 })], {}, 5).most).toBe("No hits in these passes yet.");
  });
  it("skips passes logged with no depth or speed, and is empty with nothing left", () => {
    expect(depthSpeedGrid([row({ depth_band: null }), row({ speed_band: null })], {}, 5)).toEqual({ rows: [], cols: [], cells: [], most: null, passes: 0 });
  });
});

describe("filterChoices", () => {
  it("lists the ports and months that have passes, months in calendar order", () => {
    expect(filterChoices(rows)).toEqual({ ports: ["Ludington", "Muskegon"], months: [{ month: 7, name: "July" }, { month: 8, name: "August" }] });
  });
});

describe("seasonColumns", () => {
  const trip = (day: string, passes: number, hits: number) => ({ id: day, port: "Ludington", started_at: `2026-10-${day}T10:00:00Z`, passes, hits });
  it("is one column a trip, oldest first, with every other date shown and the latest labelled", () => {
    const s = seasonColumns([trip("14", 8, 3), trip("10", 7, 2), trip("03", 7, 1)], "America/Detroit");
    expect(s.columns.map((c) => [c.label, c.value, c.inner, c.shown, c.mark ?? null])).toEqual([["Oct 3", 7, 1, "Oct 3", null], ["Oct 10", 7, 2, "", null], ["Oct 14", 8, 3, "Oct 14", "3/8"]]);
    expect(s.columns[2]!.tap).toBe("Oct 14, Ludington: 8 passes, 3 hits");
    expect(s.totals).toBe("3 trips · 22 passes · 6 hits");
  });
  it("has nothing to draw with no passes on any trip", () => {
    expect(seasonColumns([], "America/Detroit").columns).toEqual([]);
    expect(seasonColumns([trip("14", 0, 0)], "America/Detroit").columns).toEqual([]);
  });
});

describe("tripTimeline", () => {
  const pass = (line: string, from: string, to: string, over: object = {}) => ({ id: `${line}${from}`, line_name: line, started_at: `2026-10-14T${from}:00Z`, ended_at: `2026-10-14T${to}:00Z`, lure_type: "spoon", lure_name: null, lure_depth_ft: 60, speed_mph: 2.5, outcome: "no_hit", hit_at: null, species: null, ...over });
  const t = tripTimeline(
    { started_at: "2026-10-14T10:00:00Z", ended_at: "2026-10-14T14:00:00Z" },
    [pass("Port rigger", "10:10", "11:10", { outcome: "landed", hit_at: "2026-10-14T11:08:00Z", species: "chinook" }), pass("Port rigger", "11:20", "12:00"), pass("Starboard rigger", "10:30", "13:30", { outcome: "lost", hit_at: "2026-10-14T13:30:00Z", lure_type: "plug" })],
    [{ id: "r1", taken_at: "2026-10-14T10:05:00Z", break_depth_ft: 60, speed_at_ball_mph: 2.4, ball_depth_ft: 55, profile: [{ depth_ft: 60, temp_f: 48 }] }],
    "UTC",
  );
  it("is a row per line as logged, each pass placed along the trip's clock", () => {
    expect(t.rows.map((r) => r.line)).toEqual(["Port rigger", "Starboard rigger"]);
    expect(t.rows[0]!.passes.map((p) => [p.from, p.to, p.name])).toEqual([[1 / 24, 7 / 24, "Spoon"], [8 / 24, 0.5, "Spoon"]].map(([a, b, n]) => [expect.closeTo(a as number, 5), expect.closeTo(b as number, 5), n]));
    expect(t.rows[1]!.passes[0]!.tap).toBe("Plug, 60 ft, 2.5 mph: 10:30 AM to 1:30 PM, lost");
  });
  it("marks each hit where it happened, landed or lost, and each probe reading", () => {
    expect(t.rows[0]!.hits).toEqual([{ at: expect.closeTo(68 / 240, 5), landed: true }]);
    expect(t.rows[1]!.hits).toEqual([{ at: expect.closeTo(210 / 240, 5), landed: false }]);
    expect(t.probes).toEqual([{ at: expect.closeTo(5 / 240, 5), tap: "Probe, 10:05 AM: break 60 ft, 48 °F at 60 ft, 2.4 mph at the ball" }]);
    expect(t.summary).toBe("2 hits 1 landed");
    expect(t.ticks.map((x) => x.label)).toEqual(["10 AM", "11 AM", "12 PM", "1 PM", "2 PM"]);
  });
  it("runs to the last pass when the trip has no end, and has no rows with no passes", () => {
    expect(tripTimeline({ started_at: "2026-10-14T10:00:00Z", ended_at: null }, [pass("Port rigger", "10:10", "11:00")], [], "UTC").rows[0]!.passes[0]!.to).toBeCloseTo(1, 5);
    expect(tripTimeline({ started_at: "2026-10-14T10:00:00Z", ended_at: "2026-10-14T11:00:00Z" }, [], [], "UTC").rows).toEqual([]);
  });
});
