/**
 * The trip as the phone holds it. Every tap is a pure step from one state to the next, and each
 * step queues the entries the server needs. Nothing here touches the network, storage or the
 * clock, so a whole day on the water can be replayed in a test.
 *
 * A line that is down is only on the phone. Its pass is queued when it comes up or gets hit,
 * because a pass is stored with its outcome.
 */

import type { Delivery } from "@recommender/engine";

export type LureType = "spoon" | "flasher_fly" | "meat_rig" | "plug" | "crankbait" | "crawler_harness";
export type Clarity = "clear" | "stained" | "murky" | "unknown";
export type SpeedSource = "gps" | "probe";
export type Outcome = "no_hit" | "hit" | "landed" | "lost";
export interface Position { lat: number; lon: number }

/** What is on a line: the part the angler chooses. */
export interface Setup {
  lure_type: LureType;
  lure_id: string | null; finish_id: string | null; attractor_id: string | null; attractor_finish_id: string | null;
  leader_in: number | null; lure_depth_ft: number; speed_mph: number;
  water_depth_ft?: number | null; break_depth_ft?: number | null;
  recommendation_id?: string | null;
  /** A lure the catalog lacks, in the angler's own words. Set only when no catalog lure is picked. */
  lure_name_text?: string | null; lure_size_text?: string | null; lure_color_text?: string | null;
  /** How the rig was set, when it was said ("150 back", "a 3 setting"): kept as said, alongside the depth. */
  rig_setting?: { back_ft: number | null; diver_setting: number | null; copper_ft: number | null; leadcore_colors: number | null } | null;
  /** How the lure got to depth (docs/LAKES-WALLEYE-SPEC.md, section 7). Empty on every salmon and trout pass. */
  delivery_method?: Delivery["delivery_method"] | null; lead_ft?: number | null; weight_oz?: number | null; leadcore_colors?: number | null;
  diver_model?: string | null; diver_setting?: number | null; board?: Delivery["board"]; board_position?: Delivery["board_position"];
  /** The lure ticked bottom: the water depth then is kept as a measured dive depth. */
  ticked_bottom?: boolean;
}
export type EnteredBy = "tap" | "voice";
export interface ActivePass extends Setup { id: string; started_at: string; lat: number | null; lon: number | null; probe?: (ProbeReading & { taken_at: string }) | null; entered_by?: EnteredBy }

export interface TripOp { type: "trip"; id: string; port: string; started_at: string; ended_at: string | null; lines: string[]; clarity: Clarity | null; speed_source: SpeedSource | null; setup_id?: string }
export interface PassOp extends Setup {
  type: "pass"; id: string; trip_id: string; line_name: string; started_at: string; ended_at: string;
  speed_source: SpeedSource | null; clarity: Clarity | null; lat: number | null; lon: number | null;
  outcome: Outcome; hit_at: string | null; species: string | null;
  /** A fish's weight, when it was said. */
  weight_lb?: number | null;
  entered_by?: EnteredBy;
  /** The angler's latest probe reading when the pass went down, if there was one. The server adds wind, sky and water from its cache. */
  conditions_snapshot?: { probe: ProbeReading & { taken_at: string } };
}
export interface PassDeleteOp { type: "pass_delete"; id: string }
/** What the angler measured: the break alone, or temperature at up to six depths, with speed at the ball. */
export interface ProbeReading {
  break_depth_ft: number | null; profile: { depth_ft: number; temp_f: number }[] | null;
  speed_at_ball_mph: number | null; ball_depth_ft: number | null; surface_speed_mph: number | null;
}
export interface ProbeOp extends ProbeReading { type: "probe"; id: string; trip_id: string; taken_at: string; lat: number | null; lon: number | null; entered_by?: EnteredBy }
/** A note in the angler's own words, on a port, a lure, a trip, or standing alone as a pattern. */
export interface NoteOp { type: "note"; id: string; subject_type: "port" | "lure" | "trip" | "pattern"; port: string | null; subject_id: string | null; body: string; pinned: boolean; written_at: string }
export interface ProbeDeleteOp { type: "probe_delete"; id: string }
export interface NoteDeleteOp { type: "note_delete"; id: string }
/**
 * What was said on a trip, as text, with what it was understood as and the entries it made (docs/VOICE-AND-RECAP.md).
 * Audio is never kept. Upserted by id: a sentence parsed later, or undone, is sent again with its new status.
 */
