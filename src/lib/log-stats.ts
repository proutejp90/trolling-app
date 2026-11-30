import { TYPE_NAME } from "./reasons";

/**
 * What the log gives back: stats, what has worked at a port, and the export. All of it is
 * counting. Nothing here ranks a lure for a setup: that is the engine's personal results stage.
 */
export interface DataTrip { id: string; port: string; started_at: string; ended_at: string | null; lines: string[]; clarity: string | null; speed_source: string | null }
export interface DataPass {
  id: string; trip_id: string; port: string; line_name: string | null; started_at: string; ended_at: string;
  lure_type: string; lure_id: string | null; lure_name: string | null; finish_id: string | null; finish_name: string | null;
  attractor_id: string | null; attractor_finish_id: string | null; leader_in: number | null;
  lure_depth_ft: number | null; speed_mph: number | null; speed_source: string | null; break_depth_ft: number | null; water_depth_ft: number | null;
  clarity: string | null; lat: number | null; lon: number | null; outcome: string; hit_at: string | null; species: string | null; recommendation_id: string | null;
  /** Carried so that an edit sends the pass back whole. */
  lure_temp_f?: number | null; sky?: string | null; notes?: string | null;
  lure_name_text?: string | null; lure_size_text?: string | null; lure_color_text?: string | null;
}
export interface DataProbe {
  id: string; trip_id: string | null; port: string | null; taken_at: string; lat: number | null; lon: number | null;
  break_depth_ft: number | null; profile: { depth_ft: number; temp_f: number }[] | null; speed_at_ball_mph: number | null; ball_depth_ft: number | null; surface_speed_mph: number | null;
}
export interface DataNote { id: string; subject_type: "port" | "lure" | "trip" | "pattern"; subject_id: string | null; subject: string | null; port: string | null; body: string; pinned: boolean; written_at: string }
export interface LogData { trips: DataTrip[]; passes: DataPass[]; probes: DataProbe[]; notes: DataNote[] }

/** The bands the database's personal results use: 10 ft of depth, 0.2 mph of speed. */
export const DEPTH_BAND_FT = 10;
export const SPEED_BAND_MPH = 0.2;

export interface Band { from: number; to: number; passes: number; hits: number }
export interface Counted { name: string; passes: number; hits: number }
export interface StatRow extends Counted { key: string; hours: number; hits_per_hour: number | null; best_depth: Band | null; best_speed: Band | null }

const isHit = (p: DataPass) => p.outcome !== "no_hit";
const round2 = (v: number) => Math.round(v * 100) / 100;
const typeName = (t: string) => (TYPE_NAME as Record<string, string>)[t] ?? t;
const hoursOf = (p: DataPass) => Math.max(0, (Date.parse(p.ended_at) - Date.parse(p.started_at)) / 3_600_000);

/** The band with the most hits; among equals, the one that took fewer passes, then the lower one. None with no hits. */
function bestBand(passes: DataPass[], value: (p: DataPass) => number | null, width: number): Band | null {
  const bands = new Map<number, Band>();
  for (const p of passes) {
    const v = value(p);
    if (v === null) continue;
    // Worked in hundredths, so 2.4 mph lands in the 2.4 band and not, by a rounding hair, the one below.
    const from = round2((Math.floor(Math.round(v * 100) / Math.round(width * 100)) * Math.round(width * 100)) / 100);
    const b = bands.get(from) ?? { from, to: round2(from + width), passes: 0, hits: 0 };
    b.passes++; if (isHit(p)) b.hits++;
    bands.set(from, b);
  }
  return [...bands.values()].filter((b) => b.hits > 0).sort((a, b) => b.hits - a.hits || a.passes - b.passes || a.from - b.from)[0] ?? null;
}
export const bandLabel = (b: { from: number; to: number }, unit: string, digits = 0) => `${b.from.toFixed(digits)} to ${b.to.toFixed(digits)} ${unit}`;

