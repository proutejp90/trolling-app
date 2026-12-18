/**
 * The log API. The phone keeps a queue of entries and sends them in order, online or after a
 * day with no signal. Every entry carries an id the phone made, and saving is "insert, or
 * replace the row with that id", so sending an entry twice leaves one copy.
 *
 * The angler's id comes from the checked sign-in token, never from the entry. Every statement
 * here names that id, because the server's database connection is not held back by row-level security.
 */
import { shareFromPass, unsharePass } from "../catches";
import { depthFromPass } from "../depths";
import { BOARD_POSITIONS, DELIVERY_BOARDS, DELIVERY_FIELDS, DELIVERY_METHODS, MAX_RODS } from "@recommender/engine";
import { z } from "zod";
import { jurisdictionAt } from "@/lib/border";
import type { Queryable } from "../db";
import { probeBreakFt, recordProbeCheck } from "./probe";

const id = z.string().uuid();
const when = z.string().datetime({ offset: true });
const text = (max: number) => z.string().trim().min(1).max(max);
const clarity = z.enum(["clear", "stained", "murky", "unknown"]);
const speedSource = z.enum(["gps", "probe"]);

const tripOp = z.object({
  type: z.literal("trip"), id,
  /** The port's name, as the phone's cached port list has it. */
  port: text(80),
  started_at: when, ended_at: when.nullish(),
  lines: z.array(text(40)).max(MAX_RODS).default([]),
  clarity: clarity.nullish(), speed_source: speedSource.nullish(), notes: text(2000).nullish(),
  /** The angler's boat setup the trip used (docs/SETUP-FLOW-SPEC.md). Kept only when it is theirs. */
  setup_id: id.nullish(),
}).strict().refine((t) => !t.ended_at || Date.parse(t.ended_at) >= Date.parse(t.started_at));

const passOp = z.object({
  type: z.literal("pass"), id, trip_id: id,
  line_name: text(40).nullish(),
  started_at: when, ended_at: when,
  lure_type: z.enum(["spoon", "flasher_fly", "meat_rig", "plug", "crankbait", "crawler_harness"]),
  lure_id: id.nullish(), finish_id: id.nullish(), attractor_id: id.nullish(), attractor_finish_id: id.nullish(),
  /** A lure the catalog lacks, in the angler's words. Untrusted text: stored and shown, never acted on. */
  lure_name_text: text(80).nullish(), lure_size_text: text(40).nullish(), lure_color_text: text(60).nullish(),
  leader_in: z.number().positive().max(200).nullish(),
  lure_depth_ft: z.number().min(0).max(400).nullish(),
  speed_mph: z.number().min(0).max(10).nullish(),
  speed_source: speedSource.nullish(),
  lure_temp_f: z.number().min(32).max(85).nullish(),
  break_depth_ft: z.number().min(0).max(400).nullish(),
  water_depth_ft: z.number().min(0).max(1000).nullish(),
  clarity: clarity.nullish(),
  sky: z.enum(["bright", "overcast", "low_light"]).nullish(),
  lat: z.number().min(-90).max(90).nullish(), lon: z.number().min(-180).max(180).nullish(),
  outcome: z.enum(["no_hit", "hit", "landed", "lost"]),
  hit_at: when.nullish(), species: text(40).nullish(), notes: text(2000).nullish(),
  /** What the phone had cached when the pass went down. Stored as data; nothing reads it as an instruction. */
  conditions_snapshot: z.record(z.unknown()).nullish(),
  recommendation_id: id.nullish(),
  /** Voice logging (docs/VOICE-AND-RECAP.md): how the entry was made, a weight that was said, and a rig's setting as said. */
  entered_by: z.enum(["tap", "voice"]).nullish(),
  weight_lb: z.number().positive().max(80).nullish(),
  /** How the lure got to depth (docs/LAKES-WALLEYE-SPEC.md, section 7): the method, and the lead, weight, colors, diver and board that go with it. */
  delivery_method: z.enum(DELIVERY_METHODS).nullish(),
  lead_ft: z.number().min(0).max(1000).nullish(), weight_oz: z.number().min(0).max(64).nullish(), leadcore_colors: z.number().min(0).max(10).nullish(),
  diver_model: text(60).nullish(), diver_setting: z.number().min(0).max(10).nullish(),
  board: z.enum(DELIVERY_BOARDS).nullish(), board_position: z.enum(BOARD_POSITIONS).nullish(),
  /** The lure ticked bottom: the water depth then is a measured dive depth (docs/LAKES-WALLEYE-SPEC.md, section 7). */
  ticked_bottom: z.boolean().nullish(),
  rig_setting: z.object({ back_ft: z.number().min(0).max(1000).nullable(), diver_setting: z.number().min(0).max(10).nullable(), copper_ft: z.number().min(0).max(1000).nullable(), leadcore_colors: z.number().min(0).max(20).nullable() }).strict().nullish(),
}).strict()
  .refine((p) => Date.parse(p.ended_at) >= Date.parse(p.started_at))
  .refine((p) => !p.conditions_snapshot || JSON.stringify(p.conditions_snapshot).length <= 4000);

