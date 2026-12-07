/**
 * Weekly ingest of the Michigan DNR fishing report: fetch new bulletins, cut out the
 * paragraph for each port the app covers, have the model extract rows, check them, store them.
 * A row that fails a check is stored for review and never feeds a recommendation.
 */
import type { Queryable } from "../db";
import { portWorked } from "../lakes";
import { extractRows, type ExtractCall } from "../reports/extract";
import { fetchBulletin, fetchReportList, type PlaceParagraph, type ReportListing } from "../sources/dnr";

export interface ReportsSummary {
  listed: number;
  reports: { report_date: string; url: string; ports: { port: string; rows: number; passed: number; error?: string }[] }[];
  skipped: string | null;
  errors: string[];
}

/** "Frankfort/Lake Michigan" is Frankfort. "Muskegon River" is not Muskegon. */
export function paragraphFor(port: string, places: PlaceParagraph[]): PlaceParagraph | null {
  return places.find((p) => p.place.split("/")[0]!.trim().toLowerCase() === port.toLowerCase()) ?? null;
}

export async function ingestReports(q: Queryable, now: Date, opts: { call: ExtractCall | null; ids?: string[]; reextract?: boolean; limit?: number; maxAgeDays?: number }): Promise<ReportsSummary> {
  const summary: ReportsSummary = { listed: 0, reports: [], skipped: null, errors: [] };
  // Without the model a report would be stored with no rows and never read again, so nothing is stored.
  if (!opts.call) { summary.skipped = "No model is configured, so no report was read."; return summary; }

  let list: ReportListing[];
  try { list = await fetchReportList(); } catch (err) { summary.errors.push(`Report list: ${(err as Error).message}`); return summary; }
  summary.listed = list.length;
  if (!list.length) { summary.skipped = "The DNR lists no reports. It suspends them over winter."; return summary; }

  const stored = new Set((await q.query("select source_url from public.reports")).rows.map((r) => r.source_url as string));
  const today = now.toISOString().slice(0, 10);
  // How far back a run looks for a report it has not stored: the season so far, so a missed run, or a first run
  // late in the season, catches up. The newest comes first, so a new report is never held up behind old ones.
  const catchUp = opts.maxAgeDays ?? Number((await q.query("select value from public.thresholds where name = 'report_catchup_days'")).rows[0]?.value ?? 120);
  const oldest = new Date(now.getTime() - (Number.isFinite(catchUp) && catchUp > 0 ? catchUp : 120) * 86_400_000).toISOString().slice(0, 10);
  const wanted = opts.ids
    ? list.filter((l) => opts.ids!.includes(l.id))
    : list.filter((l) => l.report_date >= oldest && l.report_date <= today && (opts.reextract || !stored.has(l.url))).slice(0, opts.limit ?? 2);
  if (!wanted.length) { summary.skipped = "No new report since the last one stored."; return summary; }

  const ports = (await q.query(`select id, name from public.ports where ${portWorked()} order by lat`)).rows as { id: string; name: string }[];
  for (const listing of wanted) {
    const entry: ReportsSummary["reports"][number] = { report_date: listing.report_date, url: listing.url, ports: [] };
    try {
      const bulletin = await fetchBulletin(listing);
      const found = ports.map((port) => ({ port, paragraph: paragraphFor(port.name, bulletin.places) })).filter((x): x is { port: typeof ports[number]; paragraph: PlaceParagraph } => x.paragraph !== null);
      const rawText = bulletin.places.map((p) => `${p.region} | ${p.place}: ${p.text}`).join("\n\n");
      const report = (await q.query(
        `insert into public.reports (source, source_url, report_date, raw_text, fetched_at) values ('michigan_dnr', $1, $2, $3, $4)
         on conflict (source_url) do update set raw_text = excluded.raw_text, fetched_at = excluded.fetched_at returning id`,
        [listing.url, listing.report_date, rawText, now],
      )).rows[0].id as string;

      // One model call per port paragraph, side by side: there are only a handful.
      const results = await Promise.all(found.map(async ({ port, paragraph }) => {
        try { return { port, paragraph, rows: await extractRows(port.name, listing.report_date, paragraph.text, opts.call!) }; }
        catch (err) { return { port, paragraph, error: (err as Error).message }; }
      }));
      for (const r of results) {
        if ("error" in r) { entry.ports.push({ port: r.port.name, rows: 0, passed: 0, error: r.error }); continue; }
        await q.query("delete from public.report_rows where report_id = $1 and port_id = $2 and review_status = 'auto'", [report, r.port.id]);
        for (const { row, passed, problems } of r.rows!) {
          await q.query(
            `insert into public.report_rows (report_id, port_id, species, source_paragraph, water_depth_min_ft, water_depth_max_ft, lure_depth_min_ft, lure_depth_max_ft,
                                             lures, colors, water_temp_f, break_depth_ft, notes, passed_validation, review_status, fished_from)
             values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'auto', $15)`,
            [report, r.port.id, row.species, r.paragraph.text, row.water_depth_min_ft, row.water_depth_max_ft, row.lure_depth_min_ft, row.lure_depth_max_ft,
             row.lures, row.colors, row.water_temp_f, row.break_depth_ft, passed ? row.notes : [row.notes, `Failed checks: ${problems.join("; ")}`].filter(Boolean).join(" "), passed, row.fished_from],
          );
        }
        entry.ports.push({ port: r.port.name, rows: r.rows!.length, passed: r.rows!.filter((x) => x.passed).length });
      }
    } catch (err) {
      summary.errors.push(`Report ${listing.report_date}: ${(err as Error).message}`);
    }
    summary.reports.push(entry);
  }
  return summary;
}
