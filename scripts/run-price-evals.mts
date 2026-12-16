/**
 * Price-matching evals (docs/PRICES.md, B2): the 100 hand-labelled listings in evals/prices/labelled.json through
 * the matcher, against the owner's catalog file. No database and no store is read.
 *
 *   ANTHROPIC_API_KEY=... npm run evals:prices        the whole matcher, with the real model (costs money)
 *   npm run evals:prices -- --exact                   the exact rule alone, no model, no key
 *
 * Reports precision and recall of confirmed matches separately. Results go to
 * evals/results/<prompt version>.json. Exits non-zero when precision of confirmed matches is under 95%.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { gradeAll, labelled, PRECISION_BAR, tally } from "../evals/prices/grade";
import { BRAND_ALIASES } from "../seed/brand-aliases";
import { agentConfigured, callPriceMatch, priceMatchModel } from "../src/server/agent/client";
import { PRICE_MATCH_PROMPT_VERSION } from "../src/server/prices/match";

const exactOnly = process.argv.includes("--exact");
if (!exactOnly && !agentConfigured()) { console.error("ANTHROPIC_API_KEY is not set. Run with -- --exact for the exact rule alone."); process.exit(2); }

const grades = await gradeAll(labelled(), BRAND_ALIASES, exactOnly ? null : callPriceMatch, (g) =>
  console.log(`${String(g.n).padStart(3)} ${g.status}${g.by ? ` (${g.by})` : ""}${g.confidence !== null ? ` ${g.confidence.toFixed(2)}` : ""}${g.right === false ? `  WRONG: got ${g.got}, labelled ${g.expected ?? "none"}` : ""}${g.status === "unmatched" && g.expected ? `  missed ${g.expected} (${g.why})` : ""}`));
const t = tally(grades);
const pct = (v: number | null) => (v === null ? "n/a" : `${(v * 100).toFixed(1)}%`);
console.log(`\n${exactOnly ? "Exact rule alone" : `Model ${priceMatchModel()}, prompt ${PRICE_MATCH_PROMPT_VERSION}`}`);
console.log(`Listings ${t.listings}, of which the catalog holds ${t.in_catalog}`);
console.log(`Confirmed ${t.confirmed}, right ${t.confirmed_right}: precision ${pct(t.precision)} (bar ${PRECISION_BAR * 100}%)`);
console.log(`Recall of confirmed matches ${pct(t.recall)}`);
console.log(`Proposed for review ${t.proposed}, of which right ${t.proposed_right}`);
mkdirSync("evals/results", { recursive: true });
const file = `evals/results/${PRICE_MATCH_PROMPT_VERSION}${exactOnly ? "-exact" : ""}.json`;
writeFileSync(file, JSON.stringify({ prompt_version: PRICE_MATCH_PROMPT_VERSION, model: exactOnly ? null : priceMatchModel(), tally: t, grades }, null, 1) + "\n");
console.log(`Written to ${file}`);
if (t.precision !== null && t.precision < PRECISION_BAR) { console.error("Precision of confirmed matches is under the bar."); process.exit(1); }
