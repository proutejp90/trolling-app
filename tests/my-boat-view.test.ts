/** My boat (docs/MY-BOAT.md, section 3): the rods on the boat across its setups, what a setup runs, Yours or Default, and the limit. */
import { describe, expect, it } from "vitest";
import { rodKey, rodWithDefaults, TYPICAL_BOAT, updateRod, type RodRow } from "@recommender/engine";
import type { Boat, BoatSetup } from "@/lib/boat";
import { backToDefault, boatRows, changeEverywhere, countWords, inSetup, tileLabel, isYours, overBy, rodsAllowed, rowDetails, rowTitle, tileNames } from "@/lib/my-boat-view";

const setup = (name: string, rods: RodRow[], is_default = false): BoatSetup => ({ id: null, name, is_default, people_fishing: 3, rods });
const boat = (...setups: BoatSetup[]): Boat => ({ default_port: null, preferred_targets: [], people_fishing: 3, setup_completed_at: null, setup_skipped_steps: [], setups });
const rigger = (count: number): RodRow => ({ ...rodWithDefaults("downrigger"), count });
const copper = (count: number, copper_ft = 300): RodRow => ({ ...rodWithDefaults("copper"), count, copper_ft });
const diver = (count: number, change: Partial<RodRow> = {}): RodRow => ({ ...rodWithDefaults("diver"), count, ...change });
const slider = (count: number): RodRow => ({ ...rodWithDefaults("slide_diver"), count });

describe("boatRows: the rods on the boat", () => {
  it("is every row across the setups, once each, at the largest count any setup gives it", () => {
    const b = boat(setup("Full", [rigger(2), diver(2), copper(1)], true), setup("Solo", [rigger(1), copper(2), copper(1, 200)]));
    expect(boatRows(b).map((r) => [rodKey(r), r.count])).toEqual([["downrigger", 2], ["diver:wire:standard:low", 2], ["copper:300", 2], ["copper:200", 1]]);
  });

  it("sorts by the rod types' order, the More types last, and keeps one setup's order within a type", () => {
    const b = boat(setup("A", [slider(1), copper(1)]), setup("B", [diver(1, { diver_position: "high", line_type: "braid" }), rigger(2), diver(1)]));
    expect(boatRows(b).map((r) => rodKey(r))).toEqual(["downrigger", "diver:braid:standard:high", "diver:wire:standard:low", "copper:300", "slide_diver:braid:standard:high:20"]);
  });

  it("is empty with no setups", () => {
    expect(boatRows(boat())).toEqual([]);
  });
});

describe("inSetup", () => {
  const s = setup("Full", [rigger(2), copper(1)]);
  it("is how many of a row the setup runs, 0 when it runs none", () => {
    expect(inSetup(s, "downrigger")).toBe(2);
    expect(inSetup(s, "copper:300")).toBe(1);
    expect(inSetup(s, "copper:200")).toBe(0);
    expect(inSetup(null, "downrigger")).toBe(0);
  });
});

describe("isYours", () => {
  it("is false when every detail is the type's default, whatever the count", () => {
    expect(isYours(rigger(2))).toBe(false);
    expect(isYours(copper(4))).toBe(false);
    expect(isYours(rodWithDefaults("torpedo"))).toBe(false);
  });
  it("is true when any detail differs", () => {
    expect(isYours(copper(1, 200))).toBe(true);
    expect(isYours(diver(2, { line_type: "braid", diver_position: "high" }))).toBe(true);
    expect(isYours({ ...rigger(1), has_probe: true })).toBe(true);
    expect(isYours({ ...rodWithDefaults("torpedo"), weight_oz: 4 })).toBe(true);
  });
  it("treats a missing detail as its default", () => {
    expect(isYours({ rod_type: "copper", count: 1, copper_ft: 300 })).toBe(false);
    expect(isYours({ rod_type: "downrigger", count: 2 })).toBe(false);
  });
});

describe("the limit", () => {
  it("allows people × lines per angler", () => {
    expect(rodsAllowed(3, 3)).toBe(9);
    expect(rodsAllowed(1, 3)).toBe(3);
    expect(rodsAllowed(null, 3)).toBe(3);
  });
  it("is over by the rods past it, or 0", () => {
    expect(overBy(10, 9)).toBe(1);
    expect(overBy(9, 9)).toBe(0);
    expect(overBy(2, 9)).toBe(0);
  });
});

