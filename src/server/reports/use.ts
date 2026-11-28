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

const LURE_WORDS: Record<SetupLureType, RegExp> = { spoon: /spoon/i, plug: /plug|j-?plug/i, flasher_fly: /flasher|fly|flies|dodger/i, meat_rig: /meat|herring|cut bait/i };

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
  return `The ${dateWords(row.report_date)} ${row.port} report had fish ${where}${lures}, which ${row.verdict === "agrees" ? "agrees with this spread" : "is a different depth from this spread"}.`;
}

/** Usable Chinook and salmon rows from the last `maxAgeDays`, for the port and the ports within `neighborMiles`. */
export async function loadReportRows(q: Queryable, port: { id: string | null; lat: number; lon: number }, now: Date, maxAgeDays: number, neighborMiles: number): Promise<NearbyRow[]> {
  if (!port.id) return [];
  const { rows } = await q.query(
    `select p.id as port_id, p.name as port, p.lat, p.lon, u.report_date::text as report_date, u.species,
            u.water_depth_min_ft, u.water_depth_max_ft, u.lure_depth_min_ft, u.lure_depth_max_ft, u.lures, u.colors, u.water_temp_f, u.break_depth_ft, u.notes
     from public.usable_report_rows u join public.ports p on p.id = u.port_id
     where u.species in ('chinook', 'salmon') and u.report_date between $1 and $2`,
    [new Date(now.getTime() - maxAgeDays * 86_400_000), now],
  );
  const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  return rows
    .map((r) => ({
      port: r.port as string, report_date: r.report_date as string, species: r.species as string,
      water_depth_min_ft: n(r.water_depth_min_ft), water_depth_max_ft: n(r.water_depth_max_ft), lure_depth_min_ft: n(r.lure_depth_min_ft), lure_depth_max_ft: n(r.lure_depth_max_ft),
      lures: r.lures as string[], colors: r.colors as string[], water_temp_f: n(r.water_temp_f), break_depth_ft: n(r.break_depth_ft), notes: r.notes as string | null,
      distance_mi: r.port_id === port.id ? 0 : Math.round(distanceMi(port.lat, port.lon, Number(r.lat), Number(r.lon)) * 10) / 10,
    }))
    .filter((r) => r.distance_mi <= neighborMiles)
    .sort((a, b) => b.report_date.localeCompare(a.report_date) || a.distance_mi - b.distance_mi);
}
