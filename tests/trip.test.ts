/** The trip on the phone: what each tap does to the lines and which entries it queues for the server. */
import { describe, expect, it } from "vitest";
import { ackOps, addLines, editTrip, emptyLog, endTrip, finishTrip, fishOn, pull, removeLines, resolveHit, setLine, startTrip, summary, tickBottom, undoHit, UNDO_SECONDS, type LogState, type Setup } from "../src/lib/trip";
import { syncInput, validOp } from "../src/server/log/sync";
import { catalogFor, defaultSetup, deliveryAsks, deliveryLine, lureTypesFor, luresFor, setupLine, speciesFor, tripTarget, withDelivery } from "../src/lib/trip-view";
import type { Catalog } from "../src/lib/log-store";

let n = 0;
const ids = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const at = (hm: string) => `2026-08-20T${hm}:00.000Z`;
const spoon: Setup = { lure_type: "spoon", lure_id: null, finish_id: null, attractor_id: null, attractor_finish_id: null, leader_in: null, lure_depth_ft: 60, speed_mph: 2.4 };
const begin = () => startTrip(emptyLog(), { port: "Ludington", lines: ["Port rigger", "Starboard diver"], clarity: "clear", speed_source: "gps" }, at("10:00"), ids);
const types = (s: LogState) => s.outbox.map((o) => o.type);
const passes = (s: LogState) => s.outbox.filter((o) => o.type === "pass");

