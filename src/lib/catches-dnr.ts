/**
 * What's working at a port from the DNR's weekly reports, with no anglers needed (docs/CATCHES-DNR.md, 2).
 * Pure: the server reads the rows, these functions shape them for the page.
 */

export type DnrRow = {
  report_date: string; species: string | null; fished_from: string | null;
  lure_depth_min_ft: number | null; lure_depth_max_ft: number | null;
  water_depth_min_ft: number | null; water_depth_max_ft: number | null;
  lures: string[]; colors: string[]; source_paragraph: string | null;
};

/** One report on the season chart: how far down over the water depth fished, and the DNR's own words. */
export type SeasonReport = {
  report_date: string;
  down: { min: number; max: number } | null;
  water: { min: number; max: number } | null;
  lures: string[]; colors: string[]; text: string | null;
};

export type DnrRecent = {
  reports: number; from: string; to: string;
  /** The most named lure type and color, each with how many of the reports named it. */
  lure: { name: string; n: number } | null;
  color: { name: string; n: number } | null;
  /** The span across the reports that gave one, with how many did. */
  down: { min: number; max: number; n: number } | null;
  water: { min: number; max: number; n: number } | null;
};

export type DnrSeason = { reports: SeasonReport[]; recent: DnrRecent | null; last_report: string | null };

const LURE_TYPES: [RegExp, string][] = [[/flasher|fly|flies/i, "Flasher and fly"], [/meat|cut bait|rig/i, "Meat rig"], [/plug|crank/i, "Plug"], [/spoon/i, "Spoon"]];
export const lureType = (s: string) => LURE_TYPES.find(([re]) => re.test(s))?.[1] ?? null;

const span = (rows: { min: number | null; max: number | null }[]) => {
  const got = rows.filter((r) => r.min !== null || r.max !== null);
  if (!got.length) return null;
  const lo = Math.min(...got.map((r) => r.min ?? r.max!)), hi = Math.max(...got.map((r) => r.max ?? r.min!));
  return { min: lo, max: hi };
};

/** One bar per report: its boat rows' depths put together, lures and colors without repeats. */
export function seasonFrom(rows: DnrRow[]): SeasonReport[] {
  const boat = rows.filter((r) => !r.fished_from || r.fished_from === "boat");
  const dates = [...new Set(boat.map((r) => r.report_date))].sort();
  return dates.map((d) => {
    const day = boat.filter((r) => r.report_date === d);
    return {
      report_date: d,
      down: span(day.map((r) => ({ min: r.lure_depth_min_ft, max: r.lure_depth_max_ft }))),
      water: span(day.map((r) => ({ min: r.water_depth_min_ft, max: r.water_depth_max_ft }))),
      lures: [...new Set(day.flatMap((r) => r.lures))],
      colors: [...new Set(day.flatMap((r) => r.colors.map((c) => c.toLowerCase())))],
      text: day.find((r) => r.source_paragraph)?.source_paragraph?.trim() ?? null,
    };
  }).filter((r) => r.down || r.water);
}

const top = (lists: string[][]) => {
  const n = new Map<string, number>();
  for (const l of lists) for (const k of new Set(l)) n.set(k, (n.get(k) ?? 0) + 1);
  const best = [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  return best ? { name: best[0], n: best[1] } : null;
};

/** The last reports inside the window, summed up; null when the window has none (the off-season). */
export function recentFrom(season: SeasonReport[], today: string, days: number, most = 4): DnrRecent | null {
  const since = new Date(Date.parse(`${today}T12:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
  const recent = season.filter((r) => r.report_date > since && r.report_date <= today).slice(-most);
  if (!recent.length) return null;
  const downs = recent.filter((r) => r.down), waters = recent.filter((r) => r.water);
  return {
    reports: recent.length, from: recent[0]!.report_date, to: recent.at(-1)!.report_date,
    lure: top(recent.map((r) => r.lures.map(lureType).filter((x): x is string => Boolean(x)))),
    color: top(recent.map((r) => r.colors)),
    down: downs.length ? { ...span(downs.map((r) => r.down!))!, n: downs.length } : null,
    water: waters.length ? { ...span(waters.map((r) => r.water!))!, n: waters.length } : null,
  };
}
