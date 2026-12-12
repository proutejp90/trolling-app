import { bandFloor } from "./chart-math";
import { DEPTH_BAND_FT, SPEED_BAND_MPH, type DataNote, type DataPass, type DataTrip, type LogData } from "./log-stats";
import { TYPE_NAME } from "./reasons";
import type { Setup, TripState } from "./trip";

/**
 * The arithmetic behind the log screens (docs/LOG-SCREENS.md): the trip's info bar and rod
 * cards, Your log's last trip and season, Stats' depth by speed boxes, My data's rings and the
 * Notes page's order. All of it counts what the log holds; nothing here ranks a setup.
 */

/** The swap time the Down ring fills toward (section 8, question 1: a placeholder). Past it, the rod's card and the trip show an alert. */
export const SWAP_MINUTES = 45;
/** A hit sits "just under the break" when it is no more than this far below it. */
export const UNDER_BREAK_FT = 10;

export interface Range { min: number; max: number }
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const isHit = (p: DataPass) => p.outcome !== "no_hit";
const typeName = (t: string) => (TYPE_NAME as Record<string, string>)[t] ?? t;
const round2 = (v: number) => Math.round(v * 100) / 100;
const SPECIES_ORDER = ["chinook", "coho", "steelhead", "lake_trout", "brown_trout", "walleye", "other"];
const SPECIES_WORD: Record<string, string> = { chinook: "Chinook", coho: "Coho", steelhead: "Steelhead", lake_trout: "Lake trout", brown_trout: "Brown trout", walleye: "Walleye", other: "Other" };
/** "Chinook" for "chinook", "Lake trout" for "lake_trout"; anything unknown is "Other". */
export const speciesWord = (s: string | null) => SPECIES_WORD[s ?? "other"] ?? "Other";
const speciesKey = (s: string | null) => (s && SPECIES_WORD[s] ? s : "other");

// ---- On the water ----

/** Today's speed range from today's recommendation for this port: the spread's shared speed, or the span of its setups. */
export function todaysSpeedRange(rec: { engine: { spread_speed_mph: Range | null; setups: { speed_mph: Range }[] } } | null): Range | null {
  if (!rec) return null;
  if (rec.engine.spread_speed_mph) return rec.engine.spread_speed_mph;
  const s = rec.engine.setups;
  return s.length ? { min: Math.min(...s.map((x) => x.speed_mph.min)), max: Math.max(...s.map((x) => x.speed_mph.max)) } : null;
}

/** The boat's one speed: the phone's GPS, or the probe at the ball when the trip takes speed from it. Each falls back to the other. */
export function boatSpeed(source: string | null, gps: number | null, probe: { speed_at_ball_mph: number | null } | null | undefined): number | null {
  const atBall = probe?.speed_at_ball_mph ?? null;
  return source === "probe" ? atBall ?? gps : gps ?? atBall;
}

const fixed = (v: number) => (Math.round(v * 10) / 10).toFixed(1);
/** The info bar's line under the speed. Compared at the tenth of a mph the screen shows. */
export function speedLine(speed: number | null, range: Range | null, source: string | null): string {
  if (!range) return source === "probe" ? "Speed from the probe at the ball." : "Speed from the phone's GPS.";
  const head = `Today's range ${fixed(range.min)}–${fixed(range.max)} mph.`;
  if (speed === null) return head;
  const v = Number(fixed(speed));
  const pace = v > Number(fixed(range.max)) ? "a little fast" : v < Number(fixed(range.min)) ? "a little slow" : "on pace";
  return `${head} You're ${pace}.`;
}

/** The strip's small line under the speed (docs/TRIP-LINES-FIRST.md, 2): today's range, or the pace when outside it. None without a range. */
export function speedCellLine(speed: number | null, range: Range | null): string | null {
  if (!range) return null;
  const v = speed === null ? null : Number(fixed(speed));
  if (v !== null && v > Number(fixed(range.max))) return "A little fast";
  if (v !== null && v < Number(fixed(range.min))) return "A little slow";
  return `Range ${fixed(range.min)}–${fixed(range.max)}`;
}

