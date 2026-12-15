/**
 * Probes the stores in data/candidate-stores.csv and writes data/store-probe-results.csv (docs/PRICES.md, A1).
 *   npm run probe:stores
 * This is the one script in the price work that is meant to be run live. `FIXTURES=record:prices` keeps what the
 * stores answered; cut the product lists down before committing them (fixtures/README.md).
 */
import { probeAll, RESULTS } from "../src/server/prices/probe";

const rows = await probeAll(process.cwd(), undefined, (line) => console.log(line));
console.log(`\n${rows.length} stores checked. Results in data/store-probe-results.csv`);
for (const r of RESULTS) console.log(`  ${r.padEnd(16)}${rows.filter((x) => x.result === r).length}`);
const passing = rows.filter((x) => x.result === "pass").map((x) => x.domain);
console.log(`\nPassing domains (${passing.length}):`);
for (const d of passing) console.log(`  ${d}`);
