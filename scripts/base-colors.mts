/**
 * Writes the reviewed base colors into the catalog file. Usage:
 *
 *   npm run catalog:base-colors              show what would change; writes nothing
 *   npm run catalog:base-colors -- --write   write seed/catalog/catalog.json
 *
 * Reads seed/catalog/base_colors_proposed.csv. Mark a row seen by putting "yes" in its
 * `approved` column; a pattern is approved once every row for it says yes. See docs/BASE-COLORS.md.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { mergeBaseColors, readRows } from "../src/server/jobs/base-colors";

const CATALOG = "seed/catalog/catalog.json", CSV = "seed/catalog/base_colors_proposed.csv";
const write = process.argv.includes("--write");
const out = mergeBaseColors(JSON.parse(readFileSync(CATALOG, "utf8")), readRows(readFileSync(CSV, "utf8")));
if (out.problems.length) {
  console.error(`${out.problems.length} problem${out.problems.length === 1 ? "" : "s"} in ${CSV}. Nothing was written.`);
  for (const p of out.problems) console.error(`  - ${p}`);
  process.exit(1);
}
const { shared_patterns, own_patterns, approved, blank } = out.counts;
console.log(`Shared patterns with a base color: ${shared_patterns}. Colors given a pattern of their own: ${own_patterns}. Approved: ${approved}. Left blank: ${blank}.`);
for (const n of out.notes) console.log(`  - ${n}`);
if (!write) { console.log("Checked only. Add --write to update the catalog file."); process.exit(0); }
writeFileSync(CATALOG, `${JSON.stringify(out.file, null, 1)}\n`);
console.log(`Wrote ${CATALOG}. Check it with npm run db:seed:catalog.`);
