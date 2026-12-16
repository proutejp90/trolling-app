/**
 * The price sync job (docs/PRICES.md, A4). Each run reads one store's public product list, a few pages at a
 * time, and keeps what it found: one row a listing, and a history row only when a price or the stock changed.
 *
 * One store a run, the one read longest ago. A whole catalog does not fit in one request, so the run stops when
 * its time is up and the next run carries on from the page it reached. An empty page ends the pass: the store
 * is stamped, and a listing it no longer shows is marked out of stock.
 *
 * When a pass finishes, the store's new listings go through the exact matching rule (docs/PRICES.md, B2).
 *
 * Stores are read here and nowhere else. No page an angler opens calls a store; they read these tables.
 * What a store sends is a third party's text: it is parsed and stored, never acted on.
 */
import type { Queryable } from "../db";
import { fetchText, type Fetched } from "../fetcher";
import { robotsDisallows, sameSite, USER_AGENT } from "../prices/probe";
import { matchListings } from "../prices/match-run";
import { isTrollingTackle } from "../prices/relevance";
import { parseProductsPage, type StoreListing } from "../sources/shopify";

export const PRICE_BOT_USER_AGENT = USER_AGENT;
/** How long one run keeps starting new pages. The page in flight still finishes, so a run can take this plus one request. */
export const PRICE_SYNC_BUDGET_MS = 15_000;
const PAGE_SIZE = 250;
const GAP_MS = 1_000;
const TIMEOUT_MS = 10_000;
const MAX_HOPS = 3;
/** A store's list ends at an empty page. This stops a store that never sends one. */
const MAX_PAGE = 400;

export interface PriceSyncDeps {
  /** One GET through the fetcher that follows no redirect; `key` names the fixture. */
  get: (url: string, key: string) => Promise<Fetched>;
  sleep: (ms: number) => Promise<void>;
  clock: () => number;
}
export interface PriceSyncSummary {
  /** The store read this run, or null when none is active. */
  store: string | null;
  pages: number;
  /** Listings kept or refreshed. */
  listings: number;
  /** History rows written: new listings, and changes of price or stock. */
  history: number;
  /** The pass over this store finished. */
  done: boolean;
  /** Listings the exact rule matched to the catalog once the pass finished (phase B). No model is called here. */
  matched: number;
  blocked: boolean;
  errors: string[];
}

const liveDeps: PriceSyncDeps = {
  // One try and every status handed back: a store that says it is busy is left alone until the next run.
  get: (url, key) => fetchText(url, { key, timeoutMs: TIMEOUT_MS, retries: 0, anyStatus: true, redirect: "manual", keepHeaders: ["location"], headers: { "User-Agent": PRICE_BOT_USER_AGENT } }),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  clock: () => Date.now(),
};

/** Upserts one page's listings and writes history for the new ones and the changed ones. Returns the history rows written. */
async function keep(q: Queryable, storeId: string, listings: StoreListing[], now: Date): Promise<number> {
  if (!listings.length) return 0;
  const res = await q.query(
    `with incoming as (
       select * from jsonb_to_recordset($2::jsonb) as x(external_product_id text, external_variant_id text, url text, vendor text, product_title text,
         variant_title text, sku text, product_type text, tags text[], price numeric, compare_at_price numeric, available boolean, pack_qty int)
     ), old as (
       select l.external_variant_id, l.price, l.available from public.price_listings l
       where l.store_id = $1 and l.external_variant_id in (select external_variant_id from incoming)
     ), up as (
       insert into public.price_listings (store_id, external_product_id, external_variant_id, url, vendor, product_title, variant_title, sku, product_type, tags,
         price, compare_at_price, available, pack_qty, first_seen_at, last_seen_at)
       select $1, external_product_id, external_variant_id, url, vendor, product_title, variant_title, sku, product_type, coalesce(tags, '{}'),
         price, compare_at_price, available, pack_qty, $3, $3 from incoming
       on conflict (store_id, external_variant_id) do update set external_product_id = excluded.external_product_id, url = excluded.url, vendor = excluded.vendor,
         product_title = excluded.product_title, variant_title = excluded.variant_title, sku = excluded.sku, product_type = excluded.product_type, tags = excluded.tags,
         price = excluded.price, compare_at_price = excluded.compare_at_price, available = excluded.available, pack_qty = excluded.pack_qty, last_seen_at = excluded.last_seen_at
       returning id, external_variant_id, price, available
     )
     insert into public.price_history (listing_id, price, available, recorded_at)
     select up.id, up.price, up.available, $3 from up left join old on old.external_variant_id = up.external_variant_id
     where old.external_variant_id is null or old.price is distinct from up.price or old.available is distinct from up.available`,
    [storeId, JSON.stringify(listings), now],
  );
  return res.rowCount ?? 0;
}

