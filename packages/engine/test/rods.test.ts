import { describe, expect, it } from "vitest";
import {
  addRod, BEHIND_BOARD, buildSpread, MORE_ROD_TYPES, rodLabel, rodLineNames, rodKey, ROD_TYPES, rodTypesFor, rodWithDefaults, setRodCount, totalRods, TYPICAL_BOAT, TYPICAL_WALLEYE_BOAT, typicalBoatFor, updateRod,
  type RodRow,
} from "../src/rods";
import type { Setup } from "../src/types";

const setup = (rank: number, min: number, max: number, extra: Partial<Setup> = {}): Setup => ({
  rank, lure_type: "spoon", lure_id: `l${rank}`, lure_name: `Spoon ${rank}`, body_style: null, finish_id: `f${rank}`, finish_name: "Green", attractor_id: null, attractor_name: null,
  attractor_finish_id: null, attractor_finish_name: null, leader_in: null, depth_ft: { min, max }, speed_mph: { min: 2.2, max: 2.6 }, position: null, rule_codes: [], breaks_rule: null, ...extra,
});
const sinks = new Map<string, number | { min: number; max: number }>([["leadcore_ft_per_color", 5], ["copper_ft_per_100ft", 20], ["flat_line_depth_ft", 5], ["downrigger_max_ft", 150], ["diver_max_ft", 80], ["torpedo_max_ft", 50]]);

describe("the rod list (docs/SETUP-FLOW-SPEC.md, step 2)", () => {
  it("offers the four main types first and the rest under More, and never a thumper or weighted steel", () => {
    expect(ROD_TYPES).toEqual(["downrigger", "diver", "lead_core", "copper"]);
    expect(MORE_ROD_TYPES).toEqual(["slide_diver", "swr", "torpedo", "flat_line"]);
    const all = [...ROD_TYPES, ...MORE_ROD_TYPES].map((t) => rodLabel(rodWithDefaults(t)).toLowerCase()).join(" ");
    expect(all).not.toMatch(/thumper|steel/);
  });
  it("fills every detail with its default", () => {
    expect(rodWithDefaults("downrigger")).toMatchObject({ count: 1, runs_sliders: false, has_probe: false });
    expect(rodWithDefaults("diver")).toMatchObject({ line_type: "wire", diver_size: "standard", diver_position: "low" });
    expect(rodWithDefaults("slide_diver")).toMatchObject({ line_type: "braid", diver_size: "standard", diver_position: "high", lead_ft: 20 });
    expect(rodWithDefaults("lead_core")).toMatchObject({ leadcore_colors: 10, on_board: true });
    expect(rodWithDefaults("copper")).toMatchObject({ copper_ft: 300, on_board: true });
    expect(rodWithDefaults("swr")).toMatchObject({ leadcore_colors: 3 });
    expect(rodWithDefaults("flat_line")).toMatchObject({ on_board: false });
  });
  it("a typical boat is 2 downriggers, 2 low wire divers, 2 high braid divers, a 10-color lead core and a 300 ft copper", () => {
    expect(TYPICAL_BOAT.map((r) => `${r.count} ${rodLabel(r)}`)).toEqual(["2 Downrigger", "2 Low wire diver", "2 High braid diver", "1 Lead core, 10 color", "1 Copper, 300 ft"]);
    expect(totalRods(TYPICAL_BOAT)).toBe(8);
  });
  it("gives lead core one row per length, each with its own counter, and divers one row per line, size and position", () => {
    let rows: RodRow[] = [];
    rows = addRod(rows, { ...rodWithDefaults("lead_core"), leadcore_colors: 3 });
    rows = addRod(rows, rodWithDefaults("lead_core"));
    rows = addRod(rows, rodWithDefaults("lead_core")); // a second 10-color: the same row counts 2
    expect(rows.map((r) => [rodLabel(r), r.count])).toEqual([["Lead core, 3 color", 1], ["Lead core, 10 color", 2]]);
    rows = setRodCount(rows, rodKey(rows[0]!), 3);
    expect(rows.map((r) => r.count)).toEqual([3, 2]);
    rows = addRod(rows, rodWithDefaults("diver"));
    rows = addRod(rows, { ...rodWithDefaults("diver"), line_type: "braid", diver_position: "high" });
    expect(rows.filter((r) => r.rod_type === "diver").map(rodLabel)).toEqual(["Low wire diver", "High braid diver"]);
    // Changing a row's details into another row's merges them.
    rows = updateRod(rows, "lead_core:3", { leadcore_colors: 10 });
    expect(rows.filter((r) => r.rod_type === "lead_core").map((r) => [rodLabel(r), r.count])).toEqual([["Lead core, 10 color", 5]]);
    // A count of zero takes the row away.
    rows = setRodCount(rows, "lead_core:10", 0);
    expect(rows.some((r) => r.rod_type === "lead_core")).toBe(false);
  });
  it("names each rod as a trip line", () => {
    expect(rodLineNames([{ ...rodWithDefaults("downrigger"), count: 2 }, rodWithDefaults("copper"), { ...rodWithDefaults("lead_core"), leadcore_colors: 3, count: 3 }]))
      .toEqual(["Port rigger", "Starboard rigger", "Copper 300", "Port lead core 3", "Starboard lead core 3", "Lead core 3 #3"]);
  });
});