/** The small track under the speed: today's range as a band and the boat as a tick, as fractions of the track. */
export function speedTrack(speed: number | null, range: Range | null): { from: number; to: number; tick: number | null } | null {
  if (!range) return null;
  const pad = Math.max(0.4, (range.max - range.min) / 2);
  const lo = range.min - pad, hi = range.max + pad, at = (v: number) => Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
  return { from: at(range.min), to: at(range.max), tick: speed === null ? null : at(speed) };
}

/** "5 ft under the break", "15 ft over the break", or nothing without a break to measure from. */
export function breakOffset(depth: number, brk: number | null | undefined): string | null {
  if (brk === null || brk === undefined) return null;
  const d = Math.round(depth - brk);
  return d === 0 ? "At the break" : `${Math.abs(d)} ft ${d > 0 ? "under" : "over"} the break`;
}

export const downMinutes = (startedAt: string, now: number) => Math.max(0, Math.floor((now - Date.parse(startedAt)) / 60_000));
/** How full the Down ring is: 0 when the rod goes down, 1 at the swap time and after. */
/** True once a rod has been down for the swap time. */
export const swapDue = (startedAt: string, now: number) => now - Date.parse(startedAt) >= SWAP_MINUTES * 60_000;
/** The alert line for the rods past the swap time, the longest down first; null when none is. */
export function swapAlert(lines: readonly { name: string; current: { started_at: string } | null }[], now: number): string | null {
  const due = lines.filter((l): l is { name: string; current: { started_at: string } } => l.current !== null && swapDue(l.current.started_at, now))
    .sort((a, b) => a.current.started_at.localeCompare(b.current.started_at));
  if (!due.length) return null;
  // The words change only when the rods due change, so a screen reader hears each alert once.
  const names = due.map((l) => l.name);
  return names.length === 1 ? `${names[0]} is past ${SWAP_MINUTES} min. Consider changing baits.` : `${names.slice(0, -1).join(", ")} and ${names.at(-1)} are past ${SWAP_MINUTES} min. Consider changing baits.`;
}
export const swapFraction = (startedAt: string, now: number) => Math.min(1, Math.max(0, (now - Date.parse(startedAt)) / (SWAP_MINUTES * 60_000)));

// ---- Your log ----

export interface TripTotal { trip: DataTrip; id: string; passes: number; hits: number; landed: number; squares: string[] }
/** Each trip's passes, hits and landed fish, newest first. `squares` is one species a landed fish, in the order they came. */
export function tripTotals(data: Pick<LogData, "trips" | "passes">): TripTotal[] {
  return [...data.trips].sort((a, b) => b.started_at.localeCompare(a.started_at)).map((trip) => {
    const mine = data.passes.filter((p) => p.trip_id === trip.id);
    const landed = mine.filter((p) => p.outcome === "landed").sort((a, b) => (a.hit_at ?? a.ended_at).localeCompare(b.hit_at ?? b.ended_at));
    return { trip, id: trip.id, passes: mine.length, hits: mine.filter(isHit).length, landed: landed.length, squares: landed.map((p) => speciesKey(p.species)) };
  });
}