export interface VoiceOp {
  type: "voice"; id: string; trip_id: string; spoken_at: string; text: string;
  parsed: unknown; parser: "device" | "model"; status: "saved" | "needs_fix" | "pending_parse" | "kept_as_note" | "undone"; entry_ids: string[];
}
export type Op = TripOp | PassOp | PassDeleteOp | ProbeOp | ProbeDeleteOp | NoteOp | NoteDeleteOp | VoiceOp;

export interface LineState {
  name: string;
  /** The pass in the water, if the line is down. */
  current: ActivePass | null;
  /** The last setup run on this line: the defaults for the next one. */
  last: Setup | null;
  /** A hit waiting for "landed or lost", with the pass as it was so the hit can be undone. */
  hit: { at: string; pass: ActivePass; entry: PassOp } | null;
  /** Turned off mid-trip with Edit rods (docs/TRIP-EDIT-RODS.md). It stays on the trip, so its passes and its name are kept, but no screen shows it. */
  off?: boolean;
  /** It has gone down on this trip, so its last setup is what the angler ran, not a starting point (docs/TRIP-LINES-FIRST.md, 3). */
  ran?: boolean;
  /** When Edit rods last turned it on: rods added mid-trip sit at the top of the list, newest first (docs/TRIP-EDIT-RODS.md, 4). */
  added_at?: string;
}
export interface TripState {
  id: string; port: string; started_at: string; ended_at: string | null;
  clarity: Clarity | null; speed_source: SpeedSource | null;
  /** The boat setup the trip started from (docs/SETUP-FLOW-SPEC.md), when one was picked. */
  setup_id?: string;
  water_depth_ft: number | null; break_depth_ft: number | null;
  /** Running counts for the summary, kept here because synced entries leave the queue. */
  tally: { passes: number; hits: number; landed: number };
  /** The latest probe reading on this trip. Each new pass copies it. */
  probe?: (ProbeReading & { taken_at: string }) | null;
  lines: LineState[];
  /** When the angler last logged something: a pass, a hit, a note or a probe reading (docs/TRIP-LINES-FIRST.md, 5). A sync or GPS never sets it. */
  last_logged_at?: string;
  /** When "I'm still out" was last tapped on a trip left open. */
  still_out_at?: string;
}
export interface LogState {
  trip: TripState | null;
  /** Entries not yet confirmed by the server, oldest first. */
  outbox: Op[];
  /** Entries the server would not take, kept so they are not silently lost. */
  refused: { op: Op; reason: string }[];
  /** The last thing said, for its Undo and for "No, that was the starboard rigger" (src/lib/voice/apply.ts). */
  voiceLast?: VoiceLast | null;
  /** Sentences said with no signal that the phone could not place: parsed when the signal is back, at the time they were said. */
  voicePending?: PendingVoice[];
}
export interface VoiceLast {
  op: VoiceOp; at: string;
  /** The trip just before, and just after: Undo and a correction act only while nothing else has changed it. */
  before: TripState; after: TripState;
  /** What it was understood as, so a correction can apply it again on another line. */
  actions: unknown[];
}
export interface PendingVoice { id: string; trip_id: string; text: string; spoken_at: string; lat: number | null; lon: number | null }

/** A mistaken Fish on can be reversed for this long. */
export const UNDO_SECONDS = 30;
export const emptyLog = (): LogState => ({ trip: null, outbox: [], refused: [] });

