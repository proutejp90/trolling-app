import { laneFor, niceTicks, type Range } from "./chart-math";
import { typeName } from "./reasons";

/**
 * The numbers behind the result's charts: where the spread sits in the water, how fast each lure
 * type runs, and what the reasons rest on. Nothing is worked out here that the engine did not
 * return: the bars are the setups' own depth and speed ranges, gathered by lure type.
 */
export interface ColumnSetup { rank: number; lure_type: string; body_style?: string | null; depth_ft: Range; speed_mph: Range }
export type ProfileSource =
  | { kind: "model"; point: "near" | "mid" | "off"; age_hours: number; forecast: boolean }
  | { kind: "buoy"; station: string; age_minutes: number | null }
  | { kind: "probe"; minutes_ago: number };
export interface ColumnInput {
  setups: readonly ColumnSetup[];
  /** The profile the depth chart already uses: the angler's probe, a buoy, or the lake model. Null when there is none. */
  profile: readonly { depth_ft: number; temp_f: number }[] | null;
  break_ft: Range | null;
  source: ProfileSource | null;
  /** Where the depth came from, as the result already says it. */
  depth_kind: string | null;
}
export interface ColumnLure { type: string; name: string; min: number; max: number; top: boolean; lane: number; lines: number }
export interface WaterColumn {
  depth_ticks: number[]; max_depth: number;
  profile: { depth_ft: number; temp_f: number }[] | null; surface_f: number | null; temp_axis: Range | null; break_ft: Range | null;
  lures: ColumnLure[]; lanes: number; source_line: string;
}

/** The depth axis ticks every this many feet, doubling when that would make more than five ticks. */
export const DEPTH_TICK_FT = 30;
const name = (t: string, bodyStyle?: string | null) => typeName(t, bodyStyle);
const POINT = { near: "near-shore", mid: "mid", off: "offshore" } as const;
const ago = (hours: number) => (hours < 1 ? "under an hour" : `${Math.round(hours)} h`);
const minutes = (m: number) => (m < 60 ? `${m} ${m === 1 ? "minute" : "minutes"}` : `${Math.round(m / 60)} ${Math.round(m / 60) === 1 ? "hour" : "hours"}`);

function byType(setups: readonly ColumnSetup[]) {
  const groups: { type: string; setups: ColumnSetup[] }[] = [];
  for (const s of setups) { const g = groups.find((x) => x.type === s.lure_type); if (g) g.setups.push(s); else groups.push({ type: s.lure_type, setups: [s] }); }
  return groups;
}

function sourceLine(source: ProfileSource | null, hasProfile: boolean, depthKind: string | null): string {
  if (!hasProfile || !source) {
    return depthKind === "report" ? "Depth from a recent fishing report." : depthKind === "break" ? "Depth from the break depth you gave." : depthKind === "lure" ? "Depth is the lure depth you gave."
      : depthKind === "probe" ? "Depth from your probe's break depth." : depthKind === "cold" ? "Depth from the cold-water rules." : "Depth from month defaults.";
  }
  if (source.kind === "model") return `Profile: NOAA lake model, ${POINT[source.point]} point, ${source.forecast ? "forecast for this time, " : ""}run ${ago(source.age_hours)} ago. Modeled, not measured.`;
  if (source.kind === "buoy") return `Profile: ${source.station}, measured${source.age_minutes === null ? "" : ` ${minutes(source.age_minutes)} ago`}.`;
  return `Profile: your probe, measured ${minutes(source.minutes_ago)} ago.`;
}

