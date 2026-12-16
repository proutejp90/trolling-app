/**
 * Shop this setup (docs/PRICES.md, C2): for each lure in a setup, what the catalog says it is and the stores that sell
 * it, ranked by `offers.ts`. Reads Postgres only: no store is called on this path (tests/prices-boundary.test.ts).
 */
import type { Queryable } from "../db";
import { loadRuleset } from "../ruleset";
import { lurePhotos, type LurePhoto } from "../lure-photos";
import type { Look } from "@/lib/swatch";
import { typeName } from "@/lib/reasons";
import { dailyLows, offerWords, rankOffers, updatedWords, verdict, dayWords, type DayLow, type Offer, type OfferListing, type OfferWords, type Verdict } from "./offers";

export interface ShopItemInput { size: string; colorway: string; qty: number }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const SHOP_MAX_ITEMS = 8;
export const SHOP_MAX_QTY = 12;

/** "size.colorway.qty,..." from the page's address. Anything malformed is dropped, not guessed at. */
export function parseShopItems(raw: string | null | undefined): ShopItemInput[] {
  const out: ShopItemInput[] = [];
  for (const part of (raw ?? "").split(",")) {
    const [size, colorway, n] = part.split(".");
    if (!size || !colorway || !UUID.test(size) || !UUID.test(colorway)) continue;
    const qty = Math.min(SHOP_MAX_QTY, Math.max(1, Number.parseInt(n ?? "1", 10) || 1));
    if (out.some((x) => x.size === size && x.colorway === colorway)) continue;
    out.push({ size, colorway, qty });
    if (out.length === SHOP_MAX_ITEMS) break;
  }
  return out;
}

export { shopHref } from "@/lib/shop";

export interface ShopOffer extends Offer { words: OfferWords }
export interface ShopItem {
  size: string; colorway: string; qty: number;
  /** "Plug, Glow Ladderback": the kind of lure and the colour as the maker prints it. */
  title: string;
  /** "Moonshine Lures Magnum". */
  lure: string;
  house_brand: boolean; look: Look; photo: LurePhoto | null;
  offers: ShopOffer[];
  /** All out of stock: the last place and price it was seen. */
  last_seen: string | null;
  updated: { words: string; stale: boolean } | null;
  verdict: Verdict | null;
  /** The lowest price a day, for the history sheet, up to a year. */
  history: DayLow[];
}

/** The catalog's kinds in words; a flasher or dodger, and a fly on its own, are not setup kinds. */
const kindName = (type: string, body: string | null) => ({ attractor: "Attractor", fly: "Fly" } as Record<string, string>)[type] ?? typeName(type, body);

type Row = {
  id: string; colorway_id: string; model_size_id: string | null; url: string; price: string; compare_at_price: string | null; available: boolean; pack_qty: number; last_seen_at: Date;
  store_id: string; name: string; domain: string; currency: "USD" | "CAD"; fx_to_usd: string; ships_to_us: boolean; status: "active" | "paused" | "blocked";
  is_house_store: boolean;
};
const num = (v: string | null) => (v === null ? null : Number(v));

