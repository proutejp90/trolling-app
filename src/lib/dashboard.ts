/**
 * The desktop dashboard's arithmetic (docs/WATERLINE-3.md, part B). Everything here is worked
 * out from the result the phone screens already show: no new figure, score or summary.
 */
import type { SetupLureType } from "@recommender/engine";
import type { Range } from "./chart-math";
import { duringLines, duringYourTime, hourLabel, timeRange, type ForecastHour, type Span, type WaveHour } from "./forecast-view";
import { windFrom } from "./format";
import { typeName } from "./reasons";
import { evidenceShare } from "./water-column";

/** How the plan row's twelve columns are shared. The plan card is always four. */
export function planRow(lureTypes: number): { plan: 4; lure: 2 | 4; breakTile: boolean; water: boolean } {
  const lure = lureTypes === 1 ? 4 : 2;
  const left = 8 - lureTypes * lure;
  return { plan: 4, lure, breakTile: left >= 2, water: left >= 4 };
}

export interface LureTile { type: string; name: string; lines: number; depth: Range; speed: Range; top: boolean }
/** One tile a lure type, in the spread's order. The top pick is the type of the first-ranked line, as in the water column. */
export function lureTiles(setups: readonly { rank: number; lure_type: string; body_style?: string | null; depth_ft: Range; speed_mph: Range }[]): LureTile[] {
  const topType = [...setups].sort((a, b) => a.rank - b.rank)[0]?.lure_type;
  const tiles: LureTile[] = [];
  for (const s of setups) {
    const tile = tiles.find((t) => t.type === s.lure_type);
    if (!tile) tiles.push({ type: s.lure_type, name: typeName(s.lure_type, s.body_style), lines: 1, depth: { ...s.depth_ft }, speed: { ...s.speed_mph }, top: s.lure_type === topType });
    else { tile.lines++; tile.depth = { min: Math.min(tile.depth.min, s.depth_ft.min), max: Math.max(tile.depth.max, s.depth_ft.max) }; tile.speed = { min: Math.min(tile.speed.min, s.speed_mph.min), max: Math.max(tile.speed.max, s.speed_mph.max) }; }
  }
  return tiles;
}

/** A range in words: "55–75", or one number when both ends match. An en dash with no spaces. */
export const rangeWords = (r: Range, digits = 0) => (r.min === r.max ? r.max.toFixed(digits) : `${r.min.toFixed(digits)}–${r.max.toFixed(digits)}`);

/** What a depth bar runs to: the water's depth, or the deepest thing drawn on it when that is deeper. */
export const depthScale = (waterDepth: number | null, ranges: readonly Range[]) => Math.max(waterDepth ?? 0, ...ranges.map((r) => r.max));
/** Where a range sits on a depth bar, in percent. A single depth is still a sliver that can be seen. */
export function barPct(range: Range, scale: number): { left: number; width: number } {
  const pct = (v: number) => Math.min(100, Math.max(0, (v / scale) * 100));
  const width = Math.max(2, pct(range.max) - pct(range.min));
  return { left: Math.min(pct(range.min), 100 - width), width };
}

/** The four hours from the top of the current hour. */
export function nextHours(now: string): Span {
  const from = Math.floor(Date.parse(now) / 3_600_000) * 3_600_000;
  return { from, to: from + 4 * 3_600_000 };
}
export interface WindowCard { title: "During your time" | "Next 4 hours"; yours: boolean; hours: string; fields: { label: string; value: string; unit: string; sub: string }[] }
/**
 * The card beside the forecast: wind, waves, rain and air across the angler's chosen hours, or
 * across the next four when they chose none. Ranges of the forecast's own numbers; it rates nothing.
 */
export function windowCard(hours: readonly ForecastHour[], waves: readonly WaveHour[] | null, window: Span | null, now: string | null, timeZone: string): WindowCard | null {
  const span = window ?? (now ? nextHours(now) : null);
  const during = duringYourTime(hours, waves, span);
  if (!span || !during) return null;
  const lines = duringLines(during, timeZone);
  const mine = hours.filter((h) => { const t = Date.parse(h.valid_at); return t >= span.from && t < span.to && h.air_temp_f !== null; });
  const warm = mine.length ? mine.reduce((best, h) => (h.air_temp_f! > best.air_temp_f! ? h : best)) : null;
  const air = warm ? { min: Math.round(Math.min(...mine.map((h) => h.air_temp_f!))), max: Math.round(warm.air_temp_f!) } : null;
  const field = (label: string, unit: string, line: { value: string; sub: string } | null, missing: string) => ({ label, unit, value: line?.value ?? "—", sub: line?.sub ?? missing });
  return {
    title: window ? "During your time" : "Next 4 hours", yours: Boolean(window), hours: timeRange(span, timeZone),
    fields: [
      field("Wind", "mph", lines.wind, "No wind in the forecast"),
      field("Waves", "ft", lines.waves, "No waves in the forecast"),
      field("Rain", "%", lines.rain, "No rain chance in the forecast"),
      field("Air", "°F", air ? { value: rangeWords(air), sub: air.min === air.max ? "Steady" : `Highest at ${hourLabel(warm!.valid_at, timeZone)}` } : null, "No air temperature in the forecast"),
    ],
  };
}

