# Prices

What a lure costs at the tackle shops that publish a product list, shown beside the lure. Built in three phases, one pull request each. This file says what is built; DECISIONS.md has the choices made along the way.

- **Phase A, ingest (built):** find the stores, read their lists on a schedule, keep listings and price history. Nothing is shown to an angler yet.
- **Phase B, matching (built):** tie a store's listing to a lure and colour in the catalog, with an admin review queue and a Stores screen. Still nothing is shown to an angler.
- **Phase C, angler screens (built):** Shop this setup, a page that shows where to buy each lure in a setup and what it costs there, opened from a planned day on Home and from the end of a trip.

## Rules that hold in every phase

- A store is read by the price job and by nothing else, except that the owner's Sync now on the admin Stores screen runs that same job for one store. No page or route an angler opens calls a store; they read Postgres. `tests/prices-boundary.test.ts` walks the imports and fails if one gets there.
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

- `price_stores`: one row a store. `status` is `active`, `paused` or `blocked`; `sync_cursor` is the page the job is on and `sync_started_at` when that pass began. The exchange rate is set by the owner in the admin Stores screen; the two shipping columns are unused (phase C).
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

7. Once the pass is over, the store's listings that matching has not looked at go through the exact rule (B2). No model is called here.

## B1. The normalizer

`src/server/prices/normalize.ts`, pure, tests in `tests/price-normalize.test.ts`.

- **Brand.** The vendor, by the maker's name without its trimmings ("Moonshine Lure Co." and "Moonshine Lures" are both Moonshine) or by a `brand_aliases` entry. When the vendor is the store itself or empty, the maker is read from the product title, as whole words or at its start ("Pro Troll 11 inch", "A-Tom-Mik"). `seed/brand-aliases.ts` holds the wordings seen so far.
- **Size.** `3-3/4"`, `3.75in`, `3 3/4"`, `8 inch` become inches. Magnum, Standard, Mini and Jr are kept as size words. A weight, a pack count, a hook size or a bare number is never a size.
- **Finish.** The variant title without its size parts; when the variant is only a size, "Default Title" or missing, the product title without the maker, the model and the kind of lure. Lowercase, no punctuation, single spaces, "w/" as "with" and "&" as "and".

## B2. The matcher

`src/server/prices/match.ts` is pure; `src/server/prices/match-run.ts` is the database side. A match is a colour and a size: `price_listings.colorway_id` and `model_size_id`. A lure the catalog gives no size row (a fly, a meat rig) is matched to its colour alone.

1. **Candidates.** The catalog's colours from the same maker whose model is named in the listing or whose size agrees, and that share a colour word. Best first, 20 at most. A candidate the owner rejected for this listing (`rejected_pairs`) is left out.
2. **Exact.** The listing's finish equals one candidate's name or one of its `store_aliases`, the model is named (when the model has a name of its own), the size is shown to agree, and the product title holds nothing but maker, model, size and kind words. That is `confirmed`, confidence 1.00, `matched_by = 'exact'`. Two candidates that both qualify is no answer. The rule is strict on purpose: the same makers sell other lines in the same sizes and colours ("Moonchip", "Half Moon", "Walleye Copper Spoon").
3. **Model.** Everything else with candidates goes to the model as a classification with a closed set of answers: the listing in a `<listing>` block marked as data, the candidates as `{id, brand, lure, size, length_in, finish}` with the ids `c1` to `c20`, and an answer of `{candidate, confidence}`. The server reads the answer: an id that is not on the list, a wrong shape or a confidence outside 0 to 1 is a rejected answer and the listing stays unmatched. 0.90 and up is `confirmed` with `matched_by = 'model'`; 0.60 to 0.89 is `proposed` for the owner; lower stays `unmatched`. The model is never shown a price and writes no catalog row. The prompt is versioned (`PRICE_MATCH_PROMPT_VERSION`): bump it on any change and rerun `npm run evals:prices`; listings answered under an older version are asked again.

`price_listings.match_tried_version` says where a listing is: null, not looked at; `none`, the catalog has nothing like it; `exact`, waiting for the model; otherwise the prompt version that answered. Matching only ever writes a listing that is still `unmatched`.

