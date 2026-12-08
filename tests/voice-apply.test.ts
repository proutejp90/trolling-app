/**
 * Applying what was said to the trip (docs/VOICE-AND-RECAP.md, part 1): the same pure steps as tapping, the same
 * queue, an undo for everything said in one breath, and a correction that moves it to the right line.
 */
import { describe, expect, it } from "vitest";
import { applyVoice, correctVoice, doubts, matchLure, undoVoice } from "../src/lib/voice/apply";
import { emptyLog, fishOn, removeLines, setLine, startTrip, type LogState, type PassOp, type ProbeOp, type NoteOp, type Setup } from "../src/lib/trip";
import type { Catalog } from "../src/lib/log-store";

const catalog: Catalog = {
  ports: ["Ludington"],
  lures: [
    { id: "spoon-1", lure_type: "spoon", name: "Michigan Stinger Stingray", finishes: [{ id: "f-gd", name: "Green Dolphin" }, { id: "f-nbk", name: "NBK" }] },
    { id: "spoon-2", lure_type: "spoon", name: "Dreamweaver Magnum", finishes: [{ id: "f-wb", name: "Wonderbread" }] },
    { id: "plug-1", lure_type: "plug", name: "J-Plug #4", finishes: [{ id: "f-cop", name: "Copper Glow" }] },
  ],
};
const spoon: Setup = { lure_type: "spoon", lure_id: "spoon-2", finish_id: "f-wb", attractor_id: null, attractor_finish_id: null, leader_in: null, lure_depth_ft: 60, speed_mph: 2.5 };
let n = 0;
const newId = () => `id-${++n}`;
const T0 = "2026-08-10T13:00:00Z", T1 = "2026-08-10T13:42:00Z";
const ctx = (at = T1) => ({ at, where: { lat: 43.95, lon: -86.55 }, newId, catalog, timeZone: "America/Detroit" });
const entry = (text: string) => ({ id: newId(), text, spoken_at: T1, parser: "device" as const });

/** A trip at Ludington with the port and starboard riggers down. */
function trip(): LogState {
  let s = startTrip(emptyLog(), { port: "Ludington", lines: ["Port rigger", "Starboard rigger", "Port diver"], clarity: "clear", speed_source: "gps" }, T0, newId);
  s = setLine(s, 0, spoon, T0, newId);
  s = setLine(s, 1, { ...spoon, lure_depth_ft: 80 }, T0, newId);
  return s;
}
const passes = (s: LogState) => s.outbox.filter((o): o is PassOp => o.type === "pass");