const tripOp = (t: TripState): TripOp => ({ type: "trip", id: t.id, port: t.port, started_at: t.started_at, ended_at: t.ended_at, lines: t.lines.map((l) => l.name), clarity: t.clarity, speed_source: t.speed_source, ...(t.setup_id ? { setup_id: t.setup_id } : {}) });
const withLine = (t: TripState, index: number, line: LineState): TripState => ({ ...t, lines: t.lines.map((l, i) => (i === index ? line : l)) });
const count = (t: TripState, passes: number, hits = 0, landed = 0): TripState => ({ ...t, tally: { passes: t.tally.passes + passes, hits: t.tally.hits + hits, landed: t.tally.landed + landed } });
/** Marks the trip as logged on at `at`; an earlier time than the latest leaves it. */
const logged = (t: TripState, at: string): TripState => (t.last_logged_at && Date.parse(t.last_logged_at) >= Date.parse(at) ? t : { ...t, last_logged_at: at });
/** When the angler last logged something on the trip, or its start. A trip saved before this is read from what it still holds. */
export function lastLogged(t: TripState): string {
  if (t.last_logged_at) return t.last_logged_at;
  const times = [t.started_at, t.probe?.taken_at, ...t.lines.flatMap((l) => [l.current?.started_at, l.hit?.at])].filter((x): x is string => Boolean(x));
  return times.reduce((a, b) => (Date.parse(b) > Date.parse(a) ? b : a));
}
/** "I'm still out" on a trip left open: the card stays away until the stale time passes again. Nothing is logged. */
export const stillOut = (s: LogState, at: string): LogState => (s.trip && !s.trip.ended_at ? { ...s, trip: { ...s.trip, still_out_at: at } } : s);
const setupOf = (p: Setup): Setup => ({
  lure_type: p.lure_type, lure_id: p.lure_id, finish_id: p.finish_id, attractor_id: p.attractor_id, attractor_finish_id: p.attractor_finish_id, leader_in: p.leader_in,
  lure_depth_ft: p.lure_depth_ft, speed_mph: p.speed_mph, water_depth_ft: p.water_depth_ft ?? null, break_depth_ft: p.break_depth_ft ?? null, recommendation_id: p.recommendation_id ?? null,
  ...(p.lure_name_text ? { lure_name_text: p.lure_name_text, lure_size_text: p.lure_size_text ?? null, lure_color_text: p.lure_color_text ?? null } : {}),
  ...(p.rig_setting ? { rig_setting: p.rig_setting } : {}),
  ...(p.delivery_method ? {
    delivery_method: p.delivery_method, lead_ft: p.lead_ft ?? null, weight_oz: p.weight_oz ?? null, leadcore_colors: p.leadcore_colors ?? null,
    diver_model: p.diver_model ?? null, diver_setting: p.diver_setting ?? null, board: p.board ?? null, board_position: p.board_position ?? null,
  } : {}),
  ...(p.ticked_bottom ? { ticked_bottom: true } : {}),
});

function entry(t: TripState, line: LineState, pass: ActivePass, endedAt: string, outcome: Outcome, where?: Position | null): PassOp {
  return {
    type: "pass", id: pass.id, trip_id: t.id, line_name: line.name, started_at: pass.started_at, ended_at: endedAt, ...setupOf(pass),
    speed_source: t.speed_source, clarity: t.clarity, lat: where?.lat ?? pass.lat, lon: where?.lon ?? pass.lon,
    outcome, hit_at: outcome === "no_hit" ? null : endedAt, species: null,
    ...(pass.entered_by === "voice" ? { entered_by: "voice" as const } : {}),
    ...(pass.probe ? { conditions_snapshot: { probe: pass.probe } } : {}),
  };
}

export function startTrip(s: LogState, input: { port: string; lines: string[]; clarity: Clarity | null; speed_source: SpeedSource | null; setup_id?: string | null }, at: string, newId: () => string): LogState {
  const trip: TripState = {
    ...(input.setup_id ? { setup_id: input.setup_id } : {}),
    id: newId(), port: input.port, started_at: at, ended_at: null, clarity: input.clarity, speed_source: input.speed_source, water_depth_ft: null, break_depth_ft: null, tally: { passes: 0, hits: 0, landed: 0 },
    lines: input.lines.map((name) => ({ name, current: null, last: null, hit: null })),
  };
  return { ...s, trip, outbox: [...s.outbox, tripOp(trip)] };
}

/**
 * Loads a recommendation's setups onto the lines as their starting point. Nothing goes in the
 * water: each line offers its setup, one tap from going down. A line that already has one keeps it.
 */
export function presetLines(s: LogState, setups: Setup[]): LogState {
  const t = s.trip;
  if (!t || t.ended_at || !setups.length) return s;
  let next = 0;
  const lines = t.lines.map((l) => (l.current || l.last || next >= setups.length ? l : { ...l, last: setupOf(setups[next++]!) }));
  return { ...s, trip: { ...t, lines } };
}

