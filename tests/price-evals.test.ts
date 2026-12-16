/**
 * The labelled set without the model (docs/PRICES.md, B2): what the exact rule alone confirms on 100 real listings
 * must all be right. The model's share is `npm run evals:prices`, which needs a key and is not run here.
 */
import { describe, expect, it } from "vitest";
import { gradeAll, labelled, tally } from "../evals/prices/grade";
import { BRAND_ALIASES } from "../seed/brand-aliases";
import { catalogFromFile, entryId } from "../src/server/prices/catalog-file";
import { matchPrompt, candidatesFor } from "../src/server/prices/match";

describe("the labelled listings", () => {
  const set = labelled();
  it("is 100 listings from six stores, each label a real catalog entry or none", () => {
    expect(set).toHaveLength(100);
    expect(new Set(set.map((r) => r.store)).size).toBe(6);
    const ids = new Set(catalogFromFile().catalog.map(entryId));
    for (const r of set) if (r.expected !== null) expect(ids.has(r.expected), r.expected).toBe(true);
    expect(set.filter((r) => r.expected !== null).length).toBeGreaterThanOrEqual(30);
    expect(set.filter((r) => r.expected === null).length).toBeGreaterThanOrEqual(30);
  });

  it("the exact rule confirms nothing wrong", async () => {
    const t = tally(await gradeAll(set, BRAND_ALIASES, null));
    expect(t.wrong).toEqual([]);
    expect(t.precision).toBe(1);
    expect(t.confirmed).toBeGreaterThanOrEqual(15);
    expect(t.proposed).toBe(0);
  });

  it("puts the right entry among the candidates for most listings the catalog holds", () => {
    const { catalog, brands } = catalogFromFile(undefined, BRAND_ALIASES);
    const held = set.filter((r) => r.expected !== null);
    const offered = held.filter((r) => candidatesFor(r.listing, r.store_name, brands, catalog).some((c) => entryId(c.entry) === r.expected));
    expect(offered.length / held.length).toBeGreaterThanOrEqual(0.9);
  });

  it("never shows the model a price", () => {
    const { catalog, brands } = catalogFromFile(undefined, BRAND_ALIASES);
    for (const r of set) expect(matchPrompt(r.listing, candidatesFor(r.listing, r.store_name, brands, catalog))).not.toMatch(/price|\$\s?\d/i);
  });
});