describe("trip on the phone", () => {
  it("starting a trip queues the trip and leaves every line up", () => {
    const s = begin();
    expect(s.trip).toMatchObject({ port: "Ludington", started_at: at("10:00"), ended_at: null, clarity: "clear" });
    expect(s.trip!.lines.map((l) => [l.name, l.current])).toEqual([["Port rigger", null], ["Starboard diver", null]]);
    expect(s.outbox).toEqual([{ type: "trip", id: s.trip!.id, port: "Ludington", started_at: at("10:00"), ended_at: null, lines: ["Port rigger", "Starboard diver"], clarity: "clear", speed_source: "gps" }]);
  });

  it("a line that has gone down on the trip is marked as having run; a rod that hasn't is not", () => {
    const s = setLine(begin(), 0, spoon, at("10:05"), ids);
    expect(s.trip!.lines.map((l) => l.ran ?? false)).toEqual([true, false]);
  });

  it("a line that goes down queues nothing until it comes up; pulling it records a miss with its duration", () => {
    let s = setLine(begin(), 0, spoon, at("10:05"), ids, { lat: 43.95, lon: -86.55 });
    expect(types(s)).toEqual(["trip"]);
    expect(s.trip!.lines[0]!.current).toMatchObject({ lure_depth_ft: 60, started_at: at("10:05") });
    s = pull(s, 0, at("10:50"));
    expect(s.trip!.lines[0]!.current).toBeNull();
    expect(passes(s)).toHaveLength(1);
    expect(passes(s)[0]).toMatchObject({ trip_id: s.trip!.id, line_name: "Port rigger", started_at: at("10:05"), ended_at: at("10:50"), outcome: "no_hit", lure_type: "spoon", lure_depth_ft: 60, speed_mph: 2.4, speed_source: "gps", clarity: "clear", lat: 43.95, lon: -86.55 });
  });

  it("changing depth ends the pass as a miss and starts a new one, and the line remembers its last setup", () => {
    let s = setLine(begin(), 0, spoon, at("10:05"), ids);
    const first = s.trip!.lines[0]!.current!.id;
    s = setLine(s, 0, { ...spoon, lure_depth_ft: 70 }, at("10:30"), ids);
    expect(passes(s)).toHaveLength(1);
    expect(passes(s)[0]).toMatchObject({ id: first, ended_at: at("10:30"), outcome: "no_hit", lure_depth_ft: 60 });
    expect(s.trip!.lines[0]!.current).toMatchObject({ lure_depth_ft: 70, started_at: at("10:30") });
    expect(s.trip!.lines[0]!.current!.id).not.toBe(first);
    expect(s.trip!.lines[0]!.last).toMatchObject({ lure_depth_ft: 70 });
  });

  it("Fish on stamps the time and place and marks the pass hit; a second tap records landed and the species", () => {
    let s = setLine(begin(), 1, spoon, at("10:05"), ids);
    const id = s.trip!.lines[1]!.current!.id;
    s = fishOn(s, 1, at("10:31"), { lat: 43.96, lon: -86.56 });
    expect(s.trip!.lines[1]!.current).toBeNull();
    expect(s.trip!.lines[1]!.hit).toMatchObject({ at: at("10:31") });
    expect(passes(s).at(-1)).toMatchObject({ id, outcome: "hit", hit_at: at("10:31"), ended_at: at("10:31"), lat: 43.96, lon: -86.56 });
    s = resolveHit(s, 1, "landed", "chinook");
    expect(passes(s).at(-1)).toMatchObject({ id, outcome: "landed", species: "chinook", hit_at: at("10:31") });
    expect(s.trip!.lines[1]!.hit).toBeNull();
    // The same pass twice in the queue, hit and then landed: the server keeps the later one.
    expect(passes(s).filter((p) => p.id === id)).toHaveLength(2);
  });

  it("a lost fish is recorded as lost", () => {
    let s = fishOn(setLine(begin(), 0, spoon, at("10:05"), ids), 0, at("10:20"));
    s = resolveHit(s, 0, "lost", null);
    expect(passes(s).at(-1)).toMatchObject({ outcome: "lost", species: null });
  });

  it("a mistaken Fish on can be undone for 30 seconds: the line is back down as it was", () => {
    let s = setLine(begin(), 0, spoon, at("10:05"), ids);
    const before = s.trip!.lines[0]!.current!;
    s = fishOn(s, 0, at("10:31"));
    const undone = undoHit(s, 0, new Date(Date.parse(at("10:31")) + (UNDO_SECONDS - 1) * 1000).toISOString());
    expect(undone.trip!.lines[0]!.current).toEqual(before);
    expect(undone.trip!.lines[0]!.hit).toBeNull();
    expect(undone.trip!.tally).toEqual({ passes: 0, hits: 0, landed: 0 });
    // The hit may already have reached the server, so its removal is queued behind it.
    expect(undone.outbox.at(-1)).toEqual({ type: "pass_delete", id: before.id });
    // After 30 seconds the hit stands.
    const late = undoHit(s, 0, new Date(Date.parse(at("10:31")) + (UNDO_SECONDS + 1) * 1000).toISOString());
    expect(late).toBe(s);
  });

  it("ending the trip closes every line still down as a miss and stamps the trip", () => {
    let s = setLine(begin(), 0, spoon, at("10:05"), ids);
    s = setLine(s, 1, { ...spoon, lure_type: "flasher_fly", leader_in: 24 }, at("10:10"), ids);
    s = fishOn(s, 1, at("11:00"));
    s = endTrip(s, at("12:00"));
    expect(s.trip!.ended_at).toBe(at("12:00"));
    expect(s.trip!.lines.every((l) => l.current === null)).toBe(true);
    expect(passes(s).map((p) => [p.line_name, p.outcome, p.ended_at])).toEqual([["Starboard diver", "hit", at("11:00")], ["Port rigger", "no_hit", at("12:00")]]);
    expect(s.outbox.at(-1)).toMatchObject({ type: "trip", ended_at: at("12:00") });
    expect(summary(s)).toEqual({ passes: 2, hits: 1, landed: 0, hours: 2 });
    // The count does not depend on the queue: synced entries leave it.
    expect(summary({ ...s, outbox: [] })).toEqual({ passes: 2, hits: 1, landed: 0, hours: 2 });
    expect(finishTrip(s).trip).toBeNull();
    expect(finishTrip(s).outbox).toEqual(s.outbox);
  });

  it("water depth and break depth carry forward from the last value entered", () => {
    let s = setLine(begin(), 0, { ...spoon, water_depth_ft: 140, break_depth_ft: 62 }, at("10:05"), ids);
    s = setLine(s, 1, spoon, at("10:06"), ids);
    expect(s.trip!.lines[1]!.current).toMatchObject({ water_depth_ft: 140, break_depth_ft: 62 });
  });

  it("clarity can be corrected mid-trip: the trip is re-sent and later passes carry the new answer", () => {
    let s = editTrip(begin(), { clarity: "stained" });
    expect(s.outbox.at(-1)).toMatchObject({ type: "trip", clarity: "stained", speed_source: "gps" });
    expect(editTrip(s, { clarity: "stained" })).toBe(s);
    s = pull(setLine(s, 0, spoon, at("10:05"), ids), 0, at("10:20"));
    expect(passes(s)[0]).toMatchObject({ clarity: "stained" });
  });

  it("entries leave the queue only when the server says it has them, in order, and nothing after a failure is dropped", () => {
    let s = pull(setLine(begin(), 0, spoon, at("10:05"), ids), 0, at("10:50"));
    const sent = s.outbox;
    // A new entry arrives while the first two are on their way.
    s = pull(setLine(s, 0, spoon, at("10:51"), ids), 0, at("11:30"));
    const after = ackOps(s, sent, [{ status: "saved" }, { status: "saved" }]);
    expect(after.outbox).toHaveLength(1);
    expect(after.outbox[0]).toMatchObject({ started_at: at("10:51") });
    // A refused entry is set aside, not retried for ever, and not lost from view.
    const refused = ackOps(s, sent, [{ status: "saved" }, { status: "refused", reason: "invalid" }]);
    expect(refused.outbox).toHaveLength(1);
    expect(refused.refused).toHaveLength(1);
    expect(refused.refused[0]!.reason).toBe("invalid");
  });

  it("everything the phone queues is in the shape the server accepts", () => {
    let s = setLine(begin(), 0, { ...spoon, water_depth_ft: 140 }, at("10:05"), ids, { lat: 43.95, lon: -86.55 });
    s = resolveHit(fishOn(s, 0, at("10:31")), 0, "landed", "chinook");
    s = undoHit(fishOn(setLine(s, 1, spoon, at("10:40"), ids), 1, at("10:41")), 1, at("10:41"));
    s = endTrip(s, at("12:00"));
    expect(syncInput.safeParse({ ops: s.outbox }).success).toBe(true);
    // Each entry on its own, as the server reads them.
    for (const op of s.outbox) expect(validOp(op), JSON.stringify(op)).toBe(true);
    expect(s.outbox.length).toBeGreaterThan(5);
  });
});