**When it runs.** The exact rule runs in the sync job when a store's pass finishes. The model runs in its own job, `POST /api/jobs/prices/match` (`netlify/functions/match-prices.mts`, every 10 minutes, five minutes after each sync): the exact rule over anything not yet looked at, then up to 18 seconds of model requests, four at a time. The model part is off until the server has `PRICE_MATCH_MODEL=on` (and an `ANTHROPIC_API_KEY`): it spends money with nobody asking, so it is turned on by the owner once the evals have been run. `npm run job:match` runs one pass by hand (`-- --exact` leaves the model out). The model is `ANTHROPIC_MATCH_MODEL`, Opus 5.5 by default.

**Learning.** When the owner confirms a match or picks a lure, the listing's finish as the store worded it is added to that colour's `store_aliases`, so the next listing with that wording is an exact match.

**Evals.** `evals/prices/labelled.json` is 100 real listings recorded from six stores on 15 Dec 2026, each labelled by hand with the catalog entry it is, or none. `npm run evals:prices` runs them through the matcher with the real model and reports precision and recall of confirmed matches separately; under 95% precision it fails. `-- --exact` runs the exact rule alone with no key. The Price evals workflow on GitHub (started by hand) runs it where the key is. `tests/price-evals.test.ts` checks the exact rule on the set in every test run. `scripts/record-price-evals.mts` is how the listings were recorded.

## B3. The review queue

Admin, Price matches (`src/components/admin/prices-tab.tsx`, `src/server/prices/admin.ts`, `/api/admin/prices`). Meridian, unchanged: 36px rows, 28px controls, 13/20 text.

