/** Edit rods mid-trip (docs/TRIP-EDIT-RODS.md): the sheet's rows, what Done does, today's setup for a rod, and the quiet line. */
import { describe, expect, it } from "vitest";
import { rodWithDefaults, type RodRow, type SpreadLine } from "@recommender/engine";
import { cameUpLine, joinNames, justDown, rodIconFor, rodOrder, rodStatus, sheetChanges, sheetRods, todaysSetupFor } from "@/lib/edit-rods";
import { addLines, emptyLog, fishOn, linesOn, removeLines, setLine, startTrip, type Setup } from "@/lib/trip";
import { LINE_NAMES } from "@/lib/trip-view";

const at = (hm: string) => `2026-10-14T${hm}:00.000Z`;
let n = 0;
const ids = () => `id-${++n}`;
const spoon: Setup = { lure_type: "spoon", lure_id: null, finish_id: null, attractor_id: null, attractor_finish_id: null, leader_in: null, lure_depth_ft: 60, speed_mph: 2.4 };
const rows: RodRow[] = [{ ...rodWithDefaults("downrigger"), count: 2 }, { ...rodWithDefaults("diver"), count: 2 }, { ...rodWithDefaults("copper"), copper_ft: 300, count: 2 }];
const boatNames = ["Port rigger", "Starboard rigger", "Port diver", "Starboard diver", "Port copper 300", "Starboard copper 300"];
const trip = () => {
  let s = startTrip(emptyLog(), { port: "Ludington", lines: boatNames.slice(0, 4), clarity: null, speed_source: "gps" }, at("10:00"), ids);
  s = setLine(s, 0, spoon, at("10:10"), ids);
  s = setLine(s, 2, spoon, at("10:20"), ids);
  return s;
};

describe("the Rods on this trip sheet", () => {
  it("names the boat's rods as the trip does", async () => {
    const { rodLineNames } = await import("@recommender/engine");
    expect(rodLineNames(rows)).toEqual(boatNames);
  });

  it("lists every boat rod in My boat's order, on or off, with what it is doing now", () => {
    const list = sheetRods(trip().trip!, boatNames);
    expect(list.map((r) => [r.name, r.on, Boolean(r.down_since)])).toEqual([
      ["Port rigger", true, true], ["Starboard rigger", true, false], ["Port diver", true, true], ["Starboard diver", true, false],
      ["Port copper 300", false, false], ["Starboard copper 300", false, false],
    ]);
  });

  it("a rod turned off earlier reads as off; names on the trip but not the boat follow the boat's rods", () => {
    let s = removeLines(trip(), ["Port diver"], at("10:30"));
    s = startTrip(s, { port: "Ludington", lines: ["Port rigger", "Mystery rod"], clarity: null, speed_source: "gps" }, at("11:00"), ids);
    expect(sheetRods(removeLines(trip(), ["Port diver"], at("10:30")).trip!, boatNames)[2]).toMatchObject({ name: "Port diver", on: false, down_since: null });
    expect(sheetRods(s.trip!, boatNames.slice(0, 2)).map((r) => r.name)).toEqual(["Port rigger", "Starboard rigger", "Mystery rod"]);
  });

  it("a boat with no rods set up lists the trip's names, then the default names", () => {
    const s = startTrip(emptyLog(), { port: "Ludington", lines: ["Port rigger", "Lead core"], clarity: null, speed_source: "gps" }, at("10:00"), ids);
    const names = sheetRods(s.trip!, []).map((r) => r.name);
    expect(names.slice(0, 2)).toEqual(["Port rigger", "Lead core"]);
    expect(new Set(names)).toEqual(new Set(LINE_NAMES));
  });

  it("each row's status says what it is and what Done will do", () => {
    const now = Date.parse(at("10:34"));
    const [rigger, up, , , copper] = sheetRods(trip().trip!, boatNames);
    expect(rodStatus(rigger!, true, now)).toEqual({ text: "Down · 24 min", tone: "ink-2", icon: null });
    expect(rodStatus(up!, true, now)).toMatchObject({ text: "Up" });
    expect(rodStatus(copper!, false, now)).toMatchObject({ text: "Off this trip", tone: "ink-3" });
    expect(rodStatus(rigger!, false, now)).toEqual({ text: "Comes up with no hit at Done", tone: "warn", icon: "warn" });
    expect(rodStatus(copper!, true, now)).toEqual({ text: "You'll set its bait next", tone: "lume", icon: "plus" });
  });

  it("a rod with a waiting hit says to finish it first, and Done leaves it on", () => {
    const s = fishOn(trip(), 0, at("10:40"));
    const list = sheetRods(s.trip!, boatNames);
    expect(rodStatus(list[0]!, false, Date.parse(at("10:41")))).toMatchObject({ text: "Finish the hit first", tone: "warn" });
    expect(sheetChanges(list, { "Port rigger": false })).toEqual({ off: [], on: [] });
  });

  it("Done turns off and on only what changed, in the sheet's order", () => {
    const list = sheetRods(trip().trip!, boatNames);
    expect(sheetChanges(list, { "Starboard copper 300": true, "Port diver": false, "Port copper 300": true, "Port rigger": true })).toEqual({ off: ["Port diver"], on: ["Port copper 300", "Starboard copper 300"] });
    expect(sheetChanges(list, {})).toEqual({ off: [], on: [] });
  });
});