describe("trip screen helpers", async () => {
  const { defaultSetup, downFor, setupLine, trollingSpeed, withType, luresFor } = await import("../src/lib/trip-view");
  const catalog = { ports: [], lures: [{ id: "a", lure_type: "spoon", name: "Magnum spoon", finishes: [{ id: "f", name: "Green glow" }] }, { id: "b", lure_type: "fly", name: "Trolling fly", finishes: [] }, { id: "c", lure_type: "attractor", name: "8 inch flasher", finishes: [] }] };

  it("a line's form opens with its own last setup, else another line's, else a plain spoon", () => {
    expect(defaultSetup(null, [null, null])).toMatchObject({ lure_type: "spoon", lure_depth_ft: 50, speed_mph: 2.4 });
    expect(defaultSetup(null, [null, { ...spoon, lure_depth_ft: 80 }])).toMatchObject({ lure_depth_ft: 80 });
    expect(defaultSetup({ ...spoon, lure_depth_ft: 35, recommendation_id: "x" }, [{ ...spoon, lure_depth_ft: 80 }])).toMatchObject({ lure_depth_ft: 35, recommendation_id: null });
  });

  it("switching to a fly gives a leader and clears the spoon; switching back clears the attractor", () => {
    const fly = withType({ ...spoon, lure_id: "a", finish_id: "f" }, "flasher_fly");
    expect(fly).toMatchObject({ lure_type: "flasher_fly", lure_id: null, finish_id: null, leader_in: 24 });
    expect(withType({ ...fly, attractor_id: "c", leader_in: 30 }, "meat_rig")).toMatchObject({ attractor_id: "c", leader_in: 30 });
    expect(withType({ ...fly, attractor_id: "c" }, "plug")).toMatchObject({ attractor_id: null, leader_in: null });
    expect(luresFor(catalog, "flasher_fly").map((l) => l.name)).toEqual(["Trolling fly"]);
  });

  it("names a setup from the catalog, and by its type when no lure was picked", () => {
    expect(setupLine({ ...spoon, lure_id: "a", finish_id: "f" }, catalog)).toBe("Magnum spoon, Green glow");
    expect(setupLine(spoon, catalog)).toBe("Spoon");
    expect(setupLine({ ...spoon, lure_id: "gone" }, null)).toBe("Spoon");
    // A lure the catalog lacks reads in the angler's words.
    expect(setupLine({ ...spoon, lure_name_text: "Northern King NK28", lure_size_text: "Standard", lure_color_text: null }, catalog)).toBe("Spoon · Northern King NK28, Standard");
  });

  it("a typed lure goes with the pass, and changing the lure type clears it", () => {
    const typed = { ...spoon, lure_name_text: "Northern King NK28", lure_size_text: null, lure_color_text: "Blue Dolphin" };
    expect(withType(typed, "plug")).toMatchObject({ lure_name_text: null, lure_size_text: null, lure_color_text: null });
  });

  it("time down and phone speed read plainly", () => {
    expect(downFor(at("10:00"), Date.parse(at("10:42")))).toBe("42 min");
    expect(downFor(at("10:00"), Date.parse(at("11:05")))).toBe("1 h 05 min");
    expect(trollingSpeed(1.1)).toBe(2.5);
    expect(trollingSpeed(0)).toBeNull();   // tied to the dock
    expect(trollingSpeed(12)).toBeNull();  // running out
    expect(trollingSpeed(null)).toBeNull();
  });
});