- **Proposed.** One listing at a time, highest confidence first. Two panes on a 12-column grid: the listing in columns 1 to 6, the proposed lure in 7 to 12, with brand, lure, size and finish on the same four lines. A field that differs or that the listing does not state is marked on both sides in a status colour and in words ("Differs", "Not stated"). The next listing shows at once; saves go to the server in order behind it.
- **Keys.** Enter Confirm, P Pick other (catalog search starting from the listing's brand), R Reject (back to the unmatched pool, and this lure is never offered for it again), N Not in catalog, I Ignore, J and K next and previous, Z Undo. Every one is also in the command menu. Confirm is the one filled button.
- **Undo** takes back the owner's last action, a bulk Ignore included: the listing as it was, and the wording the action taught the colour. Each action is a row in `price_match_log` with the listing's match columns before it.
- **Unmatched** is a table with select-all and one Ignore for everything selected. **Catalog gaps** lists what was marked Not in catalog, by brand. **Confirmed** and **Ignored** list the rest.
- **States.** An empty queue says "Queue clear" and how many were confirmed today. A proposal whose lure was deleted since says so in the right pane, and Confirm is off.

## B4. Stores

Shipping was taken off this screen in phase C (16 Dec 2026): no shipping column, filter or fields. The rest stands.

Admin, Stores (`src/components/admin/stores-tab.tsx`, `/api/admin/prices/stores`, words in `src/lib/price-stores.ts`). One row a store: name and domain, status in a word and a colour, last sync (marked "Late" in the danger colour past 36 hours), matched of total listings, currency, shipping ("$5.95 flat", "Free over $75", or "Shipping not set" as a warning), a ships-to-US switch, and Sync now, Edit, Pause or Resume. The Edit panel has name, flat shipping, the free-shipping minimum, currency, the exchange rate, ships to US and house store. "Shipping not set" filters the list. Sync now runs the sync job for that store, only while it is active. Adding a store by its domain is a later phase.

Both screens answer only the owner: signed out is 401, another account 403, with nothing but the error in the body (`e2e/prices-admin.spec.ts`).

## C1. Offer ranking

`src/server/prices/offers.ts`, pure, tests in `tests/price-offers.test.ts`. For one lure (a colour in a size, or the colour alone when the catalog keeps no size), the `confirmed` listings from `active` stores that ship to the US.

- **No shipping.** The owner removed shipping on 16 Dec 2026. A price never includes it, and the page says so. `price_stores.flat_shipping_usd` and `free_shipping_min_usd` stay in the table, unused, and the Stores screen no longer shows or asks for them.
- **A row is one store's price for the lures needed.** The angler needs a number of each lure (the lines that run it). A row's price is that many lures in whole packs: 2 from a 3-pack is one pack, and 3 from 2-packs is two. Nothing is added across lures or stores: there is no cart.
- **Dollars.** Price times the store's `fx_to_usd` (1 for a US store). A Canadian store's figures carry `~` and "ships from Canada".
- **Order.** Cheapest first; ties go to the newest sighting. Out-of-stock listings are kept apart for the last-seen line.
- **The label.** The first row is "Lowest price". On a house-brand lure, the house store's row is pinned first as "From the maker" and no row is labelled lowest.
- **History.** `dailyLows` is the lowest in-stock price for one lure per day across the stores, each listing's price carried forward from its last change. `verdict` compares today with the last 90 days: "Good price" within 5% of the low, "Above average" more than 5% over the average (with the low and its day), "Typical" otherwise. Under 7 days of data there is no verdict.

## C2. Shop this setup

`/shop?i=<size>.<colour>.<count>,...&d=<day>` (`src/app/shop/page.tsx`, `src/components/shop/shop-view.tsx`, styles in `src/styles/shop.css`, words in `src/lib/shop.ts`). The page reads `/api/prices/shop` (`src/server/prices/shop.ts`), which reads Postgres only. Up to 8 lures, up to 12 of each; anything malformed in the address is dropped.

- **Ways in.** On Home, a planned day's answer card ends with a Shop this setup row: each kind of lure's top colour, in the number of lines the spread runs it on ("Plug and meat rig · 2 of each"; no price on the row). It is not on today's card and not on a past day's. At the end of a trip, under the recap, a Shop this setup row has the lures that were on the lines, one per line; a lure typed in by hand has no catalog entry and is left out.
- **The page.** "Shop this setup", the day and the count, then one card a lure: picture, name ("Plug, Glow Ladderback": the kind and the colour as the maker prints it), the lure and "need 2". Then the lead offer as one tappable row on a tinted ground: "Lowest price", the store, the price each ("$8.99 each", or the pack and each), and the price for the lures needed, the strongest thing in the card, with "for 2" under it. Then "N more stores", which opens the others in place, and beside it the verdict tag, which opens the price history. Then "Updated 3h ago", in the warning colour with "may have changed" past 36 hours. The fine print under the cards says each lure is bought at its own store and that prices don't include shipping.
- **Rows.** The whole row is the link: no buttons in it. Words, price and arrow sit in three columns, so every price in a card has one right edge, in tabular figures. The row's accessible name carries the whole meaning ("Inland Test Supply, 13 dollars 98 cents for 2 before shipping, in stock, lowest price, opens store in new tab."). A sale shows the old price struck through and says "was ..., now ..." to a screen reader.
- **States.** Loading: a skeleton card per lure at the loaded card's height. A lure out of stock everywhere: "Out of stock at tracked stores" and where it was last seen, with its price and day. A lure no store carries: "No stores tracked for this lure yet." An error: "Couldn't load prices." with Retry.

## C3. The outbound link

`/go/{listing id}?r=<rank>` (`src/app/go/[id]/route.ts`): counts the click in `price_clicks` with its place on the page and sends the angler on with a 302. It goes only to the URL stored on a `confirmed` listing of an `active` store, and only when that URL is https on the store's own domain or its `www` name (`safeStoreUrl`). Anything else is a 404. Rows open it in a new tab with `rel="noopener sponsored"`. This is the one place affiliate parameters would be added (Part 6 of the spec, not built).

## C5 and C6. More stores and the price history

- **More stores** open in place under the lead offer, as rows of the same kind, rather than in a sheet. There is no sort control and no "In stock only" switch: rows are in ranking order and out-of-stock rows are left out (DECISIONS, Prices C).
- **Price history** is a sheet from the verdict tag ("History" when there is no verdict yet): Now, 90-day low and 90-day average as three cells, the verdict line, 30 days / 90 days / 1 year, and a line chart (`src/components/charts/line.tsx`, the low marked) with its table behind "Show as a table". Under 7 days: "Tracking started Oct 2. History builds from here."

## C4. The explaining agent

No price, store or offer is given to the engine or the explaining agent. The agent's checks (`src/server/agent/checks.ts`) reject a reason that states a price, uses buying words, or names any tracked store; the names are read from `price_stores` for the check alone (`storeNames`). The prompt is unchanged.

## Not built from the spec

- **The offer chip on recommendation cards (C4).** Prices stay off Run this today (the owner's choice, 16 Dec 2026). #235 built one with a Where to buy panel in the lure drawer; both were removed for this page.
- **A Where to buy panel in the lure drawer.** The owner chose the Shop this setup page instead.
