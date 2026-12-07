/**
 * How recent DNR report rows are read against a recommendation. All of it is code:
 * whether a report agrees or conflicts is worked out here, never by the agent.
 */
import type { EngineResult, SetupLureType } from "@recommender/engine";
import type { ReportRow } from "../agent/schema";
import type { Queryable } from "../db";
import { distanceMi } from "../../../seed/geo";

export type Verdict = "agrees" | "conflicts" | null;
/** A usable row, with how far its port is from the one asked about (0 for the port itself). */
export interface NearbyRow extends ReportRow { distance_mi: number }

export const LURE_WORDS: Record<SetupLureType, RegExp> = { spoon: /spoon/i, plug: /plug|j-?plug/i, flasher_fly: /flasher|fly|flies|dodger/i, meat_rig: /meat|herring|cut bait/i, crankbait: /crankbait|crank bait|body bait/i, crawler_harness: /harness|crawler/i };

/**
 * A report conflicts when it says how deep the lures ran and that range does not touch the
 * engine's depth range. It agrees when the ranges overlap and, if the report names lures,
 * the first-ranked setup's type is among them. Otherwise it says nothing either way.
 */
export function judge(row: ReportRow, engine: EngineResult): Verdict {
  if (!engine.depth_ft || row.lure_depth_min_ft === null || row.lure_depth_max_ft === null) return null;
  const overlap = row.lure_depth_min_ft <= engine.depth_ft.max && row.lure_depth_max_ft >= engine.depth_ft.min;
  if (!overlap) return "conflicts";
  const first = engine.setups[0];
  if (!first) return null;
  return row.lures.length === 0 || row.lures.some((l) => LURE_WORDS[first.lure_type].test(l)) ? "agrees" : null;
}

const SPECIES_KEY: Record<string, string> = { "Chinook": "chinook", "Brown trout": "brown_trout", "Steelhead": "steelhead", "Lake trout": "lake_trout", "Coho": "coho" };
export const SPECIES_NAME: Record<string, string> = { chinook: "Chinook", brown_trout: "brown trout", steelhead: "steelhead", lake_trout: "lake trout", coho: "coho", trout: "trout", salmon: "salmon", atlantic_salmon: "Atlantic salmon", pink_salmon: "pink salmon" };

/**
 * Which species' report lines count, from the period's targets (docs/YEAR-ROUND.md). In the Chinook season:
 * Chinook and unnamed salmon, as before. In the cold season: brown trout, steelhead, lake trout and coho,
 * and unnamed trout or salmon. The period's own targets come first. A report never changes the targets.
 */
export function speciesFor(season: { cold: boolean; targets: readonly string[] }): string[] {
  if (!season.cold) return ["chinook", "salmon"];
  const targets = season.targets.map((t) => SPECIES_KEY[t]).filter((x): x is string => Boolean(x) && x !== "chinook");
  return [...new Set([...targets, "brown_trout", "steelhead", "lake_trout", "coho", "trout", "salmon"])];
}

/**
 * One entry per report date, for the nearest port that has lines: the row that says most about depth,
 * carrying every species and lure the report named there, in the order given.
 */
export function perReport(rows: NearbyRow[], order: readonly string[]): NearbyRow[] {
  const place = (s: string) => { const i = order.indexOf(s); return i < 0 ? order.length : i; };
  const byDate = new Map<string, NearbyRow[]>();
  for (const r of rows) byDate.set(r.report_date, [...(byDate.get(r.report_date) ?? []), r]);
  return [...byDate.values()].map((all) => {
    const nearest = Math.min(...all.map((r) => r.distance_mi));
    const here = all.filter((r) => r.distance_mi === nearest && r.port === all.find((x) => x.distance_mi === nearest)!.port).sort((a, b) => place(a.species) - place(b.species));
    const lead = here.find((r) => r.lure_depth_min_ft !== null) ?? here[0]!;
    return { ...lead, all_species: [...new Set(here.map((r) => r.species))], all_lures: [...new Set(here.flatMap((r) => r.lures))] };
  }).sort((a, b) => b.report_date.localeCompare(a.report_date));
}

/** One row per report date: the port's own before a neighbor's, Chinook before unnamed salmon, nearest first. */
export function onePerReport(rows: NearbyRow[]): NearbyRow[] {
  const best = new Map<string, NearbyRow>();
  const rank = (r: NearbyRow) => r.distance_mi * 10 + (r.species === "chinook" ? 0 : 1);
  for (const r of rows) {
    const kept = best.get(r.report_date);
    if (!kept || rank(r) < rank(kept)) best.set(r.report_date, r);
  }
  return [...best.values()].sort((a, b) => b.report_date.localeCompare(a.report_date));
}

/** The newest row that states a temperature break, the port's own first. Level 3 on the temperature ladder. */
export function reportBreak(rows: NearbyRow[]): NearbyRow | null {
  return [...rows].filter((r) => r.break_depth_ft !== null).sort((a, b) => a.distance_mi - b.distance_mi || b.report_date.localeCompare(a.report_date))[0] ?? null;
}

