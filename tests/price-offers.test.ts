/** Offer ranking and the words on an offer row (docs/PRICES.md, C1). Stores and prices are made up. */
import { describe, expect, it } from "vitest";
import { dailyLows, offerWords, rankOffers, updatedWords, verdict, type OfferListing, type OfferStore } from "../src/server/prices/offers";

const store = (over: Partial<OfferStore> = {}): OfferStore => ({
  id: "s1", name: "Store One", domain: "one.example", currency: "USD", fx_to_usd: 1, ships_to_us: true, status: "active",
  is_house_store: false, ...over,
});
let n = 0;
const listing = (s: OfferStore, over: Partial<OfferListing> = {}): OfferListing => ({
  id: `l${++n}`, store: s, url: `https://${s.domain}/products/x`, price: 8.99, compare_at_price: null, available: true, pack_qty: 1,
  last_seen_at: "2026-12-16T12:00:00Z", ...over,
});

describe("rankOffers: price and order", () => {
  it("a row's price is the lures needed, with no shipping in it", () => {
    const [o] = rankOffers([listing(store())], { qty: 2 }).offers;
    expect(o!.subtotal_usd).toBeCloseTo(17.98);
    expect(o).not.toHaveProperty("total_usd");
    expect(o).not.toHaveProperty("shipping");
  });
  it("cheapest first; ties by the newest sighting", () => {
    const a = store({ id: "a", name: "A", domain: "a.example" });
    const b = store({ id: "b", name: "B", domain: "b.example" });
    const c = store({ id: "c", name: "C", domain: "c.example" });
    const { offers } = rankOffers([
      listing(a, { price: 8.99 }),
      listing(b, { price: 5, last_seen_at: "2026-12-16T10:00:00Z" }),
      listing(c, { price: 5, last_seen_at: "2026-12-16T13:00:00Z" }),
    ], { qty: 1 });
    expect(offers.map((o) => o.store_name)).toEqual(["C", "B", "A"]);
  });
  it("the cheapest row is labelled lowest, and only it", () => {
    const { offers } = rankOffers([listing(store({ id: "a" }), { price: 9 }), listing(store({ id: "b" }), { price: 7 })], { qty: 1 });
    expect(offers.map((o) => o.label)).toEqual(["lowest", null]);
  });
  it("the house store's listing is pinned first on a house-brand lure, as Maker, and no row is Lowest", () => {
    const house = store({ id: "h", name: "House", domain: "house.example", is_house_store: true });
    const cheap = store({ id: "x", name: "Cheap", domain: "cheap.example" });
    const { offers } = rankOffers([listing(cheap, { price: 3 }), listing(house, { price: 12 })], { qty: 1, houseBrand: true });
    expect(offers.map((o) => [o.store_name, o.label])).toEqual([["House", "maker"], ["Cheap", null]]);
  });
  it("the house store is not pinned on another maker's lure", () => {
    const house = store({ id: "h", name: "House", domain: "house.example", is_house_store: true });
    const cheap = store({ id: "x", name: "Cheap", domain: "cheap.example" });
    const { offers } = rankOffers([listing(house, { price: 12 }), listing(cheap, { price: 3 })], { qty: 1 });
    expect(offers.map((o) => [o.store_name, o.label])).toEqual([["Cheap", "lowest"], ["House", null]]);
  });
});

describe("rankOffers: what is left out", () => {
  it("drops a store that is not active or does not ship to the US", () => {
    const { offers } = rankOffers([
      listing(store({ id: "p", status: "paused" })),
      listing(store({ id: "ca", ships_to_us: false })),
    ], { qty: 1 });
    expect(offers).toEqual([]);
  });
  it("keeps the out-of-stock listings apart, newest first, for the last-seen line", () => {
    const s = store();
    const { offers, out_of_stock } = rankOffers([
      listing(s, { available: false, last_seen_at: "2026-12-10T00:00:00Z" }),
      listing(s, { available: false, last_seen_at: "2026-12-12T00:00:00Z", price: 7.49 }),
    ], { qty: 1 });
    expect(offers).toEqual([]);
    expect(out_of_stock.map((o) => o.each_usd)).toEqual([7.49, 8.99]);
  });
});

describe("rankOffers: packs and Canada", () => {
  it("buys whole packs: 2 lures from a 3-pack is one pack", () => {
    const [o] = rankOffers([listing(store(), { price: 14.97, pack_qty: 3 })], { qty: 2 }).offers;
    expect(o!.packs).toBe(1);
    expect(o!.each_usd).toBeCloseTo(4.99);
    expect(o!.subtotal_usd).toBeCloseTo(14.97);
  });
  it("3 lures from 2-packs is two packs", () => {
    const [o] = rankOffers([listing(store(), { price: 10, pack_qty: 2 })], { qty: 3 }).offers;
    expect(o!.packs).toBe(2);
    expect(o!.subtotal_usd).toBeCloseTo(20);
  });
  it("a cheaper lure in a pack can lose to single lures when the pack buys more than needed", () => {
    const { offers } = rankOffers([listing(store({ id: "p", name: "Pack" }), { price: 18, pack_qty: 3 }), listing(store({ id: "s", name: "Single" }), { price: 8 })], { qty: 2 });
    expect(offers.map((o) => o.store_name)).toEqual(["Single", "Pack"]);
  });
  it("converts a Canadian price with the store's rate and marks it", () => {
    const [o] = rankOffers([listing(store({ currency: "CAD", fx_to_usd: 0.72 }), { price: 10 })], { qty: 1 }).offers;
    expect(o!.cad).toBe(true);
    expect(o!.each_usd).toBeCloseTo(7.2);
    expect(o!.subtotal_usd).toBeCloseTo(7.2);
  });
});