/** Passes, hours, hits and hits per hour by lure type or by lure, with the depth and speed bands that took the most hits. */
export function statsBy(passes: readonly DataPass[], by: "lure_type" | "lure"): StatRow[] {
  const groups = new Map<string, { name: string; passes: DataPass[] }>();
  for (const p of passes) {
    const key = by === "lure_type" ? p.lure_type : p.lure_id ?? `${p.lure_type}:none`;
    const name = by === "lure_type" ? typeName(p.lure_type) : p.lure_id ? p.lure_name ?? "A lure no longer in the catalog" : `${typeName(p.lure_type)}, lure not recorded`;
    const g = groups.get(key) ?? { name, passes: [] };
    g.passes.push(p);
    groups.set(key, g);
  }
  return [...groups.entries()].map(([key, g]) => {
    const hours = round2(g.passes.reduce((sum, p) => sum + hoursOf(p), 0)), hits = g.passes.filter(isHit).length;
    return {
      key, name: g.name, passes: g.passes.length, hours, hits, hits_per_hour: hours > 0 ? round2(hits / hours) : null,
      best_depth: bestBand(g.passes, (p) => p.lure_depth_ft, DEPTH_BAND_FT), best_speed: bestBand(g.passes, (p) => p.speed_mph, SPEED_BAND_MPH),
    };
  }).sort((a, b) => b.hits - a.hits || b.passes - a.passes || a.name.localeCompare(b.name));
}

export interface Best { lure_type: Counted | null; lure: Counted | null; depth: Band | null; speed: Band | null }
function bestOf(passes: DataPass[]): Best {
  const top = (by: "lure_type" | "lure") => { const r = statsBy(passes, by)[0]; return r && r.hits > 0 ? { name: r.name, passes: r.passes, hits: r.hits } : null; };
  return { lure_type: top("lure_type"), lure: top("lure"), depth: bestBand(passes, (p) => p.lure_depth_ft, DEPTH_BAND_FT), speed: bestBand(passes, (p) => p.speed_mph, SPEED_BAND_MPH) };
}

/** What has worked at one port. Nothing is named until the port has `minPasses` passes; until then, how many are missing. */
export function portView(passes: readonly DataPass[], port: string, minPasses: number): { port: string; passes: number; needed: number; best: Best | null } {
  const here = passes.filter((p) => p.port === port);
  return { port, passes: here.length, needed: Math.max(0, minPasses - here.length), best: here.length >= minPasses ? bestOf(here) : null };
}

export interface PersonalRow { port: string; month: number; month_name: string; passes: number; hits: number; needed: number; best: Best }
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** The month a pass went down, on the ports' clock, the way the database groups it. */
const monthOf = (iso: string) => Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Detroit", month: "numeric" }).format(new Date(iso)));

/**
 * What the app has learned from the log, by port and month: the same grouping the personal
 * results stage reads. `needed` is how many more passes that port and month wants before the stage switches on.
 */
export function personalResults(passes: readonly DataPass[], minPasses: number): PersonalRow[] {
  const groups = new Map<string, { port: string; month: number; latest: number; passes: DataPass[] }>();
  for (const p of passes) {
    const month = monthOf(p.started_at), key = `${p.port}/${month}`;
    const g = groups.get(key) ?? { port: p.port, month, latest: 0, passes: [] };
    g.passes.push(p); g.latest = Math.max(g.latest, Date.parse(p.started_at));
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => b.latest - a.latest).map((g) => ({
    port: g.port, month: g.month, month_name: MONTHS[g.month - 1]!, passes: g.passes.length, hits: g.passes.filter(isHit).length,
    needed: Math.max(0, minPasses - g.passes.length), best: bestOf(g.passes),
  }));
}

export interface HitPoint { id: string; east_mi: number; north_mi: number; outcome: string; hit_at: string | null; label: string }
/**
 * Where the hits were, as miles east and north of the middle of them. It is a plot, not a chart
 * of the lake: there is no shoreline or depth on it, and it is not for finding the way.
 */
