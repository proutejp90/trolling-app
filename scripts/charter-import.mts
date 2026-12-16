/**
 * Turns the DNR's charter file and site list into the app's charter months (docs/CHARTER-MONTHS.md).
 * Usage: tsx scripts/charter-import.mts <ch_YYYY_YYYY.csv> <Creel_Site_Info_MI.csv>
 * Writes seed/charter/charter-months.json; `npm run db:seed` loads it. The DNR's own files are not kept in the repo.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { charterMonths, sitePorts } from "../src/lib/charter";

const [charter, sites] = process.argv.slice(2);
if (!charter || !sites) throw new Error("usage: tsx scripts/charter-import.mts <charter.csv> <sites.csv>");
const out = charterMonths(readFileSync(charter, "utf8"), sitePorts(readFileSync(sites, "utf8")));
const lines = out.rows.map((r) => JSON.stringify(r));
writeFileSync("seed/charter/charter-months.json", `[\n${lines.join(",\n")}\n]\n`);
const years = out.rows.map((r) => r.year);
console.log(`${out.rows.length} port months, ${Math.min(...years)} to ${Math.max(...years)}`);
console.log(`Lake Michigan angler hours ${Math.round(out.lake_hours)}, placed at the app's ports ${Math.round(out.placed_hours)} (${Math.round((100 * out.placed_hours) / out.lake_hours)}%)`);