export async function syncPrices(q: Queryable, now: Date, opts: { budgetMs?: number; deps?: Partial<PriceSyncDeps>; storeId?: string } = {}): Promise<PriceSyncSummary> {
  const deps = { ...liveDeps, ...opts.deps };
  const budget = opts.budgetMs ?? PRICE_SYNC_BUDGET_MS;
  const summary: PriceSyncSummary = { store: null, pages: 0, listings: 0, history: 0, done: false, matched: 0, blocked: false, errors: [] };

  // The store read longest ago, or the one the owner asked for (Sync now). Either way only an active store.
  const picked = await q.query(
    "select id, domain, sync_cursor from public.price_stores where status = 'active' and platform = 'shopify' and ($1::uuid is null or id = $1) order by last_synced_at asc nulls first, domain limit 1",
    [opts.storeId ?? null]);
  const store = picked.rows[0] as { id: string; domain: string; sync_cursor: number | null } | undefined;
  if (!store) return summary;
  summary.store = store.domain;

  let page = store.sync_cursor ?? 1;
  const brands = (await q.query("select lower(name) as brand from public.makers where active union select alias from public.brand_aliases")).rows.map((r) => r.brand as string);

  const started = deps.clock();
  let last: number | null = null;
  /** One page, a second after the last request, following a redirect only to the store's own www or bare name. */
  const ask = async (path: string, name: string): Promise<Fetched & { away?: string }> => {
    let url = `https://${store.domain}${path}`;
    for (let hop = 0; ; hop++) {
      if (last !== null && deps.clock() - last < GAP_MS) await deps.sleep(GAP_MS - (deps.clock() - last));
      last = deps.clock();
      const got = await deps.get(url, `prices/sync/${store.domain}/${name}${hop ? `-r${hop}` : ""}`);
      const to = got.status >= 300 && got.status < 400 ? got.headers?.location : undefined;
      if (got.status < 300 || got.status >= 400) return got;
      let target: URL | null = null;
      try { target = to ? new URL(to, url) : null; } catch { target = null; }
      if (!target || target.protocol !== "https:" || target.port !== "" || !sameSite(target.hostname, store.domain) || hop >= MAX_HOPS) return { ...got, away: target?.href ?? to ?? "nowhere it said" };
      url = target.href;
    }
  };

  const block = async (why: string) => {
    // The store said no. It is not asked again, by this job or any other way, until the owner looks.
    await q.query("update public.price_stores set status = 'blocked' where id = $1", [store.id]);
    summary.blocked = true;
    summary.errors.push(`${store.domain}: ${why}; marked blocked`);
  };

  try {
    if (store.sync_cursor === null) {
      // A pass begins with the store's robots.txt, so a shop that adds the rule on /bot is left alone from its next pass.
      const robots = await ask("/robots.txt", "robots");
      if (robots.away) { summary.errors.push(`${store.domain}: robots.txt redirects to ${robots.away}; not followed`); return summary; }
      if (robots.status === 401 || robots.status === 403) { await block(`HTTP ${robots.status} on robots.txt`); return summary; }
      if (robots.status === 200 && robotsDisallows(robots.body)) { await block("robots.txt closes the product list"); return summary; }
      // No robots.txt (404 and the like) closes nothing. Anything else is the store having trouble: try again next run.
      if (robots.status !== 200 && (robots.status < 400 || robots.status >= 500 || robots.status === 429)) { summary.errors.push(`${store.domain}: HTTP ${robots.status} on robots.txt`); return summary; }
      await q.query("update public.price_stores set sync_cursor = 1, sync_started_at = $2 where id = $1", [store.id, now]);
    }
    for (;;) {
      const got = await ask(`/products.json?limit=${PAGE_SIZE}&page=${page}`, `products-p${page}`);
      if (got.away) { summary.errors.push(`${store.domain}: page ${page} redirects to ${got.away}; not followed`); break; }
      if (got.status === 401 || got.status === 403 || got.status === 404) {
        await block(`HTTP ${got.status} on its product list`);
        break;
      }
      if (got.status !== 200) { summary.errors.push(`${store.domain}: HTTP ${got.status} on page ${page}`); break; }
      const parsed = parseProductsPage(got.body, store.domain);
      if (!parsed) { summary.errors.push(`${store.domain}: page ${page} is not a product list`); break; }
      summary.pages++;

      if (parsed.products === 0 || page >= MAX_PAGE) {
        // The end of the list. What the store did not show in this pass is no longer for sale there.
        const gone = await q.query(
          `with gone as (
             update public.price_listings l set available = false from public.price_stores s
             where s.id = $1 and l.store_id = s.id and l.available and l.last_seen_at < s.sync_started_at returning l.id, l.price
           ) insert into public.price_history (listing_id, price, available, recorded_at) select id, price, false, $2 from gone`,
          [store.id, now],
        );
        summary.history += gone.rowCount ?? 0;
        await q.query("update public.price_stores set sync_cursor = null, sync_started_at = null, last_synced_at = $2 where id = $1", [store.id, now]);
        summary.done = true;
        // The store is read through: tie what is new to the catalog where no judgement is needed. The model's share
        // is its own job (src/app/api/jobs/prices/match), because a scheduled run has 30 seconds. Five seconds here;
        // what is left is picked up by that job.
        summary.matched = (await matchListings(q, now, { storeId: store.id, call: null, clock: deps.clock, budgetMs: 5_000 })).confirmed_exact;
        break;
      }

      // One listing a variant. A store can repeat a variant across pages; the last one read wins.
      const wanted = new Map<string, StoreListing>();
      for (const l of parsed.listings) if (isTrollingTackle(l, brands)) wanted.set(l.external_variant_id, l);
      summary.history += await keep(q, store.id, [...wanted.values()], now);
      summary.listings += wanted.size;
      page++;
      await q.query("update public.price_stores set sync_cursor = $2 where id = $1", [store.id, page]);
      if (deps.clock() - started >= budget) break;
    }
  } catch (err) {
    // A page that would not load (a timeout, a dropped connection): the place is kept for the next run.
    summary.errors.push(`${store.domain}: ${err instanceof Error ? err.message : String(err)}`);
  }
  return summary;
}