describe("the spread from the rods the angler has", () => {
  it("2 downriggers and 2 coppers give 4 rods, and no diver or lead core", () => {
    const rods: RodRow[] = [{ ...rodWithDefaults("downrigger"), count: 2 }, { ...rodWithDefaults("copper"), count: 2 }];
    const spread = buildSpread([setup(1, 50, 70), setup(2, 50, 70), setup(3, 50, 70), setup(4, 50, 70)], rods, sinks);
    expect(spread).toHaveLength(4);
    expect(new Set(spread.map((s) => s.rod_type))).toEqual(new Set(["downrigger", "copper"]));
    expect(new Set(spread.map((s) => s.setup_rank))).toEqual(new Set([1, 2, 3, 4]));
    // 300 ft of copper runs at about 60 ft; the riggers are set to the setups' depth.
    expect(spread.filter((s) => s.rod_type === "copper").map((s) => s.depth_ft)).toEqual([60, 60]);
    expect(spread.filter((s) => s.rod_type === "downrigger").every((s) => s.depth_ft === 60 && !s.fixed)).toBe(true);
  });
  it("a 3-color and a 10-color lead core run at different depths", () => {
    const rods: RodRow[] = [{ ...rodWithDefaults("lead_core"), leadcore_colors: 3 }, rodWithDefaults("lead_core")];
    const spread = buildSpread([setup(1, 20, 50), setup(2, 20, 50)], rods, sinks);
    expect(spread.map((s) => [s.rod, s.depth_ft])).toEqual([["Lead core, 3 color", 15], ["Lead core, 10 color", 50]]);
    expect(spread.every((s) => s.fixed)).toBe(true);
  });
  it("puts fixed rods on the setup nearest their depth and sets adjustable rods to the rest, within their reach", () => {
    const rods: RodRow[] = [rodWithDefaults("flat_line"), rodWithDefaults("diver"), rodWithDefaults("downrigger")];
    const spread = buildSpread([setup(1, 90, 110), setup(2, 10, 20), setup(3, 40, 60)], rods, sinks);
    const by = Object.fromEntries(spread.map((s) => [s.rod_type, s]));
    expect(by.flat_line).toMatchObject({ setup_rank: 2, depth_ft: 5, fixed: true });
    // The deepest setup goes to the rod that reaches deepest.
    expect(by.downrigger).toMatchObject({ setup_rank: 1, depth_ft: 100 });
    expect(by.diver).toMatchObject({ setup_rank: 3, depth_ft: 50 });
  });
  it("says when a fixed rod runs outside its setup's depth", () => {
    const spread = buildSpread([setup(1, 60, 80)], [{ ...rodWithDefaults("lead_core"), leadcore_colors: 2 }], sinks);
    expect(spread[0]).toMatchObject({ depth_ft: 10, note: "Runs above the setup's depth." });
  });
  it("keeps one line a setup when there are more rods than setups, and leaves the spare rods off", () => {
    expect(buildSpread([setup(1, 50, 60)], [{ ...rodWithDefaults("downrigger"), count: 3 }], sinks)).toHaveLength(1);
  });
});

