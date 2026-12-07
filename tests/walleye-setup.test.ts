/** Setup targets and walleye rods on the boat (docs/LAKES-WALLEYE-SPEC.md, section 6, build step 5). */
import { describe, expect, it } from "vitest";
import { rodWithDefaults, TYPICAL_BOAT, TYPICAL_WALLEYE_BOAT } from "@recommender/engine";
import { boatInput, defaultSetupOf, emptyBoat, makeDefault, removeSetup, setupInput, setupsFor, setupTargetFor, targetOf, type Boat } from "@/lib/boat";
import { boatRows, isYours, rowDetails, rowTitle } from "@/lib/my-boat-view";

const boat: Boat = {
  ...emptyBoat(),
  setups: [
    { id: null, name: "Full spread", is_default: true, people_fishing: 3, rods: [...TYPICAL_BOAT] },
    { id: null, name: "Erie boards", is_default: true, people_fishing: 2, target: "walleye", rods: [...TYPICAL_WALLEYE_BOAT] },
    { id: null, name: "Solo", is_default: false, people_fishing: 1, rods: [rodWithDefaults("downrigger")] },
    { id: null, name: "Bay bouncers", is_default: false, people_fishing: 2, target: "walleye", rods: [{ ...rodWithDefaults("bottom_bouncer"), weight_oz: 2, count: 2 }] },
  ],
};

describe("a setup's target", () => {
  it("a setup saved before walleye is a salmon and trout setup", () => {
    const old = setupInput.parse({ name: "Full spread", rods: [...TYPICAL_BOAT] });
    expect(old.target).toBe("salmon_trout");
    expect(targetOf({})).toBe("salmon_trout");
  });
  it("an angler keeps one default of each, and each screen is given its own target's", () => {
    expect(boatInput.safeParse(boat).success).toBe(true);
    expect(defaultSetupOf(boat)?.name).toBe("Full spread");
    expect(defaultSetupOf(boat, "walleye")?.name).toBe("Erie boards");
    expect(setupsFor(boat).map((s) => s.name)).toEqual(["Full spread", "Solo"]);
    expect(setupsFor(boat, "walleye").map((s) => s.name)).toEqual(["Erie boards", "Bay bouncers"]);
    expect(defaultSetupOf({ ...emptyBoat(), setups: [boat.setups[1]!] })).toBeNull(); // no salmon setup: nothing is borrowed from walleye
  });
  it("making a setup the default leaves the other target's default alone", () => {
    const next = makeDefault(boat, 3);
    expect(next.setups.map((s) => s.is_default)).toEqual([true, false, false, true]);
  });
  it("removing a target's default hands it to that target's next setup", () => {
    expect(removeSetup(boat, 0).setups.map((s) => [s.name, s.is_default])).toEqual([["Erie boards", true], ["Solo", true], ["Bay bouncers", false]]);
    expect(removeSetup(boat, 2).setups.map((s) => s.is_default)).toEqual([true, true, false]);
  });
  it("board rods and bottom bouncers belong to a walleye setup only", () => {
    expect(setupInput.safeParse({ name: "Mixed", rods: [rodWithDefaults("inline_board")] }).success).toBe(false);
    expect(setupInput.safeParse({ name: "Boards", target: "walleye", rods: [rodWithDefaults("inline_board"), rodWithDefaults("downrigger")] }).success).toBe(true);
    expect(setupInput.safeParse({ name: "Boards", target: "walleye", rods: [{ ...rodWithDefaults("inline_board"), behind_board: "planer" }] }).success).toBe(false);
  });
  it("a port fished for walleye asks for the walleye setup", () => {
    expect(setupTargetFor(["walleye"])).toBe("walleye");
    expect(setupTargetFor(["chinook", "brown_trout", "lake_trout"])).toBe("salmon_trout");
    expect(setupTargetFor(undefined)).toBe("salmon_trout");
  });
});

describe("My boat's cards for walleye rods", () => {
  it("names them and says what they run", () => {
    const snap = { ...rodWithDefaults("inline_board"), behind_board: "snap_weight" as const, weight_oz: 2, count: 2 };
    expect(rowTitle(snap)).toBe("Inline board rods");
    expect(rowDetails(snap)).toBe("2 oz snap weight · either side");
    expect(rowDetails({ ...rodWithDefaults("inline_board"), behind_board: "snap_weight" })).toBe("Snap weight · either side");
    expect(rowTitle(rodWithDefaults("mast_board"))).toBe("Mast or big board line");
    expect(rowDetails({ ...rodWithDefaults("mast_board"), side: "port" })).toBe("Flat line · port side");
    expect(rowTitle({ ...rodWithDefaults("bottom_bouncer"), count: 2 })).toBe("Bottom bouncer rods");
    expect(rowDetails(rodWithDefaults("bottom_bouncer"))).toBe("Weight not set");
    expect(rowDetails({ ...rodWithDefaults("bottom_bouncer"), weight_oz: 3 })).toBe("3 oz");
  });
  it("a board rod is yours once it differs from a flat line on either side", () => {
    expect(isYours(rodWithDefaults("inline_board"))).toBe(false);
    expect(isYours({ ...rodWithDefaults("inline_board"), side: "port" })).toBe(true);
    expect(isYours({ ...rodWithDefaults("inline_board"), behind_board: "jet_diver" })).toBe(true);
  });
  it("the page lists one target's rods at a time", () => {
    expect(boatRows({ setups: setupsFor(boat, "walleye") }).map((r) => r.rod_type)).toEqual(["inline_board", "inline_board", "diver", "bottom_bouncer"]);
    expect(boatRows({ setups: setupsFor(boat) }).some((r) => r.rod_type === "inline_board")).toBe(false);
  });
});
