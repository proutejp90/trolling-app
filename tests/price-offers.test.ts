/** Prices, phase C1 (docs/PRICES.md): ranking a lure's offers, and the words a row, the chip and the history sheet say. */
import { describe, expect, it } from "vitest";
import { dailyLows, rankOffers, type OfferRow, type PriceRecord } from "@/server/prices/offers";
import { chipText, historyView, lastSeenWords, money, offerLines, offerName, showOffers, stale, updatedWords } from "@/lib/prices";

const row = (over: Partial<OfferRow> & { store: string; price: number }): OfferRow => ({
  listing_id: over.store.toLowerCase().replace(/\W+/g, "-"), currency: "USD", fx_to_usd: 1, is_house_store: false, compare_at_price: null,
  available: true, pack_qty: 1, last_seen_at: "2026-12-16T12:00:00Z", ...over,
});

describe("rankOffers", () => {
  it("sorts in-stock offers by price, lowest first, and gives Best to the first", () => {
    const got = rankOffers([row({ store: "B", price: 9.49 }), row({ store: "A", price: 8.99 }), row({ store: "C", price: 10 })], { houseBrand: false });
    expect(got.map((o) => [o.store, o.badge])).toEqual([["A", "best"], ["B", null], ["C", null]]);
  });

  it("breaks a tie on price by the listing seen most recently", () => {
    const got = rankOffers([row({ store: "Old", price: 8.99, last_seen_at: "2026-12-15T12:00:00Z" }), row({ store: "New", price: 8.99, last_seen_at: "2026-12-16T12:00:00Z" })], { houseBrand: false });
    expect(got.map((o) => o.store)).toEqual(["New", "Old"]);
  });

  it("ranks a pack by its price per lure, and keeps the pack's own price to show", () => {
    const got = rankOffers([row({ store: "Single", price: 8.99 }), row({ store: "Pack", price: 14.99, pack_qty: 2 })], { houseBrand: false });
    expect(got.map((o) => o.store)).toEqual(["Pack", "Single"]);
    expect(got[0]).toMatchObject({ usd: 14.99, each: 7.5, pack_qty: 2, badge: "best" });
  });

  it("turns a Canadian store's price into US dollars and says it ships from Canada", () => {
    const got = rankOffers([row({ store: "North", price: 12, currency: "CAD", fx_to_usd: 0.72 }), row({ store: "South", price: 8.99 })], { houseBrand: false });
    expect(got.map((o) => [o.store, o.usd, o.canada])).toEqual([["North", 8.64, true], ["South", 8.99, false]]);
  });

  it("marks a price under its compare-at price as a sale, with what it was; Best keeps its own badge", () => {
    const got = rankOffers([row({ store: "A", price: 7.99, compare_at_price: 9.99 }), row({ store: "B", price: 8.49, compare_at_price: 9.99 }), row({ store: "C", price: 9, compare_at_price: 9 })], { houseBrand: false });
    expect(got.map((o) => [o.store, o.badge, o.was])).toEqual([["A", "best", 9.99], ["B", "sale", 9.99], ["C", null, null]]);
  });

  it("puts out-of-stock offers last, by price, with no badge", () => {
    const got = rankOffers([row({ store: "Gone", price: 5, available: false, compare_at_price: 9 }), row({ store: "Here", price: 8.99 })], { houseBrand: false });
    expect(got.map((o) => [o.store, o.available, o.badge])).toEqual([["Here", true, "best"], ["Gone", false, null]]);
  });

  it("gives no Best when nothing is in stock", () => {
    expect(rankOffers([row({ store: "Gone", price: 5, available: false })], { houseBrand: false }).map((o) => o.badge)).toEqual([null]);
  });

  it("pins the house store first on a house-brand lure, with Maker in place of Best", () => {
    const rows = [row({ store: "Cheap", price: 6 }), row({ store: "House", price: 9, is_house_store: true })];
    expect(rankOffers(rows, { houseBrand: true }).map((o) => [o.store, o.badge])).toEqual([["House", "maker"], ["Cheap", null]]);
    // Another maker's lure at the house store is ranked like any other.
    expect(rankOffers(rows, { houseBrand: false }).map((o) => [o.store, o.badge])).toEqual([["Cheap", "best"], ["House", null]]);
  });

  it("keeps one row a store: its lowest in-stock price", () => {
    const got = rankOffers([row({ store: "A", listing_id: "a1", price: 9.99 }), row({ store: "A", listing_id: "a2", price: 8.99 }), row({ store: "A", listing_id: "a3", price: 5, available: false })], { houseBrand: false });
    expect(got.map((o) => o.listing_id)).toEqual(["a2"]);
  });
});

