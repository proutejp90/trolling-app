/**
 * The DNR's charter logs, summed by port and month (docs/CHARTER-MONTHS.md). Pure: the import script reads the
 * DNR's two files with these, the server reads the stored months, and the catches card and Ask shape them.
 *
 * The rates are Waypoint's own calculation from data derived from the Michigan Department of Natural Resources.
 */

import type { Target } from "./target";

/** The DNR's species codes, as the app names the fish. */
export const CHARTER_CODES: Record<string, string> = {
  CHS: "chinook", COS: "coho", RBT: "steelhead", LAT: "lake_trout", BNT: "brown_trout",
  WAE: "walleye", YEP: "yellow_perch", SMB: "smallmouth_bass", NOC: "northern_pike", MUS: "muskellunge", OTH: "other",
};
/** The fish the calendar shows, in this order. */
export const CHARTER_FISH = ["chinook", "coho", "steelhead", "lake_trout", "brown_trout"] as const;
export const FISH_NAMES: Record<string, string> = { chinook: "Chinook", coho: "Coho", steelhead: "Steelhead", lake_trout: "Lake trout", brown_trout: "Brown trout" };
export const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** The DNR's port names where they differ from the app's. Others are matched by name, case aside. */
const PORT_NAMES: Record<string, string> = { "FRANKFORT-ELBERTA": "Frankfort", "HOLLAND STATE PARK": "Holland" };
const APP_PORTS = ["St. Joseph", "South Haven", "Holland", "Grand Haven", "Muskegon", "Pentwater", "Ludington", "Manistee", "Frankfort", "Leland"];

export type Catch = { kept: number; released: number };
export interface CharterMonth { port: string; year: number; month: number; hours: number; catch: Record<string, Catch> }

/** A small CSV reader: quoted or bare fields, no commas inside quotes in these files but handled anyway. */
export function parseCsv(text: string): string[][] {
  const out: string[][] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const row: string[] = [];
    let cur = "", quoted = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i]!;
      if (quoted) {
        if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') quoted = false; else cur += c;
      } else if (c === '"') quoted = true;
      else if (c === ",") { row.push(cur); cur = ""; } else cur += c;
    }
    row.push(cur);
    out.push(row);
  }
  return out;
}

/** The DNR's site list: each Lake Michigan grid ("lm_…") that belongs to one of the app's ports. */
export function sitePorts(csv: string): Map<string, string> {
  const [head, ...rows] = parseCsv(csv);
  const col = (n: string) => head!.indexOf(n);
  const port = col("Port"), grid = col("Alpha-Grid");
  const byUpper = new Map(APP_PORTS.map((p) => [p.toUpperCase(), p]));
  const out = new Map<string, string>();
  for (const r of rows) {
    const name = r[port]!.trim().toUpperCase(), g = r[grid]!.trim();
    const app = PORT_NAMES[name] ?? byUpper.get(name);
    if (app && g.startsWith("lm_")) out.set(g, app);
  }
  return out;
}

/** The charter file summed by port, year and month. Also how many Lake Michigan hours it held and how many it placed. */
export function charterMonths(csv: string, sites: Map<string, string>): { rows: CharterMonth[]; lake_hours: number; placed_hours: number } {
  const [head, ...rows] = parseCsv(csv);
  const col = (n: string) => head!.indexOf(n);
  const [yr, mo, grid, hrs] = [col("Report_Year"), col("Report_Month"), col("Alpha_Grid"), col("effort_angler_hours")];
  const codes = Object.keys(CHARTER_CODES);
  const by = new Map<string, CharterMonth>();
  let lake = 0, placed = 0;
  for (const r of rows) {
    const g = r[grid]!.trim();
    if (!g.startsWith("lm_")) continue;
    const hours = Number(r[hrs]) || 0;
    lake += hours;
    const port = sites.get(g);
    if (!port) continue;
    placed += hours;
    const year = Number(r[yr]), month = Number(r[mo]);
    const key = `${port}/${year}/${month}`;
    const m = by.get(key) ?? { port, year, month, hours: 0, catch: {} };
    m.hours += hours;
    for (const code of codes) {
      const kept = Number(r[col(`Kept_${code}`)]) || 0, released = Number(r[col(`Released_${code}`)]) || 0;
      if (!kept && !released) continue;
      const name = CHARTER_CODES[code]!;
      const c = m.catch[name] ?? { kept: 0, released: 0 };
      c.kept += kept; c.released += released;
      m.catch[name] = c;
    }
    by.set(key, m);
  }
  const out = [...by.values()].sort((a, b) => a.port.localeCompare(b.port) || a.year - b.year || a.month - b.month);
  return { rows: out, lake_hours: lake, placed_hours: placed };
}

