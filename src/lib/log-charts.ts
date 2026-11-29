import { bandFloor, everyOther, heatStep } from "./chart-math";
import { DEPTH_BAND_FT, SPEED_BAND_MPH } from "./log-stats";
import { TYPE_NAME } from "./reasons";

/**
 * The numbers behind the log's charts. The bars and the grid are sums of the personal results
 * view's own rows, so the charts and the engine's personal results stage read the same counts.
 * Nothing here says a lure is best: it counts, and it says how much it counted.
 */
export interface PersonalRow { port: string; month: number; depth_band: number | null; speed_band: number | null; lure_type: string; lure_id: string | null; passes: number; hits: number; hours: number }
export interface Filter { port?: string | null; month?: number | null }

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const typeName = (t: string) => (TYPE_NAME as Record<string, string>)[t] ?? t;
const round2 = (v: number) => Math.round(v * 100) / 100;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** "9 hits in 31 passes, 14.5 h": no rate is ever shown without these. */
export const counts = (hits: number, passes: number, hours: number) => `${plural(hits, "hit")} in ${plural(passes, "pass", "passes")}, ${hours.toFixed(1)} h`;
const keep = (rows: readonly PersonalRow[], f: Filter) => rows.filter((r) => (!f.port || r.port === f.port) && (!f.month || r.month === f.month));

export interface LureTypeBar { key: string; name: string; passes: number; hits: number; hours: number; rate: number; few: boolean; label: string }
/** Hits per hour by lure type, highest first. A type with fewer passes than an option needs is marked as a small sample. */
export function lureTypeBars(rows: readonly PersonalRow[], filter: Filter, minOptionPasses: number): LureTypeBar[] {
  const by = new Map<string, { passes: number; hits: number; hours: number }>();
  for (const r of keep(rows, filter)) {
    const g = by.get(r.lure_type) ?? { passes: 0, hits: 0, hours: 0 };
    g.passes += r.passes; g.hits += r.hits; g.hours += r.hours;
    by.set(r.lure_type, g);
  }
  return [...by.entries()].map(([key, g]) => {
    const hours = round2(g.hours), rate = hours > 0 ? round2(g.hits / hours) : 0;
    return { key, name: typeName(key), passes: g.passes, hits: g.hits, hours, rate, few: g.passes < minOptionPasses, label: `${typeName(key)} · ${counts(g.hits, g.passes, hours)}` };
  }).sort((a, b) => b.rate - a.rate || b.hits - a.hits || a.name.localeCompare(b.name));
}

export interface GridCell { row: string; col: string; step: number; text: string; few: boolean; tap: string }
/** Depth bands down the side, speed bands across, each cell its hits and passes. `most` is one sentence naming the cell with the most hits. */
export function depthSpeedGrid(rows: readonly PersonalRow[], filter: Filter, minOptionPasses: number): { rows: string[]; cols: string[]; cells: GridCell[]; most: string | null; passes: number } {
  const cells = new Map<string, { depth: number; speed: number; passes: number; hits: number; hours: number }>();
  for (const r of keep(rows, filter)) {
    if (r.depth_band === null || r.speed_band === null) continue;
    const depth = bandFloor(r.depth_band, DEPTH_BAND_FT), speed = bandFloor(r.speed_band, SPEED_BAND_MPH), key = `${depth}/${speed}`;
    const c = cells.get(key) ?? { depth, speed, passes: 0, hits: 0, hours: 0 };
    c.passes += r.passes; c.hits += r.hits; c.hours += r.hours;
    cells.set(key, c);
  }
  const list = [...cells.values()].sort((a, b) => a.depth - b.depth || a.speed - b.speed);
  if (!list.length) return { rows: [], cols: [], cells: [], most: null, passes: 0 };
  const span = (values: number[], width: number) => { const lo = Math.min(...values), n = Math.round((Math.max(...values) - lo) / width); return Array.from({ length: n + 1 }, (_, i) => round2(lo + i * width)); };
  const depthName = (d: number) => `${d} to ${d + DEPTH_BAND_FT} ft`, speedName = (s: number) => s.toFixed(1);
  const speedRange = (s: number) => `${s.toFixed(1)} to ${(s + SPEED_BAND_MPH).toFixed(1)} mph`;
  const rate = (c: { hits: number; hours: number }) => (c.hours > 0 ? c.hits / c.hours : 0);
  const top = Math.max(...list.map(rate));
  const most = [...list].sort((a, b) => b.hits - a.hits || a.passes - b.passes || a.depth - b.depth)[0]!;
  return {
    rows: span(list.map((c) => c.depth), DEPTH_BAND_FT).map(depthName), cols: span(list.map((c) => c.speed), SPEED_BAND_MPH).map(speedName),
    cells: list.map((c) => {
      const few = c.passes < minOptionPasses;
      return {
        row: depthName(c.depth), col: speedName(c.speed), step: heatStep(rate(c), top), text: `${c.hits}/${c.passes}`, few,
        tap: `${depthName(c.depth)} at ${speedRange(c.speed)}: ${counts(c.hits, c.passes, round2(c.hours))}, ${rate(c).toFixed(2)} hits per hour${few ? ". Few passes." : ""}`,
      };
    }),
    most: most.hits > 0 ? `Most hits: ${depthName(most.depth)} at ${speedRange(most.speed)}, ${plural(most.hits, "hit")} in ${plural(most.passes, "pass", "passes")}.` : "No hits in these passes yet.",
    passes: list.reduce((s, c) => s + c.passes, 0),
  };
}

