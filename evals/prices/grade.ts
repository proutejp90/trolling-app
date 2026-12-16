/**
 * Grading for the price-matching evals (docs/PRICES.md, B2). `labelled.json` is 100 real listings recorded from the
 * stores on 15 Dec 2026, each labelled by hand with the catalog entry it is ("Maker | Model | size | Colour") or
 * null when the catalog has no such lure. A wrong match is worse than a missing one, so the two are counted apart.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { catalogFromFile, entryId } from "../../src/server/prices/catalog-file";
import { candidatesFor, matchListing, type ListingText, type MatchCall, type MatchOutcome } from "../../src/server/prices/match";

export interface Labelled { n: number; store: string; store_name: string; listing: ListingText; expected: string | null; note?: string }
export const labelled = (): Labelled[] => JSON.parse(readFileSync(join(process.cwd(), "evals/prices/labelled.json"), "utf8")) as Labelled[];

export interface Graded { n: number; expected: string | null; status: MatchOutcome["status"]; by: string | null; got: string | null; confidence: number | null; why: string | null; right: boolean | null }
export interface Tally {
  listings: number; in_catalog: number;
  /** Listings the matcher confirmed, and how many of those are the labelled entry. */
  confirmed: number; confirmed_right: number;
  /** Of confirmed matches, the share that are right. Null when nothing was confirmed. */
  precision: number | null;
  /** Of listings the catalog holds, the share confirmed to the right entry. */
  recall: number | null;
  proposed: number; proposed_right: number;
  wrong: Graded[];
}

export async function gradeAll(set: Labelled[], aliases: Record<string, string[]>, call: MatchCall | null, each?: (g: Graded) => void): Promise<Graded[]> {
  const { catalog, brands } = catalogFromFile(undefined, aliases);
  const out: Graded[] = [];
  for (const row of set) {
    const o = await matchListing(row.listing, candidatesFor(row.listing, row.store_name, brands, catalog), call);
    const got = o.status === "unmatched" ? null : entryId(o.candidate.entry);
    const g: Graded = { n: row.n, expected: row.expected, status: o.status, by: o.status === "confirmed" ? o.by : null, got, confidence: o.status === "unmatched" ? null : o.confidence, why: o.status === "unmatched" ? o.why : null, right: got === null ? null : got === row.expected };
    out.push(g); each?.(g);
  }
  return out;
}

export function tally(grades: Graded[]): Tally {
  const confirmed = grades.filter((g) => g.status === "confirmed"), proposed = grades.filter((g) => g.status === "proposed");
  const inCatalog = grades.filter((g) => g.expected !== null).length, right = confirmed.filter((g) => g.right).length;
  return {
    listings: grades.length, in_catalog: inCatalog, confirmed: confirmed.length, confirmed_right: right,
    precision: confirmed.length ? right / confirmed.length : null, recall: inCatalog ? right / inCatalog : null,
    proposed: proposed.length, proposed_right: proposed.filter((g) => g.right).length, wrong: confirmed.filter((g) => !g.right),
  };
}

/** The bar from the spec: of the matches confirmed without a person, 95% or more are right. */
export const PRECISION_BAR = 0.95;