describe("a recommendation's setups on a new trip", async () => {
  const { presetLines } = await import("../src/lib/trip");
  const { setupsForTrip } = await import("../src/lib/last-rec");
  const range = (min: number, max: number) => ({ min, max });
  const rec = {
    recommendation_id: "11111111-1111-4111-8111-111111111111",
    engine: {
      spread_speed_mph: range(2.0, 2.2),
      setups: [
        { rank: 1, lure_type: "flasher_fly", lure_id: "00000000-0000-4000-9000-000000000001", finish_id: "00000000-0000-4000-9000-000000000002", attractor_id: "00000000-0000-4000-9000-000000000003", attractor_finish_id: "00000000-0000-4000-9000-000000000004", leader_in: 23, depth_ft: range(50, 90), speed_mph: range(2.0, 2.5) },
        { rank: 2, lure_type: "meat_rig", lure_id: "00000000-0000-4000-9000-000000000005", finish_id: "00000000-0000-4000-9000-000000000006", attractor_id: "00000000-0000-4000-9000-000000000007", attractor_finish_id: null, leader_in: 48, depth_ft: range(70, 90), speed_mph: range(1.8, 2.2) },
        { rank: 3, lure_type: "spoon", lure_id: "00000000-0000-4000-9000-000000000008", finish_id: "00000000-0000-4000-9000-000000000009", attractor_id: null, attractor_finish_id: null, leader_in: null, depth_ft: range(52, 61), speed_mph: range(2.4, 3.0) },
      ],
    },
  };

  it("each setup becomes a line's starting point: the middle of its depth range, the spread's shared speed, and the advice it came from", () => {
    const setups = setupsForTrip(rec as never);
    expect(setups).toEqual([
      { lure_type: "flasher_fly", lure_id: "00000000-0000-4000-9000-000000000001", finish_id: "00000000-0000-4000-9000-000000000002", attractor_id: "00000000-0000-4000-9000-000000000003", attractor_finish_id: "00000000-0000-4000-9000-000000000004", leader_in: 23, lure_depth_ft: 70, speed_mph: 2.1, recommendation_id: rec.recommendation_id },
      { lure_type: "meat_rig", lure_id: "00000000-0000-4000-9000-000000000005", finish_id: "00000000-0000-4000-9000-000000000006", attractor_id: "00000000-0000-4000-9000-000000000007", attractor_finish_id: null, leader_in: 48, lure_depth_ft: 80, speed_mph: 2.1, recommendation_id: rec.recommendation_id },
      { lure_type: "spoon", lure_id: "00000000-0000-4000-9000-000000000008", finish_id: "00000000-0000-4000-9000-000000000009", attractor_id: null, attractor_finish_id: null, leader_in: null, lure_depth_ft: 55, speed_mph: 2.1, recommendation_id: rec.recommendation_id },
    ]);
    // With no shared speed, each setup's own range is used.
    expect(setupsForTrip({ ...rec, engine: { ...rec.engine, spread_speed_mph: null } } as never)[2]!.speed_mph).toBe(2.7);
  });

  it("the setups wait on the lines, one tap from going down; nothing is in the water and nothing is queued", () => {
    const started = begin();
    const s = presetLines(started, setupsForTrip(rec as never));
    expect(s.trip!.lines.map((l) => [l.current, l.last?.lure_type])).toEqual([[null, "flasher_fly"], [null, "meat_rig"]]); // two lines, so the third setup is left over
    expect(s.outbox).toEqual(started.outbox);
    // Put down as offered, the pass carries the recommendation that prompted it.
    const down = pull(setLine(s, 0, s.trip!.lines[0]!.last!, at("10:05"), ids), 0, at("10:40"));
    expect(passes(down)[0]).toMatchObject({ lure_type: "flasher_fly", lure_depth_ft: 70, leader_in: 23, recommendation_id: rec.recommendation_id });
    expect(validOp(passes(down)[0])).toBe(true);
  });

  it("a line that already has a setup keeps it", () => {
    const s = presetLines(setLine(begin(), 0, spoon, at("10:05"), ids), setupsForTrip(rec as never));
    expect(s.trip!.lines[0]!.last!.lure_type).toBe("spoon");
    expect(s.trip!.lines[1]!.last!.lure_type).toBe("flasher_fly"); // the first-ranked setup goes to the first free line
  });
});