export async function shopItems(q: Queryable, items: ShopItemInput[], now: Date, opts: { showUnverifiedPhotos: boolean }): Promise<ShopItem[]> {
  if (!items.length) return [];
  const ruleset = await loadRuleset(q);
  const lures = [...ruleset.catalog.lures, ...(ruleset.walleye_catalog?.lures ?? [])];
  const known = items.filter((x) => lures.some((l) => l.id === x.size));
  if (!known.length) return [];
  // A confirmed listing of this colour in this size, or of this colour with no size (a lure the catalog keeps no sizes for).
  const { rows } = await q.query<Row>(
    `select l.id, l.colorway_id, l.model_size_id, l.url, l.price, l.compare_at_price, l.available, l.pack_qty, l.last_seen_at,
            s.id as store_id, s.name, s.domain, s.currency, s.fx_to_usd, s.ships_to_us, s.status, s.is_house_store
     from public.price_listings l join public.price_stores s on s.id = l.store_id
     where l.match_status = 'confirmed' and l.colorway_id = any($1::uuid[])`,
    [known.map((x) => x.colorway)]);
  const listingsFor = (x: ShopItemInput): OfferListing[] => rows
    .filter((r) => r.colorway_id === x.colorway && (r.model_size_id === null || r.model_size_id === x.size))
    .map((r) => ({
      id: r.id, url: r.url, price: Number(r.price), compare_at_price: num(r.compare_at_price), available: r.available, pack_qty: r.pack_qty, last_seen_at: new Date(r.last_seen_at).toISOString(),
      store: { id: r.store_id, name: r.name, domain: r.domain, currency: r.currency, fx_to_usd: Number(r.fx_to_usd), ships_to_us: r.ships_to_us, status: r.status, is_house_store: r.is_house_store },
    }));
  const ids = rows.map((r) => r.id);
  const history = ids.length ? (await q.query<{ listing_id: string; price: string; available: boolean; recorded_at: Date }>(
    `select listing_id, price, available, recorded_at from public.price_history where listing_id = any($1::uuid[]) and recorded_at > $2::timestamptz - interval '366 days'`,
    [ids, now.toISOString()])).rows.map((h) => ({ listing_id: h.listing_id, price: Number(h.price), available: h.available, recorded_at: new Date(h.recorded_at).toISOString() })) : [];
  const photos = await lurePhotos(q, known.map((x) => x.colorway), opts.showUnverifiedPhotos);
  // The colour's name as the maker prints it, also for a colour the rules can't recommend yet (no confirmed base colour).
  const names = new Map((await q.query<{ id: string; name: string }>("select id, maker_color_name as name from public.colorways where id = any($1::uuid[])", [known.map((x) => x.colorway)])).rows.map((r) => [r.id, r.name]));

  return known.map((x): ShopItem => {
    const lure = lures.find((l) => l.id === x.size)!;
    const finish = lure.finishes.find((f) => f.id === x.colorway);
    const listings = listingsFor(x);
    const { offers, out_of_stock } = rankOffers(listings, { qty: x.qty, houseBrand: Boolean(lure.is_house_brand) });
    const shown = offers.slice(0, 3);
    const oldest = shown.map((o) => o.last_seen_at).sort()[0];
    const usable = listings.filter((l) => l.store.status === "active" && l.store.ships_to_us);
    const lows = dailyLows(usable, history, now);
    const gone = !offers.length ? out_of_stock[0] : undefined;
    return {
      size: x.size, colorway: x.colorway, qty: x.qty,
      title: `${kindName(lure.lure_type, lure.body_style ?? null)}, ${finish?.name ?? names.get(x.colorway) ?? "this colour"}`,
      lure: lure.name, house_brand: Boolean(lure.is_house_brand),
      look: { base_color: finish?.color_family ?? null, secondary_color: finish?.secondary_color ?? null, marking: finish?.marking ?? null, finish_types: finish?.finish_types ?? [] },
      photo: photos.get(x.colorway) ?? null,
      offers: offers.map((o) => ({ ...o, words: offerWords(o, x.qty) })),
      last_seen: gone ? `Last seen $${gone.each_usd.toFixed(2)} at ${gone.store_name}, ${dayWords(gone.last_seen_at.slice(0, 10))}` : null,
      updated: oldest ? updatedWords(oldest, now) : null,
      verdict: offers.length ? verdict(lows) : null,
      history: lows.slice(-366),
    };
  });
}

/**
 * Where /go/{id} may send the angler: the URL of a confirmed listing, only when its host is its store's domain (or
 * that domain's www name). Anything else is null, and the route answers 404.
 */
export async function goTarget(q: Queryable, listingId: string): Promise<string | null> {
  if (!UUID.test(listingId)) return null;
  const { rows } = await q.query<{ url: string; domain: string }>(
    `select l.url, s.domain from public.price_listings l join public.price_stores s on s.id = l.store_id
     where l.id = $1 and l.match_status = 'confirmed' and s.status = 'active'`, [listingId]);
  const row = rows[0];
  return row && safeStoreUrl(row.url, row.domain) ? row.url : null;
}

/** True when a listing's URL is https on its store's own domain. Pure, for the test. */
export function safeStoreUrl(url: string, domain: string): boolean {
  let u: URL;
  try { u = new URL(url); } catch { return false; }
  const host = u.hostname.toLowerCase(), d = domain.toLowerCase().replace(/^www\./, "");
  return u.protocol === "https:" && !u.username && !u.password && (host === d || host === `www.${d}`);
}

/** One click, for the owner's counts. The rank is the row's place on the page, 1 first. */
export async function recordClick(q: Queryable, listingId: string, rank: number | null): Promise<void> {
  await q.query("insert into public.price_clicks (listing_id, rank) values ($1, $2)", [listingId, rank]);
}

/** Every tracked store's name, for the explaining agent's checks: a reason that names one is rejected. The agent is never told them. */
export async function storeNames(q: Queryable): Promise<string[]> {
  return ((await q.query("select name from public.price_stores order by name")).rows as { name: string }[]).map((r) => r.name);
}
