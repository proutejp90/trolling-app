# Fixtures

Recorded responses from NDBC, GLOS Seagull, the National Weather Service, the Iowa Environmental Mesonet and, for the price work, tackle stores. Tests replay these and never call a live API.

| Set | Test clock | What it is |
|---|---|---|
| `november` | 2026-11-27T20:30Z | The live recording as made. Most buoys are pulled; the NWS forecast is present. |
| `autumn` | 2026-10-14T14:00Z | The same recording, cut to the 72 hours before the Muskegon buoy stopped reporting wind. |
| `winter` | 2026-04-10T14:00Z | Every buoy answers the way a pulled buoy did on 2026-11-27. |
| `ludington-july-2026.json` | 2026-07-15T16:00Z | Three days of real Ludington buoy readings from the GLOS archive, written in the shape of the `/api/v1/obs` response. The live API cannot serve July any more, so this one is assembled, not recorded. |
| `discovery` | 2026-11-28T23:13Z | Seagull's dataset, parameter and latest-readings lists as recorded, cut to Lake Michigan and to the measurements the app reads, with a few hours of history for two Muskegon stations. The summer buoys are out and another buoy is covering Muskegon. |
| `erie` | 2026-12-08T19:06Z | One Lake Erie date, recorded live with only Lake Erie on: NDBC for the eight stations near the four Michigan ports, and the National Weather Service points, grids, observations, alerts and nearshore forecast. The buoys came out in October and say nothing recent; the lights, the crib and the airports report. NDBC files are cut to their newest 800 rows and the airport observations to 120; the Seagull lists are the empty ones the older sets carry. Lake Michigan's ports have no answers in this set, so replay it with Lake Erie alone. Added 2026-12-09: the Weather Service's marine zone lists for Lake Erie and Lake Huron (`nws/zones/LE`, `LH`) and each zone's outline (`nws/zone/<id>`, thinned to every fourth point), and the alerts for `LEZ444`. |
| `radar` | 2026-12-05T22:37:49Z | The Iowa Environmental Mesonet's HRRR run file (the 20:00 UTC run), its live-radar time file (22:35 UTC), and the zoom-7 tiles the radar step samples: 24 forecast frames and the live frame, three tiles each. Linked into `autumn` as `autumn/radar` for the end-to-end run. Record again with `FIXTURES=record:radar` and the radar step alone. |
| `prices` | 2026-12-15 | What the candidate tackle stores answered to the store probe (`npm run probe:stores` with `FIXTURES=record:prices`): robots.txt, `products.json` and `meta.json` for each store with a domain, under `prices/probe/<host>/`. `scripts/trim-price-fixtures.mjs` then cuts each product list to at most seven products chosen to cover the parser's cases (several variants, one variant, a pack, a sale price, a missing SKU, something that is not trolling tackle), drops descriptions and pictures, and cuts web pages to 600 characters; robots.txt and meta.json stay whole. The same script writes `prices/sync/<domain>/` for the eight passing stores, which the price job's tests replay: `robots.json` and `products-p1.json` are the probe's recording under the job's names, and `products-p2.json` is assembled, the empty page that ends a store's list. Three stores would not connect and have no files. The two BigCommerce stores are never fetched and have none. |

`lmhofs/` and `leofs/` each hold three real nodes cut from one NOAA lake model file (Lake Michigan off Muskegon; Lake Erie off Monroe and the lake's deepest node), for the lake model job's tests.

The three older sets carry empty Seagull lists, so discovery finds nothing in them and the seeded stations are read as before.

To record again: `FIXTURES=record:live npm run job:refresh`, then `node scripts/derive-fixtures.mjs`. The live recording is large and is not committed.

The price-matching evals do not use this folder: their 100 listings are in `evals/prices/labelled.json`, recorded once with `scripts/record-price-evals.mts` (which writes its raw pages to `fixtures/prices/evals/`, not kept in the repo).