describe("today's setup for a rod turned on", () => {
  const setup = (rank: number, min: number, max: number) => ({
    rank, lure_type: "spoon" as const, lure_id: `l${rank}`, lure_name: "", body_style: null, finish_id: `f${rank}`, finish_name: "", attractor_id: null, attractor_name: null,
    attractor_finish_id: null, attractor_finish_name: null, leader_in: null, depth_ft: { min, max }, speed_mph: { min: 2.2, max: 2.6 }, position: null, rule_codes: [],
  });
  const line = (rod: string, rank: number, depth: number): SpreadLine => ({ rod, rod_type: "downrigger", setup_rank: rank, depth_ft: depth, fixed: false, note: null });
  const rec = {
    recommendation_id: "r1",
    engine: { setups: [setup(1, 40, 60), setup(2, 60, 80), setup(3, 80, 100)], spread_speed_mph: { min: 2.3, max: 2.5 } },
    // buildSpread fills a row's rods first to last, so the second rigger and second diver are spare; the copper runs at 60 ft.
    spread: [line("Downrigger", 3, 90), line("Low wire diver", 1, 50), line("Copper, 300 ft", 2, 60)],
  } as unknown as Parameters<typeof todaysSetupFor>[1];

  it("is the spread's setup on that rod, at the spread's depth and shared speed", () => {
    expect(todaysSetupFor("Port rigger", rec, rows)).toMatchObject({ lure_id: "l3", lure_depth_ft: 90, speed_mph: 2.4, recommendation_id: "r1" });
    expect(todaysSetupFor("Port diver", rec, rows)).toMatchObject({ lure_id: "l1", lure_depth_ft: 50 });
    expect(todaysSetupFor("Port copper 300", rec, rows)).toMatchObject({ lure_id: "l2", lure_depth_ft: 60 });
  });

  it("carries a walleye line's delivery record, with a lead only from the angler's own depths (docs/TRIP-LINES-FIRST.md, 9)", () => {
    const delivery = { delivery_method: "snap_weight", lead_ft: null, weight_oz: 2, leadcore_colors: null, diver_model: null, diver_setting: null, board: "inline", board_position: "outside" };
    const walleye = { ...rec!, spread: [{ ...line("Downrigger", 3, 22), delivery, lead: { feet_out: 50, depth_ft: 22, label: "yours" } }, { ...line("Low wire diver", 1, 18), delivery }] } as unknown as Parameters<typeof todaysSetupFor>[1];
    expect(todaysSetupFor("Port rigger", walleye, rows)).toMatchObject({ lure_depth_ft: 22, delivery_method: "snap_weight", weight_oz: 2, lead_ft: 50, board: "inline", board_position: "outside" });
    expect(todaysSetupFor("Port diver", walleye, rows)).toMatchObject({ delivery_method: "snap_weight", lead_ft: null });
    // A salmon and trout line has none.
    expect(todaysSetupFor("Port rigger", rec, rows)).not.toHaveProperty("delivery_method");
  });

  it("is nothing for a spare rod, a name not on the boat, or with no spread", () => {
    expect(todaysSetupFor("Starboard rigger", rec, rows)).toBeNull();
    expect(todaysSetupFor("Starboard diver", rec, rows)).toBeNull();
    expect(todaysSetupFor("Mystery rod", rec, rows)).toBeNull();
    expect(todaysSetupFor("Port rigger", null, rows)).toBeNull();
    expect(todaysSetupFor("Port rigger", { ...rec!, spread: null }, rows)).toBeNull();
  });
});

