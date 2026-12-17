/**
 * Home's season card (docs/SEASON-CARD.md): what charters usually keep out of a port in a month, from the DNR's
 * charter logs (`charter_months`, docs/CHARTER-MONTHS.md). Pure. The cards are worked out once, when the charter
 * months are loaded, and stored in `charter_season` (src/server/season-card.ts); Home reads one row.
 *
 * History, not a forecast: nothing here reaches the engine.
 */
import { CHARTER_FISH, FISH_NAMES, MONTH_NAMES, type CharterMonth } from "./charter";

export interface SeasonOptions {
  /** The newest years of the logs that count (charter_years). */
  years: number;
  /** A month needs this many angler hours over those years (season_min_hours)... */
  minHours: number;
  /** ...in at least this many years (season_min_years). */
  minYears: number;
}
export const SEASON_DEFAULTS: SeasonOptions = { years: 10, minHours: 1000, minYears: 5 };

/** A fish shows at this rate this month, and only if it reaches FISH_BEST_MIN in some month here. */
export const FISH_MIN = 2;
export const FISH_BEST_MIN = 3;
/** Peak: at least this share of the fish's own best qualifying month at this port. */
export const PEAK_SHARE = 0.85;
export const MAX_ROWS = 4;

export interface SeasonRow {
  species: string;
  /** "Lake trout". */
  name: string;
  /** Kept fish per 100 charter angler hours, unrounded. */
  rate: number;
  /** Rate over the top rate on this card, 0 to 1. */
  bar: number;
  peak: boolean;
}

/** One month of the top fish's season: its rate in each month that qualifies, for the card's curve. */
export interface SeasonPoint { month: number; rate: number }

export type SeasonCard =
  | { state: "normal"; month: number; from_year: number; to_year: number; rows: SeasonRow[]; sentence: string | null; season: SeasonPoint[] }
  | { state: "thin"; month: number; from_year: number; to_year: number; line: string; run: string; months: number[] };

const lower = (name: string) => name.toLowerCase();
const upperFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Every month's card for one port, or null when no month qualifies (the card is not shown at all). A month that
 * doesn't qualify, including a month with no trips, is the thin card.
 */
/** Kept fish per 100 angler hours for every month that qualifies, over the window's years. Null when no rows have hours. */
function monthRates(rows: CharterMonth[], o: SeasonOptions): { from: number; to: number; rates: Map<number, Record<string, number>> } | null {
  const used = rows.filter((r) => r.hours > 0);
  if (!used.length) return null;
  const to = Math.max(...used.map((r) => r.year)), from = Math.max(to - o.years + 1, Math.min(...used.map((r) => r.year)));
  const sums = new Map<number, { hours: number; years: Set<number>; kept: Map<string, number> }>();
  for (const r of used) {
    if (r.year < from) continue;
    const m = sums.get(r.month) ?? { hours: 0, years: new Set<number>(), kept: new Map<string, number>() };
    m.hours += r.hours;
    m.years.add(r.year);
    for (const [s, c] of Object.entries(r.catch)) m.kept.set(s, (m.kept.get(s) ?? 0) + c.kept);
    sums.set(r.month, m);
  }
  // Rates for the months that qualify: kept fish over angler hours, per 100.
  const rates = new Map<number, Record<string, number>>();
  for (const [month, m] of sums) {
    if (m.hours < o.minHours || m.years.size < o.minYears) continue;
    rates.set(month, Object.fromEntries(CHARTER_FISH.map((s) => [s, ((m.kept.get(s) ?? 0) / m.hours) * 100])));
  }
  return { from, to, rates };
}

export function seasonCards(rows: CharterMonth[], o: SeasonOptions): Map<number, SeasonCard> | null {
  const mr = monthRates(rows, o);
  if (!mr || !mr.rates.size) return null;
  const { from, to, rates } = mr;
  const best = Object.fromEntries(CHARTER_FISH.map((s) => [s, Math.max(...[...rates.values()].map((r) => r[s]!))]));
  const qualifying = [...rates.keys()].sort((a, b) => a - b);
  const run = `Charters here usually run ${MONTH_NAMES[qualifying[0]! - 1]} to ${MONTH_NAMES[qualifying.at(-1)! - 1]}.`;

  const out = new Map<number, SeasonCard>();
  for (let month = 1; month <= 12; month++) {
    const r = rates.get(month);
    if (!r) {
      out.set(month, { state: "thin", month, from_year: from, to_year: to, line: `Too few charter trips in ${MONTH_NAMES[month - 1]} to say.`, run, months: qualifying });
      continue;
    }
    const shown = CHARTER_FISH.filter((s) => r[s]! >= FISH_MIN && best[s]! >= FISH_BEST_MIN).sort((a, b) => r[b]! - r[a]!).slice(0, MAX_ROWS);
    const top = shown.length ? r[shown[0]!]! : 0;
    const cardRows: SeasonRow[] = shown.map((s) => ({ species: s, name: FISH_NAMES[s]!, rate: r[s]!, bar: top ? r[s]! / top : 0, peak: r[s]! >= PEAK_SHARE * best[s]! }));
    const lead = shown[0];
    const season = lead ? qualifying.map((m) => ({ month: m, rate: rates.get(m)![lead]! })) : [];
    out.set(month, { state: "normal", month, from_year: from, to_year: to, rows: cardRows, sentence: sentence(cardRows, month, rates.get((month % 12) + 1)), season });
  }
  return out;
}

