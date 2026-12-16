/**
 * The owner's side of prices (docs/PRICES.md, B3 and B4): the review queue and the stores. Every write names the
 * admin and is logged in `price_match_log` with the listing as it was, so the last action can be undone, alias
 * and all. Store text is shown as text; nothing here hands it to a model.
 */
import { randomUUID } from "node:crypto";
import type { Queryable } from "../db";
import { finishFor, namesModel, sizeAgrees, type CatalogEntry, type ListingText } from "./match";
import { brandCore, brandsOf, fold, listingFinish, listingSize, type Brand } from "./normalize";
import { loadCatalog } from "./match-run";

export const QUEUE_TABS = ["proposed", "unmatched", "gaps", "confirmed", "ignored"] as const;
export type QueueTab = (typeof QUEUE_TABS)[number];
/** How one field of the listing sits against the proposed lure. */
export type Diff = "same" | "differs" | "unstated";
export interface Side { brand: string; lure: string; size: string; finish: string }
export interface QueueItem {
  id: string; store: string; domain: string; url: string; vendor: string | null; product_title: string; variant_title: string | null; sku: string | null;
  price: number; currency: string; available: boolean; match_status: string; confidence: number | null; matched_by: string | null; note: string | null;
  /** The listing in the catalog's four fields, as far as its words say. */
  listing: Side;
  /** The lure it is tied to or proposed for. Null when there is none, or it was deleted from the catalog since. */
  candidate: (Side & { colorway_id: string; model_size_id: string | null }) | null;
  /** True when a lure was proposed and has since been deleted. */
  candidate_gone: boolean;
  diff: Record<keyof Side, Diff> | null;
}
export interface QueueCounts { proposed: number; unmatched: number; gaps: number; confirmed: number; ignored: number; confirmed_today: number }
export interface Gap { brand: string; listings: number; examples: string[] }
export interface Queue { tab: QueueTab; counts: QueueCounts; items: QueueItem[]; gaps: Gap[]; can_undo: boolean }
export interface CatalogHit { colorway_id: string; model_size_id: string | null; brand: string; lure: string; size: string; finish: string }

const LISTING = `l.id, s.name as store, s.domain, l.url, l.vendor, l.product_title, l.variant_title, l.sku, l.product_type, l.price::float8 as price, s.currency, l.available,
  l.match_status, l.match_confidence::float8 as confidence, l.matched_by, l.match_note as note, l.colorway_id, l.model_size_id`;
const WHERE: Record<QueueTab, string> = {
  proposed: "l.match_status = 'proposed'", unmatched: "l.match_status = 'unmatched'", gaps: "l.match_status = 'rejected' and l.match_note = 'not_in_catalog'",
  confirmed: "l.match_status = 'confirmed'", ignored: "l.match_status = 'ignored'",
};
const ORDER: Record<QueueTab, string> = {
  proposed: "l.match_confidence desc nulls last, l.first_seen_at, l.id", unmatched: "s.name, l.product_title, l.variant_title, l.id", gaps: "l.vendor, l.product_title, l.id",
  confirmed: "l.matched_at desc nulls last, l.id", ignored: "s.name, l.product_title, l.id",
};
const LIMIT: Record<QueueTab, number> = { proposed: 60, unmatched: 300, gaps: 500, confirmed: 200, ignored: 200 };

const sizeWords = (l: ListingText) => { const s = listingSize(l); return [s.inches !== null ? `${s.inches} in` : "", s.word ?? ""].filter(Boolean).join(", "); };
const sideOf = (e: CatalogEntry): Side => ({ brand: e.brand, lure: e.model, size: e.size_label || "One size", finish: e.finish });