describe("probe readings on a trip", async () => {
  const { addProbe } = await import("../src/lib/trip");
  const reading = { break_depth_ft: 62, profile: null, speed_at_ball_mph: 2.3, ball_depth_ft: 65, surface_speed_mph: 2.6 };

  it("a saved reading is queued for the server, stamped with the time and place", () => {
    const s = addProbe(begin(), reading, at("10:14"), ids, { lat: 43.96, lon: -86.55 });
    const op = s.outbox.at(-1)!;
    expect(op).toMatchObject({ type: "probe", trip_id: s.trip!.id, taken_at: at("10:14"), lat: 43.96, lon: -86.55, break_depth_ft: 62, speed_at_ball_mph: 2.3, ball_depth_ft: 65 });
    expect(validOp(op)).toBe(true);
    expect(s.trip!.probe).toMatchObject({ break_depth_ft: 62, taken_at: at("10:14") });
    expect(s.trip!.break_depth_ft).toBe(62);
  });

  it("only a break depth is enough, or a speed at the ball alone; a profile is kept shallowest first and capped at six depths; nothing at all is not a reading", () => {
    const only = addProbe(begin(), { break_depth_ft: 55, profile: null, speed_at_ball_mph: null, ball_depth_ft: null, surface_speed_mph: null }, at("10:14"), ids);
    expect(validOp(only.outbox.at(-1))).toBe(true);
    const profile = [70, 10, 50, 30, 90, 110, 130].map((depth_ft) => ({ depth_ft, temp_f: 70 - depth_ft / 5 }));
    const full = addProbe(begin(), { ...reading, break_depth_ft: null, profile }, at("10:14"), ids);
    expect((full.outbox.at(-1) as { profile: { depth_ft: number }[] }).profile.map((p) => p.depth_ft)).toEqual([10, 30, 50, 70, 90, 110]);
    expect(validOp(full.outbox.at(-1))).toBe(true);
    const speed = addProbe(begin(), { break_depth_ft: null, profile: null, speed_at_ball_mph: 2.4, ball_depth_ft: null, surface_speed_mph: null }, at("10:14"), ids);
    expect(validOp(speed.outbox.at(-1))).toBe(true);
    const start = begin();
    expect(addProbe(start, { ...reading, break_depth_ft: null, speed_at_ball_mph: null }, at("10:14"), ids)).toBe(start);
  });

  it("each pass that goes down after a reading copies it; a pass already down does not", () => {
    let s = setLine(begin(), 0, spoon, at("10:05"), ids);
    s = addProbe(s, reading, at("10:14"), ids);
    s = setLine(s, 1, spoon, at("10:20"), ids);
    s = pull(pull(s, 0, at("10:40")), 1, at("10:41"));
    const [before, after] = passes(s) as { conditions_snapshot?: { probe: object }; break_depth_ft?: number | null }[];
    expect(before!.conditions_snapshot).toBeUndefined();
    expect(after!.conditions_snapshot).toEqual({ probe: { ...reading, taken_at: at("10:14") } });
    expect(after!.break_depth_ft).toBe(62);
    for (const p of passes(s)) expect(validOp(p)).toBe(true);
  });
});