export function waterColumn(input: ColumnInput): WaterColumn {
  const groups = byType(input.setups);
  const topType = [...input.setups].sort((a, b) => a.rank - b.rank)[0]?.lure_type;
  const ranges = groups.map((g) => ({ min: Math.min(...g.setups.map((s) => s.depth_ft.min)), max: Math.max(...g.setups.map((s) => s.depth_ft.max)) }));
  const lanes = laneFor(ranges);
  const sorted = input.profile && input.profile.length >= 2 ? [...input.profile].sort((a, b) => a.depth_ft - b.depth_ft) : null;
  const break_ft = sorted ? input.break_ft : null;
  const deepest = Math.max(0, ...ranges.map((r) => r.max), break_ft?.max ?? 0);
  // A little past the deepest thing drawn: the next tick below it.
  let step = DEPTH_TICK_FT, ticks = niceTicks(0, deepest + 1, 99, step);
  while (ticks.length > 5) { step *= 2; ticks = niceTicks(0, deepest + 1, 99, step); }
  const max_depth = ticks.at(-1)!;
  let profile: { depth_ft: number; temp_f: number }[] | null = null;
  if (sorted) {
    profile = sorted.filter((p) => p.depth_ft <= max_depth);
    const below = sorted.find((p) => p.depth_ft > max_depth), above = profile.at(-1);
    // Where the profile runs deeper than the chart, the line ends at the chart's foot, read off between the two readings either side.
    if (below && above && above.depth_ft < max_depth) profile.push({ depth_ft: max_depth, temp_f: Math.round((above.temp_f + ((max_depth - above.depth_ft) / (below.depth_ft - above.depth_ft)) * (below.temp_f - above.temp_f)) * 10) / 10 });
    if (profile.length < 2) profile = null;
  }
  const temps = profile?.map((p) => p.temp_f) ?? [];
  return {
    depth_ticks: ticks, max_depth,
    profile, surface_f: profile ? profile[0]!.temp_f : null,
    temp_axis: profile ? { min: Math.floor(Math.min(...temps) / 10) * 10, max: Math.ceil(Math.max(...temps) / 10) * 10 || 10 } : null,
    break_ft: profile ? break_ft : null,
    lures: groups.map((g, i) => ({ type: g.type, name: name(g.type, g.setups[0]?.body_style), ...ranges[i]!, top: g.type === topType, lane: lanes.lane[i]!, lines: g.setups.length })),
    lanes: lanes.lanes, source_line: sourceLine(input.source, Boolean(profile), input.depth_kind),
  };
}

/** One row per lure type with its speed range at the lure. Null unless the spread has two or more types: with one, the gauge already says it. */
export function speedRows(setups: readonly ColumnSetup[]): { key: string; label: string; min: number; max: number }[] | null {
  const groups = byType(setups);
  if (groups.length < 2) return null;
  return groups.map((g) => ({ key: g.type, label: name(g.type, g.setups[0]?.body_style), min: Math.min(...g.setups.map((s) => s.speed_mph.min)), max: Math.max(...g.setups.map((s) => s.speed_mph.max)) }));
}

/**
 * What Lure details shows for speed (docs/MOBILE-POLISH.md, 3): one line when every lure type runs the same range, a
 * chart only when the ranges differ, nothing with one lure type (the answer card already says its speed).
 */
export function speedView(setups: readonly ColumnSetup[], spread: { min: number; max: number } | null):
  { kind: "line"; text: string } | { kind: "chart"; rows: { key: string; label: string; min: number; max: number }[] } | null {
  const rows = speedRows(setups);
  if (!rows) return null;
  const same = rows.every((r) => r.min === rows[0]!.min && r.max === rows[0]!.max);
  if (!same) return { kind: "chart", rows };
  const r = spread ?? rows[0]!;
  return { kind: "line", text: `Whole spread ${r.min.toFixed(1)}–${r.max.toFixed(1)} mph` };
}

const TAGS = [["science", "Science"], ["reports", "Reports"], ["lore", "Experience"], ["your_log", "Your log"]] as const;
/** How many of a setup's reasons carry each kind of evidence. A reason with two tags counts for both. */
export function evidenceShare(reasons: readonly { tags: readonly string[] }[]): { total: number; rows: { tag: string; label: string; count: number }[] } {
  return { total: reasons.length, rows: TAGS.map(([tag, label]) => ({ tag, label, count: reasons.filter((r) => r.tags.includes(tag)).length })) };
}

/**
 * A measured profile's break: its steepest drop, unless the readings span less than `minDropF` from top to bottom.
 * Then the water is mixed and there is no break, by the same rule the lake model's points follow.
 */
export function profileBreak(profile: readonly { depth_ft: number; temp_f: number }[], minDropF: number): number | null {
  const t = profile.map((p) => p.temp_f);
  if (t.length < 2 || Math.max(...t) - Math.min(...t) < minDropF - 1e-9) return null;
  return steepest(profile);
}

/** The steepest drop in a measured profile, as the depth halfway between the two readings either side of it. */
export function steepest(profile: readonly { depth_ft: number; temp_f: number }[]): number | null {
  let best: { rate: number; depth: number } | null = null;
  for (let i = 1; i < profile.length; i++) {
    const a = profile[i - 1]!, b = profile[i]!;
    if (b.depth_ft <= a.depth_ft) continue;
    const rate = (a.temp_f - b.temp_f) / (b.depth_ft - a.depth_ft);
    if (rate > 0 && (!best || rate > best.rate)) best = { rate, depth: Math.round((a.depth_ft + b.depth_ft) / 2) };
  }
  return best?.depth ?? null;
}
