/**
 * Offer ranking and the words on an offer row (docs/PRICES.md, C1). Pure: the database side is `shop.ts`.
 *
 * An angler buys a lure in a number (the rods that run it); each store is its own order. So a row's price is that
 * store's cost for that many lures, in whole packs, with that store's shipping once. Nothing is added across stores:
 * there is no cart (DECISIONS, Prices C).
 */

export interface OfferStore {
  id: string; name: string; domain: string;
  currency: "USD" | "CAD"; fx_to_usd: number; ships_to_us: boolean;
  status: "active" | "paused" | "blocked";
  flat_shipping_usd: number | null; free_shipping_min_usd: number | null;
  is_house_store: boolean;
}

export interface OfferListing {
  id: string; store: OfferStore; url: string;
  /** In the store's currency, as received. */
  price: number; compare_at_price: number | null;
  available: boolean; pack_qty: number; last_seen_at: string;
}

export type ShippingState = "flat" | "free" | "free_over" | "unknown";

export interface Offer {
  id: string; store_name: string; cad: boolean;
  packs: number; pack_qty: number;
  /** One pack, in dollars. */
  pack_usd: number;
  /** One lure, in dollars. */
  each_usd: number;
  /** The packs needed for this many lures, before shipping. */
  subtotal_usd: number;
  was_usd: number | null;
  shipping: ShippingState; shipping_usd: number | null; free_over_usd: number | null;
  /** What the angler pays this store, shipping included. Null when the shipping is not known. */
  total_usd: number | null;
  available: boolean; last_seen_at: string;
  /** "lowest": the lowest known total. "maker": the house store, on a house-brand lure. */
  label: "lowest" | "maker" | null;
}

const cents = (v: number) => Math.round(v * 100) / 100;

function toOffer(l: OfferListing, qty: number): Offer {
  const s = l.store;
  const fx = s.currency === "USD" ? 1 : s.fx_to_usd;
  const pack = Math.max(1, l.pack_qty);
  const packs = Math.max(1, Math.ceil(qty / pack));
  const pack_usd = cents(l.price * fx);
  const subtotal = cents(pack_usd * packs);
  const was = l.compare_at_price !== null && l.compare_at_price > l.price ? cents(l.compare_at_price * fx) : null;
  let shipping: ShippingState = "unknown";
  let shipping_usd: number | null = null;
  if (s.free_shipping_min_usd !== null && subtotal >= s.free_shipping_min_usd) { shipping = "free"; shipping_usd = 0; }
  else if (s.flat_shipping_usd !== null) { shipping = s.flat_shipping_usd === 0 ? "free" : "flat"; shipping_usd = s.flat_shipping_usd; }
  else if (s.free_shipping_min_usd !== null) shipping = "free_over";
  return {
    id: l.id, store_name: s.name, cad: s.currency === "CAD", packs, pack_qty: pack, pack_usd, each_usd: cents(pack_usd / pack),
    subtotal_usd: subtotal, was_usd: was, shipping, shipping_usd, free_over_usd: s.free_shipping_min_usd,
    total_usd: shipping_usd === null ? null : cents(subtotal + shipping_usd),
    available: l.available, last_seen_at: l.last_seen_at, label: null,
  };
}

const byRank = (a: Offer, b: Offer) => {
  if ((a.total_usd === null) !== (b.total_usd === null)) return a.total_usd === null ? 1 : -1;
  const d = a.total_usd !== null && b.total_usd !== null ? a.total_usd - b.total_usd : a.subtotal_usd - b.subtotal_usd;
  return d !== 0 ? d : b.last_seen_at.localeCompare(a.last_seen_at);
};

/**
 * The offers for one lure, best first, and the ones out of stock (newest sighting first) for the last-seen line.
 * Only active stores that ship to the US count. The first row is labelled only when its total is known; on a
 * house-brand lure the house store's row is pinned first as the maker instead, and no row is labelled lowest.
 */
export function rankOffers(listings: OfferListing[], opts: { qty: number; houseBrand?: boolean }): { offers: Offer[]; out_of_stock: Offer[] } {
  const qty = Math.max(1, opts.qty);
  const usable = listings.filter((l) => l.store.status === "active" && l.store.ships_to_us).map((l) => toOffer(l, qty));
  const offers = usable.filter((o) => o.available).sort(byRank);
  const out_of_stock = usable.filter((o) => !o.available).sort((a, b) => b.last_seen_at.localeCompare(a.last_seen_at));
  const houseIds = new Set(listings.filter((l) => l.store.is_house_store).map((l) => l.id));
  const house = opts.houseBrand ? offers.findIndex((o) => houseIds.has(o.id)) : -1;
  if (house >= 0) { const [h] = offers.splice(house, 1); offers.unshift({ ...h!, label: "maker" }); }
  else if (offers[0] && offers[0].total_usd !== null) offers[0] = { ...offers[0], label: "lowest" };
  return { offers, out_of_stock };
}

const money = (v: number) => `$${v.toFixed(2)}`;
const short = (v: number) => (Number.isInteger(v) ? `$${v}` : money(v));
const spoken = (v: number) => {
  const d = Math.floor(v + 1e-9), c = Math.round((v - d) * 100);
  return `${d} ${d === 1 ? "dollar" : "dollars"}${c ? ` ${c} ${c === 1 ? "cent" : "cents"}` : ""}`;
};