/**
 * Edit rods' Done, rods turned on (docs/TRIP-EDIT-RODS.md, section 5). A rod new to the trip joins up, with its starting
 * setup waiting as its last; one turned off earlier comes back on its own line, starting from the setup passed in (today's)
 * and keeping its last setup only when there is none. The trip is re-sent so the server's list of the day's rods follows.
 */
export function addLines(s: LogState, adds: { name: string; start: Setup | null }[], at: string): LogState {
  const t = s.trip;
  if (!t || t.ended_at) return s;
  let lines = t.lines, changed = false;
  for (const { name, start } of adds) {
    const i = lines.findIndex((l) => l.name === name);
    if (i >= 0 && !lines[i]!.off) continue;
    changed = true;
    lines = i >= 0
      ? lines.map((l, k) => (k === i ? { ...l, off: false, added_at: at, last: start ? setupOf(start) : l.last } : l))
      : [...lines, { name, current: null, last: start ? setupOf(start) : null, hit: null, added_at: at }];
  }
  if (!changed) return s;
  const next = { ...t, lines };
  return { ...s, trip: next, outbox: [...s.outbox, tripOp(next)] };
}

/**
 * Edit rods' Done, rods turned off. A rod that is down comes up with no hit at `at`, as Pull no hit does, then is marked
 * off. A rod with a hit waiting for landed or lost is refused and left as it is. Its passes stay in the log.
 */
export function removeLines(s: LogState, names: string[], at: string): LogState {
  let t = s.trip;
  if (!t || t.ended_at) return s;
  let outbox = s.outbox, changed = false;
  for (const name of names) {
    const i = t.lines.findIndex((l) => l.name === name);
    const line = t.lines[i];
    if (!line || line.off || line.hit) continue;
    changed = true;
    if (line.current) { outbox = [...outbox, entry(t, line, line.current, at, "no_hit")]; t = logged(count(t, 1), at); }
    t = withLine(t, i, { ...line, current: null, off: true });
  }
  if (!changed) return s;
  return { ...s, trip: t, outbox: [...outbox, tripOp(t)] };
}

/** The rods on the trip now, with their place in `lines` (every step takes that index). */
export const linesOn = (t: TripState) => t.lines.map((line, index) => ({ line, index })).filter(({ line }) => !line.off);

/** Clarity and where speed is read from are asked once per trip and can be changed at any time. Later passes carry the new answer. */
export function editTrip(s: LogState, change: { clarity?: Clarity | null; speed_source?: SpeedSource | null }): LogState {
  const t = s.trip;
  if (!t || t.ended_at) return s;
  const next = { ...t, ...change };
  if (next.clarity === t.clarity && next.speed_source === t.speed_source) return s;
  return { ...s, trip: next, outbox: [...s.outbox, tripOp(next)] };
}

/** Puts a setup on a line. If the line was down, that pass ends as a miss first. */
export function setLine(s: LogState, index: number, setup: Setup, at: string, newId: () => string, where?: Position | null, by: EnteredBy = "tap"): LogState {
  const t = s.trip, line = t?.lines[index];
  if (!t || !line || t.ended_at) return s;
  const outbox = line.current ? [...s.outbox, entry(t, line, line.current, at, "no_hit")] : s.outbox;
  // Water and break depth carry forward from the last value entered, on any line.
  const water = setup.water_depth_ft ?? t.water_depth_ft, brk = setup.break_depth_ft ?? t.break_depth_ft;
  const chosen = setupOf({ ...setup, water_depth_ft: water, break_depth_ft: brk });
  const current: ActivePass = { ...chosen, id: newId(), started_at: at, lat: where?.lat ?? null, lon: where?.lon ?? null, ...(t.probe ? { probe: t.probe } : {}), ...(by === "voice" ? { entered_by: by } : {}) };
  return { ...s, outbox, trip: { ...withLine(logged(count(t, line.current ? 1 : 0), at), index, { ...line, current, last: chosen, ran: true }), water_depth_ft: water, break_depth_ft: brk } };
}