function shape(r: Record<string, unknown>, catalog: Map<string, CatalogEntry>, brands: Brand[]): QueueItem {
  const l: ListingText = { vendor: r.vendor as string | null, product_title: r.product_title as string, variant_title: r.variant_title as string | null, product_type: r.product_type as string | null };
  const entry = r.colorway_id ? catalog.get(`${r.colorway_id}:${r.model_size_id ?? ""}`) ?? null : null;
  const makers = brandsOf(l, r.store as string, brands);
  const listing: Side = {
    brand: makers.map((b) => b.name).join(", ") || (l.vendor && brandCore(l.vendor) !== brandCore(r.store as string) ? l.vendor : ""),
    lure: l.product_title, size: sizeWords(l), finish: entry ? finishFor(l, entry) : listingFinish(l, makers.map((b) => b.name)),
  };
  let diff: QueueItem["diff"] = null;
  if (entry) {
    const text = `${l.product_title} ${l.variant_title ?? ""} ${l.product_type ?? ""}`, agrees = sizeAgrees(listingSize(l), text, entry);
    diff = {
      brand: makers.some((b) => b.id === entry.maker_id) ? "same" : listing.brand ? "differs" : "unstated",
      lure: namesModel(text, entry.model) ? "same" : "unstated",
      size: agrees === "yes" ? "same" : agrees === "no" ? "differs" : "unstated",
      finish: [entry.finish, ...entry.aliases].some((n) => fold(n) === listing.finish) ? "same" : "differs",
    };
  }
  const rest = Object.fromEntries(Object.entries(r).filter(([k]) => k !== "colorway_id" && k !== "model_size_id" && k !== "product_type"));
  return {
    ...(rest as Omit<QueueItem, "listing" | "candidate" | "candidate_gone" | "diff">), listing,
    candidate: entry ? { ...sideOf(entry), colorway_id: entry.colorway_id, model_size_id: entry.model_size_id } : null,
    candidate_gone: r.match_status === "proposed" && !entry, diff,
  };
}

export async function queue(q: Queryable, tab: QueueTab, adminId: string, now: Date): Promise<Queue> {
  const c = (await q.query(
    `select count(*) filter (where match_status = 'proposed')::int as proposed, count(*) filter (where match_status = 'unmatched')::int as unmatched,
            count(*) filter (where match_status = 'rejected' and match_note = 'not_in_catalog')::int as gaps,
            count(*) filter (where match_status = 'confirmed')::int as confirmed, count(*) filter (where match_status = 'ignored')::int as ignored
     from public.price_listings`)).rows[0] as Omit<QueueCounts, "confirmed_today">;
  const today = (await q.query(
    "select count(*)::int as n from public.price_match_log where action in ('confirm', 'pick') and undone_at is null and created_at >= date_trunc('day', $1::timestamptz)", [now])).rows[0].n as number;
  const rows = (await q.query(`select ${LISTING} from public.price_listings l join public.price_stores s on s.id = l.store_id where ${WHERE[tab]} order by ${ORDER[tab]} limit ${LIMIT[tab]}`)).rows as Record<string, unknown>[];
  const { catalog, brands } = await loadCatalog(q);
  const byPair = new Map(catalog.map((e) => [`${e.colorway_id}:${e.model_size_id ?? ""}`, e]));
  const items = rows.map((r) => shape(r, byPair, brands));
  const gaps: Gap[] = [];
  if (tab === "gaps") {
    const by = new Map<string, Gap>();
    for (const i of items) {
      const brand = i.listing.brand || i.vendor || "No brand given";
      const g = by.get(brand) ?? { brand, listings: 0, examples: [] };
      g.listings++; if (g.examples.length < 3) g.examples.push([i.product_title, i.variant_title].filter(Boolean).join(" / "));
      by.set(brand, g);
    }
    gaps.push(...[...by.values()].sort((a, b) => b.listings - a.listings || a.brand.localeCompare(b.brand)));
  }
  const undo = (await q.query("select 1 from public.price_match_log where admin_id = $1 and undone_at is null limit 1", [adminId])).rows.length > 0;
  return { tab, counts: { ...c, confirmed_today: today }, items, gaps, can_undo: undo };
}

/** Catalog lures by words, for Pick other. Every word must be in the maker, model, size or colour. */
export async function searchCatalog(q: Queryable, text: string): Promise<CatalogHit[]> {
  const words = fold(text).split(" ").filter(Boolean).slice(0, 8);
  if (!words.length) return [];
  const { catalog } = await loadCatalog(q);
  return catalog
    .filter((e) => { const hay = ` ${fold(`${e.brand} ${e.model} ${e.size_label} ${e.finish} ${e.aliases.join(" ")}`)} `; return words.every((w) => hay.includes(w)); })
    .slice(0, 40)
    .map((e) => ({ colorway_id: e.colorway_id, model_size_id: e.model_size_id, ...sideOf(e) }));
}