describe("applying what was said", () => {
  it("fish on marks that line's pass as hit, stamped with the time and place it was said, and says so in one line", () => {
    const s = trip();
    const r = applyVoice(s, entry("Fish on, port rigger"), { actions: [{ intent: "fish_on", line: "Port rigger" }], unsure: [], rest: null }, ctx());
    const hit = passes(r.state).at(-1)!;
    expect({ line: hit.line_name, outcome: hit.outcome, hit_at: hit.hit_at, lat: hit.lat, by: hit.entered_by }).toEqual({ line: "Port rigger", outcome: "hit", hit_at: T1, lat: 43.95, by: "voice" });
    expect(r.said).toBe("Port rigger: fish on, 9:42 AM");
    expect(r.status).toBe("saved");
    // The text is kept with the entry it made: a voice entry goes on the same queue.
    const voice = r.state.outbox.find((o) => o.type === "voice")!;
    expect(voice).toMatchObject({ text: "Fish on, port rigger", parser: "device", status: "saved", entry_ids: [hit.id] });
  });

  it("several things in one breath: fish on, then landed with species and weight", () => {
    const r = applyVoice(trip(), entry("Fish on port rigger, landed, king, twelve pounds"), { actions: [{ intent: "fish_on", line: "Port rigger" }, { intent: "outcome", landed: true, species: "chinook", weight_lb: 12 }], unsure: [], rest: null }, ctx());
    const landed = passes(r.state).at(-1)!;
    expect({ outcome: landed.outcome, species: landed.species, weight: landed.weight_lb }).toEqual({ outcome: "landed", species: "chinook", weight: 12 });
    expect(r.state.trip!.tally).toEqual({ passes: 1, hits: 1, landed: 1 });
    expect(r.said).toBe("Port rigger: fish on, 9:42 AM. Landed, chinook, 12 lb");
  });

  it("raise the port rigger to 45 ends the running pass and starts one at 45 ft with the same lure", () => {
    const r = applyVoice(trip(), entry("Raise the port rigger to 45"), { actions: [{ intent: "change_line", line: "Port rigger", depth_ft: 45 }], unsure: [], rest: null }, ctx());
    expect(passes(r.state).at(-1)).toMatchObject({ line_name: "Port rigger", outcome: "no_hit", lure_depth_ft: 60, ended_at: T1 });
    expect(r.state.trip!.lines[0]!.current).toMatchObject({ lure_id: "spoon-2", finish_id: "f-wb", lure_depth_ft: 45, started_at: T1, entered_by: "voice" });
  });

  it("pulling a line ends it as no hit", () => {
    const r = applyVoice(trip(), entry("Pulled the starboard rigger"), { actions: [{ intent: "pull_line", line: "Starboard rigger" }], unsure: [], rest: null }, ctx());
    expect(passes(r.state).at(-1)).toMatchObject({ line_name: "Starboard rigger", outcome: "no_hit" });
    expect(r.state.trip!.lines[1]!.current).toBeNull();
  });

  it("a lure matched in the catalog sets the line; one it cannot match is saved in the angler's words and marked to fix", () => {
    const set = applyVoice(trip(), entry("Port diver, green dolphin spoon, 150 back, 70 feet"), { actions: [{ intent: "set_line", line: "Port diver", lure_text: "green dolphin spoon", depth_ft: 70, setting: { back_ft: 150, diver_setting: null, copper_ft: null, leadcore_colors: null } }], unsure: [], rest: null }, ctx());
    expect(set.state.trip!.lines[2]!.current).toMatchObject({ lure_type: "spoon", lure_id: "spoon-1", finish_id: "f-gd", lure_depth_ft: 70, rig_setting: { back_ft: 150 } });
    expect(set.status).toBe("saved");
    const odd = applyVoice(trip(), entry("Port diver, purple haze spoon at 70"), { actions: [{ intent: "set_line", line: "Port diver", lure_text: "purple haze spoon", depth_ft: 70 }], unsure: [], rest: null }, ctx());
    expect(odd.state.trip!.lines[2]!.current).toMatchObject({ lure_type: "spoon", lure_id: null, lure_name_text: "purple haze spoon" });
    expect(odd.status).toBe("needs_fix");
  });

  it("speed at the ball alone is a probe reading; a temperature is a one-point profile", () => {
    const speed = applyVoice(trip(), entry("Speed at the ball is 2.4"), { actions: [{ intent: "probe_speed", speed_mph: 2.4 }], unsure: [], rest: null }, ctx());
    expect(speed.state.outbox.find((o): o is ProbeOp => o.type === "probe")).toMatchObject({ speed_at_ball_mph: 2.4, break_depth_ft: null, profile: null, entered_by: "voice" });
    const temp = applyVoice(trip(), entry("Fifty degrees at 60 feet"), { actions: [{ intent: "probe_temp", temp_f: 50, depth_ft: 60 }], unsure: [], rest: null }, ctx());
    expect(temp.state.outbox.find((o): o is ProbeOp => o.type === "probe")).toMatchObject({ profile: [{ depth_ft: 60, temp_f: 50 }] });
  });

  it("a note is a trip note; speech it could not parse at all is kept as a note too, so nothing said is lost", () => {
    const note = applyVoice(trip(), entry("Note: bait balls at 80"), { actions: [{ intent: "note", note: "bait balls at 80" }], unsure: [], rest: null }, ctx());
    expect(note.state.outbox.find((o): o is NoteOp => o.type === "note")).toMatchObject({ subject_type: "trip", body: "bait balls at 80" });
    const lost = applyVoice(trip(), entry("the birds are working off the point"), { actions: [], unsure: [], rest: "the birds are working off the point" }, ctx());
    expect(lost.status).toBe("kept_as_note");
    expect(lost.state.outbox.find((o): o is NoteOp => o.type === "note")!.body).toBe("the birds are working off the point");
  });

  it("a line that is not down is said plainly, and nothing is invented", () => {
    const r = applyVoice(trip(), entry("Fish on port diver"), { actions: [{ intent: "fish_on", line: "Port diver" }], unsure: [], rest: null }, ctx());
    expect(r.problems).toEqual(["Port diver isn't down."]);
    expect(passes(r.state)).toHaveLength(passes(trip()).length);
  });

  it("undo within 30 seconds removes every action from the last thing said; after that it cannot", () => {
    const before = trip();
    const r = applyVoice(before, entry("Fish on port rigger, landed, coho"), { actions: [{ intent: "fish_on", line: "Port rigger" }, { intent: "outcome", landed: true, species: "coho" }], unsure: [], rest: null }, ctx());
    const hitId = passes(r.state).at(-1)!.id;
    expect(undoVoice(r.state, "2026-08-10T13:43:00Z")).toBe(r.state); // 60 s later: too late
    const undone = undoVoice(r.state, "2026-08-10T13:42:20Z");
    expect(undone.outbox.at(-2)).toEqual({ type: "pass_delete", id: hitId });
    expect(undone.outbox.at(-1)).toMatchObject({ type: "voice", status: "undone", entry_ids: [] });
    expect(undone.trip!.lines[0]!.current!.id).toBe(before.trip!.lines[0]!.current!.id);
    expect(undone.trip!.tally).toEqual(before.trip!.tally);
  });

  it("a correction moves the last thing said to the line named", () => {
    const r = applyVoice(trip(), entry("Fish on port rigger"), { actions: [{ intent: "fish_on", line: "Port rigger" }], unsure: [], rest: null }, ctx());
    const fixed = correctVoice(r.state, "Starboard rigger", { ...ctx(), at: "2026-08-10T13:42:30Z" }, newId);
    expect(fixed.problems).toEqual([]);
    expect(fixed.state.trip!.lines[0]!.current).not.toBeNull(); // port rigger is back down
    expect(passes(fixed.state).at(-1)).toMatchObject({ line_name: "Starboard rigger", outcome: "hit", hit_at: T1 });
    expect(fixed.said).toBe("Moved to Starboard rigger: fish on, 9:42 AM");
  });

  it("asks once about a number outside the ranges, or a lure deeper than the water", () => {
    let s = trip();
    s = { ...s, trip: { ...s.trip!, water_depth_ft: 50 } };
    expect(doubts(s, { actions: [{ intent: "change_line", line: "Port rigger", depth_ft: 70 }], unsure: [], rest: null })).toEqual([{ message: "70 ft is deeper than the 50 ft of water. Save it anyway?", fatal: false }]);
    expect(doubts(s, { actions: [{ intent: "probe_speed", speed_mph: 24 }], unsure: [], rest: null })[0]).toMatchObject({ fatal: true });
    expect(doubts(trip(), { actions: [{ intent: "change_line", line: "Port rigger", depth_ft: 45 }], unsure: [], rest: null })).toEqual([]);
  });

  it("a tap after something was said ends the undo: it never takes back what the angler did by hand", () => {
    const r = applyVoice(trip(), entry("Fish on port rigger"), { actions: [{ intent: "fish_on", line: "Port rigger" }], unsure: [], rest: null }, ctx());
    const tapped = fishOn(r.state, 1, "2026-08-10T13:42:10Z");
    expect(undoVoice(tapped, "2026-08-10T13:42:15Z")).toBe(tapped);
  });
});