/** The ports and months that have passes, for the filters. */
export function filterChoices(rows: readonly PersonalRow[]): { ports: string[]; months: { month: number; name: string }[] } {
  return {
    ports: [...new Set(rows.map((r) => r.port))].sort(),
    months: [...new Set(rows.map((r) => r.month))].sort((a, b) => a - b).map((month) => ({ month, name: MONTHS[month - 1]! })),
  };
}

export interface SeasonColumn { key: string; label: string; shown: string; value: number; inner: number; tap: string; mark?: string }
/** One column a trip, oldest first: passes, with hits inside. Every other date is labelled; the latest trip prints hits over passes. */
export function seasonColumns(trips: readonly { id: string; port: string; started_at: string; passes: number; hits: number }[], timeZone: string): { columns: SeasonColumn[]; totals: string } {
  const fished = trips.filter((t) => t.passes > 0).sort((a, b) => a.started_at.localeCompare(b.started_at));
  const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone });
  const shown = everyOther(fished.map((t) => day(t.started_at)));
  return {
    columns: fished.map((t, i) => ({
      key: t.id, label: day(t.started_at), shown: shown[i]!, value: t.passes, inner: t.hits, tap: `${day(t.started_at)}, ${t.port}: ${plural(t.passes, "pass", "passes")}, ${plural(t.hits, "hit")}`,
      ...(i === fished.length - 1 ? { mark: `${t.hits}/${t.passes}` } : {}),
    })),
    totals: `${plural(fished.length, "trip")} · ${plural(fished.reduce((s, t) => s + t.passes, 0), "pass", "passes")} · ${plural(fished.reduce((s, t) => s + t.hits, 0), "hit")}`,
  };
}

export interface TimelinePass { id: string; line_name: string | null; started_at: string; ended_at: string; lure_type: string; lure_name: string | null; lure_depth_ft: number | null; speed_mph: number | null; outcome: string; hit_at: string | null; species: string | null }
export interface TimelineProbe { id: string; taken_at: string; break_depth_ft: number | null; speed_at_ball_mph: number | null; ball_depth_ft: number | null; profile: { depth_ft: number; temp_f: number }[] | null }
export interface Timeline {
  /** A row per line, in the order the lines first went down. Positions are fractions of the trip, 0 to 1. */
  rows: { line: string; passes: { id: string; from: number; to: number; name: string; tap: string }[]; hits: { at: number; landed: boolean }[] }[];
  probes: { at: number; tap: string }[]; ticks: { at: number; label: string }[]; summary: string;
}
const OUTCOME: Record<string, string> = { landed: "landed", lost: "lost", hit: "a hit", no_hit: "no hit" };

/** A trip laid along its own clock: each line's passes, where the hits came, and when the probe was read. */
export function tripTimeline(trip: { started_at: string; ended_at: string | null }, passes: readonly TimelinePass[], probes: readonly TimelineProbe[], timeZone?: string): Timeline {
  const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone });
  const start = Math.min(Date.parse(trip.started_at), ...passes.map((p) => Date.parse(p.started_at)));
  const end = Math.max(trip.ended_at ? Date.parse(trip.ended_at) : 0, ...passes.map((p) => Date.parse(p.ended_at)), start + 60_000);
  const at = (iso: string) => Math.min(1, Math.max(0, (Date.parse(iso) - start) / (end - start)));
  const sorted = [...passes].sort((a, b) => a.started_at.localeCompare(b.started_at));
  const lines = [...new Set(sorted.map((p) => p.line_name ?? "Line not named"))];
  const hits = sorted.filter((p) => p.outcome !== "no_hit");
  // Hour marks along the bottom, thinned to at most five.
  const HOUR = 3_600_000, hours: number[] = [];
  for (let t = Math.ceil(start / HOUR) * HOUR; t <= end; t += HOUR) hours.push(t);
  const every = Math.max(1, Math.ceil(hours.length / 5));
  return {
    rows: lines.map((line) => {
      const mine = sorted.filter((p) => (p.line_name ?? "Line not named") === line);
      return {
        line,
        passes: mine.map((p) => {
          const name = p.lure_name ?? typeName(p.lure_type);
          const detail = [name, p.lure_depth_ft !== null ? `${p.lure_depth_ft} ft` : null, p.speed_mph !== null ? `${p.speed_mph.toFixed(1)} mph` : null].filter(Boolean).join(", ");
          return { id: p.id, from: at(p.started_at), to: at(p.ended_at), name, tap: `${detail}: ${clock(p.started_at)} to ${clock(p.ended_at)}, ${OUTCOME[p.outcome] ?? p.outcome}${p.outcome === "landed" && p.species ? ` (${p.species})` : ""}` };
        }),
        hits: mine.filter((p) => p.outcome !== "no_hit").map((p) => ({ at: at(p.hit_at ?? p.ended_at), landed: p.outcome === "landed" })),
      };
    }),
    probes: [...probes].sort((a, b) => a.taken_at.localeCompare(b.taken_at)).map((r) => ({
      at: at(r.taken_at),
      tap: `Probe, ${clock(r.taken_at)}: ${[r.break_depth_ft !== null ? `break ${r.break_depth_ft} ft` : null, ...(r.profile ?? []).slice(0, 2).map((x) => `${x.temp_f} °F at ${x.depth_ft} ft`), r.speed_at_ball_mph !== null ? `${r.speed_at_ball_mph.toFixed(1)} mph at the ball` : null].filter(Boolean).join(", ")}`,
    })),
    ticks: hours.filter((_, i) => i % every === 0).map((t) => ({ at: (t - start) / (end - start), label: new Date(t).toLocaleTimeString("en-US", { hour: "numeric", timeZone }) })),
    summary: `${plural(hits.length, "hit")} ${hits.filter((p) => p.outcome === "landed").length} landed`,
  };
}