describe("walleye rods (docs/LAKES-WALLEYE-SPEC.md, section 6)", () => {
  it("a walleye setup offers inline board, diver and downrigger first, and mast line, bottom bouncer and flat line under More; salmon keeps its list", () => {
    expect(rodTypesFor("walleye")).toEqual({ first: ["inline_board", "diver", "downrigger"], more: ["mast_board", "bottom_bouncer", "flat_line"] });
    expect(rodTypesFor("salmon_trout")).toEqual({ first: ROD_TYPES, more: MORE_ROD_TYPES });
    expect([...ROD_TYPES, ...MORE_ROD_TYPES]).not.toContain("inline_board");
  });
  it("a board rod says what is behind the board and which side, and starts as a flat line on either side", () => {
    expect(rodWithDefaults("inline_board")).toEqual({ rod_type: "inline_board", count: 1, behind_board: "flat", side: "either" });
    expect(rodWithDefaults("mast_board")).toEqual({ rod_type: "mast_board", count: 1, behind_board: "flat", side: "either" });
    expect(rodWithDefaults("bottom_bouncer")).toEqual({ rod_type: "bottom_bouncer", count: 1, weight_oz: null });
    expect(BEHIND_BOARD.map((b) => b.value)).toEqual(["flat", "snap_weight", "diving_weight", "jet_diver", "leadcore_segment"]);
  });
  it("names each by what it runs", () => {
    expect(rodLabel(rodWithDefaults("inline_board"))).toBe("Inline board, flat line");
    expect(rodLabel({ ...rodWithDefaults("inline_board"), behind_board: "snap_weight", weight_oz: 2 })).toBe("Inline board, 2 oz snap weight");
    expect(rodLabel({ ...rodWithDefaults("inline_board"), behind_board: "snap_weight" })).toBe("Inline board, snap weight");
    expect(rodLabel({ ...rodWithDefaults("inline_board"), behind_board: "leadcore_segment", leadcore_colors: 3 })).toBe("Inline board, 3 color lead core");
    expect(rodLabel({ ...rodWithDefaults("inline_board"), behind_board: "jet_diver", side: "port" })).toBe("Inline board, Jet Diver, port side");
    expect(rodLabel({ ...rodWithDefaults("mast_board"), behind_board: "diving_weight" })).toBe("Mast or big board line, diving weight");
    expect(rodLabel(rodWithDefaults("bottom_bouncer"))).toBe("Bottom bouncer");
    expect(rodLabel({ ...rodWithDefaults("bottom_bouncer"), weight_oz: 3 })).toBe("Bottom bouncer, 3 oz");
  });
  it("board rods are one row for each thing behind the board, size and side", () => {
    let rows: RodRow[] = [];
    rows = addRod(rows, rodWithDefaults("inline_board"));
    rows = addRod(rows, rodWithDefaults("inline_board"));
    rows = addRod(rows, { ...rodWithDefaults("inline_board"), behind_board: "snap_weight", weight_oz: 2 });
    rows = addRod(rows, { ...rodWithDefaults("inline_board"), behind_board: "snap_weight", weight_oz: 3 });
    rows = addRod(rows, { ...rodWithDefaults("inline_board"), side: "port" });
    expect(rows.map((r) => [rodLabel(r), r.count])).toEqual([
      ["Inline board, flat line", 2], ["Inline board, 2 oz snap weight", 1], ["Inline board, 3 oz snap weight", 1], ["Inline board, flat line, port side", 1],
    ]);
  });
  it("a typical walleye boat is four inline board rods, two with snap weights and two flat, and two diver rods", () => {
    expect(TYPICAL_WALLEYE_BOAT.map((r) => `${r.count} ${rodLabel(r)}`)).toEqual(["2 Inline board, snap weight", "2 Inline board, flat line", "2 Low wire diver"]);
    expect(totalRods(TYPICAL_WALLEYE_BOAT)).toBe(6);
    expect(typicalBoatFor("walleye")).toBe(TYPICAL_WALLEYE_BOAT);
    expect(typicalBoatFor("salmon_trout")).toBe(TYPICAL_BOAT);
  });
  it("names a trip's lines", () => {
    expect(rodLineNames([{ ...rodWithDefaults("inline_board"), count: 2 }, rodWithDefaults("bottom_bouncer"), rodWithDefaults("mast_board")])).toEqual(["Port board", "Starboard board", "Bouncer", "Mast line"]);
  });
  it("a board rod takes a setup the other rods left; a bottom bouncer takes none, because the rules do not place the bottom yet", () => {
    const lines = buildSpread([setup(1, 40, 60), setup(2, 20, 30)], [{ ...rodWithDefaults("inline_board"), count: 2 }, rodWithDefaults("bottom_bouncer"), rodWithDefaults("downrigger")], sinks);
    expect(lines.map((l) => [l.rod_type, l.setup_rank, l.depth_ft])).toEqual([["downrigger", 1, 50], ["inline_board", 2, 30]]);
  });
});
