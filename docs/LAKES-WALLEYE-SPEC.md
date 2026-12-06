# Tern: Lake Huron, Lake St. Clair and Lake Erie

For Claude Code. Written 2026-12-06. This one file replaces `WALLEYE-EXPANSION-SPEC.md`, `WALLEYE-GAPS-SPEC.md` and `LAKE-SWITCHER-SPEC.md`. If any of those disagree with this file, this file wins. Nothing here changes Lake Michigan salmon or trout behavior.

(The app is Waypoint; "Tern" here is the same app. See DECISIONS.md, "More than one lake: the data model".)

## Goal

A walleye troller picks a port on Lake Erie, Lake St. Clair or Lake Huron and gets what a Lake Michigan salmon troller gets: what to run, how deep, how fast and why, plus the conditions brief, season calendar, log, voice logging and recap. Moving between lakes takes one choice.

## Decisions already made (Evan)

1. Rollout order as in section 1.
2. One Lake Erie captain and one Saginaw Bay captain review the walleye rules before launch. Everything marked "starting value" stays behind a per-port flag until then.
3. Trolling only. No jigging or casting.
4. The candidate port list in section 3 stands; coordinates still need confirming.
5. Lake Huron salmon and trout come later, after walleye ships.
6. Chat builds the seed files in `_from-chat/seed-catalog/`.

## What already supports this

- `ports.lake`, `stations.lake`, `rules.lakes`, `rules.species` and `report_rows.species` exist.
- Station discovery works by latitude and longitude.
- The Michigan DNR weekly report, already ingested, covers Saginaw Bay and Michigan's Lake Erie waters.
- The lake model job already reads NOAA's Lake Michigan and Huron model (LMHOFS).
- Seed files exist for walleye lures, colorways and stations (section 13).

## What is different about walleye

| Topic | Lake Michigan salmon | Walleye lakes |
|---|---|---|
| Lures | Spoons, flasher and fly, meat rigs, plugs | Crankbaits, crawler harnesses, small spoons |
| Getting to depth | Downriggers, divers, copper, lead core | Line let out behind planer boards, snap weights, in-line weights, bottom bouncers, lead core, small divers |
| Speed | 1.8 to 3.0 mph | About 1.0 to 3.0 mph, tied to water temperature |
| Where fish sit | On a temperature break, often deep | Often suspended and spread out; shallow in spring and fall |
| Key conditions | Temperature break depth, upwelling | Water temperature, water clarity, wave steepness on shallow water |
| Jurisdictions | Michigan first | Michigan, Ohio, Pennsylvania, New York and Ontario |

---

## 1. Rollout order

| Phase | Waters | Why |
|---|---|---|
| W1 | Saginaw Bay (Lake Huron) and Michigan's Lake Erie waters | Michigan DNR reports already cover them. One state's rules. |
| W1b | Lake St. Clair, Michigan side | Small, close to W1, same state. |
| W2 | Ohio's Western Basin: Toledo to Sandusky | The largest walleye fleet. Needs the Ohio report source. |
| W3 | Ohio's Central Basin: Lorain to Conneaut | Deeper summer fishery, different depth rules. |
| W4 | Pennsylvania and New York (Eastern Basin) | Two more report sources and closed spring seasons. |
| Later | Ontario ports; Lake Huron outside Saginaw Bay; muskie on Lake St. Clair | |

Each phase ships only when its ports have a working report source and reviewed rules. Each lake turns on with its own flag in admin; a lake in testing shows to admin accounts only.

## 2. Switching lakes

**The port decides the lake.** There is no separate lake mode. Picking a port sets the lake, target species, rules and lure catalog together.

### Port picker

- A row of lake tabs across the top: Michigan, Huron, St. Clair, Erie. Existing chip component, 48px high, scrolls sideways if needed.
- A tab appears only when that lake has an active port. With only Lake Michigan active there is no tab row and the picker behaves as it does today.
- Opens on the current port's lake. Ports are listed north to south, with basin headings where a lake has basins.
- Each port row shows the port name and its target species in one quiet line.
- Tapping a tab swaps the list only. Tapping a port closes the picker and loads it.
- "Near me" row above the tabs when location is allowed: the three closest ports across all lakes, each with its lake name.
- Search covers every lake and labels each result with its lake.
- Setup step 1 uses this same picker.