export interface SeasonBar { hits: { id: string; hits: number }[]; landed: { species: string; count: number }[]; rate: number | null; passes: number; hitsTotal: number; landedTotal: number; trips: number; sentence: string }
/** The season under the last trip: hits a trip (oldest first), landed fish by species (most first), and the hit rate. */
export function seasonBar(totals: readonly TripTotal[]): SeasonBar {
  const oldest = [...totals].reverse();
  const passes = totals.reduce((s, t) => s + t.passes, 0), hits = totals.reduce((s, t) => s + t.hits, 0);
  const counts = new Map<string, number>();
  for (const t of totals) for (const sp of t.squares) counts.set(sp, (counts.get(sp) ?? 0) + 1);
  const landed = [...counts.entries()].map(([species, count]) => ({ species, count })).sort((a, b) => b.count - a.count || SPECIES_ORDER.indexOf(a.species) - SPECIES_ORDER.indexOf(b.species));
  const most = landed[0] ? ` Most landed: ${speciesWord(landed[0].species).toLowerCase()}.` : "";
  return {
    hits: oldest.map((t) => ({ id: t.id, hits: t.hits })), landed, rate: passes ? hits / passes : null, passes, hitsTotal: hits, landedTotal: landed.reduce((s, l) => s + l.count, 0), trips: totals.length,
    sentence: `${plural(hits, "hit")} from ${plural(passes, "pass", "passes")} over ${plural(totals.length, "trip")}.${most}`,
  };
}

export interface FishMark { id: string; depth: number; outcome: string; species: string | null; label: string }
/**
 * The last trip's "Where they were": each hit at its depth against the trip's latest break, and the
 * landed fish for "What caught fish". `summary` is said only when every hit sits within 10 ft under the break.
 */
export function lastTrip(data: Pick<LogData, "passes" | "probes">, tripId: string): { break_ft: number | null; fish: FishMark[]; summary: string | null; caught: DataPass[] } {
  const passes = data.passes.filter((p) => p.trip_id === tripId).sort((a, b) => (a.hit_at ?? a.ended_at).localeCompare(b.hit_at ?? b.ended_at));
  const probe = data.probes.filter((r) => r.trip_id === tripId && r.break_depth_ft !== null).sort((a, b) => b.taken_at.localeCompare(a.taken_at))[0];
  const fallback = [...passes].reverse().find((p) => p.break_depth_ft !== null)?.break_depth_ft ?? null;
  const break_ft = probe?.break_depth_ft ?? fallback;
  const fish = passes.filter((p): p is DataPass & { lure_depth_ft: number } => isHit(p) && p.lure_depth_ft !== null).map((p) => ({
    id: p.id, depth: p.lure_depth_ft, outcome: p.outcome, species: p.species,
    label: `${p.outcome === "landed" ? speciesWord(p.species) : p.outcome === "lost" ? "Lost" : "Hit"} · ${p.lure_depth_ft}`,
  }));
  const under = break_ft !== null && fish.length > 0 && fish.every((f) => f.depth >= break_ft && f.depth - break_ft <= UNDER_BREAK_FT);
  return { break_ft, fish, summary: under ? "All just under the break" : null, caught: passes.filter((p) => p.outcome === "landed") };
}

// ---- Stats ----

