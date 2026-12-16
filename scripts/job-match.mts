/**
 * Runs one matching pass from the command line: tsx scripts/job-match.mts (docs/PRICES.md, B2).
 * The exact rule over listings not yet looked at, then the model for a few of the rest when ANTHROPIC_API_KEY is
 * set (that part costs money). `-- --exact` leaves the model out. Reads no store.
 */
import { agentConfigured, callPriceMatch } from "../src/server/agent/client";
import { db } from "../src/server/db";
import { currentTime } from "../src/server/fetcher";
import { matchListings } from "../src/server/prices/match-run";

const pool = db();
try {
  const exact = await matchListings(pool, currentTime(), { call: null, budgetMs: 120_000 });
  console.log(`exact rule: looked at ${exact.looked}, confirmed ${exact.confirmed_exact}`);
  if (process.argv.includes("--exact")) console.log("model left out");
  else if (!agentConfigured()) console.log("ANTHROPIC_API_KEY is not set: model left out");
  else {
    const m = await matchListings(pool, currentTime(), { call: callPriceMatch });
    console.log(`model: asked about ${m.model_calls}, confirmed ${m.confirmed_model}, proposed ${m.proposed}, failed ${m.model_failures}`);
  }
} finally {
  await pool.end();
}