### Where the current lake shows

- **Top bar:** port name with the lake under it in the secondary text style. Tapping opens the picker.
- **Reports, catches, summaries, season:** follow the current port's lake; each heading names the lake.

### What a switch changes

- Target species, rules, thresholds and catalog follow the new port's `target_species` and `jurisdiction`.
- Conditions, lake model data, buoys, cameras, radar and regulation links load for the new port.
- First cross-lake switch of a session shows a toast for 4 seconds: "Now showing Lake Erie, walleye."
- The boat setup is never edited by a switch. If the angler has a setup saved for the new port's target (section 6), it is used; otherwise the app asks once.
- Log, history and recap keep every trip from every lake. History gains a lake filter using the same tabs.

### What is remembered

- `home_port_id`: one home port. The app opens on it. "Set as home port" in the picker's port row menu.
- `last_port_by_lake`: the port last used on each lake, highlighted when its tab is tapped.
- Signed out, both are kept on the device.

### Lake map

One lake at a time. Never all lakes at once.

- Opens on the current port's lake, framed to its bounds. Panning stops at the bounds with a small margin.
- A lake chip in the map's top bar opens a menu of active lakes and reframes the map. The current port does not change. The chip is hidden when only one lake is active.
- While viewing another lake, a bottom bar reads "Viewing Lake Erie. Tap a port to switch." Tapping a port pin switches to it.
- Pins: ports and stations for the viewed lake only. A buoy pulled for winter is a hollow pin with "Out for the season". No camera pins.
- The international boundary is drawn as a thin dashed line labeled "Ontario" (section 9).
- The layer control lists only layers that have data for the viewed lake. A missing layer falls back to surface temperature, or to none.
- Each layer's legend shows that lake's model run time.

Starting bounds, stored in `lakes` and shared by the map and the lake model job:

| Lake | Latitude | Longitude | Model source |
|---|---|---|---|
| Michigan | 41.5 to 46.2 | -88.2 to -84.75 | lmhofs |
| Huron | 43.0 to 46.4 | -84.75 to -79.6 | lmhofs |
| St. Clair | 42.25 to 42.75 | -83.0 to -82.35 | hecwfs if available, else none |
| Erie | 41.3 to 43.0 | -83.6 to -78.8 | leofs |

## 3. Ports

Fields on `ports`:

- `lake`: michigan, huron, st_clair, erie.
- `basin`: saginaw_inner, saginaw_outer, huron_main, erie_west, erie_central, erie_east. Null for Lake Michigan and Lake St. Clair.
- `jurisdiction`: MI, OH, PA, NY, ON.
- `target_species` (text[]). New ports start with walleye.
- `sort_north_south`.
- `shore` becomes nullable. `home_river` stays optional. Store each port's `marine_zone`.

Candidate ports. Take coordinates from NOAA chart data or the state's boat launch listings, never from memory, and mark each row unconfirmed until Evan checks it.

- Saginaw Bay: Linwood, Bay City (Saginaw River mouth), Quanicassee, Sebewaing, Caseville, Au Gres, Standish, Tawas, Port Austin.
- Michigan Lake Erie: Sterling State Park (Monroe), Bolles Harbor, Luna Pier, Lake Erie Metropark.
- Lake St. Clair: Michigan side only; take the list from the St. Clair rows of `walleye_stations.csv` (`serves_ports`).
- Ohio Western Basin: Toledo (Maumee Bay), Magee Marsh area launches, Port Clinton, Catawba, Marblehead, Sandusky, Huron, Vermilion.

## 4. Data sources

