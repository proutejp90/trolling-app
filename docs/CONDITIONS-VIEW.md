# Conditions screen: collapsible sections and a visual forecast

> **Updated Nov 30, 2026.** The Forecast chart described below (wind bars with arrows) was replaced by the owner's board "Forecast · liquid glass, less orange": a line over an area with direction dials, a "During your time" card and a source pill. See `docs/WATERLINE-2.md` C1 and DECISIONS.md, "The Forecast board".

One build step for Claude Code, on its own branch with one pull request. It comes from the owner's review of the live Conditions screen (Grand Haven, Nov 29, 2026). Build it after WATERLINE Part C, or as part of it: it replaces WATERLINE C4.

## Prompt to paste into Claude Code

> Read `CLAUDE.md`, then `design-system/waterline/README.md`, then `docs/CONDITIONS-VIEW.md`. Build it on its own branch. Write the tests for `src/lib/forecast-view.ts` first. Run `npm run lint`, `npm run typecheck` and `npm test`, then `npm run build:e2e` and `npm run test:e2e`. Open a pull request with the acceptance list as a checklist. Then tell me in plain language what you built, what you left out, and what I should look at.

## Why

The screen is about 3,900px tall on a desktop browser and longer on a phone. Everything is open at once:
- the temperature-at-depth chart
- four station cards
- the wind history
- an advisory
- a 24-row hourly table
- a separate observed-waves card
- the whole nearshore marine forecast as running text

To find "what's the wind doing this afternoon", an angler scrolls past all of it. The forecast, the part most anglers check first, is a plain table and a wall of text.

## What stays the same

- Every number and every word the screen shows today. Nothing is removed: it's grouped, folded or drawn.
- The data. No change to `src/server/forecast-panel.ts`, `src/server/conditions.ts` or any API. The forecast view's numbers are worked out on the phone from `forecast_panel` as it is.
- The marine forecast's words stay exactly as issued (`marineParagraphs`). Only its layout changes.
- The app gives no navigation or safety guidance. The screen never judges conditions: no colour, word or icon says calm, rough, safe or unsafe. Only the National Weather Service's own advisories are shown as alerts.
- Every chart keeps a table with the same numbers ("Show as a table").
- Waterline tokens and components only. 48px tap targets. Status is never shown by colour alone.

## New components (Waterline additions)

Three new components, built in `src/components/ui/` from Waterline's tokens and in its style. They're additions to Waterline, approved here; record them in DECISIONS.md so the owner can add them to the Waterline design system.

### Collapsible

A Panel whose header strip is a button.

- **Header:** a 56px button across the full width.
  - Left: the title (`title-2`) and, under it, a one-line summary in `small` `ink-2`.
  - Right: a 20px chevron that turns 90° when open (150ms; none under reduced motion).
  - `aria-expanded` and `aria-controls` on the button.
- **The summary carries the key reading**, so the closed section still answers the glance: "Muskegon Buoy · 42.1 °F · used for water". It wraps; it's never cut off.
- **Body:** the section's content, unchanged.
- **Memory:** open and closed states are remembered for the session per section (`sessionStorage`, wrapped in try/catch), so going back to the result and returning keeps them.
- At the top of the screen, a quiet button toggles between "Open all" and "Close all".

### Forecast chart

An SVG meteogram for the forecast hours, the full width of its panel.

- **Wind bars:** one bar per hour, height = wind speed. The scale tops out at 25 mph or the day's highest wind, whichever is larger. Bars in `ink-3`, all one colour: the chart shows the numbers, not a judgment.
- **Wind direction:** above every third bar, a 14px arrow pointing where the wind blows, as in today's table.
- **Peak label:** the highest bar gets its value printed above it ("22 mph").
- **Waves:** under the bars, a thin row of wave heights in feet, one number every third hour, in `data-sm` at 13px. Only when `forecast_waves` exists.
- **Daylight:** hours between sunrise and sunset sit on `surface-2`; night hours on `surface-1`. A 4px `lume` tick marks "Now" when the date is today.
- **Time on the water:** when the screen knows the angler's chosen time, those hours get a `lume-soft` band behind the bars and a "Your time" label.
- **Axis:** hour labels every third hour (`label-sm`): 12 AM, 3 AM, 6 AM …
- The SVG is `role="img"` with an `aria-label` that reads the summary ("Wind 14 mph from the southwest at midnight, rising to 22 mph from the north at 10 PM. Waves 1 to 4 ft."). The full numbers are in the table.

### Hour strip

A sideways-scrolling row of hour cards under the chart, in the style of the DayStrip.

- **Each card:** 72px wide on `surface-2`, radius `radius-md`, with:
  - the hour in `label-sm`
  - a 24px sky icon
  - the wind in `data-sm` ("14"), the unit "mph" and the direction arrow with its letters ("SW")
  - waves ("2 ft"), when present
  - rain chance ("24%")
  - air temperature ("47°")
- **The sky icon** comes from cloud cover, rain chance and daylight (rules in `src/lib/forecast-view.ts`). The icon has an `aria-label` ("Rain likely"), and the rain percentage is always printed, so the icon never carries the meaning alone.
- The card for the current hour (today) or the first hour of the angler's time gets a `lume-text` edge and is scrolled into view on load.
- The right edge fades out to show the strip scrolls.
- The table view of the same hours stays behind "Show as a table", closed by default.

## The screen, top to bottom