describe("notes", async () => {
  const { addNote } = await import("../src/lib/trip");
  it("a note is queued in the shape the server takes, on a port, a lure, a trip, or alone", () => {
    const s0 = setLine(begin(), 0, spoon, at("10:05"), ids);
    const lure = "00000000-0000-4000-9000-000000000099";
    let s = addNote(s0, { about: { kind: "port", port: "Ludington" }, body: "  South pier after a west blow.  ", pinned: true }, at("10:10"), ids);
    s = addNote(s, { about: { kind: "trip", trip_id: s.trip!.id }, body: "Slow until nine.", pinned: false }, at("10:11"), ids);
    s = addNote(s, { about: { kind: "lure", lure_id: lure }, body: "Slow roll only.", pinned: true }, at("10:12"), ids);
    s = addNote(s, { about: { kind: "pattern" }, body: "North wind, fish go deep.", pinned: false }, at("10:13"), ids);
    const notes = s.outbox.filter((o) => o.type === "note");
    expect(notes.map((n) => [n.subject_type, n.port, n.subject_id, n.body, n.pinned])).toEqual([
      ["port", "Ludington", null, "South pier after a west blow.", true], ["trip", null, s.trip!.id, "Slow until nine.", false], ["lure", null, lure, "Slow roll only.", true], ["pattern", null, null, "North wind, fish go deep.", false],
    ]);
    for (const n of notes) expect(validOp(n), JSON.stringify(n)).toBe(true);
    // Writing a note never interrupts logging: the line is still down, untouched.
    expect(s.trip).toEqual(s0.trip);
  });
  it("needs no trip, and an empty note is not a note", () => {
    const s = addNote(emptyLog(), { about: { kind: "pattern" }, body: "Cold front, slow bite.", pinned: false }, at("09:00"), ids);
    expect(s.outbox).toHaveLength(1);
    const empty = emptyLog();
    expect(addNote(empty, { about: { kind: "pattern" }, body: "   ", pinned: true }, at("09:00"), ids)).toBe(empty);
  });
});

describe("a trip started from a saved boat setup (docs/SETUP-FLOW-SPEC.md)", () => {
  it("records which setup it used, and sends it with the trip", () => {
    const s = startTrip(emptyLog(), { port: "Ludington", lines: ["Port rigger", "Starboard rigger", "Copper 300"], clarity: null, speed_source: "gps", setup_id: "6b1f0f8e-0000-4000-8000-000000000001" }, "2026-10-14T10:00:00.000Z", () => "t1");
    expect(s.trip!.setup_id).toBe("6b1f0f8e-0000-4000-8000-000000000001");
    expect(s.outbox[0]).toMatchObject({ type: "trip", setup_id: "6b1f0f8e-0000-4000-8000-000000000001", lines: ["Port rigger", "Starboard rigger", "Copper 300"] });
    // Edited later, the trip keeps its setup.
    expect(editTrip(s, { clarity: "clear" }).outbox.at(-1)).toMatchObject({ setup_id: "6b1f0f8e-0000-4000-8000-000000000001" });
  });
  it("without a setup, sends none", () => {
    expect(begin().outbox[0]).not.toHaveProperty("setup_id");
  });
});