export function hitPlot(passes: readonly DataPass[]): { points: HitPoint[]; unplaced: number; span_mi: number } {
  const hits = passes.filter(isHit);
  const placed = hits.filter((p): p is DataPass & { lat: number; lon: number } => p.lat !== null && p.lon !== null);
  if (!placed.length) return { points: [], unplaced: hits.length, span_mi: 1 };
  const lat0 = placed.reduce((s, p) => s + p.lat, 0) / placed.length, lon0 = placed.reduce((s, p) => s + p.lon, 0) / placed.length;
  const points = placed.map((p) => ({
    id: p.id, east_mi: (p.lon - lon0) * 69 * Math.cos((lat0 * Math.PI) / 180), north_mi: (p.lat - lat0) * 69, outcome: p.outcome, hit_at: p.hit_at,
    label: [p.lure_name ?? typeName(p.lure_type), p.lure_depth_ft !== null ? `${p.lure_depth_ft} ft` : null].filter(Boolean).join(", "),
  }));
  const reach = Math.max(...points.map((p) => Math.max(Math.abs(p.east_mi), Math.abs(p.north_mi))));
  return { points, unplaced: hits.length - placed.length, span_mi: Math.max(1, Math.ceil(reach * 2)) };
}

const COLUMNS = [
  "kind", "id", "trip_id", "port", "started_at", "ended_at", "line_name", "lure_type", "lure", "finish", "leader_in", "lure_depth_ft", "speed_mph", "speed_source",
  "water_depth_ft", "break_depth_ft", "clarity", "lat", "lon", "outcome", "hit_at", "species", "ball_depth_ft", "speed_at_ball_mph", "surface_speed_mph", "profile",
  "subject_type", "subject", "pinned", "body", "lines",
] as const;
type Row = Partial<Record<(typeof COLUMNS)[number], string | number | boolean | null>>;

function cell(v: string | number | boolean | null | undefined): string {
  if (v === null || v === undefined) return "";
  if (typeof v !== "string") return String(v);
  // Text that a spreadsheet would run as a formula is opened with an apostrophe, so it stays text.
  const text = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Everything in the log as one sheet: a row per trip, pass, probe reading and note, told apart by the first column. */
export function logCsv(data: LogData): string {
  const rows: Row[] = [
    ...data.trips.map((t): Row => ({ kind: "trip", id: t.id, trip_id: t.id, port: t.port, started_at: t.started_at, ended_at: t.ended_at, clarity: t.clarity, speed_source: t.speed_source, lines: t.lines.join(" | ") })),
    ...data.passes.map((p): Row => ({
      kind: "pass", id: p.id, trip_id: p.trip_id, port: p.port, started_at: p.started_at, ended_at: p.ended_at, line_name: p.line_name, lure_type: p.lure_type, lure: p.lure_name, finish: p.finish_name,
      leader_in: p.leader_in, lure_depth_ft: p.lure_depth_ft, speed_mph: p.speed_mph, speed_source: p.speed_source, water_depth_ft: p.water_depth_ft, break_depth_ft: p.break_depth_ft,
      clarity: p.clarity, lat: p.lat, lon: p.lon, outcome: p.outcome, hit_at: p.hit_at, species: p.species,
    })),
    ...data.probes.map((r): Row => ({
      kind: "probe", id: r.id, trip_id: r.trip_id, port: r.port, started_at: r.taken_at, lat: r.lat, lon: r.lon, break_depth_ft: r.break_depth_ft, ball_depth_ft: r.ball_depth_ft,
      speed_at_ball_mph: r.speed_at_ball_mph, surface_speed_mph: r.surface_speed_mph, profile: r.profile?.map((x) => `${x.depth_ft} ft ${x.temp_f} F`).join(" | ") ?? null,
    })),
    ...data.notes.map((n): Row => ({ kind: "note", id: n.id, port: n.port, started_at: n.written_at, subject_type: n.subject_type, subject: n.subject, pinned: n.pinned, body: n.body })),
  ];
  return [COLUMNS.join(","), ...rows.map((r) => COLUMNS.map((c) => cell(r[c])).join(","))].join("\r\n") + "\r\n";
}
