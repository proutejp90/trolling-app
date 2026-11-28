/** The trip on the phone: what each tap does to the lines and which entries it queues for the server. */
import { describe, expect, it } from "vitest";
import { ackOps, emptyLog, endTrip, finishTrip, fishOn, pull, resolveHit, setLine, startTrip, summary, undoHit, UNDO_SECONDS, type LogState, type Setup } from "../src/lib/trip";
import { syncInput, validOp } from "../src/server/log/sync";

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
    expect(finishTrip(s).trip).toBeNull();
    expect(finishTrip(s).outbox).toEqual(s.outbox);
  });

  it("water depth and break depth carry forward from the last value entered", () => {
    let s = setLine(begin(), 0, { ...spoon, water_depth_ft: 140, break_depth_ft: 62 }, at("10:05"), ids);
    s = setLine(s, 1, spoon, at("10:06"), ids);
    expect(s.trip!.lines[1]!.current).toMatchObject({ water_depth_ft: 140, break_depth_ft: 62 });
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