/** The card's one line of context: deterministic, first match wins; null when none fits. */
function sentence(rows: SeasonRow[], month: number, next: Record<string, number> | undefined): string | null {
  const top = rows[0];
  if (!top) return null;
  if (top.peak) return `Best ${lower(top.name)} month of the year here.`;
  const other = rows.slice(1).find((x) => x.peak);
  if (other) return `${upperFirst(lower(other.name))} is at its best here this month.`;
  // A next month that doesn't qualify has no rate to compare.
  if (next) {
    const after = next[top.species]!;
    if (after >= 1.3 * top.rate) return `${upperFirst(lower(top.name))} usually picks up in ${MONTH_NAMES[month % 12]}.`;
    if (after <= 0.7 * top.rate) return `${upperFirst(lower(top.name))} usually tapers off after ${MONTH_NAMES[month - 1]}.`;
  }
  return null;
}

/** A row's one accessible name: "Chinook, about 25 kept per 100 charter angler hours, peak month." */
export const seasonRowLabel = (r: SeasonRow) =>
  `${r.name}, about ${Math.round(r.rate)} kept per 100 charter angler hours${r.peak ? ", peak month" : ""}.`;

/** The card's region name and header. */
export const seasonRegion = (month: number, port: string) => `Typical catch for ${MONTH_NAMES[month - 1]} at ${port}`;
export const seasonHeader = (month: number, port: string) => `Typical for ${MONTH_NAMES[month - 1]} · ${port}`;

/** The two lines under the card. The first is the DNR's wording, character for character. */
export const SEASON_CREDIT = ["Data derived from the Michigan Department of Natural Resources.", "Bars and ratings are Waypoint's calculations."] as const;

/** The month the card speaks for: the day Home is showing ("2026-05-14" is May), or this month when it can't tell. */
export function seasonMonth(day: string | null | undefined, now: Date = new Date()): number {
  const m = /^\d{4}-(\d{2})-\d{2}/.exec(day ?? "");
  const n = m ? Number(m[1]) : now.getMonth() + 1;
  return n >= 1 && n <= 12 ? n : now.getMonth() + 1;
}

/** The meter's lit steps, 1 to 5, for a fish's rate against the top fish's. */
export const seasonMeter = (share: number) => Math.max(1, Math.min(5, Math.ceil(5 * share - 1e-9)));

/**
 * The top fish's season as a smooth curve in a 342 by 128 box: one point a charter month, zero on the base line and
 * the season's best at the top. `now` marks this month, or null when it isn't a charter month.
 */
export function seasonCurve(season: SeasonPoint[], month: number) {
  const width = 342, height = 128, top = 30, base = height - 24;
  const step = width / Math.max(1, season.length);
  const hi = Math.max(...season.map((p) => p.rate), 0.0001);
  const pts = season.map((p, i) => ({ month: p.month, x: step * (i + 0.5), y: base - ((base - top) * p.rate) / hi }));
  const f = (n: number) => Number(n.toFixed(1));
  let line = pts.length ? `M${f(pts[0]!.x)},${f(pts[0]!.y)}` : "";
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(i - 1, 0)]!, p1 = pts[i]!, p2 = pts[i + 1]!, p3 = pts[Math.min(i + 2, pts.length - 1)]!;
    line += ` C${f(p1.x + (p2.x - p0.x) / 6)},${f(p1.y + (p2.y - p0.y) / 6)} ${f(p2.x - (p3.x - p1.x) / 6)},${f(p2.y - (p3.y - p1.y) / 6)} ${f(p2.x)},${f(p2.y)}`;
  }
  const area = pts.length ? `${line} L${f(pts.at(-1)!.x)},${base} L${f(pts[0]!.x)},${base} Z` : "";
  const at = pts.find((p) => p.month === month);
  return {
    width, height, top, base, line, area,
    ticks: pts.map((p) => ({ month: p.month, x: f(p.x) })),
    now: at ? { x: f(at.x), y: f(at.y), pill: f(Math.min(Math.max(at.x, 22), width - 22)) } : null,
  };
}

