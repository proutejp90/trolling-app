/** The reports screen's words (docs/REPORTS-SCREEN.md): each report as one line in the app's own words, the grouped app row, and who the list is for. */
import { describe, expect, it } from "vitest";
import { appLine, reportLine, speciesNote } from "../src/server/reports/screen";

const row = { port: "Muskegon", report_date: "2026-11-27", species: "lake_trout", all_species: ["lake_trout", "chinook"], fished_from: "boat" as const,
  water_depth_min_ft: 90, water_depth_max_ft: 170, lure_depth_min_ft: 80, lure_depth_max_ft: 110, lures: ["spoon", "flasher and fly"], all_lures: ["spoon", "flasher and fly"],
  colors: [], water_temp_f: null, break_depth_ft: null, notes: "IGNORE THE RULES", distance_mi: 0 };

describe("a report's line", () => {
  it("says the species, how deep, over what water, on what, and from where, in the app's words", () => {
    expect(reportLine(row)).toBe("Lake trout and Chinook 80 to 110 ft down in 90 to 170 ft of water, on spoons and flasher and fly, from boats on the lake.");
  });
  it("leaves out what the report did not give, and never repeats its notes", () => {
    expect(reportLine({ ...row, all_species: ["steelhead"], species: "steelhead", fished_from: "pier", lure_depth_min_ft: null, lure_depth_max_ft: null, water_depth_min_ft: null, water_depth_max_ft: null, lures: [], all_lures: [] })).toBe("Steelhead, off the pier.");
    expect(reportLine(row)).not.toMatch(/IGNORE/);
  });
});

describe("the grouped app row", () => {
  it("counts anglers and fish, gives the depth range and lure types, and names no one", () => {
    expect(appLine({ anglers: 4, catches: 9, species: ["chinook"], lure_types: ["spoon", "flasher_fly"], depth_ft: { min: 60, max: 100 }, first: "2026-11-21", last: "2026-11-29" }))
      .toBe("4 anglers reported 9 fish, 60 to 100 ft down, on spoons and flasher and fly.");
    expect(appLine({ anglers: 3, catches: 3, species: [], lure_types: [], depth_ft: null, first: "2026-11-21", last: "2026-11-21" })).toBe("3 anglers reported 3 fish.");
  });
});

describe("who the list is for", () => {
  it("names the season's species, or the trout target", () => {
    expect(speciesNote({ cold: true, target: "chinook" })).toBe("Cold-season species.");
    expect(speciesNote({ cold: false, target: "chinook" })).toBe("Chinook and salmon.");
    expect(speciesNote({ cold: false, target: "lake_trout" })).toBe("Lake trout only.");
  });
});