const passDelete = z.object({ type: z.literal("pass_delete"), id }).strict();

/** A probe reading: temperature at up to six depths, or only the break, with speed at the ball. */
const probeOp = z.object({
  type: z.literal("probe"), id, trip_id: id.nullish(), taken_at: when,
  lat: z.number().min(-90).max(90).nullish(), lon: z.number().min(-180).max(180).nullish(),
  profile: z.array(z.object({ depth_ft: z.number().min(0).max(400), temp_f: z.number().min(32).max(85) }).strict()).min(1).max(6).nullish(),
  break_depth_ft: z.number().min(0).max(400).nullish(),
  speed_at_ball_mph: z.number().min(0).max(10).nullish(), surface_speed_mph: z.number().min(0).max(10).nullish(), ball_depth_ft: z.number().min(0).max(400).nullish(),
  entered_by: z.enum(["tap", "voice"]).nullish(),
  // A profile, a break, or a speed at the ball alone ("Speed at the ball is 2.4").
}).strict().refine((p) => Boolean(p.profile?.length) || (p.break_depth_ft !== null && p.break_depth_ft !== undefined) || (p.speed_at_ball_mph !== null && p.speed_at_ball_mph !== undefined));
const probeDelete = z.object({ type: z.literal("probe_delete"), id }).strict();

/**
 * What was said on a trip, as text (docs/VOICE-AND-RECAP.md). The words are the angler's own: stored and shown,
 * never read as an instruction. Audio never reaches the server.
 */
const voiceOp = z.object({
  type: z.literal("voice"), id, trip_id: id, spoken_at: when,
  text: z.string().trim().min(1).max(1000),
  parsed: z.unknown().refine((v) => JSON.stringify(v ?? null).length <= 8000),
  parser: z.enum(["device", "model"]),
  status: z.enum(["saved", "needs_fix", "pending_parse", "kept_as_note", "undone"]),
  entry_ids: z.array(id).max(30),
}).strict();

/**
 * A free-form note on a port, a lure, a trip, or standing alone as a pattern. Its text is the
 * angler's own words: stored and shown back to them, never read as an instruction by anything.
 */
const noteOp = z.object({
  type: z.literal("note"), id,
  subject_type: z.enum(["port", "lure", "trip", "pattern"]),
  /** For a port note: the port's name. */
  port: text(80).nullish(),
  /** For a lure note, the lure's id; for a trip note, the trip's. */
  subject_id: id.nullish(),
  body: z.string().trim().min(1).max(4000),
  pinned: z.boolean().default(false),
  written_at: when.nullish(),
}).strict().refine((n) => (n.subject_type === "port" ? Boolean(n.port) : n.subject_type === "pattern" ? true : Boolean(n.subject_id)));
const noteDelete = z.object({ type: z.literal("note_delete"), id }).strict();