describe("matching a lure", () => {
  it("tries the lures in the water first, then the catalog, and never guesses between two", () => {
    expect(matchLure("wonderbread spoon", { inWater: [spoon], catalog })).toEqual({ lure_type: "spoon", lure_id: "spoon-2", finish_id: "f-wb" });
    expect(matchLure("copper glow j plug", { inWater: [], catalog })).toEqual({ lure_type: "plug", lure_id: "plug-1", finish_id: "f-cop" });
    expect(matchLure("green spoon", { inWater: [], catalog })).toEqual({ lure_type: "spoon", lure_id: null, finish_id: null, text: "green spoon" });
    expect(matchLure("something shiny", { inWater: [], catalog })).toEqual({ lure_type: null, lure_id: null, finish_id: null, text: "something shiny" });
  });
});

describe("said with no signal", () => {
  it("a sentence the phone cannot place is held with the time it was said, then applied at that time when the signal is back", async () => {
    const { holdForLater, applyHeld } = await import("../src/lib/voice/apply");
    const held = holdForLater(trip(), { id: "v-1", text: "Starboard rigger, wonderbread spoon at 50", spoken_at: T1, where: { lat: 43.9, lon: -86.5 } });
    expect(held.outbox.at(-1)).toMatchObject({ type: "voice", id: "v-1", status: "pending_parse", spoken_at: T1, text: "Starboard rigger, wonderbread spoon at 50" });
    expect(held.voicePending).toHaveLength(1);
    // Later, with signal, the model's reading arrives; the line is set at the time it was said.
    const r = applyHeld(held, "v-1", { actions: [{ intent: "change_line", line: "Starboard rigger", depth_ft: 50 }], unsure: [], rest: null }, { newId, catalog });
    expect(r.state.voicePending).toEqual([]);
    expect(r.state.trip!.lines[1]!.current).toMatchObject({ lure_depth_ft: 50, started_at: T1, lat: 43.9 });
    expect(r.state.outbox.at(-1)).toMatchObject({ type: "voice", id: "v-1", status: "saved", parser: "model" });
  });

  it("if the trip ended meanwhile, or the words still can't be placed, they are kept as a note on that trip", async () => {
    const { holdForLater, applyHeld } = await import("../src/lib/voice/apply");
    const held = holdForLater(trip(), { id: "v-2", text: "something about the birds", spoken_at: T1, where: null });
    const r = applyHeld(held, "v-2", { actions: [], unsure: [], rest: "something about the birds" }, { newId, catalog });
    expect(r.state.outbox.at(-2)).toMatchObject({ type: "note", subject_type: "trip", subject_id: held.trip!.id, body: "something about the birds", written_at: T1 });
    expect(r.state.outbox.at(-1)).toMatchObject({ type: "voice", id: "v-2", status: "kept_as_note" });
  });
});