/** What the reports say for confidence: the newest report with a verdict decides. */
export function evidenceFrom(rows: (ReportRow & { verdict: Verdict })[]): Verdict {
  return rows.find((r) => r.verdict !== null)?.verdict ?? null;
}

const dateWords = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
const range = (min: number | null, max: number | null, unit: string) => (min === null || max === null ? null : min === max ? `${min} ${unit}` : `${min} to ${max} ${unit}`);

/** The note shown when the agent's words are not used. It states only what the row holds. */
export function templateNote(row: ReportRow & { verdict: Verdict }): string {
  const down = range(row.lure_depth_min_ft, row.lure_depth_max_ft, "ft down"), water = range(row.water_depth_min_ft, row.water_depth_max_ft, "ft of water");
  const where = [down, water ? `in ${water}` : null].filter(Boolean).join(" ");
  const lures = row.lures.length ? ` on ${row.lures.join(", ")}` : "";
  return `The ${dateWords(row.report_date)} ${row.port} report had ${SPECIES_NAME[row.species] ?? "fish"} ${where}${lures}, which ${row.verdict === "agrees" ? "agrees with this spread" : "is a different depth from this spread"}.`;
}

const list = (words: string[]) => (words.length <= 1 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`);
/** "spoon" reads "spoons"; words that are already plural or have no plural are left alone. */
const plural = (lure: string) => (/fly$/i.test(lure) ? lure.replace(/fly$/i, "flies") : /(s|spawn|meat)$/i.test(lure) ? lure : `${lure}s`);
const PLACE = { boat: "by boats on the lake", pier: "off the pier", harbor: "in the harbor" } as const;

/** A cold-season note: the species, the lures and the place, in the app's own words. The screen adds the source and date. */
export function seasonNote(row: NearbyRow): string {
  const species = (row.all_species ?? [row.species]).map((s) => SPECIES_NAME[s] ?? s);
  const named = list(species), start = named.charAt(0).toUpperCase() + named.slice(1);
  const lures = (row.all_lures ?? row.lures).map(plural);
  const where = PLACE[row.fished_from ?? "boat"];
  return lures.length ? `${start} on ${list(lures)} ${where.replace(/^by boats on/, "from boats on")}.` : `${start} caught ${where}.`;
}

/** Said when no report is recent enough to use. In the cold season the DNR has stopped for the year; in summer the app only knows what it has. */
export function pausedLine(lastDate: string, cold: boolean): string {
  return cold ? `The DNR report is paused for the season. The last one was ${dateWords(lastDate)}.` : `The app has no Michigan DNR report newer than ${dateWords(lastDate)}.`;
}

/** The date of the newest report stored, whatever it holds. Null when none has ever been read. */
export async function newestReportDate(q: Queryable, now: Date): Promise<string | null> {
  const { rows } = await q.query("select max(report_date)::text as d from public.reports where report_date <= $1", [now]);
  return (rows[0]?.d as string | null) ?? null;
}

/**
 * Usable rows for the species given, for the port and the ports within `neighborMiles`, between two dates.
 * In the Chinook season only boat fishing on the lake counts, as before. In the cold season pier and harbor lines count too.
 */
export async function loadReportRows(q: Queryable, port: { id: string | null; lat: number; lon: number }, now: Date, maxAgeDays: number, neighborMiles: number, filter: { species: string[]; shore: boolean; on?: string } = { species: ["chinook", "salmon"], shore: false }): Promise<NearbyRow[]> {
  if (!port.id) return [];
  const { rows } = await q.query(
    `select p.id as port_id, p.name as port, p.lat, p.lon, u.report_date::text as report_date, u.species, u.fished_from,
            u.water_depth_min_ft, u.water_depth_max_ft, u.lure_depth_min_ft, u.lure_depth_max_ft, u.lures, u.colors, u.water_temp_f, u.break_depth_ft, u.notes
     from public.usable_report_rows u join public.ports p on p.id = u.port_id
     where u.species = any($3::text[]) and (u.fished_from = 'boat' or $4) and u.report_date between $1 and $2`,
    filter.on ? [filter.on, filter.on, filter.species, filter.shore] : [new Date(now.getTime() - maxAgeDays * 86_400_000), now, filter.species, filter.shore],
  );
  const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  return rows
    .map((r) => ({
      port: r.port as string, report_date: r.report_date as string, species: r.species as string, fished_from: r.fished_from as "boat" | "pier" | "harbor",
      water_depth_min_ft: n(r.water_depth_min_ft), water_depth_max_ft: n(r.water_depth_max_ft), lure_depth_min_ft: n(r.lure_depth_min_ft), lure_depth_max_ft: n(r.lure_depth_max_ft),
      lures: r.lures as string[], colors: r.colors as string[], water_temp_f: n(r.water_temp_f), break_depth_ft: n(r.break_depth_ft), notes: r.notes as string | null,
      distance_mi: r.port_id === port.id ? 0 : Math.round(distanceMi(port.lat, port.lon, Number(r.lat), Number(r.lon)) * 10) / 10,
    }))
    .filter((r) => r.distance_mi <= neighborMiles)
    .sort((a, b) => b.report_date.localeCompare(a.report_date) || a.distance_mi - b.distance_mi);
}