/** Each entry is checked on its own, so one bad entry cannot hold back the rest of a day's log. */
export const syncInput = z.object({ ops: z.array(z.unknown()).min(1).max(200) }).strict();

/** True when one entry is in a shape the server takes. For tests of what the phone queues. */
export const validOp = (raw: unknown) => [tripOp, passOp, passDelete, probeOp, probeDelete, noteOp, noteDelete, voiceOp].some((schema) => schema.safeParse(raw).success);

type TripOp = z.infer<typeof tripOp>;
type PassOp = z.infer<typeof passOp>;
export type Reason = "invalid" | "unknown_port" | "unknown_trip" | "taken";
export interface OpResult { id: string | null; type: string | null; status: "saved" | "refused"; reason?: Reason; note?: "references_dropped" }
export interface SyncOptions {
  /** Reads the conditions in effect from the cache. Left out, no snapshot is added. */
  snapshot?: (portId: string, at: Date) => Promise<Record<string, unknown> | null>;
  /** Removes port board photo files. A deleted pass takes its board entry with it, and this takes the entry's photos. */
  removePhotos?: (paths: string[]) => Promise<void>;
}

/** A pass that started longer ago than this gets no snapshot from the server: the cache has moved on. */
export const SNAPSHOT_MAX_AGE_HOURS = 3;
/** A phone's clock can be off; an entry dated further ahead than this is refused. */
const MAX_AHEAD_MS = 24 * 3_600_000;

const PASS_COLUMNS = ["line_name", "started_at", "ended_at", "lure_type", "lure_id", "finish_id", "attractor_id", "attractor_finish_id", "leader_in", "lure_depth_ft", "speed_mph", "speed_source",
  "lure_temp_f", "break_depth_ft", "water_depth_ft", "clarity", "sky", "lat", "lon", "outcome", "hit_at", "species", "notes", "recommendation_id",
  "lure_name_text", "lure_size_text", "lure_color_text", "entered_by", "weight_lb", "rig_setting", ...DELIVERY_FIELDS, "ticked_bottom"] as const;
const REFERENCES = ["lure_id", "finish_id", "attractor_id", "attractor_finish_id", "recommendation_id"] as const;

/** A catch logged across the Ontario line is tagged from its position (docs/LAKES-WALLEYE-SPEC.md, 9). */
const tagJurisdiction = (q: Queryable, p: { id: string; lat?: number | null; lon?: number | null }) =>
  q.query("update public.passes set jurisdiction = $2 where id = $1 and jurisdiction is distinct from $2", [p.id, jurisdictionAt(p.lat, p.lon)]);