export type QueueAction =
  | { action: "confirm"; id: string }
  | { action: "pick"; id: string; colorway_id: string; model_size_id: string | null }
  | { action: "reject"; id: string }
  | { action: "not_in_catalog"; id: string }
  | { action: "ignore"; ids: string[] }
  | { action: "undo" };
export type ActResult = { ok: true; did: string; alias: string | null; count: number } | { ok: false; error: string };

const BEFORE = `jsonb_build_object('match_status', l.match_status, 'colorway_id', l.colorway_id, 'model_size_id', l.model_size_id, 'match_confidence', l.match_confidence,
  'matched_by', l.matched_by, 'match_note', l.match_note, 'rejected_pairs', l.rejected_pairs, 'match_tried_version', l.match_tried_version, 'matched_at', l.matched_at)`;
const uuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/** Ties a listing to a lure by the owner's word, and teaches the colour this store's wording when it is new. */
async function tie(q: Queryable, adminId: string, action: "confirm" | "pick", id: string, pair: { colorway_id: string; model_size_id: string | null } | null, now: Date): Promise<ActResult> {
  const row = (await q.query(
    `select l.vendor, l.product_title, l.variant_title, l.product_type, l.match_status, l.colorway_id, l.model_size_id, s.name as store
     from public.price_listings l join public.price_stores s on s.id = l.store_id where l.id = $1`, [id])).rows[0] as (ListingText & { match_status: string; colorway_id: string | null; model_size_id: string | null; store: string }) | undefined;
  if (!row) return { ok: false, error: "That listing is gone." };
  if (action === "confirm" && row.match_status !== "proposed") return { ok: false, error: "That listing is no longer waiting for review." };
  const want = pair ?? (row.colorway_id ? { colorway_id: row.colorway_id, model_size_id: row.model_size_id } : null);
  const { catalog } = await loadCatalog(q);
  const entry = want ? catalog.find((e) => e.colorway_id === want.colorway_id && (e.model_size_id ?? null) === (want.model_size_id ?? null)) : undefined;
  if (!entry) return { ok: false, error: action === "confirm" ? "The proposed lure was deleted from the catalog. Pick another or reject." : "That lure is not in the catalog." };

  // What this store calls the colour. Learned only when it says something the catalog does not already know.
  const said = finishFor(row, entry);
  const known = [entry.finish, ...entry.aliases].map(fold);
  const alias = said && said.length <= 80 && !known.includes(said) ? said : null;
  const batch = randomUUID();
  const done = await q.query(
    `with was as (select l.id, ${BEFORE} as before from public.price_listings l where l.id = $1 and l.match_status = $7 for update),
     up as (
       update public.price_listings l set match_status = 'confirmed', matched_by = 'admin', colorway_id = $2, model_size_id = $3, match_note = null, matched_at = $4
       from was where l.id = was.id returning l.id
     ), learned as (
       update public.colorways c set store_aliases = array_append(c.store_aliases, $5) where c.id = $2 and $5::text is not null and not ($5 = any(c.store_aliases)) and exists (select 1 from up) returning c.id
     )
     insert into public.price_match_log (batch, listing_id, admin_id, action, before, alias, alias_colorway_id, created_at)
     select $6, was.id, $8, $9, was.before, (select $5 from learned), (select id from learned), $4 from was returning id`,
    [id, entry.colorway_id, entry.model_size_id, now, alias, batch, row.match_status, adminId, action]);
  if (!done.rowCount) return { ok: false, error: "That listing changed while you were looking. Reload the queue." };
  return { ok: true, did: action, alias, count: 1 };
}

