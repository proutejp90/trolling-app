/**
 * get_whats_working, summed (docs/ASK-TERN.md, 1): the DNR's report rows for a port and its neighbors over the
 * window, one row a report, and shared catches only when they clear the floor. Everything is a count of reports.
 */
export interface Range { min: number; max: number }
export interface ReportLike {
  port: string; report_date: string; distance_mi: number;
  lure_depth_min_ft: number | null; lure_depth_max_ft: number | null; water_depth_min_ft: number | null; water_depth_max_ft: number | null;
  lures: string[]; colors: string[];
}
export type SharedLike = { state: "few"; reporters: number } | {
  state: "report"; anglers: number; catches: number; depth: { band: number; n: number }[]; lure_types: { name: string; n: number }[]; species: { name: string; n: number }[];
  speeds: { band: number; n: number }[] | null;
};
export interface Working {
  port: string; ports: string[]; window_days: number;
  /** Reports summed: one row a report. */
  reports: number; newest: string | null;
  /** How many days back the oldest report used is. */
  days_back: number | null;
  depth_ft: Range | null; water_ft: Range | null; speed_mph: Range | null;
  /** Reports whose lure depth reaches each 10 ft band. */
  bands: { from: number; to: number; reports: number }[];
  lures: { name: string; reports: number }[]; colors: { name: string; reports: number }[];
  rows: { port: string; date: string; depth_ft: Range | null; water_ft: Range | null; lures: string[]; colors: string[] }[];
  /** Shared catches, only past the floor. */
  shared: { anglers: number; catches: number; depth: { band: number; n: number }[]; lure_types: { name: string; n: number }[]; species: { name: string; n: number }[] } | null;
  shared_floor: number;
  /** The footer line when shared catches are below the floor. */
  shared_note: string | null;
  missing: string[];
  /** A walleye port's reports: its answers name the fish, and its depths are said as the DNR reports'. */
  walleye?: boolean;
  /** What a depth from here is labeled with in an answer. */
  label?: string;
  /** A port with no figures of its own: which level of the new-port order stands in, and its label ("Across the Western Basin"). */
  fallback?: { level: string; label: string | null } | null;
}

const BAND = 10;
const cap = (s: string) => (s ? `${s[0]!.toUpperCase()}${s.slice(1)}` : s);
function counted(lists: string[][]): { name: string; reports: number }[] {
  const by = new Map<string, { name: string; reports: number; first: number }>();
  lists.forEach((list) => {
    for (const key of new Set(list.map((x) => x.trim().toLowerCase()).filter(Boolean))) {
      const had = by.get(key);
      if (had) had.reports++; else by.set(key, { name: cap(key), reports: 1, first: by.size });
    }
  });
  return [...by.values()].sort((a, b) => b.reports - a.reports || a.first - b.first).map(({ name, reports }) => ({ name, reports }));
}
const span = (ranges: (Range | null)[]): Range | null => {
  const ok = ranges.filter((r): r is Range => r !== null);
  return ok.length ? { min: Math.min(...ok.map((r) => r.min)), max: Math.max(...ok.map((r) => r.max)) } : null;
};
const range = (a: number | null, b: number | null): Range | null => {
  if (a === null && b === null) return null;
  const x = a ?? b!, y = b ?? a!;
  return { min: Math.min(x, y), max: Math.max(x, y) };
};

export function summarizeWorking(input: { port: string; windowDays: number; rows: readonly ReportLike[]; shared: SharedLike | null; floor: number; now: Date; walleye?: boolean; fallback?: { level: string; label: string | null } | null }): Working {
  const rows = [...input.rows].sort((a, b) => b.report_date.localeCompare(a.report_date) || a.distance_mi - b.distance_mi);
  const depths = rows.map((r) => range(r.lure_depth_min_ft, r.lure_depth_max_ft));
  const bands = new Map<number, number>();
  for (const d of depths) {
    if (!d) continue;
    const top = Math.floor(d.min / BAND) * BAND, last = d.max > d.min ? Math.ceil(d.max / BAND) * BAND - BAND : top;
    for (let b = top; b <= last; b += BAND) bands.set(b, (bands.get(b) ?? 0) + 1);
  }
  const oldest = rows.at(-1)?.report_date ?? null;
  const shared = input.shared?.state === "report" && input.shared.anglers >= input.floor
    ? { anglers: input.shared.anglers, catches: input.shared.catches, depth: input.shared.depth, lure_types: input.shared.lure_types, species: input.shared.species } : null;
  const speeds = input.shared?.state === "report" && shared ? input.shared.speeds : null;
  return {
    port: input.port, ports: [...new Set(rows.map((r) => r.port))], window_days: input.windowDays,
    reports: rows.length, newest: rows[0]?.report_date ?? null,
    days_back: oldest ? Math.round((input.now.getTime() - Date.parse(`${oldest}T12:00:00Z`)) / 86_400_000) : null,
    depth_ft: span(depths), water_ft: span(rows.map((r) => range(r.water_depth_min_ft, r.water_depth_max_ft))),
    speed_mph: speeds?.length ? { min: Math.min(...speeds.map((s) => s.band)), max: Math.max(...speeds.map((s) => s.band)) } : null,
    bands: [...bands.entries()].sort((a, b) => a[0] - b[0]).map(([from, reports]) => ({ from, to: from + BAND, reports })),
    lures: counted(rows.map((r) => r.lures)), colors: counted(rows.map((r) => r.colors)),
    rows: rows.map((r, i) => ({ port: r.port, date: r.report_date, depth_ft: depths[i]!, water_ft: range(r.water_depth_min_ft, r.water_depth_max_ft), lures: r.lures, colors: r.colors })),
    shared, shared_floor: input.floor,
    shared_note: shared ? null : `No shared catches here this week: fewer than ${input.floor} anglers have shared.`,
    missing: rows.length ? [] : [`No reports from ${input.port} in the last ${input.windowDays} days.`],
    ...(input.walleye ? { walleye: true, label: "DNR reports", fallback: input.fallback ? { level: input.fallback.level, label: input.fallback.label } : null } : {}),
  };
}

/** One line tying the reports' band to today's break, written from the two lookups. */
export function todayLine(w: Pick<Working, "depth_ft">, breakFt: number | null): string | null {
  if (breakFt === null || !w.depth_ft) return null;
  const where = breakFt === w.depth_ft.min ? "the top of the band" : breakFt === w.depth_ft.max ? "the bottom of the band"
    : breakFt < w.depth_ft.min ? "above the band" : breakFt > w.depth_ft.max ? "below the band" : "inside the band";
  return `Today's break is at ${breakFt} ft, ${where}.`;
}