| Need | Source | Status |
|---|---|---|
| Buoys and shore stations | NDBC and GLOS Seagull through station discovery; `walleye_stations.csv` | 68 stations seeded. Most buoys are pulled late September to November. |
| Lake model, Erie | NOAA LEOFS, NetCDF on NOAA's open data bucket under `leofs` | New source for the job. |
| Lake model, Huron | NOAA LMHOFS, the grid already read | Widen the job's box. |
| Lake model, St. Clair | NOAA's Huron to Erie connecting waterways model (HECWFS) | Check the bucket for it. If absent, the lake ships with ports, stations and weather only. |
| Weather, waves, radar | NWS forecast and marine zones; radar as in `RADAR-SPEC.md` | Same code. |
| Reports, Michigan waters | Michigan DNR weekly report | Add the new ports to port-splitting; extract walleye rows. |
| Reports, Ohio | Ohio DNR Lake Erie fishing report | New source. Confirm it is public and how often it updates. |
| Reports, PA and NY | Pennsylvania Fish and Boat Commission, New York DEC | W4. |
| Season calendar | Ohio's annual Lake Erie Fisheries reports; Michigan DNR creel and charter data | Extract once a year into `calendar_raw`. |
| Water clarity | Angler entry first; NOAA CoastWatch clarity index second | Section 8. |
| Algae and low oxygen | NOAA forecasts, in season | Section 8. |

The lake model job runs once per active lake, reads bounds and `model_source` from `lakes`, and tags output with `lake_id`. Lake Michigan output must be unchanged.

Walleye report rows gain `presentation` (crankbait, harness, spoon), `lead_ft` and `weight` (text). All optional.

## 5. Lure catalog

| Type | Extra fields |
|---|---|
| `crankbait` | `body_style`: stickbait, shad, deep_diver, banana. `lip`: shallow, deep. `max_dive_ft` |
| `crawler_harness` | `blade_style`: colorado, indiana, willow, smile. `blade_size`. Blade color plus bead color. `hooks` (2 or 3). `bait`: crawler, artificial |
| `spoon` (existing) | Add a `walleye` size tier |

Seeded so far: see section 13. Harnesses are seeded as generic blade and bead combinations plus any maker Evan names. Base colors follow the trout catalog method.

## 6. Boat setup for walleye

Additions to the "My rods" list in `SETUP-FLOW-SPEC.md`. They appear when the setup's target is walleye; salmon setups keep the current list.

Shown first:
- **Inline board rod.** What is behind the board (flat line, snap weight, diving weight, Jet Diver, lead core segment), its size, side.
- **Diver rod.** Existing type.
- **Downrigger.** Existing type.

Under More:
- **Mast or big board line.** Same fields.
- **Bottom bouncer rod.** Weight in oz.
- **Flat line.** Existing type.

Data:
- `boat_setups.target` (salmon_trout, walleye). A person can save one of each.
- `boat_rods` gains `behind_board` (flat, snap_weight, diving_weight, jet_diver, leadcore_segment) and `side` (port, starboard, either); reuses `weight_oz`, `diver_size`, `leadcore_colors`.
- "Use a typical walleye boat" fills four inline board rods (two snap weight, two flat) and two diver rods. Starting value.

## 7. Getting to depth

`passes` and recommendations carry a delivery record: `delivery_method` (flat_line, snap_weight, inline_weight, bottom_bouncer, lead_core, mini_diver, downrigger), `lead_ft`, `weight_oz`, `leadcore_colors`, `diver_model`, `diver_setting`, `board` (none, inline, mast), `board_position` (outside, middle, inside).

`delivery_method` values must match the rod types in section 6 one to one. Add a test that fails if a rule names a delivery method no rod type can supply.

### Where depth figures come from

Precision Trolling data is off limits: never copy its numbers, import from its app, or accept a paste of its tables. Depth comes from these, in this order:

1. **My depths.** A list in My boat. Each row: lure or device, line type and test, feet out, speed, depth. Added by hand or from the log. Labeled "from your depths".
2. **Ticked bottom.** A switch in the catch and pass log. When on, the app saves the water depth at that moment with the lure, line and feet out. That is a measured dive depth. It goes into My depths and, under the existing shared-data consent, into the shared pool.
3. **Shared.** The median of ticked-bottom entries for the same lure, line class and feet out, shown at five or more anglers (`min_anglers_stat`). Labeled "from N Tern anglers".
4. **Published.** Figures a maker prints on its own packaging or site, stored with `source_url` and `source_note`. Labeled "maker's figure".
5. **Nothing known.** "Start 60 to 80 ft back. Depth unknown; tick bottom once and Tern will remember it."

