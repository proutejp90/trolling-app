/**
 * Prices, phase C1 (docs/PRICES.md): ranking the confirmed listings of one lure colour into offers. Pure.
 *
 * Shipping is left out (owner, 16 Dec 2026): offers are ranked by the price of one lure, and every panel says that
 * prices don't include shipping. Nothing here reaches the engine or the explaining agent.
 */
export interface OfferRow {
  listing_id: string; store: string; currency: "USD" | "CAD"; fx_to_usd: number; is_house_store: boolean;
  price: number; compare_at_price: number | null; available: boolean; pack_qty: number; last_seen_at: string;
}
export type OfferBadge = "best" | "maker" | "sale" | null;
export interface Offer {
  listing_id: string; store: string;
  /** What the store charges, in US dollars: the whole pack's price when it is a pack. */ usd: number;
  /** The price of one lure, in US dollars. Offers are ranked by it. */ each: number;
  pack_qty: number;
  /** The store's compare-at price in US dollars, when the price is under it. */ was: number | null;
  available: boolean; /** A store that prices in Canadian dollars: the US price is approximate and it ships from Canada. */ canada: boolean;
  badge: OfferBadge; last_seen_at: string;
}

// Half a cent rounds up even when the float sits a hair under it (16.99 / 2).
const cents = (n: number) => Math.round(n * 100 + 1e-6) / 100;
const byPrice = (a: Offer, b: Offer) => a.each - b.each || Date.parse(b.last_seen_at) - Date.parse(a.last_seen_at);

/**
 * One row a store: its lowest in-stock listing, or its lowest listing when none is in stock. In stock first, lowest
 * price per lure first, ties to the listing seen most recently. The first in-stock row is Best; on a house-brand lure
 * the house store is pinned first as Maker and takes Best's place. Out-of-stock rows follow, with no badge.
 */
export function rankOffers(rows: OfferRow[], opts: { houseBrand: boolean }): Offer[] {
  const perStore = new Map<string, Offer & { house: boolean }>();
  for (const r of rows) {
    const usd = cents(r.price * r.fx_to_usd), pack = Math.max(1, r.pack_qty);
    const was = r.compare_at_price !== null && r.compare_at_price > r.price ? cents(r.compare_at_price * r.fx_to_usd) : null;
    const o = { listing_id: r.listing_id, store: r.store, usd, each: cents(usd / pack), pack_qty: pack, was, available: r.available, canada: r.currency === "CAD", badge: null, last_seen_at: r.last_seen_at, house: r.is_house_store };
    const had = perStore.get(r.store);
    if (!had || (o.available && !had.available) || (o.available === had.available && byPrice(o, had) < 0)) perStore.set(r.store, o);
  }
  const all = [...perStore.values()];
  const pinned = (o: { house: boolean }) => opts.houseBrand && o.house;
  const here = all.filter((o) => o.available).sort((a, b) => Number(pinned(b)) - Number(pinned(a)) || byPrice(a, b));
  const gone = all.filter((o) => !o.available).sort(byPrice);
  return [...here, ...gone].map(({ house, ...o }, i) => ({
    ...o,
    badge: !o.available ? null : i === 0 ? (opts.houseBrand && house ? "maker" : "best") : o.was !== null ? "sale" : null,
  }));
}

/** One change of a listing's price or stock, as `price_history` keeps it. */
export interface PriceRecord { listing_id: string; price: number; available: boolean; recorded_at: string; fx_to_usd: number; pack_qty: number }
export interface DayLow { /** YYYY-MM-DD, UTC. */ day: string; low: number | null }

/**
 * The lowest in-stock price of one lure on each day from `from` to `to`, across stores. History holds changes only,
 * so each listing's price stands until its next record; a day's low is the lowest price that held at any time in it.
 */
export function dailyLows(records: PriceRecord[], from: string, to: string): DayLow[] {
  const byListing = new Map<string, PriceRecord[]>();
  for (const r of [...records].sort((a, b) => Date.parse(a.recorded_at) - Date.parse(b.recorded_at))) byListing.set(r.listing_id, [...(byListing.get(r.listing_id) ?? []), r]);
  const out: DayLow[] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`), end = Date.parse(`${to}T00:00:00Z`); t <= end; t += 86_400_000) {
    let low: number | null = null;
    for (const list of byListing.values()) {
      list.forEach((r, i) => {
        const starts = Date.parse(r.recorded_at), stops = i + 1 < list.length ? Date.parse(list[i + 1]!.recorded_at) : Infinity;
        // The record held during this day if it began before the day ended and was not replaced before the day began.
        if (!r.available || starts >= t + 86_400_000 || stops <= t) return;
        const each = cents(cents(r.price * r.fx_to_usd) / Math.max(1, r.pack_qty));
        if (low === null || each < low) low = each;
      });
    }
    out.push({ day: new Date(t).toISOString().slice(0, 10), low });
  }
  return out;
}
