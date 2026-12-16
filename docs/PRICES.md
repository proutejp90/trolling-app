# Prices

What a lure costs at the tackle shops that publish a product list, shown beside the lure. Built in three phases, one pull request each. This file says what is built; DECISIONS.md has the choices made along the way.

- **Phase A, ingest (built):** find the stores, read their lists on a schedule, keep listings and price history. Nothing is shown to an angler yet.
- **Phase B, matching (built):** tie a store's listing to a lure and colour in the catalog, with an admin review queue and a Stores screen. Nothing is shown to an angler by this phase.
- **Phase C, angler screens (built):** where to buy a lure, and what it costs, in the lure drawer and as one line under a recommended lure.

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

Admin, Stores (`src/components/admin/stores-tab.tsx`, `/api/admin/prices/stores`, words in `src/lib/price-stores.ts`). One row a store: name and domain, status in a word and a colour, last sync (marked "Late" in the danger colour past 36 hours), matched of total listings, currency, a ships-to-US switch, and Sync now, Edit, Pause or Resume. The Edit panel has name, currency, the exchange rate, ships to US and house store. Sync now runs the sync job for that store, only while it is active. Adding a store by its domain is a later phase. Shipping rates were on this screen in phase B and were taken off in phase C: the two columns stay in `price_stores`, unused.

Both screens answer only the owner: signed out is 401, another account 403, with nothing but the error in the body (`e2e/prices-admin.spec.ts`).

## C. What the angler sees

Shipping is left out (owner, 16 Dec 2026). An offer is ranked and shown by the price of the lure alone, and every panel says "Prices don't include shipping. Confirm at the store."

### C1. Offers

`src/server/prices/offers.ts`, pure. A lure is a colour and a size (`lureKey` in `src/lib/prices.ts`: "<colour id>:<size id>"). Its offers are its `confirmed` listings at `active` stores that ship to the US; a listing matched to the colour alone counts for every size of it.

- The price in US dollars is `price * fx_to_usd`; the price of one lure is that over `pack_qty`. Offers are ranked by the price of one lure, lowest first, ties to the listing read most recently.
- One row a store: its lowest in-stock listing.
- The first in-stock row is **Best**. On a house-brand lure the house store's row is pinned first as **Maker** and takes Best's place. Another row whose price is under the store's compare-at price is **Sale**, and shows what it was, struck through.
- Out-of-stock rows come last with no badge. With nothing in stock, the answer also says which listing sold out most recently and when.
- A Canadian store's price shows with `~` and "ships from Canada".

`src/server/prices/offers-data.ts` reads them: `offersFor` (up to 40 lures a request), `historyFor`, `goTarget`, `storeNames`. Routes: `GET /api/prices/offers?lures=`, `GET /api/prices/history?lure=`. Both read Postgres only and are cached for five minutes. The phone's side is `src/lib/use-offers.ts`: the whole spread is asked for once when the result is drawn.

### C2. Where to buy

`src/components/prices/where-to-buy.tsx`, styles in `src/styles/prices.css`, words in `src/lib/prices.ts`. It sits in the lure drawer (`src/components/ui/lure-zoom.tsx`), under the lure's three fact rows: the app has no lure detail screen, and the drawer is where a lure's name, picture and facts already are.

- Three offers. Each is one row of two lines on a four-column grid (badge, store, price, chevron), 64px tall, so every price ends on the same right edge. Line one: the store and the price. Line two: stock (and "ships from Canada") on the left; on the right, "2-pack · $8.75 each" for a pack, or the struck compare-at price for a sale.
- The whole row is the link. Its one accessible name carries everything: "Harbor Tackle, 7 dollars 99 cents, shipping not included, in stock, lowest price, opens store in new tab".
- Under the rows: "See all N offers" when more than three are in stock, and "Price history". Then when the prices were read ("Updated 3h ago", from the oldest row shown) and the shipping line.
- States: loading is three skeleton rows at the final height; one or two offers show with no See all; nothing in stock says "Out of stock at tracked stores" and "Last seen $8.99 at Harbor Tackle, Oct 12"; no confirmed listing draws nothing at all; past 36 hours the time is a warning chip with a clock; a failed load says "Couldn't load prices." with Retry, and the rest of the drawer is untouched.
- Weights stop at 600. Nothing in the panel is a lume button.

### C3. The outbound link

`/go/{listing id}?r={place in the list}` (`src/app/go/[id]/route.ts`). It adds a row to `price_clicks` (the listing, its place, the time; nothing about who) and answers 302 to the listing's URL, only when the listing is confirmed, its store is active, and the URL is https on the store's own domain. Anything else is a 404 and nothing is counted. Links open in a new tab with `rel="noopener sponsored"`. This route is the one place an affiliate parameter would be added; none is.

### C4. The offer chip

One line under a recommended lure's row in its panel on Home: "From $7.99 · Harbor Tackle", the lowest in-stock price of one lure. Tapping it opens the lure drawer at Where to buy, never the store. No offer in stock, or prices that failed to load: no chip and no gap.

The chip is display only. The engine and the explaining agent are given no price and no store. The agent's checks (`PRICE` and `namesStore` in `src/server/agent/checks.ts`) reject a reason that states a price, talks about buying, or names a tracked store.

### C5. All offers

A sheet over the drawer with the same rows. "In stock only" is on to start; off, the sold-out rows show dimmed and are not links. Sort: Lowest price or Recently updated. Escape closes the sheet and leaves the drawer open.

### C6. Price history

A sheet over the drawer. `dailyLows` turns the changes in `price_history` into the lowest in-stock price of one lure on each day (a price stands until its next change), and `historyView` words it: Now, 90-day low, 90-day average; one verdict ("Good price. Within 5% of the 90-day low.", "Typical price.", "Above average. It was $7.49 on Sep 10."); a line chart (`src/components/charts/line.tsx`) over 30 days, 90 days or a year, with the low and today marked. With under 7 days tracked there is no chart: "Tracking started Oct 12. History builds from here." The figures and the verdict are the chart's text alternative.

### Checked by

`tests/price-offers.test.ts` (ranking, packs, Canada, the house pin, the words), `tests/price-offers.db.test.ts` (offers, history, `/go`'s rule), `tests/agent.test.ts` (the price and store check), and `e2e/prices-buy.spec.ts` (the `prices` project: the chip, the panel's grid at 390 and 360px, every state, both sheets, `/go`, and that the phone asks no store for anything). `SHOT_DIR` saves each state in Night, Day and Red light.
