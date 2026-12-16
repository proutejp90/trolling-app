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
- **Sources page** (`/sources`, words in `src/lib/sources.ts`), linked from the card and from every page's footer.

## The DNR's terms

As DNR-Fish-Charter asked on 16 Dec 2026:

1. Credit: "Data derived from the Michigan Department of Natural Resources." It is on the card's source line and the Sources page.
2. Their statement, word for word with Waypoint as the site operator, is on the Sources page.
3. Summaries and calculations are labelled as Waypoint's own, and users are pointed to official DNR sources. The card says "The rates are Waypoint's calculation"; the Sources page links the DNR's fishing guide and Fisheries Orders.

## Not done here

- The engine does not read the charter months. See DECISIONS, "Charter months (Dec 2026)", for how they could feed the target fish and depth later.
- The trip recap's season line (`docs/VOICE-AND-RECAP.md`) still has no figure.
- No other lake: the walleye ports have no charter months.
