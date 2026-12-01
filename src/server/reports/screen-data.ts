/**
 * Everything the reports screen shows for a port and day (docs/PORT-MAP-REPORTS.md, 4): the digest, and every
 * report from the last 21 days that counts for the season's species, this port's alone or with its neighbors.
 * Each report's text is shown as the DNR wrote it: displayed as plain text, never read as an instruction, and
 * never handed to a model. Anglers on this app are one grouped row, never a trip or a name.
 */
import { z } from "zod";
import type { Queryable } from "../db";
import { recommend, recommendInput } from "../recommend";
import { digestForRec, type SummaryDeps } from "../summaries/make";
import type { Digest } from "../summaries/schema";
import { appLine, reportLine, speciesNote } from "./screen";

export const reportsInput = recommendInput.pick({ port: true, date: true, target: true }).extend({ nearby: z.boolean().default(false) });

export interface ScreenReport {
  port: string; report_date: string; nearby: boolean; distance_mi: number;
  /** The DNR's paragraph for this port, as written. Null when none was stored. */
  text: string | null;
  depth_ft: { min: number; max: number } | null;
  species: string[]; lures: string[];
  /** The report in the app's own words, shown only when its text is missing. */
  line: string;
}
export interface ReportsScreen {
  port: string; date: string;
  species_note: string;
  /** The season's fish, for the Targets line. */
  targets: string[];
  digest: Digest;
  reports: ScreenReport[];
  /** Neighboring reports left out while "This port" is chosen, so the switch can say there are more. */
  nearby_count: number;
  app: { first: string; last: string; anglers: number; line: string; depth_ft: { min: number; max: number } | null; species: string[]; lure_types: string[] } | null;
  paused: string | null;
}

/** The DNR's paragraph for each report row, by port, date and species. */
async function reportTexts(q: Queryable | null, keys: { port: string; report_date: string }[]): Promise<Map<string, string>> {
  if (!q || !keys.length) return new Map();
  const { rows } = await q.query(
    `select p.name as port, u.report_date::text as report_date, u.species, u.source_paragraph
     from public.usable_report_rows u join public.ports p on p.id = u.port_id
     where (p.name, u.report_date::text) in (select * from unnest($1::text[], $2::text[]))`,
    [keys.map((k) => k.port), keys.map((k) => k.report_date)]);
  return new Map(rows.map((r) => [`${r.port}|${r.report_date}|${r.species}`, (r.source_paragraph as string | null)?.trim() || ""]));
}

export async function reportsFor(raw: z.input<typeof reportsInput>, deps: SummaryDeps): Promise<ReportsScreen> {
  const input = reportsInput.parse(raw);
  const { nearby, ...ask } = input;
  const rec = await recommend({ ...ask, answers: {} }, { db: deps.db, now: deps.now, store: false, user: deps.user });
  const { digest, facts, app } = await digestForRec(rec, input.date, deps);
  const species = new Set(facts.reports.map((r) => r.species));
  const counted = (rec.reports_apply ? rec.reports : []).filter((r) => species.has(r.species));
  const shown = counted.filter((r) => nearby || r.distance_mi === 0);
  const texts = await reportTexts(deps.db, shown.map((r) => ({ port: r.port, report_date: r.report_date })));
  return {
    port: rec.conditions.port.name, date: input.date,
    species_note: speciesNote({ cold: rec.season.cold, target: rec.engine.target ?? "chinook" }),
    targets: [...rec.season.targets],
    digest,
    reports: shown.map((r) => ({
      port: r.port, report_date: r.report_date, nearby: r.distance_mi > 0, distance_mi: r.distance_mi,
      text: texts.get(`${r.port}|${r.report_date}|${r.species}`) || null,
      depth_ft: r.lure_depth_min_ft !== null && r.lure_depth_max_ft !== null ? { min: r.lure_depth_min_ft, max: r.lure_depth_max_ft } : null,
      species: r.all_species ?? [r.species], lures: r.all_lures ?? r.lures,
      // Said in the app's words when the DNR's own paragraph was not stored.
      line: reportLine(r),
    })),
    nearby_count: counted.length - counted.filter((r) => r.distance_mi === 0).length,
    app: app ? { first: app.first, last: app.last, anglers: app.anglers, line: appLine(app), depth_ft: app.depth_ft, species: app.species, lure_types: app.lure_types } : null,
    paused: rec.reports_paused?.line ?? null,
  };
}
