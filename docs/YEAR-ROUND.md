# Year-round recommendations

> The owner's spec, as pasted on 2026-11-30. Part 1 (engine, season decision, cold-water rules, screens) and part 2 (reports through the year) are built. Choices it left open are in DECISIONS.md.

Cut from the full build spec on 2026-11-29.

The app gives a setup on every day of the year. The April to October limit was never a real season: the first rules covered only the open-water Chinook months, and the app returned nothing outside them. Michigan's Great Lakes waters are open all year for trout and salmon, so the Out of season card is removed and cold-water rules fill November through March.

**What changes through the year**

| Period | Main targets | Where | Source |
| --- | --- | --- | --- |
| April to October | Chinook, as the existing rules describe | Existing location rules | Existing |
| Late October to November | Steelhead and brown trout arriving near shore, lake trout shallow | Near shore and pier heads; lines about halfway down the water column | Captain's article, MidWest Outdoors |
| December to February | Brown trout first, with steelhead and some coho | Harbors, river mouths, pier heads and warm-water discharges, when the launch is ice-free | Game & Fish; Indiana DNR |
| March to mid-April | Brown trout, coho, lake trout, steelhead | Very shallow: 6 to 25 ft of water, along sandbars and the beach | Capt. Lee Haasch; MidWest Outdoors |

The recommendation names the period's targets at the top, since the answer is no longer only about Chinook. The existing line "The rules cover Chinook on Lake Michigan only" becomes true only for April to October and is reworded by period.

**Cold-water rules**

All are the owner's to confirm. Each is tagged with the evidence it has, which is thinner than for the summer rules.

| Id | When | Recommend | Tag |
| --- | --- | --- | --- |
| C01 | November to mid-April | Fish near shore. Set the water fished to the model's near point, and say that salmon have moved deep and trout have moved shallow | Lore |
| C02 | March to mid-April | Lure depth in the top 15 ft. Water depth 6 to 25 ft | Lore |
| C03 | Late October to November | Lure depth about halfway down the water column where it is fished | Lore |
| C04 | November to mid-April | Body baits (stickbaits and crankbaits) lead, with small spoons second. No salmon plugs, including the owner's. No meat rigs. Flasher and fly only as a single line | Lore |
| C05 | November to mid-April | Long lines lead: flat lines and boards, and short lead core. Downriggers only where the water is deep enough to run them | Lore |
| C06 | November to mid-April | Seek the warmest water in reach. A degree or two warmer holds bait and fish. Point to the surface temperature layer and to discharges and river mouths | Lore |
| C07 | November to mid-April, clear water | Lighter leaders, and lures well back from the boat | Lore |
| C08 | November to mid-April | Vary speed until a fish hits, then hold that speed | Lore |
| C09 | March | Gold, green and orange finishes; blue and silver spoons for coho | Reports |

Notes for the engine:

- A stickbait or crankbait is a `plug` in the catalog with `body_style` set. Salmon plugs, the J-Plug style the owner makes, are left out of the cold-water spread by the owner's decision, so the engine tells the two apart by body style and never by lure type alone. The catalog needs body baits added for these months; the first seed has none.
- The research gives no cold-water speed in numbers. One captain says to go as fast as the fish allow, another says to vary it. Until the owner sets a cold-water band, use the existing plug and spoon ranges and show C08.
- C09 rests on a single DNR weekly report from March 2024. Treat it as a weak tie-breaker.
- The upwelling check, light rules and color-by-depth rules keep working all year. The summer presentation rules P01 to P12 apply only April to October.
- New thresholds, all the owner's estimates: `cold_season_start` (Nov 1), `cold_season_end` (Apr 15), `cold_lure_depth_max_ft` (15), `cold_water_depth_min_ft` (6), `cold_water_depth_max_ft` (25).
- The cold season is set by water temperature, by the owner's decision, not by the calendar. The cold-water rules apply when the port's surface temperature, averaged over the last cold\_season\_avg\_days (7), is below cold\_season\_max\_f (50). Both are the owner's estimates. Where the rules table says November to mid-April, read it as the cold season. Use the measured surface temperature from the nearest reporting station, then the lake model, in that order, and show which one decided. A summer upwelling can drop the surface below 50 for days, so the cold season never applies from summer\_guard\_start (June 1) to summer\_guard\_end (September 30). When no temperature is available from either source, fall back to the dates in cold\_season\_start and cold\_season\_end and say so. For a future date, use the model's forecast temperature inside the forecast horizon, and beyond it the dates. C02 and C03 keep their months inside the cold season, since they describe spring and fall.