/** The ports in the log, the one with most passes first. */
export function portsByPasses(passes: readonly DataPass[]): string[] {
  const n = new Map<string, number>();
  for (const p of passes) n.set(p.port, (n.get(p.port) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([port]) => port);
}

export interface Box { depth: number; speed: number; passes: number; hits: number; rate: number }
const span = (values: number[], width: number) => { const lo = Math.min(...values), k = Math.round((Math.max(...values) - lo) / width); return Array.from({ length: k + 1 }, (_, i) => round2(lo + i * width)); };
export const depthBand = (d: number) => `${d}–${d + DEPTH_BAND_FT} ft`;
export const speedBand = (s: number) => `${s.toFixed(1)}–${(s + SPEED_BAND_MPH).toFixed(1)} mph`;

/**
 * Depth by speed at one port, from its passes: 10 ft rows, 0.2 mph columns (the bands the personal
 * results use). The best box has the most hits; ties go to fewer passes, then the shallower, then the slower.
 */
export function portGrid(all: readonly DataPass[], port: string): { depths: number[]; speeds: number[]; cells: Box[]; best: Box | null; bestLine: string | null; passes: number; hits: number; trips: number } {
  const here = all.filter((p) => p.port === port);
  const boxes = new Map<string, Box>();
  for (const p of here) {
    if (p.lure_depth_ft === null || p.speed_mph === null) continue;
    const depth = bandFloor(p.lure_depth_ft, DEPTH_BAND_FT), speed = round2(bandFloor(p.speed_mph, SPEED_BAND_MPH)), key = `${depth}/${speed}`;
    const b = boxes.get(key) ?? { depth, speed, passes: 0, hits: 0, rate: 0 };
    b.passes++; if (isHit(p)) b.hits++;
    b.rate = b.hits / b.passes;
    boxes.set(key, b);
  }
  const cells = [...boxes.values()].sort((a, b) => a.depth - b.depth || a.speed - b.speed);
  const best = [...cells].filter((c) => c.hits > 0).sort((a, b) => b.hits - a.hits || a.passes - b.passes || a.depth - b.depth || a.speed - b.speed)[0] ?? null;
  return {
    depths: cells.length ? span(cells.map((c) => c.depth), DEPTH_BAND_FT) : [], speeds: cells.length ? span(cells.map((c) => c.speed), SPEED_BAND_MPH) : [], cells, best,
    bestLine: best ? `Best: ${depthBand(best.depth)} at ${speedBand(best.speed)} · ${plural(best.hits, "hit")} in ${plural(best.passes, "pass", "passes")}` : null,
    passes: here.length, hits: here.filter(isHit).length, trips: new Set(here.map((p) => p.trip_id)).size,
  };
}

/** The gradient's stops (section 4): deep blue at 0%, blue at 20%, green at 33%, full green from 50%. Each is a theme token. */
const STOPS: [number, string][] = [[0, "--rate-0"], [0.2, "--rate-20"], [1 / 3, "--rate-33"], [0.5, "--rate-50"]];
/** A box's colour from its hit rate alone, mixed smoothly between the stops. No hits: null, the dark surface. */
export function gridColor(hits: number, passes: number): string | null {
  if (hits <= 0 || passes <= 0) return null;
  const rate = Math.min(1, hits / passes);
  for (let i = 0; i < STOPS.length; i++) {
    const [at, token] = STOPS[i]!;
    if (Math.abs(rate - at) < 1e-9 || (i === STOPS.length - 1 && rate >= at)) return `var(${token})`;
    const [nextAt, nextToken] = STOPS[i + 1] ?? [Infinity, token];
    if (rate > at && rate < nextAt) {
      const t = Math.round(((rate - at) / (nextAt - at)) * 100);
      return `color-mix(in oklab, var(${token}), var(${nextToken}) ${t}%)`;
    }
  }
  return `var(${STOPS[STOPS.length - 1]![1]})`;
}

export interface PodiumLure { key: string; lure_id: string | null; finish_id: string | null; name: string; hits: number; passes: number }
/** The three lures with most hits at the port (ties: fewer passes, then the name). Lures with no hits stay off it. */
export function podium(all: readonly DataPass[], port: string): PodiumLure[] {
  const by = new Map<string, PodiumLure & { finishes: Map<string, number> }>();
  for (const p of all.filter((x) => x.port === port)) {
    const key = p.lure_id ?? `${p.lure_type}:${p.lure_name_text ?? "none"}`;
    const name = p.lure_name ?? p.lure_name_text ?? `${typeName(p.lure_type)}, lure not recorded`;
    const g = by.get(key) ?? { key, lure_id: p.lure_id, finish_id: null, name, hits: 0, passes: 0, finishes: new Map() };
    g.passes++;
    if (isHit(p)) { g.hits++; if (p.finish_id) g.finishes.set(p.finish_id, (g.finishes.get(p.finish_id) ?? 0) + 1); }
    by.set(key, g);
  }
  return [...by.values()].filter((g) => g.hits > 0).sort((a, b) => b.hits - a.hits || a.passes - b.passes || a.name.localeCompare(b.name)).slice(0, 3)
    .map(({ finishes, ...g }) => ({ ...g, finish_id: [...finishes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null }));
}

/** The port's hits split by lure type, most first (ties: fewer passes, then the name), each as "9 of 17". */
export function typeBar(all: readonly DataPass[], port: string): { total: number; rows: { key: string; name: string; hits: number; passes: number; label: string }[] } {
  const by = new Map<string, { hits: number; passes: number }>();
  for (const p of all.filter((x) => x.port === port)) {
    const g = by.get(p.lure_type) ?? { hits: 0, passes: 0 };
    g.passes++; if (isHit(p)) g.hits++;
    by.set(p.lure_type, g);
  }
  const total = [...by.values()].reduce((s, g) => s + g.hits, 0);
  const rows = [...by.entries()].filter(([, g]) => g.hits > 0).map(([key, g]) => ({ key, name: typeName(key), ...g, label: `${g.hits} of ${total}` }))
    .sort((a, b) => b.hits - a.hits || a.passes - b.passes || a.name.localeCompare(b.name));
  return { total, rows };
}

/** Stats' season bar: passes, hours on the water (each ended trip, start to end), hits per hour, and today's definition of a hit. */
export function statsSeason(data: Pick<LogData, "trips" | "passes">): { passes: number; hits: number; trips: number; hours: number; perHour: number | null; sentence: string } {
  const hours = round2(data.trips.reduce((s, t) => s + (t.ended_at ? Math.max(0, Date.parse(t.ended_at) - Date.parse(t.started_at)) / 3_600_000 : 0), 0));
  const hits = data.passes.filter(isHit).length;
  return { passes: data.passes.length, hits, trips: data.trips.length, hours, perHour: hours > 0 ? hits / hours : null, sentence: `${plural(hits, "hit")} on ${plural(data.trips.length, "trip")}. A hit is a fish on, landed or not.` };
}

// ---- My data ----

/** A port's ring toward the floor where its own results count. */
export function ringState(passes: number, floor: number): { fraction: number; done: boolean; line: string } {
  const done = passes >= floor;
  return { fraction: floor > 0 ? Math.min(1, passes / floor) : 1, done, line: done ? "Counts now" : `${floor - passes} to go` };
}

/** Passes by trip, newest trip first, each trip's passes in the order they went down. Trips with no passes are left out. */
export function passesByTrip(data: Pick<LogData, "trips" | "passes">): { trip: DataTrip; passes: DataPass[] }[] {
  return [...data.trips].sort((a, b) => b.started_at.localeCompare(a.started_at))
    .map((trip) => ({ trip, passes: data.passes.filter((p) => p.trip_id === trip.id).sort((a, b) => a.started_at.localeCompare(b.started_at)) }))
    .filter((g) => g.passes.length > 0);
}

// ---- Notes ----

/** Pinned notes first, then the rest, each newest first. */
export function notesOrder(notes: readonly DataNote[]): { pinned: DataNote[]; recent: DataNote[] } {
  const newest = [...notes].sort((a, b) => b.written_at.localeCompare(a.written_at));
  return { pinned: newest.filter((x) => x.pinned), recent: newest.filter((x) => !x.pinned) };
}

export type NoteIcon = "port" | "pattern" | "trip" | "lure";
export const noteIcon = (n: Pick<DataNote, "subject_type">): NoteIcon => n.subject_type;

/** "Ludington · Oct 14": the note's port (a trip's own port for a trip note), then the day it was written. */
export function noteWhere(n: DataNote, trips: readonly DataTrip[], timeZone?: string): string {
  const port = n.port ?? (n.subject_type === "trip" ? trips.find((t) => t.id === n.subject_id)?.port ?? null : null);
  const day = new Date(n.written_at).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone });
  return port ? `${port} · ${day}` : day;
}