describe("editing rods mid-trip (docs/TRIP-EDIT-RODS.md)", () => {
  const fly: Setup = { ...spoon, lure_type: "flasher_fly", leader_in: 24, lure_depth_ft: 80 };
  const trips = (s: LogState) => s.outbox.filter((o) => o.type === "trip");

  it("a rod turned on joins the trip up, with its starting setup waiting; the trip is re-sent with every rod", () => {
    const s = addLines(begin(), [{ name: "Port copper", start: fly }], at("11:00"));
    expect(s.trip!.lines.map((l) => l.name)).toEqual(["Port rigger", "Starboard diver", "Port copper"]);
    expect(s.trip!.lines[2]).toMatchObject({ name: "Port copper", current: null, hit: null, last: { lure_type: "flasher_fly", lure_depth_ft: 80 } });
    expect(s.trip!.lines[2]!.off).toBeFalsy();
    expect(passes(s)).toHaveLength(0);
    expect(trips(s).at(-1)).toMatchObject({ lines: ["Port rigger", "Starboard diver", "Port copper"] });
  });

  it("a rod already on the trip is not added twice, and adding nothing queues nothing", () => {
    const s = begin();
    expect(addLines(s, [{ name: "Port rigger", start: fly }], at("11:00"))).toBe(s);
    expect(addLines(s, [], at("11:00"))).toBe(s);
  });

  it("a rod turned off while down comes up with no hit at that time, then leaves the screens; the trip still lists it", () => {
    let s = setLine(begin(), 1, spoon, at("10:05"), ids);
    const id = s.trip!.lines[1]!.current!.id;
    s = removeLines(s, ["Starboard diver"], at("10:40"));
    expect(passes(s)).toHaveLength(1);
    expect(passes(s)[0]).toMatchObject({ id, line_name: "Starboard diver", ended_at: at("10:40"), outcome: "no_hit" });
    expect(s.trip!.lines[1]).toMatchObject({ off: true, current: null });
    expect(s.trip!.tally.passes).toBe(1);
    expect(trips(s).at(-1)).toMatchObject({ lines: ["Port rigger", "Starboard diver"] });
    expect(summary(s).passes).toBe(1);
  });

  it("a rod that is up turns off with no entry but the trip's", () => {
    const s = removeLines(begin(), ["Port rigger"], at("10:40"));
    expect(passes(s)).toHaveLength(0);
    expect(s.trip!.lines[0]!.off).toBe(true);
    expect(types(s)).toEqual(["trip", "trip"]);
  });

  it("a rod with a hit waiting for landed or lost is refused and left as it is", () => {
    const s = fishOn(setLine(begin(), 0, spoon, at("10:05"), ids), 0, at("10:20"));
    expect(removeLines(s, ["Port rigger"], at("10:21"))).toBe(s);
    // The others in the same call still go.
    const both = removeLines(s, ["Port rigger", "Starboard diver"], at("10:21"));
    expect(both.trip!.lines.map((l) => Boolean(l.off))).toEqual([false, true]);
    expect(both.trip!.lines[0]!.hit).not.toBeNull();
  });

  it("a rod turned off and on again comes back on the same line, starting from today's setup, not a second line", () => {
    let s = setLine(begin(), 0, spoon, at("10:05"), ids);
    s = removeLines(s, ["Port rigger"], at("10:30"));
    s = addLines(s, [{ name: "Port rigger", start: fly }], at("11:00"));
    expect(s.trip!.lines).toHaveLength(2);
    expect(s.trip!.lines[0]).toMatchObject({ name: "Port rigger", current: null, added_at: at("11:00"), last: { lure_type: "flasher_fly", lure_depth_ft: 80 } });
    expect(s.trip!.lines[0]!.off).toBeFalsy();
    // With nothing from today it keeps its last setup.
    let t = setLine(begin(), 0, spoon, at("10:05"), ids);
    t = addLines(removeLines(t, ["Port rigger"], at("10:30")), [{ name: "Port rigger", start: null }], at("11:00"));
    expect(t.trip!.lines[0]!.last).toMatchObject({ lure_type: "spoon", lure_depth_ft: 60 });
  });

  it("nothing changes on an ended trip, and what is queued is in the shape the server takes", () => {
    const ended = endTrip(begin(), at("12:00"));
    expect(addLines(ended, [{ name: "Port copper", start: null }], at("12:01"))).toBe(ended);
    expect(removeLines(ended, ["Port rigger"], at("12:01"))).toBe(ended);
    let s = setLine(begin(), 0, spoon, at("10:05"), ids);
    s = addLines(removeLines(s, ["Port rigger"], at("10:30")), [{ name: "Port copper", start: null }], at("10:31"));
    expect(s.trip!.lines[2]!.last).toBeNull();
    for (const op of s.outbox) expect(validOp(op)).toBe(true);
  });
});