/** The off-season ribbon in a 342-wide box: the months charters run as one bar, and this month's mark. */
export function seasonRibbon(months: number[], month: number) {
  const width = 342, step = width / 12;
  const first = Math.min(...months), last = Math.max(...months);
  return {
    width,
    run: months.length ? { x: step * (first - 1) + 2, w: step * (last - first + 1) - 4 } : null,
    now: step * (month - 0.5),
    ticks: Array.from({ length: 12 }, (_, i) => ({ month: i + 1, x: step * (i + 0.5), lit: months.includes(i + 1) })),
  };
}

/** The curve's meaning in words, for a screen reader: the curve itself is hidden from it. */
export const seasonSummary = (name: string, season: SeasonPoint[], month: number) =>
  `${name} through the charter season, kept per 100 angler hours: ${season.map((p) => `${MONTH_NAMES[p.month - 1]} about ${Math.round(p.rate)}${p.month === month ? " (this month)" : ""}`).join(", ")}.`;

/** One fish across the port's charter season, for the catches page (docs/SEASON-CARD.md, "Full season"). */
export interface SeasonFish {
  species: string;
  name: string;
  /** Kept per 100 angler hours, one a charter month, in the order of FullSeason.months. */
  rates: number[];
  /** The month of its best rate here. */
  best: number;
  /** Months within PEAK_SHARE of that best; empty for a fish that never reaches FISH_BEST_MIN. */
  peaks: number[];
  /** Drawn as a curve: it reaches FISH_BEST_MIN in some month here. The rest are in the table only. */
  shown: boolean;
}
export interface FullSeason {
  from_year: number;
  to_year: number;
  /** The charter months that qualify, in order. */
  months: number[];
  /** Every charter fish, the drawn ones first, most kept at its best first. */
  fish: SeasonFish[];
  /** Each charter month's line, the season card's sentence or, when none fits, which fish is kept most. */
  lines: Record<number, string>;
}

/** The whole charter season at one port, on the season card's rules. Null when no month qualifies. */
export function fullSeason(rows: CharterMonth[], o: SeasonOptions): FullSeason | null {
  const mr = monthRates(rows, o);
  const cards = seasonCards(rows, o);
  if (!mr || !mr.rates.size || !cards) return null;
  const months = [...mr.rates.keys()].sort((a, b) => a - b);
  const fish: SeasonFish[] = CHARTER_FISH.map((s) => {
    const rates = months.map((m) => mr.rates.get(m)![s]!);
    const top = Math.max(...rates);
    const shown = top >= FISH_BEST_MIN;
    return { species: s, name: FISH_NAMES[s]!, rates, best: months[rates.indexOf(top)]!, peaks: shown ? months.filter((_, i) => rates[i]! >= PEAK_SHARE * top) : [], shown };
  }).sort((a, b) => Number(b.shown) - Number(a.shown) || Math.max(...b.rates) - Math.max(...a.rates));
  const lines: Record<number, string> = {};
  for (const m of months) {
    const card = cards.get(m);
    const lead = fish.filter((f) => f.shown).sort((a, b) => b.rates[months.indexOf(m)]! - a.rates[months.indexOf(m)]!)[0];
    lines[m] = card?.state === "normal" && card.sentence ? card.sentence : lead ? `${lead.name} is the most kept fish here in ${MONTH_NAMES[m - 1]}.` : `Few fish kept here in ${MONTH_NAMES[m - 1]}.`;
  }
  return { from_year: mr.from, to_year: mr.to, months, fish, lines };
}

/** A fish's season as a smooth line in a w by h box, scaled to `hi`: the points, the path and the filled area. */
export function seasonPath(rates: number[], hi: number, w: number, h: number, pad = { top: 8, base: 8 }) {
  const step = w / Math.max(1, rates.length), base = h - pad.base, top = pad.top, max = Math.max(hi, 0.0001);
  const f = (n: number) => Number(n.toFixed(1));
  const pts = rates.map((r, i) => ({ x: f(step * (i + 0.5)), y: f(base - ((base - top) * r) / max) }));
  let line = pts.length ? `M${pts[0]!.x},${pts[0]!.y}` : "";
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!, b = pts[i]!, mx = f((a.x + b.x) / 2);
    line += ` C${mx},${a.y} ${mx},${b.y} ${b.x},${b.y}`;
  }
  const area = pts.length ? `${line} L${pts.at(-1)!.x},${base} L${pts[0]!.x},${base} Z` : "";
  return { pts, line, area, base };
}
