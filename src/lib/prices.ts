/**
 * Prices, phase C (docs/PRICES.md): the words an offer row, the offer chip and the price history sheet say. Pure,
 * shared by the screens and their tests. Shipping is never part of a price here; the panel's footer says so.
 */
import type { DayLow, Offer } from "@/server/prices/offers";

export const SHIPPING_NOTE = "Prices don't include shipping. Confirm at the store.";
/** The oldest row shown is stale past this many hours. */
export const STALE_HOURS = 36;
/** How many offers the panel shows before See all. */
export const PANEL_OFFERS = 3;

export const money = (n: number): string => `$${n.toFixed(2)}`;
const shown = (o: Pick<Offer, "canada">, n: number) => `${o.canada ? "~" : ""}${money(n)}`;
const spoken = (n: number): string => {
  const d = Math.floor(n + 1e-9), c = Math.round((n - d) * 100);
  return `${d} dollar${d === 1 ? "" : "s"}${c ? ` ${c} cent${c === 1 ? "" : "s"}` : ""}`;
};

/**
 * A row's two lines. Line one: the store, and the price on the right. Line two: stock (and Canada) on the left; on the
 * right, what a pack holds and costs each, or the price a sale was marked down from, which is drawn struck through.
 * A pack keeps the pack words rather than the struck price, so line two never wraps at 360px.
 */
export function offerLines(o: Offer): { price: string; note: string; side: string | null; struck: boolean } {
  const pack = o.pack_qty > 1;
  const note = [o.available ? "In stock" : "Out of stock", o.canada && o.available ? "ships from Canada" : null].filter(Boolean).join(" · ");
  const side = pack ? `${o.pack_qty}-pack · ${shown(o, o.each)} each` : o.was !== null ? shown(o, o.was) : null;
  return { price: shown(o, o.usd), note, side, struck: !pack && o.was !== null };
}

/** The row's one accessible name. An out-of-stock row is not a link, so it stops at "out of stock". */
export function offerName(o: Offer): string {
  const price = `${o.canada ? "about " : ""}${spoken(o.usd)}${o.pack_qty > 1 ? ` for a pack of ${o.pack_qty}, ${spoken(o.each)} each` : ""}`;
  if (!o.available) return `${o.store}, ${price}, out of stock`;
  return [
    o.store, price, o.was !== null ? `was ${spoken(o.was)}` : null, "shipping not included", "in stock",
    o.canada ? "ships from Canada" : null, o.badge === "best" ? "lowest price" : o.badge === "maker" ? "the maker's own store" : null, "opens store in new tab",
  ].filter(Boolean).join(", ");
}

export const BADGE_WORDS = { best: "Best", maker: "Maker", sale: "Sale" } as const;

/** The chip on a recommended lure: the lowest in-stock price of one lure and its store. Null when nothing is in stock. */
export function chipText(offers: Offer[]): string | null {
  const first = offers.find((o) => o.available);
  return first ? `From ${shown(first, first.each)} · ${first.store}` : null;
}

export type OfferSort = "price" | "recent";
/** The all-offers sheet's list. By price keeps the ranking (and its pinned row); recent puts the latest read first. */
export function showOffers(offers: Offer[], opts: { inStockOnly: boolean; by: OfferSort }): Offer[] {
  const list = opts.inStockOnly ? offers.filter((o) => o.available) : offers;
  if (opts.by === "price") return list;
  return [...list].sort((a, b) => Number(b.available) - Number(a.available) || Date.parse(b.last_seen_at) - Date.parse(a.last_seen_at));
}

const hoursSince = (at: string, now: Date) => Math.max(0, (now.getTime() - Date.parse(at)) / 3_600_000);
export const stale = (oldest: string, now: Date): boolean => hoursSince(oldest, now) > STALE_HOURS;
/** "Updated just now", "Updated 3h ago", "Updated yesterday", "Updated N days ago", from the oldest row shown. */
export function updatedWords(oldest: string, now: Date): string {
  const h = hoursSince(oldest, now);
  if (h < 1) return "Updated just now";
  if (h < 24) return `Updated ${Math.floor(h)}h ago`;
  const days = Math.floor(h / 24);
  return days === 1 ? "Updated yesterday" : `Updated ${days} days ago`;
}
/** The oldest read among the rows shown. */
export const oldestSeen = (offers: Offer[]): string | null => offers.reduce<string | null>((old, o) => (old === null || Date.parse(o.last_seen_at) < Date.parse(old) ? o.last_seen_at : old), null);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Dec 12" from a date or a time, read in UTC. */
export const shortDay = (at: string): string => { const d = new Date(at.length === 10 ? `${at}T00:00:00Z` : at); return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`; };

export interface LastSeen { store: string; each: number; canada: boolean; at: string }
export const lastSeenWords = (l: LastSeen): string => `Last seen ${shown(l, l.each)} at ${l.store}, ${shortDay(l.at)}`;

export interface HistoryView {
  /** False with under 7 days of data: the sheet shows `note` and no chart. */ chart: boolean; note: string | null;
  /** Today's lowest in-stock price, the low and the average of the last 90 days. */ now: number | null; low: number | null; avg: number | null;
  verdict: string | null; /** The day of the 90-day low. */ lowDay: string | null;
}
export const HISTORY_MIN_DAYS = 7;
/** What the price history sheet says, from the daily lows up to today (docs/PRICES.md, C6). */
export function historyView(days: DayLow[], today: string): HistoryView {
  const upTo = days.filter((d) => d.day <= today);
  const first = upTo.find((d) => d.low !== null);
  const now = upTo.at(-1)?.low ?? null;
  if (!first) return { chart: false, note: "No price history yet.", now: null, low: null, avg: null, verdict: null, lowDay: null };
  const tracked = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${first.day}T00:00:00Z`)) / 86_400_000) + 1;
  const last90 = upTo.slice(-90).filter((d): d is DayLow & { low: number } => d.low !== null);
  if (!last90.length) return { chart: false, note: "No price in the last 90 days.", now: null, low: null, avg: null, verdict: null, lowDay: null };
  const lowAt = last90.reduce((a, b) => (b.low < a.low ? b : a));
  const avg = Math.round((last90.reduce((s, d) => s + d.low, 0) / last90.length) * 100) / 100;
  if (tracked < HISTORY_MIN_DAYS) return { chart: false, note: `Tracking started ${shortDay(first.day)}. History builds from here.`, now, low: lowAt.low, avg, verdict: null, lowDay: lowAt.day };
  const verdict = now === null ? "Out of stock at tracked stores today."
    : now <= lowAt.low * 1.05 ? "Good price. Within 5% of the 90-day low."
    : now <= avg ? "Typical price."
    : `Above average. It was ${money(lowAt.low)} on ${shortDay(lowAt.day)}.`;
  return { chart: true, note: null, now, low: lowAt.low, avg, verdict, lowDay: lowAt.day };
}

/** A lure as the price routes name it: its colour's id, and its size's id when it has one. */
export const lureKey = (finishId: string, lureId: string | null | undefined): string => `${finishId}:${lureId ?? ""}`;