describe("a walleye trip on the phone (docs/LAKES-WALLEYE-SPEC.md, 7 and 12)", () => {
  const catalog: Catalog = {
    ports: ["Ludington", "Monroe"],
    lures: [{ id: "s1", lure_type: "spoon", name: "Salmon spoon", finishes: [] }, { id: "a1", lure_type: "attractor", name: "Flasher", finishes: [] }],
    walleye: { ports: ["Monroe"], lures: [{ id: "w1", lure_type: "crankbait", name: "Deep crank", finishes: [] }, { id: "w2", lure_type: "spoon", name: "Small spoon", finishes: [] }] },
  };
  const crank: Setup = { lure_type: "crankbait", lure_id: "w1", finish_id: null, attractor_id: null, attractor_finish_id: null, leader_in: null, lure_depth_ft: 22, speed_mph: 2, delivery_method: "snap_weight", weight_oz: 2, lead_ft: 40, board: "inline", board_position: "outside" };

  it("the port decides what the trip is for, and with it the lures, lure types and fish", () => {
    expect(tripTarget(catalog, "Monroe")).toBe("walleye");
    expect(tripTarget(catalog, "Ludington")).toBe("salmon_trout");
    expect(tripTarget({ ports: ["Ludington"], lures: [] }, "Monroe")).toBe("salmon_trout");
    expect(tripTarget(null, "Monroe")).toBe("salmon_trout");
    expect(catalogFor(catalog, "salmon_trout")).toBe(catalog);
    const walleye = catalogFor(catalog, "walleye")!;
    expect(luresFor(walleye, "spoon").map((l) => l.id)).toEqual(["w2"]);
    expect(luresFor(walleye, "crankbait").map((l) => l.id)).toEqual(["w1"]);
    expect(luresFor(catalog, "spoon").map((l) => l.id)).toEqual(["s1"]);
    expect(lureTypesFor("walleye").map((t) => t.value)).toEqual(["crankbait", "crawler_harness", "spoon"]);
    expect(lureTypesFor("salmon_trout").map((t) => t.value)).toEqual(["spoon", "plug", "flasher_fly", "meat_rig"]);
    expect(speciesFor("walleye").map((x) => x.value)).toEqual(["walleye", "other"]);
    expect(speciesFor("salmon_trout").map((x) => x.value)).toEqual(["chinook", "coho", "steelhead", "lake_trout", "brown_trout", "other"]);
  });

  it("a first walleye line opens on a crankbait with no depth; a salmon line opens as it always did", () => {
    expect(defaultSetup(null, [], "walleye")).toMatchObject({ lure_type: "crankbait", lure_depth_ft: 0, speed_mph: 2 });
    expect(defaultSetup(null, [])).toMatchObject({ lure_type: "spoon", lure_depth_ft: 50, speed_mph: 2.4 });
    expect(defaultSetup({ ...crank, ticked_bottom: true }, [], "walleye")).toMatchObject({ lure_type: "crankbait", lure_depth_ft: 22, ticked_bottom: false });
  });

  it("names a crankbait and says how a line gets down in a few words", () => {
    expect(setupLine(crank, catalogFor(catalog, "walleye"))).toBe("Deep crank");
    expect(setupLine({ ...crank, lure_id: null }, null)).toBe("Crankbait");
    expect(deliveryLine(crank)).toBe("2 oz snap weight, 40 ft out, inline board, outside");
    expect(deliveryLine({ ...crank, delivery_method: "lead_core", weight_oz: null, leadcore_colors: 3, board: "none", board_position: null })).toBe("3 colors lead core, 40 ft out");
    expect(deliveryLine({ ...crank, delivery_method: "flat_line", weight_oz: null, lead_ft: null, board: "none" })).toBe("Flat line");
    expect(deliveryLine({ ...crank, delivery_method: null })).toBeNull();
  });

  it("choosing another method clears what went with the last one, and no board has no place", () => {
    expect(deliveryAsks("snap_weight")).toEqual({ weight: true, colors: false, diver: false });
    expect(deliveryAsks("lead_core")).toEqual({ weight: false, colors: true, diver: false });
    expect(deliveryAsks("mini_diver")).toEqual({ weight: false, colors: false, diver: true });
    expect(withDelivery(crank, { delivery_method: "lead_core" })).toMatchObject({ delivery_method: "lead_core", weight_oz: null, lead_ft: 40, board: "inline", board_position: "outside" });
    expect(withDelivery(crank, { board: "none" })).toMatchObject({ board: "none", board_position: null, weight_oz: 2 });
  });

  it("a walleye pass carries its delivery to the server, and ticked bottom marks the pass that is down with the water depth then", () => {
    let s = startTrip(emptyLog(), { port: "Monroe", lines: ["Port board"], clarity: "murky", speed_source: "gps" }, at("10:00"), ids);
    s = setLine(s, 0, { ...crank, lure_id: null }, at("10:05"), ids);
    expect(tickBottom(s, 1, { water_depth_ft: 23, lead_ft: 45 })).toBe(s);
    s = tickBottom(s, 0, { water_depth_ft: 23, lead_ft: 45 });
    expect(s.trip!.lines[0]!.current).toMatchObject({ ticked_bottom: true, water_depth_ft: 23, lead_ft: 45, delivery_method: "snap_weight" });
    expect(s.trip!.lines[0]!.last!.ticked_bottom).toBeUndefined();
    s = resolveHit(fishOn(s, 0, at("10:40")), 0, "landed", "walleye");
    const sent = passes(s).at(-1)!;
    expect(sent).toMatchObject({ lure_type: "crankbait", delivery_method: "snap_weight", weight_oz: 2, lead_ft: 45, board: "inline", board_position: "outside", ticked_bottom: true, water_depth_ft: 23, outcome: "landed", species: "walleye", clarity: "murky" });
    expect(validOp(sent)).toBe(true);
    // A line with nothing down cannot tick bottom.
    expect(tickBottom(s, 0, { water_depth_ft: 23, lead_ft: 45 })).toBe(s);
  });

  it("a salmon pass carries no delivery", () => {
    const s = pull(setLine(begin(), 0, spoon, at("10:05"), ids), 0, at("10:30"));
    expect(Object.keys(passes(s)[0]!)).not.toContain("delivery_method");
    expect(Object.keys(passes(s)[0]!)).not.toContain("ticked_bottom");
  });
});