Table `dive_observations`: `user_id`, `lure_model_id` or `device_id`, `line_type`, `line_test_lb`, `feet_out`, `speed_mph`, `depth_ft`, `method` (ticked_bottom, typed, maker), `source_url`, `created_at`. `dive_tables.csv` stays for divers, lead core, snap weights and in-line weights, and gains `method` and `source_url`. Every row keeps `confidence`.

## 8. Conditions that matter here

### Fishable cutoffs per lake

(Owner's decision, 2026-12-06: describe, don't judge. The caution and not-fishable labels below are not built; the app names a steep wave and rates nothing. See DECISIONS.md, "Steep waves are described, not rated".)

- Thresholds gain optional `lake` and `basin` scope, alongside `species`. Lookup order: basin, lake, default (today's Lake Michigan values).
- Add wave period to the fishable check everywhere. A wave is "steep" when height in feet is more than half the period in seconds.
- Starting values:

| Scope | Caution at | Not fishable at |
|---|---|---|
| Default (Michigan, Huron main lake) | existing | existing |
| Erie Western Basin, St. Clair, Saginaw Bay | 2 ft, or any steep wave over 1.5 ft | 3 ft |
| Erie Central and Eastern Basin | 2.5 ft, or any steep wave over 2 ft | 4 ft |

- The explanation names the reason: "2 ft at 3 seconds: short, steep chop."

### Water clarity

- **Angler entry first.** One tap at trip start and in the log: Clear, Stained, Muddy.
- **Satellite second.** NOAA CoastWatch's Great Lakes clarity and turbidity index (dataset ids beginning `GL_Water_CTI` on https://apps.glerl.noaa.gov/erddap/). The lake model job samples within 5 miles of each port, takes the newest cloud-free day and stores a class. Show its age; hide after 5 days. Confirm which dataset id is maintained before building.
- With no clarity value, color rules use their all-conditions pick and say "clarity unknown".
- Thresholds: `clarity_port_miles` (5), `clarity_max_age_days` (5), plus class cutoffs set after looking at a season of values.

### Lake Erie algae and low oxygen

Status line and link only, until the captains say how they use them.

- **Algae, Western Basin ports, July to October:** "Algae bloom forecast active", linking to https://coastalscience.noaa.gov/science-areas/habs/hab-forecasts/lake-erie/
- **Low oxygen, Central Basin ports, June to October:** "Low oxygen forecast near the bottom", linking to https://coastalscience.noaa.gov/forecasting-and-modeling/lake-erie-hypoxia-forecast
- Table `lake_notices`: `lake`, `basin`, `kind`, `season_start`, `season_end`, `url`, `active`.

## 9. Regulations and Canadian water

- Never hard-code limits, seasons, licence rules or border reporting rules in rules or copy. Link to the agency.
- `regulation_links`: jurisdiction, lake, species, url, notes, checked_at. Show the port's link on the recommendation screen as "Check current limits".
- Rod limits per angler differ by state. Keep them in notes; do not cap the spread builder by them until Evan confirms each number.
- **Ontario.** Add `ON`. No Ontario ports at launch.
  - Boundary drawn on the lake map.
  - With location on and the boat within 2 miles of the line (`border_notice_miles`), one notice per trip: "Near the Ontario line. Ontario licence and limits apply across it."
  - Links: Ontario Fishing Regulations Summary https://www.ontario.ca/document/ontario-fishing-regulations-summary ; Zone 19 (Lake Erie, Lake St. Clair and the connecting rivers) https://www.ontario.ca/document/ontario-fishing-regulations-summary/fisheries-management-zone-19 ; licence for non-residents of Canada https://ontario.ca/page/fishing-licence-non-residents-canada . Find and confirm Lake Huron's Ontario zone pages before seeding.
  - A catch logged across the line is tagged `jurisdiction = ON` from its position.
- The same one-line reminder applies near a state line.

## 10. Rules

Walleye rules carry `species = walleye` and the lakes they apply to. Lake Michigan rules that depend on east-shore upwelling keep `lakes = ['michigan']`. All starting values.

| Area | Starting rule |
|---|---|
| Presentation by temperature | Below about 48°F: stickbait crankbaits, slow. Spring after the spawn: crankbaits lead. Warm summer water: harnesses, spoons and high-action crankbaits. Fall: crankbaits lead again. |
| Speed | Below about 48°F: 1.0 to 1.5 mph. Harnesses: 1.0 to 1.8 mph. Spoons and crankbaits in warm water: 2.0 to 3.0 mph. |
| Depth | From reports and the angler's sonar marks first, then the season calendar. Recommend lures at and just above the marks, never below. |
| Spread | Stagger depth across board lines: shallowest outside, deepest inside. |
| Water clarity | Stained or muddy: crankbaits and brighter or darker contrast colors. Clear: natural colors and longer leads. |
| Low light | Late fall night fishing near shore on Erie, offered only when the angler picks a night trip. |
| Central Basin summer | Placeholder, disabled, until a captain confirms how depth should be capped. |
| Lake St. Clair | Too shallow for depth-band rules. Use weed edges, the shipping channel and speed. Stays disabled unless a captain who fishes it reviews it. |

## 11. New ports with no shared data

Show the first that exists:

1. The port's own shared figures (five or more anglers).
2. The basin's shared figures, labeled "Across the Western Basin".
3. The latest state agency report summary, labeled with agency and date.
4. The rule-based starting pattern, labeled "Starting pattern. No catches logged here yet."

Under 2 to 4: "Log a trip to start this port's numbers." Never mix levels in one figure.

## 12. Screens and AI

- **Home:** the brief names the lake and basin and uses clarity and wave wording for walleye ports.
- **Quiz:** water color and "depth of marks on sonar".
- **Recommendation:** presentation, lure and color, delivery method with lead and weight, target depth with its source label, speed.
- **Spread builder:** a board layout view (outside, middle, inside per side) next to the rod view.
- **Log and voice:** delivery fields and "Ticked bottom". Voice parser learns "40 back", "two ounce snap weight", "three colors", "harness" and the new maker names.
- **Season calendar:** per port once `calendar_raw` has rows.
- **Report extraction:** walleye fields and examples from Michigan and Ohio reports.
- **Conditions brief:** a walleye variant of `brief_facts`.
- **Ask Tern:**
  - `resolve_place_time` understands lake and basin names. A question about another lake answers for that lake's last-used port, or its busiest, names the port in the source line, and does not switch the current port.
  - Lookups take `target_species` from the resolved port.
  - A depth may appear in an answer only if it came from a lookup, with its label.
  - 20 walleye eval questions: line out for a named crankbait, harness versus crankbait by temperature, clarity and color, board versus diver, a basin-level "what's working" with no port data, an Ontario limits question (link only), an algae question in and out of season, a salmon question asked on an Erie port.
- **Evals for rules:** at least 20 walleye cases across Saginaw Bay spring, Western Basin spring, summer and fall, plus a replay fixture for one Erie date.
- **Motion:** existing tokens and patterns only.

## 13. Seed files

In `_from-chat/seed-catalog/` (in this repo: `seed/walleye/`):

- `walleye_models_sizes.csv` (20), `walleye_colorways.csv` (395), `walleye_colorways_excluded.csv` (40), `walleye_lures.csv` (19), `walleye_stations.csv` (68), `README-WALLEYE-SEED.md`.

Still to do, by chat:
- Coordinates for the 19 stations that lack them.
- Photos and base colors for the walleye colorways.
- Missing walleye models listed in the README.
- Ontario zone links for Lake Huron.

## 14. Data model summary

- `lakes`: `id`, `name`, `active`, `admin_only`, `sort`, `lat_min`, `lat_max`, `lon_min`, `lon_max`, `model_source`.
- `ports`: `lake`, `basin`, `jurisdiction`, `target_species`, `sort_north_south`, `marine_zone`; `shore` nullable.
- `profiles`: `home_port_id`, `last_port_by_lake`.
- `boat_setups.target`; `boat_rods.behind_board`, `boat_rods.side`.
- Delivery fields on `passes` and recommendations.
- `dive_observations`.
- Thresholds scoped by `species`, `lake`, `basin`; new keys `border_notice_miles`, `clarity_port_miles`, `clarity_max_age_days`.
- `regulation_links`, `lake_notices`.
- Lure types `crankbait`, `crawler_harness`; walleye spoon tier.
- Walleye fields on report rows.

## 15. Acceptance checks

- With only Lake Michigan active: no lake tabs, no lake chip, and every Lake Michigan screen and number is unchanged.
- Choosing an Erie port changes species, rules, catalog, conditions and regulation links together.
- Switching back highlights the port last used on that lake; reopening the app loads the home port.
- The map shows one lake, its own ports and stations, and only layers that have data.
- A walleye recommendation never shows a depth without a source label, and no Precision Trolling figure exists anywhere in the data.
- The same wave height reads "fishable" at a Lake Michigan port and "caution" at a Western Basin port when the period is short.
- A new port with no anglers shows the fallback order in section 11 with the right label.
- An Ontario question in Ask Tern returns the link and no limit.
- No rule names a delivery method that no rod type supplies.

## 16. Build order

1. **Data model** (section 14), with Lake Michigan unchanged. Lake bounds move into `lakes` and the model job reads them.
2. **Threshold scopes and per-lake fishable cutoffs.**
3. **Port picker with lake tabs**, top bar lake line, remembered ports. Show Evan with a test lake on for admin only.
4. **Ports and stations for W1.** Evan confirms the list and coordinates.
5. **Walleye rod types and setup target.**
6. **Catalog seed and delivery fields.**
7. **Dive depths:** My depths, Ticked bottom, labels.
8. **Walleye rules**, behind the flag.
9. **Reports:** Michigan rows for the new ports; new-port fallback order.
10. **Lake models:** Huron box, then LEOFS; lake chip and per-lake layers on the map.
11. **Clarity entry and rule input**; satellite later.
12. **Ontario line, notice and links; lake notices.**
13. **Screens, voice terms, brief variant, Ask Tern, evals.**
14. **W1 launch**, then W1b (Lake St. Clair), W2 (Ohio report source), W3, W4.

## Open

- Captains to confirm: rules, fishable cutoffs, the typical walleye boat, how they use the algae and low oxygen forecasts.
- Whether "Near me" should be the picker's default tab. Recommended: no.
- Muskie on Lake St. Clair: later, or never.
- The app's name. Every spec says Tern; do not rename until Evan confirms.

## Sources for the starting rules

- Game and Fish, "Cranking Up Lake Erie Walleyes". https://www.gameandfishmag.com/editorial/cranking-up-lake-erie-walleyes/362832
- walleye.com, "Crankbait Trolling on Erie". https://www.walleye.com/fall2000/crankbait.htm
- BoatUS, "Trophy Walleyes". https://www.boatus.com/expert-advice/expert-advice-archive/2014/november/trophy-walleyes
- In-Fisherman, "Summer Great Lakes Walleyes". https://www.in-fisherman.com/editorial/summer-great-lakes-walleyes/154404
- Pure Michigan Great Lakes Bay. https://gogreat.com/blog/summer-fishing-tactics-for-saginaw-bay-walleye and https://gogreat.com/blog/fall-walleye-fishing-in-michigans-great-lakes-bay-region
- New York DEC, "Walleye Fishing On Lake Erie". https://dec.ny.gov/things-to-do/freshwater-fishing/places-to-fish/great-lakes-niagara-river-st-lawrence-river/lake-erie-walleye-fishing
- NOAA LEOFS. https://tidesandcurrents.noaa.gov/ofs/leofs/leofs.html