export async function act(q: Queryable, adminId: string, a: QueueAction, now: Date): Promise<ActResult> {
  if (a.action === "undo") return undo(q, adminId, now);
  if (a.action === "ignore") {
    const ids = Array.isArray(a.ids) ? a.ids.filter(uuid).slice(0, 500) : [];
    if (!ids.length) return { ok: false, error: "Nothing was selected." };
    const res = await q.query(
      `with was as (select l.id, ${BEFORE} as before from public.price_listings l where l.id = any($1::uuid[]) and l.match_status <> 'ignored' for update),
       up as (update public.price_listings l set match_status = 'ignored', colorway_id = null, model_size_id = null, match_confidence = null, matched_by = null from was where l.id = was.id returning l.id)
       insert into public.price_match_log (batch, listing_id, admin_id, action, before, created_at) select $2, was.id, $3, 'ignore', was.before, $4 from was join up on up.id = was.id returning id`,
      [ids, randomUUID(), adminId, now]);
    return res.rowCount ? { ok: true, did: "ignore", alias: null, count: res.rowCount } : { ok: false, error: "Those listings are already ignored." };
  }
  if (!uuid(a.id)) return { ok: false, error: "That wasn't a listing." };
  if (a.action === "confirm") return tie(q, adminId, "confirm", a.id, null, now);
  if (a.action === "pick") {
    if (!uuid(a.colorway_id) || (a.model_size_id !== null && !uuid(a.model_size_id))) return { ok: false, error: "That wasn't a catalog lure." };
    return tie(q, adminId, "pick", a.id, { colorway_id: a.colorway_id, model_size_id: a.model_size_id }, now);
  }
  // Reject: the listing is not this lure. It goes back to the unmatched pool and this lure is never offered for it again.
  // Not in catalog: the listing is a lure the catalog lacks. It waits under Catalog gaps.
  const reject = a.action === "reject";
  const res = await q.query(
    `with was as (select l.id, ${BEFORE} as before, l.colorway_id, l.model_size_id from public.price_listings l where l.id = $1 and l.match_status in ('proposed', 'unmatched') for update),
     up as (
       update public.price_listings l set match_status = $2, match_note = $3, colorway_id = null, model_size_id = null, match_confidence = null, matched_by = null,
         match_tried_version = case when $2 = 'unmatched' then 'exact' else l.match_tried_version end,
         rejected_pairs = case when $2 = 'unmatched' and was.colorway_id is not null then array_append(l.rejected_pairs, was.colorway_id::text || ':' || coalesce(was.model_size_id::text, '')) else l.rejected_pairs end
       from was where l.id = was.id returning l.id
     )
     insert into public.price_match_log (batch, listing_id, admin_id, action, before, created_at) select $4, was.id, $5, $6, was.before, $7 from was join up on up.id = was.id returning id`,
    [a.id, reject ? "unmatched" : "rejected", reject ? null : "not_in_catalog", randomUUID(), adminId, a.action, now]);
  return res.rowCount ? { ok: true, did: a.action, alias: null, count: 1 } : { ok: false, error: "That listing is no longer waiting for review." };
}

/** Takes back this admin's last action that is not already undone: every listing it touched, and the alias it taught. */
async function undo(q: Queryable, adminId: string, now: Date): Promise<ActResult> {
  const res = await q.query(
    `with last as (select batch from public.price_match_log where admin_id = $1 and undone_at is null order by id desc limit 1),
     rows as (update public.price_match_log g set undone_at = $2 from last where g.batch = last.batch and g.undone_at is null returning g.listing_id, g.before, g.alias, g.alias_colorway_id, g.action),
     back as (
       update public.price_listings l set match_status = r.before->>'match_status', colorway_id = (r.before->>'colorway_id')::uuid, model_size_id = (r.before->>'model_size_id')::uuid,
         match_confidence = (r.before->>'match_confidence')::numeric, matched_by = r.before->>'matched_by', match_note = r.before->>'match_note',
         rejected_pairs = coalesce((select array_agg(x) from jsonb_array_elements_text(r.before->'rejected_pairs') x), '{}'),
         match_tried_version = r.before->>'match_tried_version', matched_at = (r.before->>'matched_at')::timestamptz
       from rows r where l.id = r.listing_id returning l.id
     ), unlearned as (
       update public.colorways c set store_aliases = array_remove(c.store_aliases, r.alias) from rows r where r.alias is not null and c.id = r.alias_colorway_id returning c.id
     )
     select (select count(*) from back)::int as n, (select count(*) from unlearned)::int as aliases, (select min(action) from rows) as action, (select min(alias) from rows) as alias`,
    [adminId, now]);
  const r = res.rows[0] as { n: number; aliases: number; action: string | null; alias: string | null };
  if (!r.action) return { ok: false, error: "Nothing to undo." };
  return { ok: true, did: `undo ${r.action}`, alias: r.alias, count: r.n };
}

