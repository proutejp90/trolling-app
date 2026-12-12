/**
 * Fills the blank depths on stored DNR report rows from their own paragraphs (docs/CATCHES-DNR.md, 1).
 *   tsx scripts/backfill-report-depths.mts            lists what would change
 *   tsx scripts/backfill-report-depths.mts --write    changes it
 * Only blank depths on automatic rows change; a depth already stored, or a row someone reviewed, is never touched.
 */
import { db } from "../src/server/db";
import { fillRowDepths } from "../src/server/reports/depths";

const write = process.argv.includes("--write");
const pool = db();
try {
  const rows = (await pool.query(
    `select rr.id, rr.report_id, rr.port_id, p.name as port, r.report_date, rr.species, rr.fished_from, rr.source_paragraph,
            rr.water_depth_min_ft::float as water_depth_min_ft, rr.water_depth_max_ft::float as water_depth_max_ft,
            rr.lure_depth_min_ft::float as lure_depth_min_ft, rr.lure_depth_max_ft::float as lure_depth_max_ft
       from public.report_rows rr join public.reports r on r.id = rr.report_id join public.ports p on p.id = rr.port_id
      where rr.review_status = 'auto'
      order by r.report_date, p.name`,
  )).rows;
  // Rows are filled a paragraph at a time, so a fish whose depths the model gave keeps them to itself.
  const groups = new Map<string, typeof rows>();
  for (const row of rows) { const k = `${row.report_id}|${row.port_id}|${row.source_paragraph}`; groups.set(k, [...(groups.get(k) ?? []), row]); }
  const pairs = [...groups.values()].flatMap((g) => { const out = fillRowDepths(g, g[0].source_paragraph ?? ""); return g.map((row, i) => [row, out[i]] as const); });
  let changed = 0, blank = 0;
  for (const [row, out] of pairs) {
    if (row.water_depth_min_ft === null || row.lure_depth_min_ft === null) blank++;
    const water = out.water_depth_min_ft !== row.water_depth_min_ft, lure = out.lure_depth_min_ft !== row.lure_depth_min_ft;
    if (!water && !lure) continue;
    changed++;
    console.log(`${String(row.report_date).slice(0, 10)} ${row.port} ${row.species}:${water ? ` water ${out.water_depth_min_ft}–${out.water_depth_max_ft} ft` : ""}${lure ? ` down ${out.lure_depth_min_ft}–${out.lure_depth_max_ft} ft` : ""}`);
    if (write) {
      await pool.query(
        `update public.report_rows set water_depth_min_ft = $2, water_depth_max_ft = $3, lure_depth_min_ft = $4, lure_depth_max_ft = $5
          where id = $1 and review_status = 'auto'`,
        [row.id, out.water_depth_min_ft, out.water_depth_max_ft, out.lure_depth_min_ft, out.lure_depth_max_ft],
      );
    }
  }
  console.log(`${changed} of ${blank} rows with a blank depth ${write ? "filled" : "would be filled (run with --write to change them)"}.`);
} finally {
  await pool.end();
}
