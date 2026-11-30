/**
 * Writes the reviewed base colors into the catalog file. Usage:
 *
 *   npm run catalog:base-colors              show what would change; writes nothing
 *   npm run catalog:base-colors -- --write   write seed/catalog/catalog.json
 *
 * Reads every *base_colors_proposed.csv under seed/catalog. Mark a row seen by putting "yes" in its
 * `approved` column; a pattern is approved once every row for it says yes. See docs/BASE-COLORS.md.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { mergeBaseColors, readRows, type BaseColorRow } from "../src/server/jobs/base-colors";

const CATALOG = "seed/catalog/catalog.json";
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith("base_colors_proposed.csv") ? [join(dir, e.name)] : []);
const CSV = files("seed/catalog").sort().join(", ");
const write = process.argv.includes("--write");
const rows: BaseColorRow[] = files("seed/catalog").sort().flatMap((f) => readRows(readFileSync(f, "utf8")));
const out = mergeBaseColors(JSON.parse(readFileSync(CATALOG, "utf8")), rows);
if (out.problems.length) {
  console.error(`${out.problems.length} problem${out.problems.length === 1 ? "" : "s"} in ${CSV}. Nothing was written.`);
  for (const p of out.problems) console.error(`  - ${p}`);
  process.exit(1);
}
const { shared_patterns, own_patterns, approved, blank } = out.counts;
console.log(`Shared patterns with a base color: ${shared_patterns}. Colors given a pattern of their own: ${own_patterns}. Approved: ${approved}. Left blank: ${blank}.`);
for (const n of out.notes) console.log(`  - ${n}`);
// What waits for the owner, the judgment calls first.
const waiting = rows.filter((r) => r.base_color && r.approved !== "yes");
if (waiting.length) {
  const rank = { low: 0, medium: 1, high: 2 } as Record<string, number>;
  console.log(`${waiting.length} colours wait for review. Low confidence first:`);
  for (const r of [...waiting].sort((a, b) => (rank[a.confidence] ?? 3) - (rank[b.confidence] ?? 3)).filter((r) => r.confidence === "low")) console.log(`  - ${r.maker} ${r.model}, ${r.maker_color_name}: ${r.base_color}${r.note ? ` (${r.note})` : ""}`);
}
if (!write) { console.log("Checked only. Add --write to update the catalog file."); process.exit(0); }
writeFileSync(CATALOG, `${JSON.stringify(out.file, null, 1)}\n`);
console.log(`Wrote ${CATALOG}. Check it with npm run db:seed:catalog.`);