**Reports through the year**

- The Michigan DNR weekly report does not run all year. It is suspended after early November when the creel clerks finish, resumes in winter for ice fishing at select locations, and adds locations from March.
- Ingest every report that is published, in any month. Do not assume a schedule.
- When no report newer than `report_max_age_days` exists for a port, say so plainly: "The DNR report is paused for the season. The last one was November 4." Show the last report with its date, and do not let it drive the recommendation.
- Winter reports are mostly about ice fishing and rivers. Use a report only when it names the port's lake waters, piers or harbor.
- Shared catch reports and the angler's own log carry more weight in these months, because they may be the only current information.
- The Reports tag keeps its meaning. Each use shows the report's date.

Which report lines count, by season:

- Today the app uses only report lines about Chinook or unnamed salmon. That filter now follows the period's targets.
- In the Chinook season, keep the current filter: Chinook and unnamed salmon.
- In the cold season, use lines about brown trout, steelhead, lake trout and coho, and unnamed trout or salmon.
- A line counts only when it describes fishing the lake, a pier or a harbor at that port or a neighbor. A line about a river or about ice fishing inland is skipped, as now.
- The ingest stores the species on every report row, for all trout and salmon, whatever the season. The filter is applied when a recommendation is made, so no report has to be read twice.
- Each report note on the recommendation names its species, for example "Brown trout and steelhead on spoons and body baits off the pier. Michigan DNR, March 13."
- A report line never changes which species the period targets. It can support or adjust lure type, color and depth within the period's rules.
- Tests: in the cold season a brown trout line for the port's pier shows as a report note, and a Chinook-only filter would have dropped it; in July the same line is not used; a steelhead line about the river is skipped in every season.

**Cold-water safety and rules notes**

- When the surface temperature is below 50 °F, show a standing cold-water notice on the recommendation: water this cold is dangerous within minutes, wear a life jacket, and tell someone the plan.
- The app cannot see ice at a launch or in a harbor. Say so in winter, and never describe a launch as open.
- Small-craft and gale alerts already show from the forecast. In the cold months they move to the top of the screen.
- The app does not state what may be kept. It links to the current Michigan Fishing Regulations. It notes that lake trout seasons differ by area and that some ports have special November rules, such as single-pointed hooks, and tells the angler to check.

**Tests**

- Every date of the year returns a recommendation for every seeded port. No date returns out of season.
- A January date at Grand Haven names brown trout first, leads with body baits, includes no salmon plug and no meat rig, and shows the cold-water notice.
- A March 20 date gives a lure depth no deeper than 15 ft.
- A July date is unchanged from today's result for the same inputs.
- With the last DNR report 25 days old, the report shows with its date and a paused notice, and no Reports rule fires from it.
- A port whose 7-day surface average is 48 °F in early May gets the cold-water rules, and one at 52 °F on the same date gets the Chinook rules; the screen says which applies and what temperature decided it. A July day with a 45 °F surface after an upwelling still gets the Chinook rules. With no temperature from any source, the dates decide and the screen says so. One cold day in a week that averages 53 °F does not switch the rules.

**Where this falls in the phases.** It is a change to the rules engine and goes in ahead of the remaining phases, since it removes a dead end the owner hits today.

**Open questions**

- [ ] Which months do you fish, and for what? The cold-water rules come from articles, not from your boat.
- [ ] What speed do you troll in cold water?
- [ ] Answered: no plugs in the cold-water spread. Still to confirm: does that also rule out stickbaits and crankbaits, which the sources say lead in cold water?
- [ ] Answered: by water temperature. Still to confirm: is 50 °F the right line?