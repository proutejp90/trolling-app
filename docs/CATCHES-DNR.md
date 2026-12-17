# Catches from DNR reports, the lake model and charter logs

Owner, 12 Dec 2026. Mocks: CatchesRedesign, CatchesWaterColumn and CatchesRealData on the design canvas.

The catches page has to say what's working at a port before any angler shares. Three sources need no anglers:

| Source | What it gives | Where it is |
|---|---|---|
| DNR weekly reports | Species, how far down, water depth fished, lures, colors | `report_rows`, read every week in season |
| Lake model | Surface temperature, the break, the depth at each port's near, mid and offshore points | `model_points`, `model_profiles` |
| DNR charter logs | Fish kept and released per angler hour, by port and month | `charter_months`, from the DNR's files (`docs/CHARTER-MONTHS.md`) |

Shared angler catches join once a port has 5 anglers, labelled as their own source.

## 1. Depths the model missed

The model that reads each report paragraph sometimes leaves the depths blank even when the paragraph gives them. In Grand Haven's last six reports it missed four, for example "the top 50 feet of the water column ... in 80 to 130 feet of water".

`src/server/reports/depths.ts` is a plain reader for the common phrasings:

- "35 to 90 feet down" and "down 40 to 60 feet" give how far down.
- "the top 50 feet" gives 0 to 50 down.
- "in 60 to 180 feet of water" gives the water depth; one depth goes in both ends.

It fills a depth only when all of these hold:

- the row's depth is blank (it never replaces what the model gave);
- the row is a boat row;
- the paragraph has one range of each kind (two ranges mean two spots);
- no other boat row from the same paragraph already has depths (those belong to that fish).

The report job runs it on every new paragraph. `scripts/backfill-report-depths.mts` fills the rows already stored: it lists the changes, and `--write` makes them. Rows someone reviewed are never touched.

## 2. The page

- **What's working, from the DNR:** the last 4 reports summed up (lure, how far down, water depth), then every boat report of the season as a bar of how far down over the water depth fished. Tap a bar for the DNR's own words.
- **Off-season:** the page says the reports run spring to fall, shows the lake model for today, and last fall's final reports.
- **Charter season:** from the DNR's charter logs, kept fish, 2016 to 2025 (`docs/SEASON-CARD.md`, Full season).
- **Look (Dec 2026, the owner's board "Port page · Leland catches, Waterline colours"):** each section's label sits outside its card. Out of season is a warn chip with an icon and the words; the lake model's surface, break and water are sonar, with the water column under them as warm and cold bands labelled in feet (Waterline's ZoneBar; none when the water is mixed). The depth chart has a feet scale and a headline: the tapped report's depths in words, or the newest report's. The 5-angler meter is five steps, with the count in words and the note on sonar-soft. Picked things are lume-soft with a lume edge.

Built: the API's catches answer carries `season` (each boat report with depths in the last 240 days, and the last reports inside `report_max_age_days` summed up) and `lake` (the model at the port's mid point, within two days). The page shows them above the anglers' figures when a port has fewer than 5 anglers, and under them when it has more. `src/lib/catches-dnr.ts` does the shaping, with tests.