describe("offerWords", () => {
  const one = (s: Partial<OfferStore>, l: Partial<OfferListing> = {}, qty = 2) => offerWords(rankOffers([listing(store(s), l)], { qty }).offers[0]!, qty);
  it("the price for the lures needed, and each", () => {
    expect(one({})).toEqual({ price: "$17.98", per: "for 2", breakdown: "$8.99 each", sale: null, label: expect.any(String) });
  });
  it("one lure has no count", () => {
    expect(one({}, {}, 1)).toMatchObject({ price: "$8.99", per: null });
  });
  it("never says shipping on the row", () => {
    const { price, per, breakdown, sale } = one({}, {}, 1);
    expect([price, per, breakdown, sale].join(" ")).not.toMatch(/shipping|\+|free/i);
  });
  it("a pack", () => {
    expect(one({}, { price: 14.99, pack_qty: 2 })).toMatchObject({ price: "$14.99", breakdown: "$14.99 / 2-pack, $7.50 each" });
  });
  it("a sale says what it was", () => {
    expect(one({}, { price: 7.99, compare_at_price: 9.99 }, 1)).toMatchObject({ sale: "Was $9.99" });
  });
  it("a Canadian store", () => {
    expect(one({ currency: "CAD", fx_to_usd: 0.72 }, { price: 10 }, 1)).toMatchObject({ price: "~$7.20", breakdown: "$7.20 each · ships from Canada" });
  });
  it("the accessible name carries the whole meaning, and that shipping is not in it", () => {
    const w = offerWords(rankOffers([listing(store({ name: "Lake Shop" }))], { qty: 2 }).offers[0]!, 2);
    expect(w.label).toBe("Lake Shop, 17 dollars 98 cents for 2 before shipping, in stock, lowest price, opens store in new tab.");
  });
});

describe("updatedWords", () => {
  const now = new Date("2026-12-16T12:00:00Z");
  it.each([
    ["2026-12-16T11:55:00Z", "Updated just now", false],
    ["2026-12-16T09:00:00Z", "Updated 3h ago", false],
    ["2026-12-15T08:00:00Z", "Updated yesterday", false],
    ["2026-12-14T06:00:00Z", "Updated 2 days ago", true],
  ])("%s", (at, words, stale) => {
    expect(updatedWords(at, now)).toEqual({ words, stale });
  });
});

describe("dailyLows and verdict", () => {
  const s = store();
  const l1 = listing(s, { id: "a", price: 8.99 });
  const l2 = listing(s, { id: "b", price: 9.49 });
  it("takes the lowest in-stock price per each, per day, carrying a price forward until it changes", () => {
    const lows = dailyLows([l1, l2], [
      { listing_id: "a", price: 7.49, available: true, recorded_at: "2026-12-01T10:00:00Z" },
      { listing_id: "b", price: 9.49, available: true, recorded_at: "2026-12-01T10:00:00Z" },
      { listing_id: "a", price: 8.99, available: false, recorded_at: "2026-12-03T10:00:00Z" },
      { listing_id: "a", price: 8.99, available: true, recorded_at: "2026-12-04T10:00:00Z" },
    ], new Date("2026-12-04T23:00:00Z"));
    expect(lows).toEqual([
      { day: "2026-12-01", usd: 7.49 }, { day: "2026-12-02", usd: 7.49 }, { day: "2026-12-03", usd: 9.49 }, { day: "2026-12-04", usd: 8.99 },
    ]);
  });
  const days = (vals: number[]) => vals.map((usd, i) => ({ day: `2026-11-${String(i + 1).padStart(2, "0")}`, usd }));
  it("under 7 days: no verdict", () => {
    expect(verdict(days([8, 8, 8, 8, 8, 8]))).toBeNull();
  });
  it("good: within 5% of the 90-day low", () => {
    expect(verdict(days([9, 9, 9, 9, 9, 7.5, 7.8]))).toMatchObject({ kind: "good", line: "Good price. Within 5% of the 90-day low." });
  });
  it("typical", () => {
    expect(verdict(days([9, 9, 9, 9, 9, 7.5, 9]))).toMatchObject({ kind: "typical", line: "Typical price." });
  });
  it("above average names the low and its day", () => {
    expect(verdict(days([8, 8, 8, 8, 7.49, 8, 10]))).toMatchObject({ kind: "above", line: "Above average. It was $7.49 on Nov 5." });
  });
});
