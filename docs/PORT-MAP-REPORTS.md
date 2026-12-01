# Port page, lake map, reports and catch reports

Written 2026-11-30 from the owner's boards on the design canvas "Conditions Recommender: Data Viz Designs" (the rows titled "Port page", "Lake map", "Reports screen" and "Catch reports"). Pictures: `docs/port-map-reports/`.

This spec covers four new angler screens. They come from three sections of `docs/BUILD-SPEC.md`: Lake map, Shared catch reports, and the places the summaries show in `docs/AI-SUMMARIES.md` (1.2). Where this spec and the build spec differ, section 7 says so, and this spec wins once the owner approves it.

Every screen follows the refined Home style in `docs/HOME-REFINE.md`:

- **Grid:** 6 columns, 12px margins and gutters.
- **Corners:** 16px for cards, 12px for the app bar and tiles, 8px for controls and chips.
- **Colour:** neutral glass. Colour stays only where it means something: lume for the selection, the one primary button and links; the status colours; the species squares; and the viz ramp in charts.
- Every tappable thing is at least 48px.
- Night, Day and Red light.

## 1. How the screens connect

| From | To |
| --- | --- |
| App bar: map icon | Lake map |
| App bar: list icon | Lake map, list view |
| Lake map: a port's sheet, "Open port" | Port page |
| Home: the port button's menu, "Port page" | Port page |
| Port page: Reports tab, or "All {n} reports" | Reports screen |
| Port page and reports screen: "What's working" | Catch reports |
| Port page: "Get a setup for {port}" | Home for that port |

Every screen has one back link at the top, naming where it goes ("Lake map", "Muskegon").

## 2. Port page

Boards: "Port page · Today", "Port page · Stations". Route: `/port/[slug]`.

### 2.1 Header

- A back link.
- "Port · Michigan · {latitude}" as a label, over the port name (the `h1`).
- On the right, a **Home port** toggle: an 8px chip with a star, `aria-pressed`. Pressed, the star is lume. It sets the angler's default port, which Home and the summaries use (`docs/AI-SUMMARIES.md` 1.10). It's stored on the phone, and on the account once signed in.
- Under it, three tabs: **Today**, **Reports**, **Stations**. They're 2 columns each and 48px tall. The selected tab gets a 1.5px lume edge, not a fill.

### 2.2 Today tab

In this order:

1. The **Targets** line, as on Home.
2. The **conditions brief** (`BriefCard`), as specified in `docs/AI-SUMMARIES.md`.
3. **On the water now:** three tiles (surface, wind, waves), 2 columns each, with "Full conditions" opening the Conditions screen for this port.
4. The **reports digest**, in short form: the digest text, the depth bar, the counts line, then "All {n} reports" and the thumbs. Full form on the reports screen.
5. **"Get a setup for {port}"**: the one lume button. It opens Home with this port selected.

### 2.3 Stations tab

Three cards: **Water stations**, **Wind stations**, **Farther, not used**. Each card's header shows the station count. Each station row has:

- the station name, its source id, its distance and how old its reading is;
- a 48-hour trend line (72 × 24px, ink-2 line, a sonar dot on the latest reading);
- the latest reading, with its unit and what it measures;
- a chevron that opens the existing station card (`StationCard`);
- under all that, a chip: "Used for water" or "Used for wind" (lume text and a check), or "Nearest, not used".

The data credit sits under the last card. No station data is fetched for this screen; it reads the existing observation cache.

## 3. Lake map

Boards: "Lake map · a port selected", "Lake map · list view". Route: `/map`.

### 3.1 Map view