// The trip screen, lines first (docs/TRIP-LINES-FIRST.md).

/** Hours with nothing logged before the trip asks "Still out?" (section 5; the owner set 4, Dec 2026). */
export const TRIP_STALE_HOURS = 4;

/** The order crews set lines (section 3a): riggers, divers, the other rods, then flat lines. Read from the rod's name. */
export function setGroup(name: string): 1 | 2 | 3 | 4 {
  const n = name.toLowerCase();
  if (/rigger/.test(n)) return 1;
  if (/diver/.test(n)) return 2;
  if (/flat/.test(n)) return 4;
  return 3;
}
/** Rods in set order; inside a group they keep the order they came in. */
export const setOrder = <T extends { line: { name: string } }>(rows: readonly T[]): T[] =>
  rows.map((r, i) => ({ r, i })).sort((a, b) => setGroup(a.r.line.name) - setGroup(b.r.line.name) || a.i - b.i).map(({ r }) => r);

/** What Down puts in (section 3): today's setup for the rod, then its last, else nothing (the rod shows Set). */
/** Once the rod has run on this trip (`ran`), its last setup is what the angler chose, so it comes before today's. */
export const linesInSetup = (today: Setup | null, last: Setup | null, ran = false): Setup | null => (ran && last ? last : today ?? last ?? null);
/** The N in "All N down now": rods with a setup. Under two, the button is left out (0). */
export function allDownCount(setups: readonly (Setup | null)[]): number {
  const n = setups.filter(Boolean).length;
  return n >= 2 ? n : 0;
}