// ---- Stores (B4) ----

export interface AdminStore {
  id: string; name: string; domain: string; status: "active" | "paused" | "blocked"; currency: "USD" | "CAD"; fx_to_usd: number; ships_to_us: boolean;
  flat_shipping_usd: number | null; free_shipping_min_usd: number | null; is_house_store: boolean; last_synced_at: string | null; listings: number; matched: number;
}
export interface StoreSave { id: string; name?: string; flat_shipping_usd?: number | null; free_shipping_min_usd?: number | null; currency?: string; fx_to_usd?: number; ships_to_us?: boolean; is_house_store?: boolean; status?: string }

export async function stores(q: Queryable): Promise<AdminStore[]> {
  return (await q.query(
    `select s.id, s.name, s.domain, s.status, s.currency, s.fx_to_usd::float8 as fx_to_usd, s.ships_to_us, s.flat_shipping_usd::float8 as flat_shipping_usd,
            s.free_shipping_min_usd::float8 as free_shipping_min_usd, s.is_house_store, s.last_synced_at,
            (select count(*) from public.price_listings l where l.store_id = s.id)::int as listings,
            (select count(*) from public.price_listings l where l.store_id = s.id and l.match_status = 'confirmed')::int as matched
     from public.price_stores s order by s.name, s.domain`)).rows as AdminStore[];
}

const money = (v: unknown, max: number): number | null | undefined => (v === null ? null : typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max ? Math.round(v * 100) / 100 : undefined);

/** Changes a store's own details. Only the fields sent are changed; a bad one changes nothing. */
export async function saveStore(q: Queryable, b: StoreSave): Promise<{ store: AdminStore } | { problems: string[] }> {
  if (!uuid(b?.id)) return { problems: ["That wasn't a store."] };
  const problems: string[] = [], set: string[] = [], args: unknown[] = [b.id];
  const put = (column: string, value: unknown) => { args.push(value); set.push(`${column} = $${args.length}`); };
  if (b.name !== undefined) { const n = typeof b.name === "string" ? b.name.trim() : ""; if (n.length < 2 || n.length > 80) problems.push("Give the store a name of 2 to 80 characters."); else put("name", n); }
  if (b.flat_shipping_usd !== undefined) { const v = money(b.flat_shipping_usd, 999); if (v === undefined) problems.push("Flat shipping is a dollar amount from 0 to 999, or empty."); else put("flat_shipping_usd", v); }
  if (b.free_shipping_min_usd !== undefined) { const v = money(b.free_shipping_min_usd, 9999); if (v === undefined) problems.push("The free-shipping minimum is a dollar amount from 0 to 9999, or empty."); else put("free_shipping_min_usd", v); }
  if (b.currency !== undefined) { if (b.currency !== "USD" && b.currency !== "CAD") problems.push("Currency is USD or CAD."); else put("currency", b.currency); }
  if (b.fx_to_usd !== undefined) { if (typeof b.fx_to_usd !== "number" || !(b.fx_to_usd > 0 && b.fx_to_usd <= 10)) problems.push("The exchange rate is a number above 0, up to 10."); else put("fx_to_usd", Math.round(b.fx_to_usd * 10000) / 10000); }
  if (b.ships_to_us !== undefined) { if (typeof b.ships_to_us !== "boolean") problems.push("Ships to the US is yes or no."); else put("ships_to_us", b.ships_to_us); }
  if (b.is_house_store !== undefined) { if (typeof b.is_house_store !== "boolean") problems.push("House store is yes or no."); else put("is_house_store", b.is_house_store); }
  // Pause and resume. A store that refused the robot ("blocked") is resumed only by the owner, here.
  if (b.status !== undefined) { if (b.status !== "active" && b.status !== "paused") problems.push("A store is active or paused."); else put("status", b.status); }
  if (problems.length) return { problems };
  if (set.length) { const res = await q.query(`update public.price_stores set ${set.join(", ")} where id = $1`, args); if (!res.rowCount) return { problems: ["That store is gone."] }; }
  const store = (await stores(q)).find((s) => s.id === b.id);
  return store ? { store } : { problems: ["That store is gone."] };
}
