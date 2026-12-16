/**
 * Prices, phase C (docs/PRICES.md): the database side of a lure's offers, its price history and the outbound link.
 * Everything here reads Postgres; no store is called. A lure is named by its colour's id and its size's id
 * (`lureKey` in src/lib/prices.ts). A listing matched to the colour alone is an offer for every size of it.
 */
import type { Queryable } from "../db";
import type { LastSeen } from "@/lib/prices";
import { dailyLows, rankOffers, type DayLow, type Offer, type OfferRow, type PriceRecord } from "./offers";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The most lures one request may ask about: more than a spread ever holds. */
export const MAX_LURES = 40;
export const HISTORY_DAYS = 365;

interface Key { key: string; colorway: string; size: string | null }
const parseKey = (key: string): Key | null => {
  const [colorway = "", size = "", ...rest] = key.split(":");
  if (rest.length || !UUID.test(colorway) || (size !== "" && !UUID.test(size))) return null;
  return { key, colorway, size: size || null };
};

export interface LureOffers { offers: Offer[]; /** With nothing in stock: the listing that sold out most recently. */ last_seen: LastSeen | null }

/** A listing counts for an angler when it is confirmed, its store is active and the store ships to the US. */
const SHOWN = "l.match_status = 'confirmed' and s.status = 'active' and s.ships_to_us";

/** Each asked lure's offers, ranked. A lure with no confirmed listing is left out, so its panel and chip are not drawn. */
export async function offersFor(q: Queryable, keys: string[]): Promise<Record<string, LureOffers>> {
  const asked = keys.slice(0, MAX_LURES).map(parseKey).filter((k): k is Key => k !== null);
  if (!asked.length) return {};
  const res = await q.query(
    `select l.id as listing_id, l.colorway_id, l.model_size_id, s.name as store, s.currency, s.fx_to_usd::float8 as fx_to_usd, s.is_house_store,
            l.price::float8 as price, l.compare_at_price::float8 as compare_at_price, l.available, l.pack_qty, l.last_seen_at, k.is_house_brand,
            (select max(h.recorded_at) from public.price_history h where h.listing_id = l.id) as changed_at
     from public.price_listings l
     join public.price_stores s on s.id = l.store_id
     join public.colorways c on c.id = l.colorway_id
     join public.models mo on mo.id = c.model_id
     join public.makers k on k.id = mo.maker_id
     where ${SHOWN} and l.colorway_id = any($1::uuid[])`,
    [[...new Set(asked.map((k) => k.colorway))]],
  );
  type Row = OfferRow & { colorway_id: string; model_size_id: string | null; is_house_brand: boolean; changed_at: Date | null; last_seen_at: Date | string };
  const rows = (res.rows as Row[]).map((r) => ({ ...r, last_seen_at: new Date(r.last_seen_at).toISOString() }));
  const out: Record<string, LureOffers> = {};
  for (const k of asked) {
    const mine = rows.filter((r) => r.colorway_id === k.colorway && (k.size === null || r.model_size_id === null || r.model_size_id === k.size));
    if (!mine.length) continue;
    const offers = rankOffers(mine, { houseBrand: Boolean(mine[0]!.is_house_brand) });
    let last: LastSeen | null = null;
    if (!offers.some((o) => o.available)) {
      const at = (o: Offer) => { const r = mine.find((m) => m.listing_id === o.listing_id)!; return (r.changed_at ? new Date(r.changed_at) : new Date(r.last_seen_at)).toISOString(); };
      const latest = [...offers].sort((a, b) => Date.parse(at(b)) - Date.parse(at(a)))[0]!;
      last = { store: latest.store, each: latest.each, canada: latest.canada, at: at(latest) };
    }
    out[k.key] = { offers, last_seen: last };
  }
  return out;
}

/** One lure's lowest in-stock price on each of the last 365 days, today last. Empty for a key that names no lure. */
export async function historyFor(q: Queryable, key: string, now: Date): Promise<DayLow[]> {
  const k = parseKey(key);
  if (!k) return [];
  const res = await q.query(
    `select h.listing_id, h.price::float8 as price, h.available, h.recorded_at, s.fx_to_usd::float8 as fx_to_usd, l.pack_qty
     from public.price_history h
     join public.price_listings l on l.id = h.listing_id
     join public.price_stores s on s.id = l.store_id
     where ${SHOWN} and l.colorway_id = $1 and ($2::uuid is null or l.model_size_id is null or l.model_size_id = $2)
     order by h.recorded_at`,
    [k.colorway, k.size],
  );
  const records = (res.rows as (Omit<PriceRecord, "recorded_at"> & { recorded_at: Date })[]).map((r) => ({ ...r, recorded_at: new Date(r.recorded_at).toISOString() }));
  const to = now.toISOString().slice(0, 10);
  const from = new Date(Date.parse(`${to}T00:00:00Z`) - (HISTORY_DAYS - 1) * 86_400_000).toISOString().slice(0, 10);
  return dailyLows(records, from, to);
}

/**
 * Where `/go/{id}` sends a tap (docs/PRICES.md, C3): the URL of a confirmed listing at an active store, and only when
 * it is https on the store's own domain. The tap is counted, with its place in the list and nothing about who tapped.
 * Null for anything else, and nothing is counted.
 */
export async function goTarget(q: Queryable, id: string, rank: number | null, now: Date): Promise<string | null> {
  if (!UUID.test(id)) return null;
  const row = (await q.query(
    `select l.url, s.domain from public.price_listings l join public.price_stores s on s.id = l.store_id where l.id = $1 and ${SHOWN}`, [id],
  )).rows[0] as { url: string; domain: string } | undefined;
  if (!row) return null;
  let to: URL;
  try { to = new URL(row.url); } catch { return null; }
  if (to.protocol !== "https:" || to.host !== row.domain || to.username || to.password) return null;
  await q.query("insert into public.price_clicks (listing_id, rank, clicked_at) values ($1, $2, $3)", [id, rank, now]);
  return to.toString();
}

/** Every store's name, so the explaining agent's check can reject a reason that names one. */
export async function storeNames(q: Queryable): Promise<string[]> {
  return ((await q.query("select name from public.price_stores order by name")).rows as { name: string }[]).map((r) => r.name);
}
