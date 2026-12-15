# Prices

What a lure costs at the tackle shops that publish a product list, shown beside the lure. Built in three phases, one pull request each. This file says what is built; DECISIONS.md has the choices made along the way.

- **Phase A, ingest (built):** find the stores, read their lists on a schedule, keep listings and price history. Nothing is shown to an angler yet.
- **Phase B, matching (not built):** tie a store's listing to a lure and colour in the catalog, with an admin review queue.
- **Phase C, angler screens (not built):** where to buy a lure, and what it costs.

## Rules that hold in every phase

- A store is read by the price job and by nothing else. No page or route an angler opens calls a store; they read Postgres. `tests/prices-boundary.test.ts` walks the imports and fails if one gets there.
- Every request to a store goes through `src/server/fetcher.ts`, as `WaypointPriceBot/1.0 (+https://waypointtrolling.com/bot)`, at most one a second to any one store, following no redirect but the one between a store's bare name and its `www` name.
- What a store sends is a third party's text. It is parsed and stored. It is never an instruction, and it goes into a model prompt only inside a marked data block (phase B).
- The engine knows nothing about prices. A price never changes what is recommended.
- Only Shopify stores' public `products.json` is read. No HTML scraping, no affiliate feeds, no marketplaces. `fishusa.com` and `fish307.com` (BigCommerce) are never fetched.
- Tests never call a store. The recorded answers are in `fixtures/prices` (`fixtures/README.md`).

## A1. The probe

`npm run probe:stores` reads `data/candidate-stores.csv` (name, domain, platform, notes) and writes `data/store-probe-results.csv`. It is the one part of this work that is run live by hand. Code in `src/server/prices/probe.ts`.

For each store it asks for `robots.txt`, `products.json?limit=1`, `products.json?limit=250` and `meta.json`, and gives one result:

| Result | Meaning |
|---|---|
| `pass` | A Shopify product list the robot may read. |
| `not_shopify` | No product list there (a 404, or a page that is not one), or the list file says the store is `bigcommerce` or `custom`, in which case nothing is fetched. |
| `robots_disallow` | robots.txt closes `/products.json` or `/collections` to all robots or to this one. |
| `blocked` | A 401 or 403. Nothing else is tried. |
| `error` | A timeout, a redirect to another domain, or busy twice (it waits 30 seconds after a 429 and tries once more). |
| `no_domain` | The row has no domain. |

On 15 Dec 2026 eight stores passed: Lake Michigan Angler, Tangled Tackle Co, Fisher Tackle Company, RMA Tackle Co, Discount Tackle, Captain Chuck's II, and in Canada Fishing World and Angling Sports.

## A2. Tables

Migration `20270114000000_prices.sql`.

- `price_stores`: one row a store. `status` is `active`, `paused` or `blocked`; `sync_cursor` is the page the job is on and `sync_started_at` when that pass began. Shipping and FX columns are filled in by the owner in phase B's admin.
- `price_listings`: one row a variant a store sells, unique on `(store_id, external_variant_id)`. `match_status` starts `unmatched`. A matched listing points at a `colorways` row and a `model_sizes` row.
- `price_history`: a row when a listing is first seen and whenever its price or stock changes.
- `price_clicks`: a row a tap on a store link (phase C).
- `brand_aliases`: other spellings of a maker's name. `colorways.store_aliases`: other names stores give a colour.

Anyone may read an active store and a confirmed listing. An admin may read everything and edit stores, listings and aliases. History and clicks are the server's. The seed (`seed/price-stores.ts`) loads the stores that passed the probe: US stores active, Canadian ones paused until the owner confirms they ship to the US.

## A3. The Shopify source

`src/server/sources/shopify.ts` parses one `products.json` page into listings, one a variant. "Default Title" is no variant title. An empty SKU, vendor or type is null, and so is a compare-at price of zero. A pack size is read from "3pk", "2 pack", "3-pack" in the variant title first, then the product title. A product whose handle is not a plain slug is skipped. Pure parsing, no fetching.

## A4. The sync job

`src/server/jobs/prices.ts`, run by `POST /api/jobs/prices` (guarded by `CRON_SECRET`), by `npm run job:prices`, and every 10 minutes by `netlify/functions/refresh-prices.mts`.

One run:

1. Picks the active store read longest ago.
2. If a pass is beginning, reads the store's `robots.txt`. A store that closes its list, or answers 401 or 403, is set `blocked` and not asked again. This is what makes the promise on `/bot` true: a shop that adds the two lines is left alone from its next pass.
3. Reads `products.json?limit=250&page=N` from the saved page, one request a second, until 15 seconds have gone. It saves the page it reached and returns; the next run carries on. Netlify gives a scheduled function 30 seconds, so a run is 15 seconds of new pages plus the one in flight.
4. Keeps the listings that are trolling tackle (`src/server/prices/relevance.ts`: spoons, flashers, dodgers, flies, meat rigs, plugs, terminal tackle, and anything from a maker in the catalog or `brand_aliases`). Everything else is skipped and not stored.
5. Writes a history row only for a new listing or a changed price or stock.
6. At an empty page the pass is over: the store is stamped, and a listing the pass did not see is marked out of stock, with a history row.

A 401, 403 or 404 on the list sets the store `blocked`. A 429, a 5xx, a timeout or a page that is not a product list ends the run with the place kept; the store is asked once, not retried, and the next run tries again.

`npm run job:prices -- --all` keeps running until every active store has had one pass.
