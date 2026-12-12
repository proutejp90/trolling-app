import { describe, expect, test } from "vitest";
import { fillDepths, fillRowDepths, readDepths } from "@/server/reports/depths";

// Real Grand Haven paragraphs from the 2026 Michigan DNR weekly reports (docs/CATCHES-DNR.md, 1).
const OCT28 = "Fair numbers of steelhead and Chinook salmon were caught in 80 to 120 feet of water. Orange and green spoons proved effective in the top 60 feet of the water column. Pier anglers reported slow action for steelhead.";
const OCT14 = "Good numbers of immature Chinook salmon and steelhead were caught in 80 to 130 feet of water. The top 50 feet of the water column yielded the best results using green and orange spoons. Pier anglers were unsuccessful when targeting steelhead with spawn.";
const SEP23 = "Chinook salmon and coho salmon were caught 35 to 90 feet down in 100 to 170 feet of water. Orange and green spoons as well as green flies were effective.";
const SEP30 = "Boat anglers found immature Chinook salmon, steelhead, and a few lake trout 30 to 80 feet down in 60 to 180 feet of water. Spoons were most productive in green and orange.";
const AUG19 = "Boat anglers found decent numbers of salmon 55 to 100 feet down in 90 to 120 feet of water. Anglers venturing offshore found a mix of steelhead and coho salmon in 200 to 250 feet of water. The morning bite was very good compared to the evening bite.";
const AUG26 = "Salmon were caught from the pierheads in 70 feet of water. Glow spoons, glow plugs, and white flies were all productive.";
const blank = { water_depth_min_ft: null, water_depth_max_ft: null, lure_depth_min_ft: null, lure_depth_max_ft: null, fished_from: "boat" };

describe("readDepths", () => {
  test("reads 'feet down in … feet of water'", () => {
    expect(readDepths(SEP23)).toEqual({ water: { min: 100, max: 170 }, lure: { min: 35, max: 90 } });
    expect(readDepths(SEP30)).toEqual({ water: { min: 60, max: 180 }, lure: { min: 30, max: 80 } });
  });
  test("reads 'the top N feet of the water column' as 0 to N down", () => {
    expect(readDepths(OCT28)).toEqual({ water: { min: 80, max: 120 }, lure: { min: 0, max: 60 } });
    expect(readDepths(OCT14)).toEqual({ water: { min: 80, max: 130 }, lure: { min: 0, max: 50 } });
  });
  test("a single water depth goes in both ends", () => {
    expect(readDepths(AUG26).water).toEqual({ min: 70, max: 70 });
  });
  test("two water ranges are ambiguous", () => {
    expect(readDepths(AUG19).water).toBeNull();
  });
  test("other numbers aren't depths", () => {
    expect(readDepths("Anglers caught fish 2 miles out, 15 to 20 inch coho, water was 58 degrees.")).toEqual({ water: null, lure: null });
  });
});

describe("fillDepths", () => {
  test("fills a blank boat row", () => {
    expect(fillDepths(blank, OCT14)).toMatchObject({ water_depth_min_ft: 80, water_depth_max_ft: 130, lure_depth_min_ft: 0, lure_depth_max_ft: 50 });
  });
  test("never replaces what the model gave", () => {
    const given = { ...blank, water_depth_min_ft: 70, water_depth_max_ft: 120 };
    expect(fillDepths(given, OCT14)).toMatchObject({ water_depth_min_ft: 70, water_depth_max_ft: 120, lure_depth_min_ft: 0, lure_depth_max_ft: 50 });
  });
  test("leaves a paragraph with two spots alone, so the offshore fish don't get the inshore lure depth", () => {
    expect(fillDepths(blank, AUG19)).toEqual(blank);
  });
  test("leaves pier rows alone", () => {
    expect(fillDepths({ ...blank, fished_from: "pier" }, OCT14)).toMatchObject({ water_depth_min_ft: null, lure_depth_min_ft: null });
  });
});

describe("fillRowDepths", () => {
  const JUL15 = "Anglers reported catching good numbers of Chinook salmon during the early mornings on spoons around the herring hole. Anglers were targeting 160 to 240 feet of water and running lures within the top 100 feet of the water column. Lake trout numbers and sizes increased over the past week both offshore and in the Platte Bay area.";
  test("a blank row stays blank when another fish from the paragraph has the depths", () => {
    const chinook = { ...blank, lure_depth_min_ft: 0, lure_depth_max_ft: 100 };
    expect(fillRowDepths([chinook, blank], JUL15)).toEqual([chinook, blank]);
  });
  test("all blank: each row is filled", () => {
    expect(fillRowDepths([blank, blank], OCT14).every((r) => r.lure_depth_max_ft === 50 && r.water_depth_max_ft === 130)).toBe(true);
  });
});