describe("a rod card's words", () => {
  it("names the row and says its details", () => {
    expect([rowTitle(rigger(2)), rowDetails(rigger(2))]).toEqual(["Downriggers", "Ball depth set on each pass"]);
    expect(rowDetails({ ...rigger(2), runs_sliders: true, has_probe: true })).toBe("Sliders · probe on one");
    expect([rowTitle(diver(2)), rowDetails(diver(2))]).toEqual(["Low divers", "Wire · standard · low"]);
    expect([rowTitle(diver(1, { diver_position: "high", diver_size: "magnum", line_type: "braid" })), rowDetails(diver(1, { diver_position: "high", diver_size: "magnum", line_type: "braid" }))]).toEqual(["High diver", "Braid · magnum · high"]);
    expect([rowTitle(slider(2)), rowDetails(slider(2))]).toEqual(["Slide divers", "Braid · standard · high · 20 ft lead"]);
    expect([rowTitle(copper(2)), rowDetails(copper(2))]).toEqual(["Coppers", "300 ft · on a board"]);
    expect([rowTitle({ ...rodWithDefaults("lead_core") }), rowDetails({ ...rodWithDefaults("lead_core"), on_board: false })]).toEqual(["Lead core", "10 colors"]);
    expect([rowTitle({ ...rodWithDefaults("swr"), count: 2 }), rowDetails(rodWithDefaults("swr"))]).toEqual(["Secret weapon rigs", "3 colors off the rigger"]);
    expect(rowDetails(rodWithDefaults("torpedo"))).toBe("Set to the depth it needs");
    expect(rowDetails({ ...rodWithDefaults("torpedo"), weight_oz: 4, line_out_ft: 120 })).toBe("4 oz · 120 ft out");
    expect([rowTitle({ ...rodWithDefaults("flat_line"), count: 2 }), rowDetails(rodWithDefaults("flat_line"))]).toEqual(["Flat lines", "Not on a board"]);
  });

  it("names a row's tiles as a trip names its lines", () => {
    expect(tileNames(rigger(2))).toEqual(["Port rigger", "Starboard rigger"]);
    expect(tileNames(copper(1))).toEqual(["Copper 300"]);
    expect(tileNames(diver(3))).toEqual(["Port diver", "Starboard diver", "Diver #3"]);
  });

  it("a tile says its side inside the card; one rod keeps its short name", () => {
    expect(tileNames(diver(3, { line_type: "braid", diver_position: "high" })).map((n) => tileLabel(n, 3))).toEqual(["Port", "Starboard", "#3"]);
    expect(tileLabel("Copper 300", 1)).toBe("Copper 300");
  });

  it("the typical boat reads as five cards, the high braid divers Yours", () => {
    const rows = boatRows(boat(setup("My rods", [...TYPICAL_BOAT], true)));
    expect(rows.map((r) => [rowTitle(r), isYours(r)])).toEqual([["Downriggers", false], ["Low divers", false], ["High divers", true], ["Lead core", false], ["Copper", false]]);
  });
});

describe("changing a row", () => {
  it("the quick sheet changes the row in every setup that has it, and no other", () => {
    const b = boat(setup("Full", [rigger(2), copper(2)], true), setup("Solo", [copper(1)]), setup("Riggers", [rigger(1)]));
    const next = changeEverywhere(b, "copper:300", { copper_ft: 200 }, updateRod);
    expect(next.setups.map((s) => s.rods.map((r) => `${rodKey(r)}×${r.count}`))).toEqual([["downrigger×2", "copper:200×2"], ["copper:200×1"], ["downrigger×1"]]);
  });
  it("Back to default keeps the count", () => {
    const yours = copper(2, 200);
    expect(backToDefault(yours)).toEqual(copper(2));
    expect(isYours(backToDefault(diver(3, { line_type: "braid" })))).toBe(false);
  });
  it("the sheet's head says how many", () => {
    expect([countWords(rigger(2)), countWords(diver(3)), countWords(copper(1))]).toEqual(["Both sides", "All 3", "Copper 300"]);
  });
});