describe("a rod turned off with Edit rods (docs/TRIP-EDIT-RODS.md)", () => {
  it("is not a line voice acts on", () => {
    const s = removeLines(trip(), ["Port diver"], T1);
    const r = applyVoice(s, entry("Port diver 60 feet spoon"), { actions: [{ intent: "pull_line", line: "Port diver" }], unsure: [], rest: null }, ctx());
    expect(r.problems).toEqual(["Say which line."]);
    expect(r.state.trip!.lines[2]!.off).toBe(true);
  });
});

describe("what was said on a walleye trip (docs/LAKES-WALLEYE-SPEC.md, 12)", () => {
  const wcat: Catalog = {
    ports: ["Ludington", "Monroe"], lures: catalog.lures,
    walleye: { ports: ["Monroe"], lures: [
      { id: "crank-1", lure_type: "crankbait", name: "Lakeside Deep Runner", finishes: [{ id: "wf-p", name: "Purple" }] },
      { id: "harness-1", lure_type: "crawler_harness", name: "Colorado blade harness", finishes: [{ id: "wf-c", name: "Chartreuse" }] },
      { id: "wspoon-1", lure_type: "spoon", name: "Small flutter spoon", finishes: [] },
    ] },
  } as Catalog;
  const wctx = () => ({ ...ctx(), catalog: wcat });
  const crank: Setup = { lure_type: "crankbait", lure_id: "crank-1", finish_id: "wf-p", attractor_id: null, attractor_finish_id: null, leader_in: null, lure_depth_ft: 18, speed_mph: 2, delivery_method: "flat_line", lead_ft: 70, board: "inline", board_position: "outside" };
  function wtrip(): LogState {
    let s = startTrip(emptyLog(), { port: "Monroe", lines: ["Port board", "Starboard board", "Port diver"], clarity: "stained", speed_source: "gps" }, T0, newId);
    s = setLine(s, 0, crank, T0, newId);
    return s;
  }
  const parsed = (a: object) => ({ actions: [a as never], unsure: [], rest: null });
  const none = { back_ft: null, diver_setting: null, copper_ft: null, leadcore_colors: null };

  it("\"40 back\" changes the lead on that line and keeps its lure, depth, method and board", () => {
    const r = applyVoice(wtrip(), entry("Port board 40 back"), parsed({ intent: "change_line", line: "Port board", setting: { ...none, back_ft: 40 } }), wctx());
    const p = r.state.trip!.lines[0]!.current!;
    expect({ lure: p.lure_id, depth: p.lure_depth_ft, method: p.delivery_method, lead: p.lead_ft, board: p.board, place: p.board_position, rig: p.rig_setting ?? null, by: p.entered_by })
      .toEqual({ lure: "crank-1", depth: 18, method: "flat_line", lead: 40, board: "inline", place: "outside", rig: null, by: "voice" });
    expect(r.said).toBe("Port board: Flat line, 40 ft out, inline board, outside");
    expect(r.problems).toEqual([]);
  });

  it("\"two ounce snap weight\" sets the method and its weight; \"three colors\" is lead core, and the weight goes", () => {
    let r = applyVoice(wtrip(), entry("port board two ounce snap weight fifty back"), parsed({ intent: "change_line", line: "Port board", setting: { ...none, back_ft: 50, weight_oz: 2, method: "snap_weight" } }), wctx());
    let p = r.state.trip!.lines[0]!.current!;
    expect({ method: p.delivery_method, oz: p.weight_oz, lead: p.lead_ft, colors: p.leadcore_colors ?? null }).toEqual({ method: "snap_weight", oz: 2, lead: 50, colors: null });
    expect(r.said).toBe("Port board: 2 oz snap weight, 50 ft out, inline board, outside");
    r = applyVoice(r.state, entry("port board three colors"), parsed({ intent: "change_line", line: "Port board", setting: { ...none, leadcore_colors: 3 } }), wctx());
    p = r.state.trip!.lines[0]!.current!;
    expect({ method: p.delivery_method, oz: p.weight_oz ?? null, colors: p.leadcore_colors, lead: p.lead_ft }).toEqual({ method: "lead_core", oz: null, colors: 3, lead: 50 });
  });

  it("a weight said with no method is kept only on a line whose method takes one", () => {
    const r = applyVoice(wtrip(), entry("port board three ounce"), parsed({ intent: "change_line", line: "Port board", setting: { ...none, weight_oz: 3 } }), wctx());
    const p = r.state.trip!.lines[0]!.current!;
    expect({ method: p.delivery_method, oz: p.weight_oz ?? null }).toEqual({ method: "flat_line", oz: null });
  });

  it("a harness is a crawler harness from the walleye lures, set with how it was let out and no salmon rig setting", () => {
    const r = applyVoice(wtrip(), entry("starboard board chartreuse harness two ounce snap weight 40 back at 20 feet"),
      parsed({ intent: "set_line", line: "Starboard board", lure_text: "chartreuse harness", depth_ft: 20, setting: { ...none, back_ft: 40, weight_oz: 2, method: "snap_weight" } }), wctx());
    const p = r.state.trip!.lines[1]!.current!;
    expect({ type: p.lure_type, lure: p.lure_id, finish: p.finish_id, depth: p.lure_depth_ft, method: p.delivery_method, oz: p.weight_oz, lead: p.lead_ft, rig: p.rig_setting ?? null })
      .toEqual({ type: "crawler_harness", lure: "harness-1", finish: "wf-c", depth: 20, method: "snap_weight", oz: 2, lead: 40, rig: null });
    expect(r.said).toBe("Starboard board: Chartreuse Colorado blade harness, 2 oz snap weight, 40 ft out, 20 ft");
    expect(r.status).toBe("saved");
  });

  it("a crankbait by its name is found among the walleye lures, never the salmon ones", () => {
    expect(matchLure("purple deep runner crankbait", { inWater: [], catalog: { ...wcat, lures: wcat.walleye!.lures }, target: "walleye" })).toEqual({ lure_type: "crankbait", lure_id: "crank-1", finish_id: "wf-p" });
    expect(matchLure("wonderbread spoon", { inWater: [], catalog: { ...wcat, lures: wcat.walleye!.lures }, target: "walleye" })).toMatchObject({ lure_type: "spoon", lure_id: null });
  });

  it("a line with no depth yet needs one said: nothing is guessed, and the words are kept as a note", () => {
    const r = applyVoice(wtrip(), entry("port diver purple crankbait 40 back"), parsed({ intent: "set_line", line: "Port diver", lure_text: "purple crankbait", setting: { ...none, back_ft: 40 } }), wctx());
    expect(r.problems).toEqual(["Say how deep the Port diver runs."]);
    expect(r.status).toBe("kept_as_note");
    expect(r.state.trip!.lines[2]!.current).toBeNull();
  });

  it("landed, walleye is said back as walleye", () => {
    const hit = fishOn(wtrip(), 0, T1, null);
    const r = applyVoice(hit, entry("landed walleye five pounds"), parsed({ intent: "outcome", landed: true, species: "walleye", weight_lb: 5 }), wctx());
    expect(r.said).toBe("Landed, walleye, 5 lb");
    expect(passes(r.state).at(-1)).toMatchObject({ outcome: "landed", species: "walleye", weight_lb: 5 });
  });

  it("a weight, a lead or a color count past what a pass holds is asked for again", () => {
    const s = wtrip();
    const d = (setting: object) => doubts(s, parsed({ intent: "change_line", line: "Port board", setting: { ...none, ...setting } }), "walleye");
    expect(d({ weight_oz: 80 })).toEqual([{ message: "80 oz is past what the log takes. Say it again.", fatal: true }]);
    expect(d({ back_ft: 1200 })).toEqual([{ message: "1200 ft back is past what the log takes. Say it again.", fatal: true }]);
    expect(d({ leadcore_colors: 12 })).toEqual([{ message: "12 colors is past what the log takes. Say it again.", fatal: true }]);
    expect(d({ back_ft: 40, weight_oz: 2 })).toEqual([]);
  });

  it("a salmon and trout trip is untouched: the rig setting is kept as said and no delivery is written", () => {
    const r = applyVoice(trip(), entry("raise the port rigger to 45"), parsed({ intent: "change_line", line: "Port rigger", depth_ft: 45, setting: { ...none, back_ft: 150 } }), wctx());
    const p = r.state.trip!.lines[0]!.current!;
    expect({ depth: p.lure_depth_ft, rig: p.rig_setting, method: p.delivery_method ?? null }).toEqual({ depth: 45, rig: { ...none, back_ft: 150 }, method: null });
    expect(r.said).toBe("Port rigger: 45 ft");
  });
});