describe("the order of the rods on the trip", () => {
  const names = (s: ReturnType<typeof trip>) => rodOrder(linesOn(s.trip!)).map(({ line }) => line.name);

  it("rods added mid-trip sit at the top for the rest of the trip, newest first; the trip's own rods keep their order", () => {
    let s = addLines(trip(), [{ name: "Port copper 300", start: spoon }], at("10:30"));
    s = setLine(s, 4, spoon, at("10:31"), ids);
    expect(names(s)).toEqual(["Port copper 300", "Port rigger", "Starboard rigger", "Port diver", "Starboard diver"]);
    s = addLines(s, [{ name: "Starboard copper 300", start: spoon }], at("11:00"));
    // Later taps on other rods don't move them.
    s = setLine(s, 1, spoon, at("11:20"), ids);
    expect(names(s)).toEqual(["Starboard copper 300", "Port copper 300", "Port rigger", "Starboard rigger", "Port diver", "Starboard diver"]);
  });

  it("a rod turned off and on again counts as added, and goes to the top", () => {
    const s = addLines(removeLines(trip(), ["Port diver"], at("10:30")), [{ name: "Port diver", start: spoon }], at("10:40"));
    expect(names(s)).toEqual(["Port diver", "Port rigger", "Starboard rigger", "Starboard diver"]);
  });

  it("a rod added mid-trip reads Just down for its first minute down; the trip's own rods never do", () => {
    let s = addLines(trip(), [{ name: "Port copper 300", start: spoon }], at("10:30"));
    expect(justDown(s.trip!.lines[4]!, Date.parse(at("10:30")))).toBe(false);
    s = setLine(s, 4, spoon, at("10:32"), ids);
    const copper = s.trip!.lines[4]!;
    expect(justDown(copper, Date.parse(at("10:32")) + 59_000)).toBe(true);
    expect(justDown(copper, Date.parse(at("10:33")))).toBe(false);
    expect(justDown(s.trip!.lines[0]!, Date.parse(at("10:10")) + 1_000)).toBe(false);
  });
});

describe("words", () => {
  it("the quiet line says what came up and what went off", () => {
    expect(cameUpLine(["Port diver"], [])).toBe("Port diver came up, no hit. Its passes are saved.");
    expect(cameUpLine(["Port diver", "Starboard lead core"], [])).toBe("Port diver and Starboard lead core came up, no hit. Their passes are saved.");
    expect(cameUpLine([], ["Port copper 300"])).toBe("Port copper 300 is off this trip.");
    expect(cameUpLine([], [])).toBeNull();
    expect(joinNames(["A", "B", "C"])).toBe("A, B and C");
  });

  it("each rod gets a drawing from its name", () => {
    expect(["Port rigger", "Port rigger", "Starboard diver", "Port board", "Lead core", "Port copper 300", "Flat line"].map(rodIconFor))
      .toEqual(["rigger", "rigger", "diver", "board", "weighted", "weighted", "flat"]);
  });
});