export interface UsualSpecies { species: string; fish: number; per100: number }
export interface UsualMonth { month: number; hours: number; years: number; shown: boolean; species: UsualSpecies[] }
export interface Usual { from_year: number; to_year: number; months: UsualMonth[] }
export interface UsualOptions { years: number; minHours: number; minYears: number }

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * What a port usually gives by month: the last `years` years of the file, each month's fish over its angler hours,
 * per 100 hours, kept and released together. A month with fewer than `minHours` hours or `minYears` years with
 * any hours gets no rate.
 */
export function usualByMonth(rows: CharterMonth[], o: UsualOptions): Usual | null {
  if (!rows.length) return null;
  // The window is the last `years` years of the file; the years named are the ones it actually holds.
  const to = Math.max(...rows.map((r) => r.year)), from = Math.max(to - o.years + 1, Math.min(...rows.map((r) => r.year)));
  const months = new Map<number, { hours: number; years: Set<number>; fish: Map<string, number> }>();
  for (const r of rows) {
    if (r.year < from || r.hours <= 0) continue;
    const m = months.get(r.month) ?? { hours: 0, years: new Set(), fish: new Map() };
    m.hours += r.hours;
    m.years.add(r.year);
    for (const [s, c] of Object.entries(r.catch)) m.fish.set(s, (m.fish.get(s) ?? 0) + c.kept + c.released);
    months.set(r.month, m);
  }
  return {
    from_year: from, to_year: to,
    months: [...months.entries()].sort((a, b) => a[0] - b[0]).map(([month, m]) => ({
      month, hours: Math.round(m.hours), years: m.years.size, shown: m.hours >= o.minHours && m.years.size >= o.minYears,
      species: CHARTER_FISH.filter((s) => (m.fish.get(s) ?? 0) > 0).map((s) => ({ species: s, fish: m.fish.get(s)!, per100: round1((m.fish.get(s)! / m.hours) * 100) })),
    })),
  };
}

/** Fixed breaks, fish per 100 angler hours, so one port reads the same as another: 1 to 5 on the viz ramp. */
export const rateStep = (per100: number) => (per100 < 2 ? 1 : per100 < 5 ? 2 : per100 < 10 ? 3 : per100 < 20 ? 4 : 5);

export type SeasonAnswer =
  | { available: true; port: string; from_year: number; to_year: number; months: { month: number; hours: number; years: number; species: UsualSpecies[] }[] }
  | { available: false; note: string };

/** Ask's get_season: the months asked about that have a rate, with the fish asked about (or all of them). */
export function seasonAnswer(u: Usual | null, port: string, ask: { species?: string | null; month?: number | null }): SeasonAnswer {
  if (!u || !u.months.length) return { available: false, note: `No charter data for ${port}.` };
  const picked = ask.month ? u.months.filter((m) => m.month === ask.month) : u.months;
  const shown = picked.filter((m) => m.shown);
  if (!shown.length) return { available: false, note: ask.month ? `Too few charter hours at ${port} in ${MONTH_NAMES[ask.month - 1]} to give a rate.` : `Too few charter hours at ${port} to give a rate.` };
  return {
    available: true, port, from_year: u.from_year, to_year: u.to_year,
    months: shown.map((m) => ({ month: m.month, hours: m.hours, years: m.years, species: ask.species ? m.species.filter((s) => s.species === ask.species) : m.species })),
  };
}