const KIND: Record<string, string> = { science: "Science", reports: "Reports", lore: "Experience", your_log: "Your log" };
/** Every reason behind the spread, once each, in the order given: the first four for the card, all of them for its list. */
/** Each lure type in the spread with its own reasons, in the spread's order: the dashboard's "All reasons" lists them so. */
export function reasonsByType(groups: readonly { lure_type: string; reasons: readonly { text: string; tags: readonly string[] }[] }[], setups: readonly { lure_type: SetupLureType; body_style: string | null }[]) {
  const out: { type: string; name: string; reasons: { text: string; kinds: string[] }[] }[] = [];
  for (const s of setups) {
    if (out.some((o) => o.type === s.lure_type)) continue;
    const g = groups.find((x) => x.lure_type === s.lure_type);
    if (!g || !g.reasons.length) continue;
    out.push({ type: s.lure_type, name: typeName(s.lure_type, s.body_style), reasons: g.reasons.map((r) => ({ text: r.text, kinds: r.tags.map((t) => KIND[t] ?? t) })) });
  }
  return out;
}

export function topReasons(groups: readonly { reasons: readonly { text: string; tags: readonly string[] }[] }[], count = 4) {
  const all: { text: string; tags: readonly string[]; kinds: string[] }[] = [];
  for (const g of groups) for (const r of g.reasons) if (!all.some((x) => x.text === r.text)) all.push({ text: r.text, tags: r.tags, kinds: r.tags.map((t) => KIND[t] ?? t) });
  return { total: all.length, top: all.slice(0, count).map(({ text, kinds }) => ({ text, kinds })), all, share: evidenceShare(all) };
}

interface Trend { hours_ago: number; at: string; water_temp_f: number | null; wind_speed_mph: number | null; wind_dir_deg: number | null; wave_height_ft: number | null }
interface Station { station: string; used_for: readonly string[]; sources: readonly string[]; age_minutes: number; water_temp_f: number | null; wind_speed_mph: number | null; wind_dir_deg: number | null; wave_height_ft: number | null; trend: readonly Trend[] }
/** The station the result read: the one it took the water from, else the one it took the wind from. */
export function usedStation<T extends { used_for: readonly string[] }>(readings: readonly T[]): T | null {
  return readings.find((r) => r.used_for.includes("water")) ?? readings.find((r) => r.used_for.includes("wind")) ?? null;
}
export interface StationRow { label: string; title: string; value: string; unit: string; points: { x: number; y: number | null; tap: string }[]; table: [string, string][] }
/** Wind, waves and water temperature at a station over 48 hours: the latest value and every hour, for the readings it has. */
export function stationRows(r: Station, timeZone: string): StationRow[] {
  const when = (iso: string) => new Date(iso).toLocaleString("en-US", { weekday: "short", hour: "numeric", timeZone });
  const row = (label: string, title: string, unit: string, latest: number | null, value: (t: Trend) => number | null, extra?: (t: Trend) => string): StationRow | null => {
    const have = r.trend.filter((t) => value(t) !== null);
    if (latest === null || have.length < 2) return null;
    const say = (t: Trend) => `${value(t)!.toFixed(1)} ${unit}${extra ? extra(t) : ""}, ${when(t.at)}`;
    return {
      label, title, unit, value: latest.toFixed(1),
      points: r.trend.map((t) => ({ x: -t.hours_ago, y: value(t), tap: value(t) === null ? "" : say(t) })),
      table: [...have].reverse().map((t) => [when(t.at), `${value(t)!.toFixed(1)} ${unit}${extra ? extra(t) : ""}`]),
    };
  };
  return [
    row("Wind", "Wind speed", "mph", r.wind_speed_mph, (t) => t.wind_speed_mph, (t) => (t.wind_dir_deg === null ? "" : ` from ${windFrom(t.wind_dir_deg)}`)),
    row("Waves", "Wave height", "ft", r.wave_height_ft, (t) => t.wave_height_ft),
    row("Water temp", "Water temperature", "°F", r.water_temp_f, (t) => t.water_temp_f),
  ].filter((x): x is StationRow => x !== null);
}

/** "Plan · Wed Jul 15", from the plan's date. */
export const dateLabel = (date: string) => `Plan · ${new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).replace(",", "")}`;

/** Ticks for a depth axis from the surface to `scale` ft: every 10 ft in shallow water, 20 or 50 in deeper, and the bottom itself. A tick too close to the bottom is left out. */
export function depthTicks(scale: number): number[] {
  const step = scale <= 70 ? 10 : scale <= 150 ? 20 : 50;
  const ticks: number[] = [];
  for (let d = 0; d < scale && scale - d >= step * 0.6; d += step) ticks.push(d);
  return [...ticks, scale];
}

/** The temperature at a depth, read off a profile between its readings. Null with no profile; the nearest end beyond it. */
export function tempAt(profile: readonly { depth_ft: number; temp_f: number }[], depth: number): number | null {
  const p = [...profile].sort((a, b) => a.depth_ft - b.depth_ft);
  if (!p.length) return null;
  if (depth <= p[0]!.depth_ft) return p[0]!.temp_f;
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1]!, b = p[i]!;
    if (depth <= b.depth_ft) return Math.round((a.temp_f + ((depth - a.depth_ft) / (b.depth_ft - a.depth_ft)) * (b.temp_f - a.temp_f)) * 10) / 10;
  }
  return p[p.length - 1]!.temp_f;
}
