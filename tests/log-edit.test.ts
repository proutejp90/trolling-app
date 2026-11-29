import { describe, expect, it } from "vitest";
import { noteEdit, passEdit, probeEdit } from "../src/lib/log-edit";
import type { DataNote, DataPass, DataProbe } from "../src/lib/log-stats";
import { validOp } from "../src/server/log/sync";
import { emptyLog, queue } from "../src/lib/trip";

const T = "7b0f2d0e-6c1f-4f3e-9a55-0d6b6c9a1e11", P = "0e2a8f6e-3f0a-4a57-b1c7-6a8f0c2d9b22", L = "1c9b7a54-2d3e-4f60-8a1b-9c0d1e2f3a44";
const pass: DataPass = {
  id: P, trip_id: T, port: "Ludington", line_name: "Port rigger", started_at: "2026-07-10T10:00:00.000Z", ended_at: "2026-07-10T10:30:00.000Z",
  lure_type: "spoon", lure_id: L, lure_name: "Magnum spoon", finish_id: null, finish_name: null, attractor_id: null, attractor_finish_id: null, leader_in: null,
  lure_depth_ft: 62, speed_mph: 2.5, speed_source: "gps", break_depth_ft: 60, water_depth_ft: 140, clarity: "clear", lat: 43.95, lon: -86.55,
  outcome: "landed", hit_at: "2026-07-10T10:28:00.000Z", species: "chinook", recommendation_id: null, lure_temp_f: 48, sky: "bright", notes: "kept",
};

describe("edits from history and My data", () => {
  it("a pass edit is the whole pass again with only the change, and the server takes it", () => {
    const op = passEdit(pass, { lure_depth_ft: 70 });
    expect(op).toMatchObject({ type: "pass", id: P, trip_id: T, lure_depth_ft: 70, speed_mph: 2.5, outcome: "landed", species: "chinook", hit_at: pass.hit_at, lat: 43.95, lure_temp_f: 48, sky: "bright", notes: "kept", break_depth_ft: 60 });
    expect(validOp(op)).toBe(true);
  });
  it("changing the outcome keeps hit time and species honest", () => {
    expect(passEdit(pass, { outcome: "no_hit" })).toMatchObject({ outcome: "no_hit", hit_at: null, species: null });
    expect(passEdit(pass, { outcome: "lost" })).toMatchObject({ outcome: "lost", hit_at: pass.hit_at, species: null });
    expect(passEdit({ ...pass, outcome: "no_hit", hit_at: null, species: null }, { outcome: "landed", species: "coho" })).toMatchObject({ outcome: "landed", hit_at: pass.ended_at, species: "coho" });
    expect(validOp(passEdit(pass, { outcome: "no_hit" }))).toBe(true);
  });
  it("a probe edit keeps its place, time and temperatures", () => {
    const r: DataProbe = { id: P, trip_id: T, port: "Ludington", taken_at: "2026-07-10T09:30:00.000Z", lat: 43.9, lon: -86.5, break_depth_ft: 60, profile: [{ depth_ft: 20, temp_f: 60 }], speed_at_ball_mph: 2.4, ball_depth_ft: 60, surface_speed_mph: 2.6 };
    const op = probeEdit(r, { break_depth_ft: 65, speed_at_ball_mph: null });
    expect(op).toMatchObject({ type: "probe", id: P, trip_id: T, break_depth_ft: 65, speed_at_ball_mph: null, ball_depth_ft: 60, profile: r.profile, taken_at: r.taken_at, lat: 43.9 });
    expect(validOp(op)).toBe(true);
  });
  it("a note edit keeps what the note is about", () => {
    const base: DataNote = { id: P, subject_type: "port", subject_id: L, subject: "Ludington", port: "Ludington", body: "Old words.", pinned: false, written_at: "2026-07-10T14:00:00.000Z" };
    expect(noteEdit(base, { body: "  New words. ", pinned: true })).toEqual({ type: "note", id: P, subject_type: "port", port: "Ludington", subject_id: null, body: "New words.", pinned: true, written_at: base.written_at });
    expect(noteEdit({ ...base, subject_type: "lure", port: null }, {})).toMatchObject({ subject_type: "lure", subject_id: L, port: null });
    expect(noteEdit({ ...base, subject_type: "pattern", subject_id: null, port: null }, {})).toMatchObject({ subject_type: "pattern", subject_id: null });
    for (const n of [base, { ...base, subject_type: "lure" as const, port: null }, { ...base, subject_type: "trip" as const, subject_id: T }, { ...base, subject_type: "pattern" as const, subject_id: null, port: null }]) expect(validOp(noteEdit(n, {}))).toBe(true);
  });
  it("edits and removals join the queue behind what is already waiting", () => {
    const first = queue(emptyLog(), { type: "pass_delete", id: P });
    const second = queue(first, { type: "note_delete", id: L });
    expect(second.outbox).toEqual([{ type: "pass_delete", id: P }, { type: "note_delete", id: L }]);
    expect(first.outbox).toHaveLength(1);
    expect(validOp({ type: "probe_delete", id: P })).toBe(true);
  });
});
