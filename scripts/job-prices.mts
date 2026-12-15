/**
 * Runs one price sync from the command line: tsx scripts/job-prices.mts (docs/PRICES.md, A4).
 * One run reads a few pages of one store. Run it again to carry on. `-- --all` keeps going until every
 * active store has been read through once.
 */
import { db } from "../src/server/db";
import { currentTime } from "../src/server/fetcher";
import { syncPrices } from "../src/server/jobs/prices";

const all = process.argv.includes("--all");
const pool = db();
try {
  const seen = new Set<string>();
  for (let run = 0; run < 500; run++) {
    const s = await syncPrices(pool, currentTime());
    if (!s.store) { console.log("no active store to read"); break; }
    console.log(`${s.store}: ${s.pages} pages, ${s.listings} listings kept, ${s.history} history rows${s.done ? ", pass finished" : ""}${s.blocked ? ", store refused: marked blocked" : ""}`);
    for (const e of s.errors) console.error(`  error: ${e}`);
    if (s.errors.length) process.exitCode = 1;
    if (!all) break;
    if (s.done || s.blocked || s.errors.length) { if (seen.has(s.store)) break; seen.add(s.store); }
  }
} finally {
  await pool.end();
}