describe("what a row says", () => {
  const [best, pack, north, gone] = rankOffers([
    row({ store: "Lake Michigan Angler", price: 7.99, compare_at_price: 9.99 }),
    row({ store: "Pack Shop", price: 16.99, pack_qty: 2 }),
    row({ store: "North Tackle", price: 12.5, currency: "CAD", fx_to_usd: 0.72 }),
    row({ store: "Gone Shop", price: 9.5, available: false }),
  ], { houseBrand: false }) as [ReturnType<typeof rankOffers>[number], ReturnType<typeof rankOffers>[number], ReturnType<typeof rankOffers>[number], ReturnType<typeof rankOffers>[number]];

  it("money is dollars and cents", () => { expect(money(8.9)).toBe("$8.90"); expect(money(14)).toBe("$14.00"); });

  it("a plain offer: the price, then stock; a sale shows what it was", () => {
    expect(offerLines(best)).toEqual({ price: "$7.99", note: "In stock", side: "$9.99", struck: true });
  });
  it("a pack: the pack's price, and what it holds and costs each on line two", () => {
    expect(offerLines(pack)).toEqual({ price: "$16.99", note: "In stock", side: "2-pack · $8.50 each", struck: false });
  });
  it("a Canadian store: about so much, ships from Canada", () => {
    expect(offerLines(north)).toEqual({ price: "~$9.00", note: "In stock · ships from Canada", side: null, struck: false });
  });
  it("out of stock says so", () => { expect(offerLines(gone).note).toBe("Out of stock"); });

  it("one accessible name carries the whole meaning", () => {
    expect(offerName(best)).toBe("Lake Michigan Angler, 7 dollars 99 cents, was 9 dollars 99 cents, shipping not included, in stock, lowest price, opens store in new tab");
    expect(offerName(pack)).toBe("Pack Shop, 16 dollars 99 cents for a pack of 2, 8 dollars 50 cents each, shipping not included, in stock, opens store in new tab");
    expect(offerName(north)).toBe("North Tackle, about 9 dollars, shipping not included, in stock, ships from Canada, opens store in new tab");
    expect(offerName(gone)).toBe("Gone Shop, 9 dollars 50 cents, out of stock");
  });

  it("the chip names the lowest in-stock price and its store, or nothing", () => {
    expect(chipText([best, pack, north, gone])).toBe("From $7.99 · Lake Michigan Angler");
    expect(chipText([pack])).toBe("From $8.50 · Pack Shop");
    expect(chipText([north])).toBe("From ~$9.00 · North Tackle");
    expect(chipText([gone])).toBeNull();
    expect(chipText([])).toBeNull();
  });

  it("the all-offers sheet: in stock only by default, by price or by most recently updated", () => {
    const old = { ...pack, last_seen_at: "2026-12-10T12:00:00Z" };
    const all = [best, old, north, gone];
    expect(showOffers(all, { inStockOnly: true, by: "price" }).map((o) => o.store)).toEqual(["Lake Michigan Angler", "Pack Shop", "North Tackle"]);
    expect(showOffers(all, { inStockOnly: false, by: "price" }).map((o) => o.store)).toEqual(["Lake Michigan Angler", "Pack Shop", "North Tackle", "Gone Shop"]);
    expect(showOffers(all, { inStockOnly: true, by: "recent" }).map((o) => o.store)).toEqual(["Lake Michigan Angler", "North Tackle", "Pack Shop"]);
  });
});

describe("when the prices were read", () => {
  const now = new Date("2026-12-16T12:00:00Z");
  it.each([
    ["2026-12-16T11:40:00Z", "Updated just now"],
    ["2026-12-16T09:00:00Z", "Updated 3h ago"],
    ["2026-12-15T10:00:00Z", "Updated yesterday"],
    ["2026-12-14T10:00:00Z", "Updated 2 days ago"],
    ["2026-12-09T12:00:00Z", "Updated 7 days ago"],
  ])("%s reads %s", (at, words) => { expect(updatedWords(at, now)).toBe(words); });
  it("is stale past 36 hours", () => {
    expect(stale("2026-12-15T01:00:00Z", now)).toBe(false);
    expect(stale("2026-12-14T23:00:00Z", now)).toBe(true);
  });
  it("says where an out-of-stock lure was last seen", () => {
    expect(lastSeenWords({ store: "Lake Michigan Angler", each: 8.99, canada: false, at: "2026-12-12T15:00:00Z" })).toBe("Last seen $8.99 at Lake Michigan Angler, Dec 12");
  });
});