- A **Map | List** switch at the top, 3 columns each, with icons.
- The map is a 16px card at full grid width. The board shows it 470px tall at 390px wide; on a real phone it fills the height that's left.
- **The lake is drawn from the real shoreline.** The board uses Natural Earth's Lake Michigan outline, simplified, with its islands. The build uses MapLibre GL JS, as `docs/BUILD-SPEC.md` says, with a dark basemap that matches the board: near-black land, faint state names, and the lake filled by the active layer.
- **Default layer: surface temperature**, from the lake model, as the build spec says. The water fill uses the viz ramp, with a legend at the bottom ("Surface temperature, °F", the scale's ends, and "Modeled · run {time}").
  - The board's "Shallow to deep" shading is a stand-in drawn from the shoreline, and it is not real data. Don't build it: bottom contours are out of v1 in the build spec.
- **Ports:** each port is a 10px dot (ink, with a 2px dark outline) at its real position.
  - Labels sit in one column to the right of the shore, each joined to its dot by a hairline leader. Each label is the name, then the surface temperature in Barlow Condensed ("Muskegon 44°").
  - Labels never overlap: each sits at least 21px below the one above, and its leader bends to reach it.
  - The home port has a lume star after its name.
- **Selected port:** a 14px lume dot with a lume ring, and its label in lume.
- **On the map:** a chip at the top right, "Surface temps · {time}"; a 25 mile scale bar bottom left; a north arrow bottom right; faint latitude lines, labelled at the right edge.
- **Port sheet:** tapping a port opens a card under the map. It shows:
  - the port name and the AI summary badge;
  - the brief's headline only;
  - three reading chips (surface, wind, break);
  - "Headline written by AI from the readings · {time}";
  - two buttons, **Open port** and **Set as home**.

  The sheet never covers the selected dot: the map scrolls so the dot stays in view.
- **Layers, stations, the time slider and point readings** are in the build spec's Lake map section. They aren't on these boards. Build them in this card's style, with the layer picker as an 8px icon button at the top left, and give the owner a board before that phase.

### 3.2 List view

- One card, **Ports, north to south**, with the count.
- Each row has the port name (with a star on the home port), the brief's headline, then on the right the surface temperature and wind.
- The card's footer says "Headlines written by AI from each port's readings · {time}".
- The list is also the map's accessible version: every port the map shows is in it, in the same order.

### 3.3 A readable fill (owner asked 2026-12-01)

The first fill was hard to read: five shades of one blue across each grid's full range, so a few cold squares by the shore took most of the colours and the open lake was one block, and in a mixed lake the break layer was set by "breaks" hundreds of feet down.

- **Temperature scale fitted to most of the water.** The colours run from the 5th to the 95th percentile of the grid's squares, rounded out to whole degrees. Water past either end takes the end colour, and the key marks that end with ≤ or ≥.
- **Steps you can read.** 1, 2, 3 or 5 °F a step, the smallest that keeps to seven colours or fewer, with a number at every boundary in the key. The squares keep tenths of a degree so band edges are smooth.
- **A temperature ramp, coolest to warmest** (`--temp-1` to `--temp-7` in `src/styles/waterline-additions.css`): from the water column's cold-zone blue through to its warm-zone magenta. No ember, which means "yours". In Red light it is seven reds, dark to bright. The bands spread across the seven, so five bands use colours 1, 3, 4, 6 and 7.
- **The break only to a fishable depth**: `break_max_ft` (150 ft, owner's estimate), in five fixed steps of 30 ft on the viz ramp, labelled 0 to 150. A deeper break is grey, with mixed water: "Grey: mixed, or no break above 150 ft".
- **Smooth water in MapLibre.** The grid is blended between square centres (from the squares that exist; the nearest within two squares at the shore) and drawn as a picture per layer, its rows spaced in Mercator so it lines up with the shore, clipped to the shoreline. A mixed point is one where most of its weight is mixed. The SVG map keeps its squares.
- **Tap for a reading.** Tapping the water rings the spot and shows its square in a chip at the map's foot: "49 °F · break at 135 ft", "mixed, no break" or "no break above 150 ft". Before a tap the chip says "Tap the water for a reading". Tapping off the grid clears it.

## 4. Reports screen

Board: "Reports screen". Route: `/port/[slug]/reports`, also the port page's Reports tab.

- A back link, then "Reports · last 21 days" over the port name.
- A **This port | With nearby** switch, 3 columns each. With nearby adds the neighbouring ports the digest already uses.
- The **Targets** line.
- The **reports digest**, in full form (`docs/AI-SUMMARIES.md` 2.3), with "Jump to the list".
- **All reports:** one card with the count, grouped by week ("This week", "Last week"). Each report shows:
  - the source and date;
  - the port, with "· nearby" for a neighbouring port;
  - the report text as written;
  - a depth bar from the surface to 150 ft with the range, and the range as a number;
  - the species named, as squares and names;
  - the lures named, as chips;
  - a tag: "DNR weekly", or "Grouped · no names" for app anglers.
- App anglers' catches appear as one grouped row per week, never as single trips. They follow the catch reports rules in section 5.3.
- The card's footer says "Report text is shown as the DNR wrote it."

## 5. Catch reports

Boards: "Catch reports · you share", "· not sharing yet", "· turning on sharing", "· fewer than 5 anglers". Route: `/port/[slug]/catches`. Data, privacy and engine rules are as in the build spec's "Shared catch reports"; this section is how it looks.

### 5.1 You share

- A back link, then "Catches · last 7 days" over **"Working at {port}"**.
- A **This port | With nearby** switch.
- Three tiles:
  - **Anglers**, "Shared a catch";
  - **Catches**, "From logged fish";
  - **Newest**, the date, with "Shown 24 h later".
- The **Species** line: a square, the name and the count, for each species.
- **Depth fished**, in 20 ft bands from the surface down. One row per band shows the band, a bar, and "{n} of {total}". The bar's opacity follows its share, so the busiest band reads first.
- **Lure types** and **Patterns** as ranked bars, the top 4 each. Each row shows the name (patterns get a 20px swatch), a bar, and "{n} of {total}".
- **Speed at the lure** in 0.2 mph bands: columns with the count above each and the band below.
- Every chart card has "Show as a table" in its footer, opening a table with the same numbers. All bars use one hue from the viz ramp; there is no colour per category.
- The caveat closes the screen, word for word: "These count catches only. A lure that more anglers run will catch more fish partly for that reason. Nobody is named, and no single trip is shown."

### 5.2 Not sharing yet

- The same header, tiles, Depth fished and Lure types.
- **Patterns** and **Speed at the lure** show as locked rows: a lock icon, the name, and "For anglers who share". They are not blurred charts, and no pattern names are shown.
- An invitation card, **See patterns and speeds**, with "What is shared" (opens 5.3) and **Turn on sharing** (the screen's one lume button).

### 5.3 Turning on sharing

- **Share your catches:** one paragraph, then the **Shared / Never shared** table in plain words.
  - Shared: port and zone; date and time window; species; depth in 20 ft bands; lure type, pattern and colour; speed in 0.2 mph bands.
  - Never shared: GPS position or track; exact time; your name, boat name or photo; exact depth; your notes; probe readings.
- Then three rules:
  - catches show 24 hours after logging;
  - a port shows catches only once 5 or more anglers shared there in 7 days;
  - you can stop sharing or delete what you shared at any time.
- Buttons: **Not now** and **Share my catches** (lume).
- Under it, the **Sharing** settings card:
  - the "Share my catches" switch (8px, off by default), with "Off stops new shares at once";
  - "Delete what I shared before", which confirms first and says it can't be undone.

The settings card also appears in the account screen (`src/components/log/account.tsx`).

### 5.4 Fewer than 5 anglers

- "{n} of the 5 anglers needed have shared here this week", with a neutral progress bar and the line "Anglers' catches show once 5 different anglers have shared at {port} in 7 days. Until then, here is the DNR's weekly report."
- The **Michigan DNR weekly report** card, labelled with a "DNR" chip and "Shown as the DNR wrote it".
- The invitation card from 5.2.

The thresholds (`min_reporters` 5, `report_window_days` 7, `share_delay_hours` 24) come from the thresholds table, never from code.

## 6. Accessibility

- One `h1` per screen. Tabs use `role="tablist"`, `role="tab"` and `aria-selected`, and the Home port toggle uses `aria-pressed`.
- The map has a text label naming what it shows. The list view has every port.
- Every chart has a table with the same numbers, and every count shows its total ("12 of 31").
- Species and patterns are never told apart by colour alone: the name is always beside the square or swatch.
- Measured readings say Measured with their age; modeled ones say Modeled with the run time.

## 7. Where this differs from the build spec

1. **Catch reports are a screen**, reached from the port page and the reports screen. The build spec puts them in a card on the Conditions screen. Keep a short card there too, "Working at {port} this week", with the top lure type, the top depth band and the counts, linking to this screen.
2. **Home port** is set from the port page and the map's port sheet. The build spec mentions a home port but doesn't say where it's set.
3. **"With nearby"** on the reports and catch reports screens is new. It uses the same neighbouring ports as the digest.
4. **Bottom shading on the map is not built** (section 3.1). The surface temperature layer fills the lake instead.

## 8. Acceptance

- Each screen matches its board at 390px, in Night, Day and Red light. Screenshots are attached to the pull request.
- The same grid check as Home (`docs/HOME-REFINE.md` section 7) passes on every screen at 390px and 360px. The corner check finds only 16, 12 and 8px.
- Map labels never overlap at 360px, with all nine ports shown.
- The catch reports rules from the build spec's tests hold:
  - four anglers show the fallback, and a fifth shows the screen;
  - a catch logged 3 hours ago is in no total;
  - an angler who doesn't share sees no pattern names and no speeds;
  - deleting past shares removes them from the totals in the same request.
- "Show as a table" opens a table with the same numbers for every chart.
- The design lint, the contrast script and every existing test pass.

## Open for the owner

1. Approve the four differences in section 7.
2. **Phases.** Lake map, port page and reports screen can ship together. Catch reports wait for Phase 6b, once there are anglers, as the build spec says. Confirm the order.
3. **Layer picker and time slider.** Do you want a board for them before the map phase, or should they be built in this style and reviewed in the pull request?

---

## 9. How this phase built it

Built 2026-12-01 at the owner's "I want you to build the lake screens and stuff", before the open questions above were answered. This phase is the lake map and list, the port page and the reports screen, as Open question 2 proposes. **Catch reports (section 5) wait for their own phase.**

| Piece | Where |
| --- | --- |
| Lake outline (Natural Earth, public domain, as drawn on the board) | `src/lib/lake-outline.ts` |
| Map frame, label column, scale bar, slugs | `src/lib/lake-map.ts`, tested in `tests/lake-map.test.ts` |
| One snapshot a port, with its brief's headline | `src/server/lake.ts`, `GET /api/lake` |
| Lake map, port sheet, list | `src/app/map/page.tsx`, `src/components/lake/lake-view.tsx` |
| Port page, its header and tabs, Stations | `src/app/port/[slug]/page.tsx`, `src/components/port/port-view.tsx`, `src/server/ports.ts` |
| Reports screen | `src/app/port/[slug]/reports/page.tsx`, `src/components/reports/reports-view.tsx`, `src/server/reports/screen-data.ts`, `GET /api/reports` |
| Home port | `src/lib/home-port.ts`; `angler_choices.home_port` (`supabase/migrations/20261210000000_home_port.sql`), `PUT /api/account/choices` with `{ home_port }` |
| Styles | `src/styles/lake.css` |
| End to end | `e2e/lake-screens.spec.ts` |

**Where the build differs from sections 2 to 4, and why:**

- **The map is MapLibre GL JS (4.7.1) with a local style.** The style is written in the app: the lake is the board's Natural Earth outline turned into GeoJSON, with whole-degree latitude lines, coloured from the theme's tokens and recoloured when the theme changes. It names no tile server and no glyph server, so drawing the map fetches nothing (the e2e checks for no request off the machine). Because there are no glyphs, the ports, their leaders and their labels are an SVG layer over the map in screen space, in one column right of the shore; they follow every pan and zoom. Pinch and drag work, rotation and tilt are off, and the map is held to the lake. "Shoreline: Natural Earth" is shown as plain text (the compact info button is 24px, under the 48px rule). The basemap on the board (land, state names) is not drawn: that needs a tile host, and none is approved. Where the phone can't draw WebGL, the same map is drawn in SVG in the board's frame.
- **The surface-temperature fill (added 2026-12-01).** The lake model job (`jobs/lake_model`) now also reads the model's top layer at every node in Lake Michigan for the run's own hour (f000), averages it into 0.05° cells (about 3.5 by 2.5 miles, some 2,000 cells; Lake Huron left out) and posts it with the profiles. The app keeps the last four grids (`lake_surface`) and the map fills the water from the newest one under a day old, on the viz ramp's five steps across that grid's own range, under the shoreline. The key sits under the map: "Surface temperature, °F", the ramp, its two ends and "Modeled · run {time}". The map's screen-reader name says what the shading shows. In MapLibre the squares can overrun the shoreline by half a cell, since the local style has no land to clip them with; the SVG map clips them to the shore. With no grid in the last day, the water is plain and there is no key. Each port's label still carries its own surface temperature.
- **The break-depth layer (added 2026-12-01).** The job reads the model's whole temperature column at every Lake Michigan node, works out each node's break by the same rule as a port's profile (the midpoint of the steepest cooling step) and how much the column cools top to bottom, and posts each cell's average break and cooling with its temperature. The app calls a cell mixed, with no break, when it cools less than `break_min_drop_f` (2 °F), the same rule the port pages use. A "Surface temp | Break depth" switch above the key changes the fill: the break on the viz ramp from shallow to deep, mixed water in grey, with its own key ("Break depth, ft", the shallowest and deepest, "Mixed: no break"). Older grids without breaks show no switch.
- **Ten ports, not nine:** every active port, Leland included. Leland sits east of the board's label column, so the column moves right of the easternmost dot (19.5 px, the board's own gap) and every leader reaches it.
- **Tap targets on the map** are invisible rectangles from each dot to the end of its label, as tall as the label spacing allows (about 21 px), not 48 px. The list view is the map's accessible and thumb-sized version, and each port is a keyboard button.
- **On the water now** on the port page is Home's tile row (wind, waves, water) rather than surface, wind, waves; the numbers are the same ones Home shows.
- **Reports:** each report shows the DNR's own paragraph as stored, as plain text; when none was stored, a line the app writes from the report's fields. The paragraph is never given to a model, and the digest's facts now carry only the fields the digest may use (a report's notes no longer reach it either).
- **Anglers on this app** on the reports screen are one grouped row for the 21 days, under the digest's floor of three anglers, until catch reports bring the weekly rows and their own rules (5 anglers in 7 days, shown 24 hours later). No screen asks the sharing question yet; that is section 5.3's, in the catch reports phase.
- **The app bar's list link** is named "Lake list" for screen readers, so it can't be mistaken for the port picker.
- **The home port** is kept on the phone and saved on the account when signed in. Home opens on it, before the last port used.

### Catch reports (section 5)

| Part | Where |
| --- | --- |
| Table and thresholds | `supabase/migrations/20261212000000_shared_catches.sql`: `shared_catches`, `angler_choices.share_key` and `shared_since`, and `min_reporters`, `report_window_days`, `share_delay_hours`, `max_shares_per_day` (also in `seed/thresholds.ts`) |
| Writing and reading shares | `src/server/catches.ts` (`shareFromPass`, `unsharePass`, `deleteShares`, `catchReport`); bands in `src/lib/catch-bands.ts`; the log's sync calls it for each pass saved or deleted |
| API | `GET /api/catches?port=&nearby=1`; `GET`, `PUT { on }` and `DELETE /api/account/sharing` |
| Screen | `/port/[slug]/catches` (`src/components/catches/catches-view.tsx`); the opt-in and Sharing card in `src/components/catches/sharing.tsx`, also in My data; styles in `src/styles/catches.css` |
| Tests | `tests/catches.db.test.ts`, `tests/catch-bands.test.ts`, `e2e/catches.spec.ts` |

**Where the build differs from section 5 and the build spec, and why:**

- **No `port_report_daily` view, and no client read path at all.** Clients read nothing from `shared_catches`: row-level security is on with no policy, and the client roles hold no grant. The server totals the rows for the window asked, behind the floors. A daily view could not count distinct anglers across a week, which the floor needs.
- **Who wrote a row:** a hash of a random `share_key` kept only in the angler's own `angler_choices` row, never the user id. That counts anglers, lets an angler delete their own shares, and says nothing alone.
- **Only fish caught after sharing was turned on are shared.** Turning it on never shares the log already kept. Off stops new shares at once; what was shared stays until "Delete what I shared before". Delete my log and Delete my account take the shares too.
- **A share follows its pass:** an edit to no hit, or deleting the pass, takes the share away. A fish is a pass that ended in a hit or a fish landed.
- **Turn on sharing opens the explainer** (5.3) rather than switching sharing on, so nobody shares without seeing the Shared and Never shared table first. Signed out, the explainer's button is "Sign in to share".
- **With nearby** adds neighbors within `report_neighbor_miles` (30) that each have 5 anglers on their own, so a quiet port is never shown by being pooled with a busy one. The screen names the ports included.
- **Zone and time window:** near is water up to 60 ft, mid to 150 ft, offshore deeper. Windows are before 8 AM, 8 to 11, 11 to 3, 3 to 7 and after 7, at the port's clock.
- **Patterns count each angler once per pattern a day**, as the build spec says; "n of total" for patterns is out of those counts. Other charts count catches.
- **Not built here:** the owner's screen to hide a report or an angler's shares (the `hidden` column is there and every total respects it), the card on the Conditions screen, and the engine's use of shared reports as a tie-breaker. The engine reads no shared catch, so no Science result can change.
- **The reports digest** now reads shared catches instead of sharers' passes, so the 24-hour delay, the bands and hidden rows apply there too. Its floor is now this screen's, 5 anglers in 7 days (the owner, December 1; it was three).
- **The privacy page** says what sharing shows (version 2026-12-01.1).