const lowerFish = (s: string) => (s === "chinook" ? "Chinook" : FISH_NAMES[s]!.toLowerCase());
const about = (n: number) => (n >= 10 ? Math.round(n) : Math.round(n * 10) / 10).toString();

/** One line for the month given: its top two fish with their rates, or why there is none. */
export function monthLine(u: Usual, month: number): string {
  const m = u.months.find((x) => x.month === month), name = MONTH_NAMES[month - 1];
  if (!m) return `In ${name}, the charter logs hold no trips here.`;
  if (!m.shown) return `In ${name}, too few charter hours here to give a rate.`;
  const top = [...m.species].sort((a, b) => b.per100 - a.per100).slice(0, 2);
  if (!top.length) return `In ${name}, charter boats here logged no salmon or trout.`;
  return `In ${name}, charter boats here caught about ${top.map((s) => `${about(s.per100)} ${lowerFish(s.species)}`).join(" and ")} per 100 angler hours.`;
}

/**
 * The months whose pre-picked fish comes from the charter logs (DECISIONS, Charter target fish, Dec 2026):
 * March to May and October, where the month rule is a guess. Summer keeps Chinook; the logs count fish, not what
 * the boats were after, and lake trout outnumber Chinook at the southern ports all summer.
 */
export const CHARTER_PICK_MONTHS = [3, 4, 5, 10] as const;
/** The fish the angler can target, in the picker's order. Coho and steelhead are counted but never picked. */
const TARGET_FISH: readonly Target[] = ["chinook", "lake_trout", "brown_trout"];

/** Each target fish's rate this month, best first, or null when the month has no rate. */
function targetRates(u: Usual | null, month: number): { species: Target; per100: number }[] | null {
  const m = u?.months.find((x) => x.month === month);
  if (!m?.shown) return null;
  return TARGET_FISH.map((t) => ({ species: t, per100: m.species.find((s) => s.species === t)?.per100 ?? 0 })).sort((a, b) => b.per100 - a.per100);
}

/** The fish pre-picked for a month: in a shoulder month with a rate, the target fish caught most; a tie or anything else keeps `fallback`. */
export function charterTarget(u: Usual | null, month: number, fallback: Target): Target {
  if (!(CHARTER_PICK_MONTHS as readonly number[]).includes(month)) return fallback;
  const rates = targetRates(u, month);
  if (!rates || rates[0]!.per100 <= 0) return fallback;
  const own = rates.find((r) => r.species === fallback)!.per100;
  return rates[0]!.per100 > own ? rates[0]!.species : fallback;
}

/**
 * The line under the picker. Another target fish caught more: it is named against the one shown. The one shown
 * leads, in a shoulder month: it is named against the next. Otherwise, or with no rate, nothing.
 */
export function targetLine(u: Usual | null, month: number, target: Target): string | null {
  const rates = targetRates(u, month);
  if (!rates) return null;
  const name = MONTH_NAMES[month - 1], own = rates.find((r) => r.species === target)!, best = rates[0]!;
  const rate = (n: number) => (n > 0 ? (n < 0.1 ? "<0.1" : about(n)) : "none");
  if (best.per100 > own.per100) return `In ${name}, charter boats here caught more ${lowerFish(best.species)} than ${lowerFish(target)}: about ${rate(best.per100)} vs ${rate(own.per100)} per 100 angler hours.`;
  if (!(CHARTER_PICK_MONTHS as readonly number[]).includes(month) || own.per100 <= 0) return null;
  const next = rates.find((r) => r.species !== target)!;
  if (next.per100 >= own.per100) return null;
  if (next.per100 > 0) return `In ${name}, charter boats here caught more ${lowerFish(target)} than ${lowerFish(next.species)}: about ${rate(own.per100)} vs ${rate(next.per100)} per 100 angler hours.`;
  const none = TARGET_FISH.filter((t) => t !== target).map(lowerFish).join(" or ");
  return `In ${name}, charter boats here caught about ${rate(own.per100)} ${lowerFish(target)} per 100 angler hours, and no ${none}.`;
}
