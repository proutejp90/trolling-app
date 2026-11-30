import type { DataNote, DataPass, DataProbe } from "./log-stats";
import type { NoteOp, Outcome, PassOp, ProbeOp } from "./trip";

/**
 * An edit made from history or My data is the whole entry sent again under its own id: the
 * server replaces the stored one. So everything the entry had is carried, and only what the
 * angler changed differs.
 */
export function passEdit(p: DataPass, change: { lure_depth_ft?: number; speed_mph?: number; outcome?: Outcome; species?: string | null }): PassOp & { lure_temp_f?: number | null; sky?: string | null; notes?: string | null } {
  const outcome = change.outcome ?? (p.outcome as Outcome);
  return {
    type: "pass", id: p.id, trip_id: p.trip_id, line_name: p.line_name ?? "", started_at: p.started_at, ended_at: p.ended_at,
    lure_type: p.lure_type as PassOp["lure_type"], lure_id: p.lure_id, finish_id: p.finish_id, attractor_id: p.attractor_id, attractor_finish_id: p.attractor_finish_id, leader_in: p.leader_in,
    lure_depth_ft: change.lure_depth_ft ?? p.lure_depth_ft ?? 0, speed_mph: change.speed_mph ?? p.speed_mph ?? 0,
    water_depth_ft: p.water_depth_ft, break_depth_ft: p.break_depth_ft, recommendation_id: p.recommendation_id,
    speed_source: p.speed_source as PassOp["speed_source"], clarity: p.clarity as PassOp["clarity"], lat: p.lat, lon: p.lon,
    outcome,
    // A pass with no hit has no hit time; one that gains a hit takes the moment it came up.
    hit_at: outcome === "no_hit" ? null : p.hit_at ?? p.ended_at,
    // Only a landed fish has a species.
    species: outcome === "landed" ? (change.species !== undefined ? change.species : p.species) : null,
    lure_temp_f: p.lure_temp_f ?? null, sky: p.sky ?? null, notes: p.notes ?? null,
    lure_name_text: p.lure_name_text ?? null, lure_size_text: p.lure_size_text ?? null, lure_color_text: p.lure_color_text ?? null,
  };
}

export function probeEdit(r: DataProbe, change: { break_depth_ft?: number | null; speed_at_ball_mph?: number | null; ball_depth_ft?: number | null }): ProbeOp {
  return {
    type: "probe", id: r.id, trip_id: r.trip_id as string, taken_at: r.taken_at, lat: r.lat, lon: r.lon, profile: r.profile, surface_speed_mph: r.surface_speed_mph,
    break_depth_ft: change.break_depth_ft !== undefined ? change.break_depth_ft : r.break_depth_ft,
    speed_at_ball_mph: change.speed_at_ball_mph !== undefined ? change.speed_at_ball_mph : r.speed_at_ball_mph,
    ball_depth_ft: change.ball_depth_ft !== undefined ? change.ball_depth_ft : r.ball_depth_ft,
  };
}

export function noteEdit(n: DataNote, change: { body?: string; pinned?: boolean }): NoteOp {
  return {
    type: "note", id: n.id, subject_type: n.subject_type, port: n.subject_type === "port" ? n.port : null, subject_id: n.subject_type === "lure" || n.subject_type === "trip" ? n.subject_id : null,
    body: (change.body ?? n.body).trim(), pinned: change.pinned ?? n.pinned, written_at: n.written_at,
  };
}