/** "All N down now" (docs/TRIP-LINES-FIRST.md, 3): every rod named goes down at the same time, each with its own setup. */
export const linesDown = (s: LogState, rods: readonly { index: number; setup: Setup }[], at: string, newId: () => string, where?: Position | null): LogState =>
  rods.reduce((now, { index, setup }) => setLine(now, index, setup, at, newId, where), s);

/**
 * The lure on a line that is down ticked bottom (docs/LAKES-WALLEYE-SPEC.md, 7): the pass is marked, and it keeps the
 * water depth at that moment and the feet of line out. With all three the server keeps a measured dive depth.
 */
export function tickBottom(s: LogState, index: number, at: { water_depth_ft: number; lead_ft: number }): LogState {
  const t = s.trip, line = t?.lines[index];
  if (!t || !line?.current || t.ended_at) return s;
  const current: ActivePass = { ...line.current, ticked_bottom: true, water_depth_ft: at.water_depth_ft, lead_ft: at.lead_ft, delivery_method: line.current.delivery_method ?? "flat_line" };
  return { ...s, trip: { ...withLine(t, index, { ...line, current }), water_depth_ft: at.water_depth_ft } };
}

/**
 * Saves a probe reading. It is queued for the server, where it sets the depth of the angler's
 * next recommendation, and it rides along on every pass that goes down after it. The break also
 * becomes the trip's carried-forward break depth.
 */
export function addProbe(s: LogState, reading: ProbeReading, at: string, newId: () => string, where?: Position | null, by: EnteredBy = "tap"): LogState {
  const t = s.trip;
  if (!t || t.ended_at) return s;
  const hasProfile = Boolean(reading.profile?.length);
  // A break, a temperature profile, or a speed at the ball alone ("Speed at the ball is 2.4").
  if (reading.break_depth_ft === null && !hasProfile && reading.speed_at_ball_mph === null) return s;
  const clean: ProbeReading = { ...reading, profile: hasProfile ? [...reading.profile!].sort((a, b) => a.depth_ft - b.depth_ft).slice(0, 6) : null };
  const op: ProbeOp = { type: "probe", id: newId(), trip_id: t.id, taken_at: at, lat: where?.lat ?? null, lon: where?.lon ?? null, ...clean, ...(by === "voice" ? { entered_by: by } : {}) };
  return { ...s, outbox: [...s.outbox, op], trip: { ...logged(t, at), probe: { ...clean, taken_at: at }, break_depth_ft: clean.break_depth_ft ?? t.break_depth_ft } };
}

/** Queues a note. It needs no trip, and it leaves the lines exactly as they are: writing one never interrupts logging. */
export function addNote(s: LogState, note: { about: { kind: "port"; port: string } | { kind: "lure"; lure_id: string } | { kind: "trip"; trip_id: string } | { kind: "pattern" }; body: string; pinned: boolean }, at: string, newId: () => string): LogState {
  const body = note.body.trim().slice(0, 4000);
  if (!body) return s;
  const a = note.about;
  const op: NoteOp = {
    type: "note", id: newId(), subject_type: a.kind, port: a.kind === "port" ? a.port : null,
    subject_id: a.kind === "lure" ? a.lure_id : a.kind === "trip" ? a.trip_id : null, body, pinned: note.pinned, written_at: at,
  };
  // Written during a trip, it is something the angler logged on it.
  return { ...s, outbox: [...s.outbox, op], ...(s.trip && !s.trip.ended_at ? { trip: logged(s.trip, at) } : {}) };
}

/** Brings a line up with no hit. */
export function pull(s: LogState, index: number, at: string, by: EnteredBy = "tap"): LogState {
  const t = s.trip, line = t?.lines[index];
  if (!t || !line?.current) return s;
  return { ...s, outbox: [...s.outbox, { ...entry(t, line, line.current, at, "no_hit"), ...(by === "voice" ? { entered_by: by } : {}) }], trip: withLine(logged(count(t, 1), at), index, { ...line, current: null }) };
}

