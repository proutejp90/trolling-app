import { describe, expect, test } from "vitest";
import { lureType, recentFrom, seasonFrom, type DnrRow } from "@/lib/catches-dnr";

const row = (d: string, down: [number, number] | null, water: [number, number] | null, lures: string[] = [], colors: string[] = [], fished_from = "boat"): DnrRow => ({
  report_date: d, species: "chinook", fished_from, lure_depth_min_ft: down?.[0] ?? null, lure_depth_max_ft: down?.[1] ?? null,
  water_depth_min_ft: water?.[0] ?? null, water_depth_max_ft: water?.[1] ?? null, lures, colors, source_paragraph: `Report ${d}`,
});
// Grand Haven, autumn 2026, as read from the DNR's paragraphs.
const ROWS = [
  row("2026-09-30", [30, 80], [60, 180], ["spoon"], ["green", "orange"]),
  row("2026-10-07", [0, 60], [60, 150], ["spoon"], ["orange", "green", "yellow"]),
  row("2026-10-14", [0, 50], [80, 130], ["spoon"], ["Green", "orange"]),
  row("2026-10-21", [0, 50], [70, 120], ["spoon"], ["orange", "green"]),
  row("2026-10-28", [0, 60], [80, 120], ["spoon"], ["orange", "green"]),
  row("2026-10-28", null, null, ["spawn"], [], "pier"),
];

describe("seasonFrom", () => {
  test("one bar per report from its boat rows; pier rows and rows with no depth are left out", () => {
    const s = seasonFrom([...ROWS, row("2026-09-16", null, null, ["glow plug"])]);
    expect(s.map((r) => r.report_date)).toEqual(["2026-09-30", "2026-10-07", "2026-10-14", "2026-10-21", "2026-10-28"]);
    expect(s.at(-1)).toMatchObject({ down: { min: 0, max: 60 }, water: { min: 80, max: 120 }, lures: ["spoon"] });
  });
  test("two rows on one date are put together", () => {
    const s = seasonFrom([row("2026-08-19", [55, 100], [90, 120]), row("2026-08-19", null, [200, 250])]);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ down: { min: 55, max: 100 }, water: { min: 90, max: 250 } });
  });
});

describe("recentFrom", () => {
  test("the last 4 reports in the window, summed up with counts", () => {
    const r = recentFrom(seasonFrom(ROWS), "2026-10-30", 28)!;
    expect(r).toMatchObject({ reports: 4, from: "2026-10-07", to: "2026-10-28", lure: { name: "Spoon", n: 4 }, down: { min: 0, max: 60, n: 4 }, water: { min: 60, max: 150, n: 4 } });
    expect(r.color).toEqual({ name: "green", n: 4 });
  });
  test("nothing in the window, as in December: null", () => {
    expect(recentFrom(seasonFrom(ROWS), "2026-12-12", 21)).toBeNull();
  });
});

test("lure types", () => {
  expect(["glow spoon", "flasher and fly", "white flies", "glow plug", "meat rig", "spawn"].map(lureType)).toEqual(["Spoon", "Flasher and fly", "Flasher and fly", "Plug", "Meat rig", null]);
});