describe("dailyLows", () => {
  const rec = (listing: string, at: string, price: number, available = true, over: Partial<PriceRecord> = {}): PriceRecord => ({ listing_id: listing, price, available, recorded_at: at, fx_to_usd: 1, pack_qty: 1, ...over });
  it("carries each listing's price forward to the next change, and takes the lowest in stock each day", () => {
    const days = dailyLows([
      rec("a", "2026-12-10T08:00:00Z", 9),
      rec("b", "2026-12-11T08:00:00Z", 8),
      rec("b", "2026-12-12T08:00:00Z", 8, false),
      rec("a", "2026-12-13T08:00:00Z", 7.5),
    ], "2026-12-10", "2026-12-14");
    expect(days).toEqual([
      { day: "2026-12-10", low: 9 }, { day: "2026-12-11", low: 8 }, { day: "2026-12-12", low: 8 }, { day: "2026-12-13", low: 7.5 }, { day: "2026-12-14", low: 7.5 },
    ]);
  });
  it("a day's low is the lowest price that held at any time that day", () => {
    // b was 8 until it sold out at 08:00 on the 12th, so the 12th still saw 8; the 13th did not.
    const days = dailyLows([rec("a", "2026-12-11T08:00:00Z", 9), rec("b", "2026-12-11T08:00:00Z", 8), rec("b", "2026-12-12T08:00:00Z", 8, false)], "2026-12-12", "2026-12-13");
    expect(days).toEqual([{ day: "2026-12-12", low: 8 }, { day: "2026-12-13", low: 9 }]);
  });
  it("uses a record from before the window as the price the window starts with, and leaves a day with nothing in stock empty", () => {
    const days = dailyLows([rec("a", "2026-11-01T08:00:00Z", 9), rec("a", "2026-12-11T00:00:00Z", 9, false)], "2026-12-10", "2026-12-12");
    expect(days).toEqual([{ day: "2026-12-10", low: 9 }, { day: "2026-12-11", low: null }, { day: "2026-12-12", low: null }]);
  });
  it("prices packs per lure and Canadian prices in US dollars", () => {
    const days = dailyLows([rec("a", "2026-12-10T08:00:00Z", 20, true, { pack_qty: 2, fx_to_usd: 0.72 })], "2026-12-10", "2026-12-10");
    expect(days).toEqual([{ day: "2026-12-10", low: 7.2 }]);
  });
});

describe("historyView", () => {
  const days = (lows: (number | null)[], end = "2026-12-16") => lows.map((low, i) => ({ day: new Date(Date.parse(`${end}T00:00:00Z`) - (lows.length - 1 - i) * 86_400_000).toISOString().slice(0, 10), low }));
  it("under 7 days of data: no chart, and when tracking started", () => {
    const v = historyView(days([null, null, 8.99, 8.99, 8.99]), "2026-12-16");
    expect(v).toMatchObject({ chart: false, note: "Tracking started Dec 14. History builds from here.", now: 8.99 });
  });
  it("a price within 5% of the 90-day low is a good price", () => {
    const v = historyView(days([8.7, 8.7, 8.7, 9, 9, 9, 9, 7.49, 9, 7.6]), "2026-12-16");
    expect(v).toMatchObject({ chart: true, now: 7.6, low: 7.49, verdict: "Good price. Within 5% of the 90-day low." });
    expect(v.avg).toBeCloseTo(8.62, 2);
  });
  it("a price at or under the average is typical", () => {
    expect(historyView(days([7, 9, 9, 9, 9, 9, 9, 9, 8.5]), "2026-12-16").verdict).toBe("Typical price.");
  });
  it("a price over the average says when it was at its low", () => {
    expect(historyView(days([9, 9, 9, 7.49, 9, 9, 9, 9, 9.99]), "2026-12-16").verdict).toBe("Above average. It was $7.49 on Dec 11.");
  });
  it("out of stock today: no verdict, the last price seen stands for now", () => {
    const v = historyView(days([9, 9, 9, 9, 9, 9, 8, null]), "2026-12-16");
    expect(v).toMatchObject({ now: null, verdict: "Out of stock at tracked stores today." });
  });
  it("only the last 90 days count toward the low and the average", () => {
    const v = historyView(days([1, ...Array.from({ length: 90 }, () => 9)]), "2026-12-16");
    expect(v).toMatchObject({ low: 9, avg: 9 });
  });
});
