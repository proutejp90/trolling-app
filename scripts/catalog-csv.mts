/**
 * Adds lures from a folder of the owner's CSV files to the catalog file. Usage:
 *
 *   npm run catalog:add-csv -- seed/catalog/trout             show what would change; writes nothing
 *   npm run catalog:add-csv -- seed/catalog/trout --write     write seed/catalog/catalog.json
 *   npm run catalog:add-csv -- seed/walleye --target walleye  the lures are walleye lures (docs/LAKES-WALLEYE-SPEC.md, section 5)
 *
 * The folder holds <name>_models_sizes.csv and <name>_colorways.csv. Base colours come after, from
 * its <name>_base_colors_proposed.csv, with npm run catalog:base-colors. See docs/TROUT-CATALOG.md.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { mergeCatalogCsv } from "../src/server/jobs/catalog-csv";

const CATALOG = "seed/catalog/catalog.json";
const args = process.argv.slice(2), write = args.includes("--write");
const targetAt = args.indexOf("--target"), target = targetAt >= 0 ? args[targetAt + 1] : undefined;
if (target !== undefined && target !== "walleye" && target !== "salmon_trout") { console.error("--target is walleye or salmon_trout."); process.exit(1); }
const dir = args.find((a, i) => !a.startsWith("--") && (targetAt < 0 || i !== targetAt + 1));
if (!dir) { console.error("Name the folder that holds the CSV files."); process.exit(1); }
const pick = (suffix: string) => { const f = readdirSync(dir).find((n) => n.endsWith(suffix)); if (!f) { console.error(`No *${suffix} in ${dir}.`); process.exit(1); } return join(dir, f); };
const out = mergeCatalogCsv(JSON.parse(readFileSync(CATALOG, "utf8")), readFileSync(pick("_models_sizes.csv"), "utf8"), readFileSync(pick("_colorways.csv"), "utf8"), process.env.CHECKED_ON ?? new Date().toISOString().slice(0, 10), { target });
if (out.problems.length) {
  console.error(`${out.problems.length} problem${out.problems.length === 1 ? "" : "s"}. Nothing was written.`);
  for (const p of out.problems) console.error(`  - ${p}`);
  process.exit(1);
}
const c = out.counts;
console.log(`Adds ${c.makers} makers, ${c.models} models, ${c.sizes} sizes, ${c.colorways} colours, ${c.photos} photo links.`);
for (const n of out.notes) console.log(`  - ${n}`);
if (!write) { console.log("Checked only. Add --write to update the catalog file."); process.exit(0); }
writeFileSync(CATALOG, `${JSON.stringify(out.file, null, 1)}\n`);
console.log(`Wrote ${CATALOG}. Next: npm run catalog:base-colors -- --write`);