export async function applyOps(q: Queryable, userId: string, ops: unknown[], now: Date, opts: SyncOptions = {}): Promise<{ results: OpResult[] }> {
  const results: OpResult[] = [];
  const tooLate = (...times: (string | null | undefined)[]) => times.some((t) => t && Date.parse(t) > now.getTime() + MAX_AHEAD_MS);
  for (const raw of ops) {
    const base = { id: idOf(raw), type: typeOf(raw) };
    const refuse = (reason: Reason) => results.push({ ...base, status: "refused", reason });
    if (base.type === "trip") {
      const op = tripOp.safeParse(raw);
      if (!op.success || tooLate(op.data.started_at, op.data.ended_at)) { refuse("invalid"); continue; }
      const outcome = await saveTrip(q, userId, op.data);
      if (outcome === "saved") results.push({ ...base, status: "saved" }); else refuse(outcome);
    } else if (base.type === "pass") {
      const op = passOp.safeParse(raw);
      if (!op.success || tooLate(op.data.started_at, op.data.ended_at, op.data.hit_at)) { refuse("invalid"); continue; }
      const outcome = await savePass(q, userId, op.data, now, opts);
      // A fish caught while sharing is on becomes a shared catch; an edit to no fish takes it away.
      if (outcome === "saved" || outcome === "references_dropped") await shareFromPass(q, userId, op.data.id);
      // A pass that ticked bottom keeps the depth it measured; one that no longer says so gives it up.
      if (outcome === "saved" || outcome === "references_dropped") await depthFromPass(q, userId, op.data.id);
      if (outcome === "saved" || outcome === "references_dropped") results.push({ ...base, status: "saved", ...(outcome === "references_dropped" ? { note: outcome } : {}) });
      else refuse(outcome);
    } else if (base.type === "pass_delete") {
      const op = passDelete.safeParse(raw);
      if (!op.success) { refuse("invalid"); continue; }
      // Removing a pass that is already gone, or was never this angler's, changes nothing and says so quietly.
      await unsharePass(q, userId, op.data.id);
      const { rows: board } = await q.query("select fish_photo_path, scale_photo_path from public.board_entries where pass_id = $1 and user_id = $2", [op.data.id, userId]);
      await q.query("delete from public.passes p using public.trips t where p.id = $1 and t.id = p.trip_id and t.user_id = $2", [op.data.id, userId]);
      const photos = board.flatMap((r) => [r.fish_photo_path, r.scale_photo_path].filter(Boolean)) as string[];
      if (photos.length && opts.removePhotos) await opts.removePhotos(photos).catch((err) => console.error("board photos not removed", err));
      results.push({ ...base, status: "saved" });
    } else if (base.type === "probe") {
      const op = probeOp.safeParse(raw);
      if (!op.success || tooLate(op.data.taken_at)) { refuse("invalid"); continue; }
      const outcome = await saveProbe(q, userId, op.data);
      if (outcome === "saved") results.push({ ...base, status: "saved" }); else refuse(outcome);
    } else if (base.type === "probe_delete") {
      const op = probeDelete.safeParse(raw);
      if (!op.success) { refuse("invalid"); continue; }
      await q.query("delete from public.probe_readings where id = $1 and user_id = $2", [op.data.id, userId]);
      results.push({ ...base, status: "saved" });
    } else if (base.type === "note") {
      const op = noteOp.safeParse(raw);
      if (!op.success || tooLate(op.data.written_at)) { refuse("invalid"); continue; }
      const outcome = await saveNote(q, userId, op.data, now);
      if (outcome === "saved") results.push({ ...base, status: "saved" }); else refuse(outcome);
    } else if (base.type === "voice") {
      const op = voiceOp.safeParse(raw);
      if (!op.success || tooLate(op.data.spoken_at)) { refuse("invalid"); continue; }
      const outcome = await saveVoice(q, userId, op.data);
      if (outcome === "saved") results.push({ ...base, status: "saved" }); else refuse(outcome);
    } else if (base.type === "note_delete") {
      const op = noteDelete.safeParse(raw);
      if (!op.success) { refuse("invalid"); continue; }
      await q.query("delete from public.notes where id = $1 and user_id = $2", [op.data.id, userId]);
      results.push({ ...base, status: "saved" });
    } else refuse("invalid");
  }
  // The personal results view is a stored summary of every pass. It is brought up to date whenever a pass
  // was saved or removed, so the log's charts and the personal results stage never read a stale count.
  if (results.some((r) => r.status === "saved" && (r.type === "pass" || r.type === "pass_delete"))) {
    try { await q.query("select public.refresh_personal_results()"); } catch (err) { console.error("personal results were not refreshed", err); }
  }
  return { results };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const idOf = (raw: unknown) => (isRecord(raw) && typeof raw.id === "string" && id.safeParse(raw.id).success ? raw.id : null);
const typeOf = (raw: unknown) => (isRecord(raw) && typeof raw.type === "string" ? raw.type.slice(0, 20) : null);

async function saveTrip(q: Queryable, userId: string, t: TripOp): Promise<"saved" | Reason> {
  const port = (await q.query("select id from public.ports where name = $1 and active", [t.port])).rows[0];
  if (!port) return "unknown_port";
  const { rowCount } = await q.query(
    `insert into public.trips (id, user_id, port_id, started_at, ended_at, lines, clarity, speed_source, notes, setup_id)
     values ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, (select s.id from public.boat_setups s where s.id = $10 and s.user_id = $2))
     on conflict (id) do update set port_id = excluded.port_id, started_at = excluded.started_at, ended_at = excluded.ended_at, lines = excluded.lines,
       clarity = excluded.clarity, speed_source = excluded.speed_source, notes = excluded.notes, setup_id = excluded.setup_id
     where trips.user_id = $2`,
    [t.id, userId, port.id, t.started_at, t.ended_at ?? null, JSON.stringify(t.lines), t.clarity ?? null, t.speed_source ?? null, t.notes ?? null, t.setup_id ?? null]);
  // No row changed: the id belongs to another angler's trip. The answer does not say so.
  return rowCount ? "saved" : "unknown_trip";
}

async function saveNote(q: Queryable, userId: string, n: z.infer<typeof noteOp>, now: Date): Promise<"saved" | Reason> {
  let subject: string | null = null;
  if (n.subject_type === "port") {
    subject = (await q.query("select id from public.ports where name = $1 and active", [n.port])).rows[0]?.id ?? null;
    if (!subject) return "unknown_port";
  } else if (n.subject_type === "trip") {
    if (!(await q.query("select 1 from public.trips where id = $1 and user_id = $2", [n.subject_id, userId])).rowCount) return "unknown_trip";
    subject = n.subject_id!;
  } else if (n.subject_type === "lure") {
    if (!(await q.query("select 1 from public.model_sizes where id = $1", [n.subject_id])).rowCount) return "invalid";
    subject = n.subject_id!;
  }
  const { rowCount } = await q.query(
    `insert into public.notes (id, user_id, subject_type, subject_id, body, pinned, created_at) values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (id) do update set subject_type = excluded.subject_type, subject_id = excluded.subject_id, body = excluded.body, pinned = excluded.pinned
     where notes.user_id = $2`,
    [n.id, userId, n.subject_type, subject, n.body, n.pinned, n.written_at ?? now]);
  return rowCount ? "saved" : "taken";
}

async function saveVoice(q: Queryable, userId: string, v: z.infer<typeof voiceOp>): Promise<"saved" | Reason> {
  if (!(await q.query("select 1 from public.trips where id = $1 and user_id = $2", [v.trip_id, userId])).rowCount) return "unknown_trip";
  const { rowCount } = await q.query(
    `insert into public.voice_entries (id, trip_id, spoken_at, text, parsed, parser, status, entry_ids) values ($1, $2, $3, $4, $5::jsonb, $6, $7, $8)
     on conflict (id) do update set parsed = excluded.parsed, parser = excluded.parser, status = excluded.status, entry_ids = excluded.entry_ids
     where voice_entries.trip_id = excluded.trip_id`,
    [v.id, v.trip_id, v.spoken_at, v.text, JSON.stringify(v.parsed ?? null), v.parser, v.status, v.entry_ids]);
  return rowCount ? "saved" : "taken";
}

async function saveProbe(q: Queryable, userId: string, p: z.infer<typeof probeOp>): Promise<"saved" | Reason> {
  if (p.trip_id && !(await q.query("select 1 from public.trips where id = $1 and user_id = $2", [p.trip_id, userId])).rowCount) return "unknown_trip";
  const { rowCount } = await q.query(
    `insert into public.probe_readings (id, user_id, trip_id, taken_at, lat, lon, profile, break_depth_ft, speed_at_ball_mph, surface_speed_mph, ball_depth_ft, entered_by)
     values ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11, $12)
     on conflict (id) do update set trip_id = excluded.trip_id, taken_at = excluded.taken_at, lat = excluded.lat, lon = excluded.lon, profile = excluded.profile,
       break_depth_ft = excluded.break_depth_ft, speed_at_ball_mph = excluded.speed_at_ball_mph, surface_speed_mph = excluded.surface_speed_mph, ball_depth_ft = excluded.ball_depth_ft
     where probe_readings.user_id = $2`,
    [p.id, userId, p.trip_id ?? null, p.taken_at, p.lat ?? null, p.lon ?? null, p.profile?.length ? JSON.stringify(p.profile) : null, p.break_depth_ft ?? null,
      p.speed_at_ball_mph ?? null, p.surface_speed_mph ?? null, p.ball_depth_ft ?? null, p.entered_by ?? "tap"]);
  if (!rowCount) return "taken";
  // Where the reading sits near one of the lake model's sample points, the model is checked against it.
  try {
    const maxMiles = Number((await q.query("select value from public.thresholds where name = 'model_check_max_miles'")).rows[0]?.value ?? 5);
    await recordProbeCheck(q, { taken_at: p.taken_at, lat: p.lat ?? null, lon: p.lon ?? null, break_ft: probeBreakFt({ break_depth_ft: p.break_depth_ft ?? null, profile: p.profile ?? null }) }, maxMiles);
  } catch (err) { console.error("no model check for a probe reading", err); }
  return "saved";
}

async function savePass(q: Queryable, userId: string, p: PassOp, now: Date, opts: SyncOptions): Promise<"saved" | "references_dropped" | Reason> {
  const trip = (await q.query("select port_id from public.trips where id = $1 and user_id = $2", [p.trip_id, userId])).rows[0];
  if (!trip) return "unknown_trip";

  // What the phone sent (the angler's probe reading, say) is kept as sent. What it did not send is
  // filled from the cache, when the pass is recent enough for the cache to still hold that hour.
  let snapshot: Record<string, unknown> = p.conditions_snapshot ?? {};
  if (opts.snapshot) {
    const started = new Date(p.started_at);
    const stored = (await q.query("select 1 from public.passes where id = $1", [p.id])).rowCount;
    if (!stored && now.getTime() - started.getTime() <= SNAPSHOT_MAX_AGE_HOURS * 3_600_000) {
      try { snapshot = { ...((await opts.snapshot(trip.port_id, started)) ?? {}), ...snapshot }; } catch (err) { console.error("no conditions snapshot for a pass", err); }
    }
  }

  const write = async (row: PassOp) => (await q.query(
    `insert into public.passes (id, trip_id, ${PASS_COLUMNS.join(", ")}, conditions_snapshot)
     values ($1, $2, ${PASS_COLUMNS.map((_, i) => `$${i + 3}`).join(", ")}, $${PASS_COLUMNS.length + 3}::jsonb)
     on conflict (id) do update set ${PASS_COLUMNS.map((c) => `${c} = excluded.${c}`).join(", ")},
       conditions_snapshot = case when passes.conditions_snapshot = '{}'::jsonb then excluded.conditions_snapshot else passes.conditions_snapshot end
     where passes.trip_id = excluded.trip_id`,
    [row.id, row.trip_id, ...PASS_COLUMNS.map((c) => row[c] ?? (c === "entered_by" ? "tap" : c === "ticked_bottom" ? false : null)), JSON.stringify(snapshot)])).rowCount;

  try {
    // No row changed: the id is a pass on some other trip, this angler's or not. It is left alone.
    if (!(await write(p))) return "taken";
    await tagJurisdiction(q, p);
    return "saved";
  } catch (err) {
    // A lure the catalog no longer has, or advice that was never stored. The pass is worth keeping without them.
    if ((err as { code?: string }).code !== "23503") throw err;
    const bare = { ...p };
    for (const ref of REFERENCES) {
      if (!bare[ref]) continue;
      const table = ref === "recommendation_id" ? "recommendations" : ref.endsWith("finish_id") ? "colorways" : "model_sizes";
      if (!(await q.query(`select 1 from public.${table} where id = $1`, [bare[ref]])).rowCount) bare[ref] = null;
    }
    if (!(await write(bare))) return "taken";
    await tagJurisdiction(q, p);
    return "references_dropped";
  }
}

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const NUMERIC = ["leader_in", "lure_depth_ft", "speed_mph", "lure_temp_f", "break_depth_ft", "water_depth_ft", "lead_ft", "weight_oz", "leadcore_colors", "diver_setting"] as const;

export interface TripSummary {
  id: string; port: string; started_at: string; ended_at: string | null; lines: string[];
  clarity: string | null; speed_source: string | null; notes: string | null; passes: number; hits: number;
}
export interface PassRow {
  id: string; line_name: string | null; started_at: string; ended_at: string; lure_type: string;
  lure_id: string | null; finish_id: string | null; attractor_id: string | null; attractor_finish_id: string | null;
  leader_in: number | null; lure_depth_ft: number | null; speed_mph: number | null; speed_source: string | null; lure_temp_f: number | null;
  break_depth_ft: number | null; water_depth_ft: number | null; clarity: string | null; sky: string | null; lat: number | null; lon: number | null;
  outcome: string; hit_at: string | null; species: string | null; notes: string | null; conditions_snapshot: Record<string, unknown>; recommendation_id: string | null;
  delivery_method: string | null; lead_ft: number | null; weight_oz: number | null; leadcore_colors: number | null; diver_model: string | null; diver_setting: number | null; board: string | null; board_position: string | null; ticked_bottom: boolean;
}

/** A trip with its passes in full, where the summary carries only their count. */
export type TripDetail = Omit<TripSummary, "passes"> & { passes: PassRow[] };

const TRIP_SELECT = `select t.id, p.name as port, t.started_at, t.ended_at, t.lines, t.clarity, t.speed_source, t.notes,
    (select count(*) from public.passes x where x.trip_id = t.id)::int as passes,
    (select count(*) from public.passes x where x.trip_id = t.id and x.outcome <> 'no_hit')::int as hits
  from public.trips t join public.ports p on p.id = t.port_id`;
const iso = (v: unknown) => (v === null || v === undefined ? null : new Date(v as string).toISOString());
const tripRow = (r: Record<string, unknown>): TripSummary => ({ ...(r as unknown as TripSummary), started_at: iso(r.started_at)!, ended_at: iso(r.ended_at) });

/** The angler's trips, newest first. */
export async function listTrips(q: Queryable, userId: string, limit = 100): Promise<TripSummary[]> {
  return (await q.query(`${TRIP_SELECT} where t.user_id = $1 order by t.started_at desc limit $2`, [userId, limit])).rows.map(tripRow);
}

/** One trip with its passes in the order they went down, or null when it is not this angler's. */
export async function getTrip(q: Queryable, userId: string, tripId: string): Promise<TripDetail | null> {
  if (!id.safeParse(tripId).success) return null;
  const trip = (await q.query(`${TRIP_SELECT} where t.user_id = $1 and t.id = $2`, [userId, tripId])).rows[0];
  if (!trip) return null;
  const { rows } = await q.query(
    `select id, ${PASS_COLUMNS.join(", ")}, conditions_snapshot from public.passes where trip_id = $1 order by started_at, created_at, id`, [tripId]);
  const passes = rows.map((r) => {
    const out: Record<string, unknown> = { ...r, started_at: iso(r.started_at), ended_at: iso(r.ended_at), hit_at: iso(r.hit_at) };
    for (const c of NUMERIC) out[c] = num(r[c]);
    return out as unknown as PassRow;
  });
  return { ...tripRow(trip), passes };
}