export function fishOn(s: LogState, index: number, at: string, where?: Position | null, by: EnteredBy = "tap"): LogState {
  const t = s.trip, line = t?.lines[index];
  if (!t || !line?.current) return s;
  const hit = { ...entry(t, line, line.current, at, "hit", where), ...(by === "voice" ? { entered_by: by } : {}) };
  return { ...s, outbox: [...s.outbox, hit], trip: withLine(logged(count(t, 1, 1), at), index, { ...line, current: null, hit: { at, pass: line.current, entry: hit } }) };
}

/** Within 30 seconds of a Fish on: the hit is removed and the line is back down as it was. */
export function undoHit(s: LogState, index: number, now: string): LogState {
  const t = s.trip, line = t?.lines[index];
  if (!t || !line?.hit || line.current) return s;
  if (Date.parse(now) - Date.parse(line.hit.at) > UNDO_SECONDS * 1000) return s;
  return { ...s, outbox: [...s.outbox, { type: "pass_delete", id: line.hit.pass.id }], trip: withLine(count(t, -1, -1), index, { ...line, current: line.hit.pass, hit: null }) };
}

/** The second tap after a Fish on. */
export function resolveHit(s: LogState, index: number, outcome: "landed" | "lost", species: string | null, extra: { weight_lb?: number | null; entered_by?: EnteredBy } = {}): LogState {
  const t = s.trip, line = t?.lines[index];
  if (!t || !line?.hit) return s;
  return { ...s, outbox: [...s.outbox, { ...line.hit.entry, outcome, species, ...(extra.weight_lb ? { weight_lb: extra.weight_lb } : {}), ...(extra.entered_by === "voice" ? { entered_by: "voice" as const } : {}) }], trip: withLine(count(t, 0, 0, outcome === "landed" ? 1 : 0), index, { ...line, hit: null }) };
}

/** Leaves the hit as a hit, with no word on whether the fish was landed. */
export function dismissHit(s: LogState, index: number): LogState {
  const t = s.trip, line = t?.lines[index];
  return t && line?.hit ? { ...s, trip: withLine(t, index, { ...line, hit: null }) } : s;
}

/**
 * Any line still down closes as a miss. The trip stays on screen for its summary until finishTrip. `at` can be in the
 * past, for a trip left open (docs/TRIP-LINES-FIRST.md, 5): no pass ends before it started, and the trip ends no
 * earlier than its last pass does.
 */
export function endTrip(s: LogState, at: string): LogState {
  const t = s.trip;
  if (!t || t.ended_at) return s;
  const later = (a: string, b: string) => (Date.parse(b) > Date.parse(a) ? b : a);
  const closing = t.lines.filter((l) => l.current).map((l) => entry(t, l, l.current!, later(at, l.current!.started_at), "no_hit"));
  const ended: TripState = { ...count(t, closing.length), ended_at: closing.reduce((end, p) => later(end, p.ended_at), later(at, t.started_at)), lines: t.lines.map((l) => ({ ...l, current: null, hit: null })) };
  return { ...s, trip: ended, outbox: [...s.outbox, ...closing, tripOp(ended)] };
}

/** Puts an edit or a removal made from history or My data on the queue, behind whatever is already waiting. */
export const queue = (s: LogState, op: Op): LogState => ({ ...s, outbox: [...s.outbox, op] });
export const finishTrip = (s: LogState): LogState => ({ ...s, trip: null });

/** The one-screen summary. */
export function summary(s: LogState): { passes: number; hits: number; landed: number; hours: number } {
  const t = s.trip;
  if (!t) return { passes: 0, hits: 0, landed: 0, hours: 0 };
  const end = Date.parse(t.ended_at ?? t.started_at);
  return { ...t.tally, hours: Math.round(((end - Date.parse(t.started_at)) / 3_600_000) * 10) / 10 };
}

/**
 * Takes the server's answers for the entries that were sent. Saved entries leave the queue;
 * refused ones are set aside. Entries queued while the request was out stay, in order.
 */
export function ackOps(s: LogState, sent: Op[], results: { status: string; reason?: string }[]): LogState {
  const done = new Set<Op>(), refused = [...s.refused];
  sent.forEach((op, i) => {
    const r = results[i];
    if (!r) return;
    done.add(op);
    if (r.status !== "saved") refused.push({ op, reason: r.reason ?? "refused" });
  });
  return { ...s, outbox: s.outbox.filter((op) => !done.has(op)), refused };
}
