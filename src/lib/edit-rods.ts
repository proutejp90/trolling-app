/**
 * Edit rods mid-trip (docs/TRIP-EDIT-RODS.md): the arithmetic behind the Rods on this trip sheet, the starting setup a
 * rod turned on gets, and the quiet line after Done. Pure, so the screens stay thin.
 */
import { rodLabel, rodLineNames, type RodRow, type SpreadLine } from "@recommender/engine";
import type { Recommendation } from "@/server/recommend";
import { setupsForTrip } from "./last-rec";
import type { LineState, Setup, TripState } from "./trip";
import { LINE_NAMES } from "./trip-view";

export type RodKind = "rigger" | "diver" | "board" | "weighted" | "flat";

/** Which drawing a rod gets, from the words in its name. */
export function rodIconFor(name: string): RodKind {
  const n = name.toLowerCase();
  if (/rigger|swr|secret/.test(n)) return "rigger";
  if (/diver|torpedo/.test(n)) return "diver";
  if (/board/.test(n)) return "board";
  if (/lead core|copper/.test(n)) return "weighted";
  return "flat";
}

export interface SheetRod {
  name: string;
  /** On the trip before the sheet opened. */
  on: boolean;
  /** When its pass went down, if it is down. */
  down_since: string | null;
  /** A hit waiting for landed or lost: it can't be turned off. */
  hit: boolean;
}

/**
 * Every rod the sheet lists, in My boat's order. Names on the trip that aren't on the boat (a trip started with
 * "Pick lines one by one") follow. A boat with no rods set up lists the trip's names, then the app's default names.
 */
export function sheetRods(trip: TripState, boatNames: readonly string[]): SheetRod[] {
  const base = boatNames.length ? boatNames : [...trip.lines.map((l) => l.name), ...LINE_NAMES];
  const names = [...new Set([...base, ...trip.lines.map((l) => l.name)])];
  return names.map((name) => {
    const line = trip.lines.find((l) => l.name === name);
    return { name, on: Boolean(line && !line.off), down_since: line && !line.off ? line.current?.started_at ?? null : null, hit: Boolean(line?.hit) };
  });
}

export type StatusTone = "ink-2" | "ink-3" | "warn" | "lume";
/** The one status line under a rod's name, for what it is now and what Done will do to it. */
export function rodStatus(rod: SheetRod, wantOn: boolean, now: number): { text: string; tone: StatusTone; icon: "warn" | "plus" | null } {
  if (rod.hit) return { text: "Finish the hit first", tone: "warn", icon: "warn" };
  if (rod.on && !wantOn) return rod.down_since ? { text: "Comes up with no hit at Done", tone: "warn", icon: "warn" } : { text: "Off this trip at Done", tone: "ink-3", icon: null };
  if (!rod.on && wantOn) return { text: "You'll set its bait next", tone: "lume", icon: "plus" };
  if (!rod.on) return { text: "Off this trip", tone: "ink-3", icon: null };
  if (rod.down_since) return { text: `Down · ${Math.max(0, Math.floor((now - Date.parse(rod.down_since)) / 60_000))} min`, tone: "ink-2", icon: null };
  return { text: "Up", tone: "ink-2", icon: null };
}

/** What Done does: the rods to turn off and the rods to turn on, each in the sheet's order. */
export function sheetChanges(rods: readonly SheetRod[], want: Readonly<Record<string, boolean>>): { off: string[]; on: string[] } {
  return {
    off: rods.filter((r) => r.on && want[r.name] === false && !r.hit).map((r) => r.name),
    on: rods.filter((r) => !r.on && want[r.name] === true).map((r) => r.name),
  };
}

/**
 * The setup today's recommendation gives a rod, by its trip name: the spread puts one setup on each of the boat's
 * rods, in the boat's order, and the rod's depth is the spread's; a walleye line carries its delivery record. Null when the spread leaves the rod spare, or there
 * is no spread for this boat.
 */
export function todaysSetupFor(name: string, rec: Pick<Recommendation, "recommendation_id" | "engine" | "spread"> | null, rows: readonly RodRow[]): Setup | null {
  if (!rec?.spread?.length || !rows.length) return null;
  const names = rodLineNames(rows);
  const labels = rows.flatMap((r) => Array.from({ length: Math.max(0, r.count) }, () => rodLabel(r)));
  const at = names.indexOf(name);
  if (at < 0) return null;
  // The spread lists its lines in the boat's rod order; each takes the next rod with its label.
  let from = 0;
  let mine: SpreadLine | null = null;
  for (const line of rec.spread) {
    const k = labels.findIndex((l, i) => i >= from && l === line.rod);
    if (k < 0) continue;
    if (k === at) { mine = line; break; }
    from = k + 1;
  }
  if (!mine) return null;
  const k = rec.engine.setups.findIndex((s) => s.rank === mine.setup_rank);
  const setup = setupsForTrip(rec)[k];
  if (!setup) return null;
  // A walleye spread's line says how it gets down, with a lead only from the angler's own depths (docs/TRIP-LINES-FIRST.md, 9).
  const d = mine.delivery;
  return { ...setup, lure_depth_ft: mine.depth_ft, ...(d ? { ...d, lead_ft: mine.lead?.feet_out ?? d.lead_ft ?? null } : {}) };
}

/** "Port diver", "Port diver and Starboard lead core", "A, B and C". */
export const joinNames = (names: readonly string[]) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** The quiet line after Done: what came up with no hit, and what was taken off while up. Null when nothing went off. */
export function cameUpLine(cameUp: readonly string[], offUp: readonly string[]): string | null {
  const parts: string[] = [];
  if (cameUp.length) parts.push(`${joinNames(cameUp)} came up, no hit. ${cameUp.length === 1 ? "Its" : "Their"} passes are saved.`);
  if (offUp.length) parts.push(`${joinNames(offUp)} ${offUp.length === 1 ? "is" : "are"} off this trip.`);
  return parts.length ? parts.join(" ") : null;
}

/** How long a rod added mid-trip reads "Just down" after it goes in. */
export const JUST_DOWN_MS = 60_000;

/**
 * The trip's rods in screen order: rods added mid-trip (or turned off and on again) at the top for the rest of the trip,
 * newest first; the rods the trip started with under them, in their own order. The rod list and the Fish on pads both use it.
 */
export function rodOrder<T extends { line: LineState }>(rows: readonly T[]): T[] {
  const added = rows.filter(({ line }) => line.added_at).sort((a, b) => Date.parse(b.line.added_at!) - Date.parse(a.line.added_at!));
  return [...added, ...rows.filter(({ line }) => !line.added_at)];
}

/** "Just down" under a rod added mid-trip, for its first minute in the water. */
export function justDown(line: LineState, now: number): boolean {
  if (!line.added_at || !line.current) return false;
  const age = now - Date.parse(line.current.started_at);
  return age >= 0 && age < JUST_DOWN_MS;
}
