# Usually, by month: the DNR's charter logs

Owner, 16 Dec 2026. The Michigan DNR's charter program (DNR-Fish-Charter, Charlevoix Fisheries Research Station) sent Lake Michigan charter catch and effort for 2000 to 2025, a site list that ties grids to ports, and its terms for showing the figures.

## The data

- **`ch_2000_2025.csv`:** one row per month per 10-minute grid: angler hours, then kept and released counts for 11 species codes (CHS Chinook, COS coho, RBT steelhead, LAT lake trout, BNT brown trout, and walleye, perch, bass, pike, muskie and other).
- **`Creel_Site_Info_MI.csv`:** each Lake Michigan grid (`lm_…`) and the creel site and port it belongs to. Charter boats report by grid, not by port, so this list is how a row gets a port.
- The DNR's files are not kept in the repo. `scripts/charter-import.mts <charter.csv> <sites.csv>` sums them by port, year and month into `seed/charter/charter-months.json`, which `npm run db:seed` (and `db:seed:sql`) loads into `charter_months`, replacing every row. On production, the Seed charter workflow (`.github/workflows/seed-charter.yml`, run by hand) runs `npm run db:seed:charter`, which loads only these rows and the three charter thresholds.
- The ten app ports are all on the site list ("Frankfort-Elberta" is Frankfort, "Holland State Park" is Holland). 78% of Lake Michigan charter hours fall in their grids; the rest are other ports and are left out.

## The figures

`src/lib/charter.ts`, with tests in `tests/charter.test.ts`:

- **Window:** the newest `charter_years` (10) years of the logs, so 2016 to 2025 today. Older years are kept in the table but not summed, since the lake has changed.
- **Rate:** a month's fish of each kind, kept and released together, over its angler hours across the window, per 100 angler hours. An angler hour is one person fishing for one hour.
- **Floors:** a month shows a rate only with at least `charter_min_hours` (500) hours and hours in at least `charter_min_years` (3) of the years. Others are named as having too few hours. All three are thresholds the owner can change in admin.
- **Fish shown:** Chinook, coho, steelhead, lake trout and brown trout. Some fish under 0.1 per 100 hours reads "<0.1", never 0.
- **Colour:** `rateStep` puts each rate on the viz ramp at fixed breaks (2, 5, 10, 20), so ports read the same. The number is always printed in the cell.

## Where it shows

- **Catches page, Usually, by month** (`src/components/catches/charter-usual.tsx`), with or without anglers: a line for this month, a fish-by-month grid (tap a number for its fish and hours), the same numbers as a table, and the source line.
- **Ask Waypoint's `get_season`** answers from it: the months asked, the fish asked (salmon is Chinook and coho; trout is steelhead, lake trout and brown trout), each with its hours and years. A month under the floors gets "Too few charter hours" and no rate.
- **Home's fish picker** (`TargetNote` in `src/components/quiz/target-picker.tsx`): one line under Chinook, Lake trout, Brown trout, from `target_line` on the recommendation. See Pre-picking the fish.
- **Sources page** (`/sources`, words in `src/lib/sources.ts`), linked from the card and from every page's footer.

## Pre-picking the fish

The fish picker is pre-picked by month (`defaultTarget` in `src/lib/target.ts`). In March, April, May and October (`CHARTER_PICK_MONTHS`) the logs choose instead, where the port's month has a rate: the target fish (Chinook, lake trout or brown trout) caught most per 100 angler hours (`charterTarget` in `src/lib/charter.ts`). Coho and steelhead are counted but are not targets, so they never win. A tie keeps the month's fish. June to September keep Chinook everywhere, because the logs count fish, not what the boats were after: lake trout outnumber Chinook at Holland, South Haven, St. Joseph and Leland all summer.

The screens send `target: "auto"` and the server picks (`src/server/recommend.ts`): the angler's preferred targets, then the logs, then the month. A request that names no target (the lake map's) still runs Chinook and doesn't read the logs.

The line under the picker (`targetLine`) says why: "In April, charter boats here caught more lake trout than Chinook: about 9.6 vs 2.1 per 100 angler hours." In summer, when another target fish leads, it names it without switching. It shows for a fish the angler picked too. Nothing shows with no rate, or when the fish shown leads outside the shoulder months.

What it picks in the shoulder months, from the seeded logs (the rest keep the month's fish):

| Port | March | April | May | October |
| --- | --- | --- | --- | --- |
| Grand Haven | | Chinook | Chinook | Lake trout |
| Holland | | Lake trout | Chinook | Lake trout |
| Ludington | | Lake trout | | |
| Manistee | | Lake trout | Chinook | |
| Muskegon | | Chinook | Chinook | |
| Pentwater | | | Chinook | |
| South Haven | | Lake trout | | Lake trout |
| St. Joseph | Chinook | Lake trout | | Lake trout |

Frankfort and Leland keep the month's fish in all four.

## The DNR's terms

As DNR-Fish-Charter asked on 16 Dec 2026:

1. Credit: "Data derived from the Michigan Department of Natural Resources." It is on the card's source line, under the picker's line and on the Sources page.
2. Their statement, word for word with Waypoint as the site operator, is on the Sources page.
3. Summaries and calculations are labelled as Waypoint's own, and users are pointed to official DNR sources. The card says "The rates are Waypoint's calculation"; the Sources page links the DNR's fishing guide and Fisheries Orders.

## Not done here

- The engine's rules do not read the charter months; only the pre-picked fish does. They hold no depth or lure.
- The trip recap's season line (`docs/VOICE-AND-RECAP.md`) still has no figure.
- No other lake: the walleye ports have no charter months.