export interface OfferWords {
  /** The big number: the total, or the lures' price with a plus when shipping is still to add. "~" for a Canadian store. */
  price: string;
  /** "for 2", or null for one lure. */
  per: string | null;
  /** The faint line: each, pack, shipping. */
  breakdown: string;
  /** "Was $9.99" on a sale. */
  sale: string | null;
  /** The row's one accessible name. */
  label: string;
}

export function offerWords(o: Offer, qty: number): OfferWords {
  const n = Math.max(1, qty);
  const known = o.total_usd !== null;
  const price = `${o.cad ? "~" : ""}${money(known ? o.total_usd! : o.subtotal_usd)}${known ? "" : "+"}`;
  const each = o.pack_qty > 1 ? `${money(o.pack_usd)} / ${o.pack_qty}-pack, ${money(o.each_usd)} each` : `${money(o.each_usd)} each`;
  const ship = o.shipping === "flat" ? `+ ${money(o.shipping_usd!)} shipping`
    : o.shipping === "free" ? "· Free shipping"
      : o.shipping === "free_over" ? `· Free over ${short(o.free_over_usd!)}` : null;
  const lead = n === 1 && o.pack_qty === 1 && o.shipping === "unknown" ? "+ shipping" : ship ? `${each} ${ship}` : `${each} + shipping`;
  const breakdown = `${lead}${o.cad ? " · ships from Canada" : ""}`;
  const amount = known ? o.total_usd! : o.subtotal_usd;
  const label = [
    o.store_name,
    `${o.cad ? "about " : ""}${spoken(amount)}${n > 1 ? ` for ${n}` : ""} ${known ? "with shipping" : "plus shipping"}`,
    o.available ? "in stock" : "out of stock",
    ...(o.was_usd !== null ? [`was ${o.was_usd.toFixed(2)}, now ${o.pack_usd.toFixed(2)}`] : []),
    ...(o.label === "lowest" ? ["lowest known total"] : o.label === "maker" ? ["from the maker"] : []),
    "opens store in new tab",
  ].join(", ") + ".";
  return { price, per: n > 1 ? `for ${n}` : null, breakdown, sale: o.was_usd !== null ? `Was ${money(o.was_usd)}` : null, label };
}

/** "Updated 3h ago", from the oldest row shown. Stale past 36 hours. */
export function updatedWords(oldest: string, now: Date): { words: string; stale: boolean } {
  const h = (now.getTime() - new Date(oldest).getTime()) / 3_600_000;
  const words = h < 1 ? "Updated just now" : h < 24 ? `Updated ${Math.floor(h)}h ago` : h < 48 ? "Updated yesterday" : `Updated ${Math.floor(h / 24)} days ago`;
  return { words, stale: h > 36 };
}

export interface HistoryPoint { listing_id: string; price: number; available: boolean; recorded_at: string }
export interface DayLow { day: string; usd: number }

/**
 * The lowest in-stock price for one lure, per day, across stores: each listing's price carried forward from its last
 * change, per lure and in dollars. A listing's first history row is when tracking of it began. Days with nothing in
 * stock are left out.
 */
export function dailyLows(listings: OfferListing[], history: HistoryPoint[], now: Date): DayLow[] {
  const byId = new Map(listings.map((l) => [l.id, l]));
  const points = history.filter((h) => byId.has(h.listing_id)).sort((a, b) => a.recorded_at.localeCompare(b.recorded_at));
  if (!points.length) return [];
  const state = new Map<string, { usd: number; available: boolean }>();
  const out: DayLow[] = [];
  const dayOf = (iso: string) => iso.slice(0, 10);
  let i = 0;
  for (let d = new Date(`${dayOf(points[0]!.recorded_at)}T00:00:00Z`); dayOf(d.toISOString()) <= dayOf(now.toISOString()); d = new Date(d.getTime() + 86_400_000)) {
    const day = dayOf(d.toISOString());
    while (i < points.length && dayOf(points[i]!.recorded_at) <= day) {
      const p = points[i++]!, l = byId.get(p.listing_id)!;
      const fx = l.store.currency === "USD" ? 1 : l.store.fx_to_usd;
      state.set(p.listing_id, { usd: cents((p.price * fx) / Math.max(1, l.pack_qty)), available: p.available });
    }
    const inStock = [...state.values()].filter((s) => s.available).map((s) => s.usd);
    if (inStock.length) out.push({ day, usd: Math.min(...inStock) });
  }
  return out;
}

export interface Verdict { kind: "good" | "typical" | "above"; tag: string; line: string; now: number; low: number; low_day: string; avg: number }
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const dayWords = (day: string) => `${MONTHS[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8, 10))}`;
export const HISTORY_MIN_DAYS = 7;

/** Today's price against the last 90 days. Null under seven days of data: too little to call. */
export function verdict(lows: DayLow[]): Verdict | null {
  const days = lows.slice(-90);
  if (days.length < HISTORY_MIN_DAYS) return null;
  const now = days.at(-1)!.usd;
  const lowDay = days.reduce((m, d) => (d.usd < m.usd ? d : m));
  const avg = cents(days.reduce((s, d) => s + d.usd, 0) / days.length);
  const base = { now, low: lowDay.usd, low_day: lowDay.day, avg };
  if (now <= lowDay.usd * 1.05) return { ...base, kind: "good", tag: "Good price", line: "Good price. Within 5% of the 90-day low." };
  if (now > avg * 1.05) return { ...base, kind: "above", tag: "Above average", line: `Above average. It was ${money(lowDay.usd)} on ${dayWords(lowDay.day)}.` };
  return { ...base, kind: "typical", tag: "Typical", line: "Typical price." };
}