| # | Section | Open by default | Closed summary |
|---|---|---|---|
| 1 | **Advisories** (NWS alerts) | Always shown, not collapsible | — |
| 2 | **Forecast** | Open | "Wind 14 mph SW now, 22 mph N by 10 PM · waves 1–4 ft" |
| 3 | **Temperature at depth** | Open | "Break 91–97 ft · surface 49.2 °F · modeled" |
| 4 | **Water stations** | Closed | "Muskegon Buoy · 42.1 °F · used for water" |
| 5 | **Wind stations** | Closed | "Muskegon County Airport · 3 mph SSW · used for wind" |
| 6 | **Wind, last 48 hours** | Closed | the sentence as it is today |
| 7 | **Nearshore marine forecast** | Closed | "Issued Nov 29, 8:36 AM · 7 periods" |
| 8 | **Farther stations, not used** | Closed (as today) | number of stations |
| — | Footer: data credits and "no navigation or safety guidance" | — | — |

The order changes: the Forecast moves up to second place, because it's what most anglers check first. The note about where depth comes from stays at the top of section 3.

### 1. Advisories

Each NWS alert is a panel on `alert-soft` with a 20px warning-triangle icon and three lines:
- the event as the title (`title-2`): "Small Craft Advisory"
- "Until Mon 4:00 PM" as a data line, using the app's local time
- "Issued by NWS Grand Rapids, Nov 29, 4:01 AM" in `small`

Then the "Read the full text at weather.gov" link as a quiet button. The words come from the alert as issued; only the layout changes. Today's single-sentence headline stays available as the panel's accessible name.

### 2. Forecast

Inside the open Collapsible, in this order:

1. **Summary fields**, a DataField grid of four (two across on phones):

   | Field | Value |
   |---|---|
   | Wind now | speed, unit and direction for the current hour (today) or the first hour of the angler's time |
   | Peak wind | the day's highest, with the hour under it ("22 mph · 10 PM N") |
   | Waves | forecast range for the day ("1–4 ft"), with "Now 2.3 ft · buoy" under it from the observed waves (this replaces the separate "Waves, observed" panel) |
   | Rain | the highest chance, with the hour under it ("93% · 11 AM") |

   Each field's sub-line says forecast or measured, in words.
2. **Sunrise and sunset**, two small DataFields on one row.
3. **Forecast chart.**
4. **Hour strip.**
5. **"Show as a table"**, the existing table, closed.
6. **Source line** in `small` `ink-3`: "National Weather Service. Forecast fetched 23 minutes ago. Alerts checked 8 minutes ago." The Stale chip and the weather.gov link stay as they are, shown when stale.
7. **Waves note**, as today: "Waves are the National Weather Service forecast at the mid point, over 125 ft of water. A forecast, not a measurement."

The numbers come from `src/lib/forecast-view.ts`, pure functions with unit tests:
- `forecastSummary(hours, waves, observed, now, window)` → the four fields
- `skyIcon(hour, sunrise, sunset)` → `"sun" | "moon" | "partly" | "cloud" | "rain"` and its label. Rain when the chance is at least 50%; otherwise cloud from 70% cover, partly from 30%, else sun or moon by daylight. The thresholds are named constants in the same file; record them in DECISIONS.md.
- `chartScale(hours)` → the top of the wind scale

### 3. Temperature at depth

Today's panel inside a Collapsible, open: the modeled note, the Near shore / Mid / Offshore choice, the break line, the profile chart and "Show as a table".

### 4–5. Water and Wind stations

Today's station rows (WATERLINE C4's ListRows) inside two Collapsibles, closed. The closed summary names the station the engine read and its reading. With no station used, it names the nearest one and its reading.

### 6. Wind, last 48 hours

Today's sentence inside a Collapsible, closed, with the sentence repeated as its summary.

### 7. Nearshore marine forecast

Inside a Collapsible, closed:

- The zone and issue time as a `small` line: "Holland to Grand Haven MI · issued Nov 29, 8:36 AM".
- Headline paragraphs (the ones wrapped in "..."), such as the advisory line, sit in a `warn-soft` box, with the words as issued.
- Each period becomes a row with the period name on the left in `label` capitals ("TODAY", "TONIGHT", "MONDAY") and the text on the right, as issued, minus the leading ".PERIOD..." that the name now shows. The period names come from the text's own ".NAME..." markers; parse nothing else. A paragraph that doesn't start with a marker shows as plain text.
- The first two periods show, then a quiet "Show all 7 periods" button.
- Add a `marinePeriods(text)` function beside `marineParagraphs` with tests on the recorded fixture text: a headline, period names that include "MONDAY NIGHT", and a paragraph with no marker.

## Acceptance

- At 390px on Grand Haven today, with every section at its default, the advisory, the forecast summary fields and the top of the chart are visible within the first two screen heights.
- With "Close all", every section shows its title and summary, and the screen is under 1,200px tall at 390px.
- Each Collapsible works by tap and keyboard, says expanded or collapsed to screen readers, and keeps its state when going back to the result and returning.
- The chart, the hour strip and the table show the same numbers for every hour (a test compares them on the fixture).
- No colour, word or icon anywhere on the screen rates conditions as good, bad, safe or unsafe. The only alert styling is for NWS advisories.
- `forecastSummary`, `skyIcon`, `chartScale` and `marinePeriods` have unit tests, written first.
- Screenshots at 390px and 1440px, in Night, Day and Red light, with all sections open and all closed, are attached to the pull request.
- Contrast is AA for text in all three themes, including text on `alert-soft` and `warn-soft`.