const latest = (times: readonly (string | null | undefined)[]) => times.filter((x): x is string => Boolean(x)).reduce((a, b) => (Date.parse(b) > Date.parse(a) ? b : a));
/**
 * The last thing the angler logged on the trip (section 5). A trip saved before `logged_at` existed falls back to what
 * the phone still holds: rods that went down, a hit, the probe, a rod turned on, else the start.
 */
/** Every rod up this long after some fishing, and the trip screen asks whether the day is done (docs/FISH-ON-SHEET.md, 4). */
export const END_NUDGE_MINUTES = 20;

export function lastLogged(t: TripState): string {
  if (t.logged_at) return t.logged_at;
  return latest([t.started_at, t.probe?.taken_at, ...t.lines.flatMap((l) => [l.current?.started_at, l.hit?.at, l.added_at])]);
}
/** The trip has gone the stale hours with nothing logged, counted from I'm still out when that was tapped later. */
export function staleTrip(t: TripState, now: number, stillOutAt: string | null): { since: string } | null {
  if (t.ended_at) return null;
  const since = lastLogged(t);
  const from = stillOutAt && Date.parse(stillOutAt) > Date.parse(since) ? Date.parse(stillOutAt) : Date.parse(since);
  return now - from >= TRIP_STALE_HOURS * 3_600_000 ? { since } : null;
}
const dayKey = (ms: number, timeZone?: string) => new Date(ms).toLocaleDateString("en-CA", { timeZone });
const daysAgo = (iso: string, now: number, timeZone?: string) => (Date.parse(dayKey(now, timeZone)) - Date.parse(dayKey(Date.parse(iso), timeZone))) / 86_400_000;
/** "Still out?" today, "Still out from yesterday?", or the weekday the trip started. */
export function stillOutTitle(startedAt: string, now: number, timeZone?: string): string {
  const d = daysAgo(startedAt, now, timeZone);
  if (d <= 0) return "Still out?";
  if (d === 1) return "Still out from yesterday?";
  return `Still out from ${new Date(startedAt).toLocaleDateString("en-US", { weekday: "long", timeZone })}?`;
}
/** A time on the card: the clock alone today, with the short weekday before that. */
export function endAtLabel(iso: string, now: number, timeZone?: string): string {
  const time = new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone });
  return daysAgo(iso, now, timeZone) <= 0 ? time : `${new Date(iso).toLocaleDateString("en-US", { weekday: "short", timeZone })} ${time}`;
}
