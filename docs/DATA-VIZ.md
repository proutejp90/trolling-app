# Data visualization across the app

Four build steps for Claude Code, one branch and one pull request each, in this order.

Design reference: the owner's canvas "Conditions Recommender: Data Viz Designs" (https://claude.ai/artifact/H4jwQeTpmC16qA7T5M577k), Night and Red light rows. It needs the owner's sign-in, so this doc spells out every detail you need; where the two disagree, this doc wins. Boards: "Result" (Part B), "Conditions" and "Station card" (Part C), "My data" and "Trip history" (Part D). It builds on Waterline (`design-system/waterline/`) and on `docs/CONDITIONS-VIEW.md`, which already covers the forecast chart and hour strip. Each pull request carries its part's acceptance list as a checklist. Record every choice this doc leaves open in DECISIONS.md.

## Prompts to paste into Claude Code

Part A:

> Read `CLAUDE.md`, then `design-system/waterline/README.md`, then `docs/DATA-VIZ.md`. Build Part A only, on its own branch. Write the tests for the chart maths first. Run `npm run lint`, `npm run typecheck` and `npm test`, then `npm run build:e2e` and `npm run test:e2e`. Open a pull request with Part A's acceptance list as a checklist. Then tell me in plain language what you built, what you left out, and what I should look at.

Parts B, C and D: the same prompt, with the part's letter, each after the one before it is merged.

## Why

The app already holds far more data than it draws:
- buoy and station history
- the lake model's profile for today and the coming days
- 48 hours of wind direction
- each setup's depth and speed range
- the evidence behind every reason
- every logged pass, with its lure type, depth, speed and outcome

Most of it reaches the angler as sentences and tables. A troller wants to see the water column, where the lures sit in it, how the wind and temperature are moving, and what has worked for him.

## Rules for every chart

These hold in every part. They follow the owner's charting guidance.

1. **Pick the form by the job.**
   - A single number is a DataField, not a chart.
   - A ratio against a limit is a meter.
   - A trend over time is a line.
   - A comparison is a bar.
   - Never a pie, a donut, or two y-axes on one chart.
2. **Colour by its job, from Waterline tokens only:**
   - **Magnitude** (more or less): the new sequential ramp `viz-1` to `viz-5`, one hue (A1).
   - **Emphasis** (the one thing that matters: the target, your time, the engine's pick): `lume`. Everything else is `ink-3` or `viz-2`.
   - **No categorical palette.** Lure types, stations and lines are told apart by labels and position, never by hue. If a chart ever seems to need four colours, it gets four small charts or a table instead.
   - **Status colours** (`warn`, `alert`) stay reserved for status, always with an icon and a word. Never for a series.
3. **Thin marks:** 2px lines, bars with 4px rounded ends at the data end, a 2px gap between adjacent bars, markers at least 8px.
4. **Labels:**
   - Label the few values that matter, such as the peak, the latest value or the target, and never every point.
   - Text uses the text tokens (`ink`, `ink-2`, `ink-3`), never the mark's colour.
   - A count printed on a coloured cell sits on a small `surface-2` pill, so it reads on every ramp step in every theme.
5. **Tap to read.** Every plotted mark can be tapped (hit area at least 48px wide, larger than the mark) to show a small label with the exact value, its unit and its time. One label shows at a time, and it closes on a second tap or a tap elsewhere. There is no hover-only information, since this is a phone app.
6. **A table for every chart.** "Show as a table" under each chart gives the same numbers, closed by default.
7. **Say where the numbers come from.** Every chart has a one-line source and age under it, such as "Muskegon Buoy, NDBC · updated 1 h ago" or "Your log · 42 passes". Modeled, forecast and measured are named in words.
8. **Be honest about small samples.**
   - Any figure built on fewer passes than the `min_option_passes` threshold (5 today) shows "few passes" in words, and its bar or cell gets Waterline's 45° hatch as well as a lighter step.
   - No rate ever shows without its counts ("3 hits in 12 passes, 4.5 h").
   - The words "best" or "works" never appear below `min_personal_passes`.
9. **No safety judgment.** No chart colours or labels conditions as calm, rough, safe or unsafe. Only NWS advisories are styled as alerts.
10. **Every theme.** Check each chart in Night, Day and Red light. In Red light everything is red, so labels and position carry all the meaning.
11. **Motion:** none on load. Where reduced motion is off, a line may draw in once over 200ms.

---

## Part A: chart foundation

### A1. Viz tokens (a Waterline addition)

Add these colour tokens to Waterline. They're an addition approved here: record them in DECISIONS.md, so the owner can add them to the Waterline design system. Generate them into `src/styles/tokens.css` alongside the others, and add them to `scripts/contrast.mjs`.

| Token | Night | Day | Red light | Use |
|---|---|---|---|---|
| `viz-1` | #1d5466 | #6cc0db | #7f231b | Least |
| `viz-2` | #1f7896 | #3fa7c9 | #9a2e25 | |
| `viz-3` | #239dc4 | #1d89ae | #bb4134 | |
| `viz-4` | #2fbce8 | #0b6f91 | #dd5a49 | |
| `viz-5` | #5fdcff | #004f66 | #ff7a6b | Most |

- One hue (Waterline's sonar cyan), stepped in lightness. At night more is brighter; in daylight more is darker.
- The lightest step meets about 2:1 against `surface-2` in every theme, and each step differs visibly from the next.
- Chart grid lines use `border`, axis text `ink-3`, emphasis `lume`, and de-emphasis `ink-3`.
- The 45° hatch for small samples is a 6px repeating stripe of the cell's own colour and `surface-2`, as a CSS pattern. Add it to the tokens file as a note.

### A2. Chart building blocks

Build small chart pieces in `src/components/charts/`, as plain SVG and React. No chart library: the app must stay small and work offline.

| Piece | What it does |
|---|---|
| `ChartFrame` | Title (`label`), the SVG area, the source line, and the "Show as a table" toggle with its table |
| `Axis` | Ticks and labels in `label-sm`, `ink-3`; grid lines in `border`; never more than 5 ticks |
| `Bars` | Vertical or horizontal bars, rounded data ends, 2px gaps, optional hatch, value labels on chosen bars |
| `RangeBars` | A low-to-high bar per row on a shared axis, with an optional highlighted overlap band |
| `Line` | A 2px line with an optional end-point dot and label, and gaps where data is missing (no joining across gaps) |
| `HeatGrid` | Cells on the `viz` ramp with counts on `surface-2` pills, a hatch for small samples, and row and column labels |
| `Meter` | A track in `surface-3` and a fill in `viz-4` (or `lume` when it's the thing to act on), with the figure printed beside it |
| `TapLabel` | The tap-to-read label (rule 5), positioned so it never goes off-screen |

The maths (scales, ticks, ranges, overlap, binning) lives in `src/lib/chart-math.ts` as pure functions with unit tests written first.

### Part A acceptance

- `/dev/components` shows every chart piece with sample data, in all three themes. Screenshots are attached to the pull request.
- `node scripts/contrast.mjs` passes, including the viz tokens.
- The `chart-math.ts` tests cover tick choice, gaps in a line, overlap of ranges and heat binning.
- Every chart piece's tap targets measure at least 48px in the Playwright run.

---

## Part B: the result

### B1. Water column

A chart at the top of "Your spread", showing where the spread sits in the lake. It has two labelled zones side by side on one shared depth scale. The temperature zone and the lure column never overlap, so the break band can't be mistaken for part of a lure, or the other way round.

**Layout** (in a 326px-wide chart, as in the design):

| Part | Where | What |
|---|---|---|
| Depth axis | Left edge, about 28px | 0 at the top, ticks every 30 ft to a little past the deepest setup or break, "FT" under the last tick. Gridlines in `border` across both zones |
| WATER TEMP zone | Left, about 160px | Heading "WATER TEMP" in `label`. The temperature axis along its top ("40°" left, "70 °F" right). The profile as a 2px `ink-2` line, with a 4px dot and the surface temperature ("68 °F") at the top. The break as a `lume-soft` band across this zone only, with "BREAK 45–55" inside it in `label-sm`, `lume-text` |
| LURE DEPTH zone | Right, about 116px | Heading "LURE DEPTH" in `label`. One column; each lure type is a wide rounded bar (radius 5) from its shallowest to deepest depth, in `viz-3`, stacked by depth with a 2px gap where they meet. The name in Barlow 700 at 13px and the range ("40–60 FT") in `label-sm` are printed inside the bar in `lume-ink` |
| Break across the lures | Lure zone | The break's top and bottom carried across the lure zone as two 1.5px dashed `lume` lines, never a fill, so you can see a lure straddle, sit above or sit below the break |
| Top pick | Lure zone | The engine's top setup gets a 2.5px `lume` edge, and "▲ TOP PICK" in `label-sm`, `lume-text`, under its bar |

**When lure ranges overlap in depth:** split the lure column into side-by-side lanes, one per lure type, in the setup order. Never draw one bar over another.

**No profile:** keep both zones. The WATER TEMP zone shows "No temperature profile for this date" in `small`, `ink-2`, centred, with no break band and no dashed lines. The source line says "Depth from month defaults."

**Source line** under the chart: "Profile: NOAA lake model, mid point, run 6 h ago. Modeled, not measured." It names the probe, buoy or model, as the existing profile chart does.

**Tap:** tapping a lure bar shows its depth range and lure type, and scrolls to its setup card. Above the chart on the right, "Tap a lure" in `label-sm`.

**Red light:** the lure bars use `viz-4` in place of `viz-3`, so the dark text inside them keeps AA contrast. "▲ TOP PICK" carries the top pick, since the edge is then the same red as everything else.

This replaces the ZoneBar inside each setup card. Keep the ZoneBar component for the log.

**Open choice:** the canvas also has "Water column · variation B (sonar style)", which draws the water as named temperature layers (warm layer, break, cold layer) with each lure on its own line from the surface. Build the two-zone version above unless the owner says to build B instead.

### B2. Speed by lure type

Only when the spread has two or more lure types:

- A RangeBars chart with one row per lure type showing its speed range at the lure, on one shared mph axis.
- The whole-spread speed, where the ranges overlap, is a `lume-soft` band across all rows, labelled "Whole spread 2.4–3.0 mph".
- With one lure type, show nothing: the gauge already says it.

### B3. Why the app thinks so

At the end of "Why this setup", a small meter list: one row per evidence tag (Science, Reports, Lore, Your log), with the tag's name, a bar of its share of the reasons and the count ("Lore · 3 of 4 reasons"). All bars are one colour (`viz-3`); tags with no reasons show "0" and no bar. It shows at a glance how much of the advice rests on research and how much on lore. Every row has its words.

### Part B acceptance

- April 1 and a July date at Grand Haven, and a G-scenario with two lure types (pick one from the golden scenarios that returns two), each show the water column, with the speed chart only for the two-type case.
- The water column's numbers match the setup cards exactly (a test compares them).
- Screenshots at 390px in all three themes are attached to the pull request.

---

## Part C: Conditions

The forecast chart and hour strip are in `docs/CONDITIONS-VIEW.md`. This part adds three more charts.

### C1. Station trends

- **The data:** the conditions response gains, per station shown, the last 48 hours of water temperature, wind speed and wave height, hourly, from the `observations` cache. That's a new field on the server, so add its type, its fixture and a test. The request path still reads only the cache. If the cache doesn't keep 48 hours of history for a source, stop and report it rather than fetching more.
- **On each station row:** a 96 × 28px sparkline of its main reading (water temperature for water stations, wind speed for wind stations), with the latest value printed after it. The line is `ink-2`; the latest point is a `lume` dot.
- **Tapping a station row** opens its card, as the build spec describes: 48-hour line charts for wind, waves and water temperature, each its own small chart with its own axis and never two on one axis. Each has a table. The latest value is labelled on each.

### C2. Wind direction, last 48 hours

Replaces the sentence in "Wind, last 48 hours", and keeps it as the summary.

- A strip of 48 cells, one per hour, oldest on the left. Hours with wind from the north or east (the hours the upwelling rule counts) are filled `viz-4`; the rest `surface-3`. Each cell carries a small direction arrow.
- Under the strip, the count in words: "9 of 47 hours from the north or east", and the station's name.
- Tapping a cell shows the hour, the direction and the speed.
- Hours with no reading are left empty and outlined, and counted in the sentence ("1 hour missing").

### C3. Break depth across the coming days

On "Temperature at depth", when the lake model has forecast profiles:

- A line of the break's middle depth for today and each forecast day up to `forecast_horizon_days`, with the depth axis pointing down. The break range is a shaded band around the line.
- The trip date is marked with a `lume` dot and its value. Forecast days are labelled "forecast" in the source line.
- This covers the build spec's "for a future trip date, show today's break beside the forecast break".

### Part C acceptance

- Grand Haven today: every station row has a sparkline, the wind strip shows 48 cells with the right count, and the break trend shows today plus the forecast days the cache holds.
- A station with missing hours draws gaps, not joined lines (a test with a fixture that has a gap).
- Screenshots at 390px in all three themes are attached to the pull request.

---

## Part D: your log

These charts go on My data and Trip history, the screens the build spec lists. Build them as part of those screens if they don't exist yet. Everything here is private to the signed-in angler and comes from their own passes.

### D1. Progress to personal results

A Meter per port the angler has fished, in one panel titled "Your own results". The fill is `viz-4` until the port reaches the threshold, then `lume` with a check icon and "Your own results count here". Each row: "Grand Haven · 14 of 20 passes", with the remainder in words ("6 more passes before your own results count here"). The count follows the personal results stage's own selection (this port and its neighbours, within a month of today), and the threshold is `min_personal_passes` from `thresholds`, never a number in the screen code.

### D2. Hits by lure type

Ranked horizontal bars, one per lure type the angler has logged, longest first.

- The bar length is hits per hour, the same measure the personal results stage uses. Every bar is labelled with its counts: "Flasher and fly · 9 hits in 31 passes, 14.5 h".
- All bars are `viz-4`. Lure types under `min_option_passes` get the hatch and "few passes".
- Read the numbers from the `personal_results` view, so the chart and the engine agree.
- Filters above the chart, in one row: port (All or one) and month (All or one), as ChoiceTiles or a select. Changing a filter never repaints the remaining bars a different colour.

### D3. Depth and speed that produced hits

A HeatGrid with rows as the `personal_results` view's depth bands and columns as its speed bands. Each cell's colour is its hits per hour on the `viz` ramp, and each cell prints "hits/passes".

- Cells under `min_option_passes` are hatched. Empty cells are `surface-1` with no number.
- It uses the same port and month filters as D2.
- Above it, in one sentence, the cell with the most hits, with its counts. It never says "best" unless the port has passed the personal-results threshold.

### D4. Season at a glance

A column chart with one column per trip, on a date axis. The column height is passes in `viz-2`, and a narrower inner bar (half the width, centred) on the same axis shows hits in `viz-5`. Both are counts, so one axis is right. A small legend (Passes, Hits) sits under it, and the totals in one line ("9 trips · 72 passes · 18 hits"). The latest trip is labelled "hits/passes" above its column. Every other date label shows, to avoid crowding. Tapping a column opens that trip.

### D5. Trip timeline

On a trip's detail screen:

- A row per line (named as logged), along the trip's clock time.
- Each pass is a bar from start to end in `viz-3` (Red light: `viz-4`), labelled inside with its lure type in `label-sm`, `lume-ink`, when there's room.
- Fish landed are filled `lume` dots ringed in `surface-2`; hits that were lost are `lume` rings with an empty centre. Shape tells them apart, not colour alone. A legend under the chart names both, plus the probe tick.
- The panel header shows the trip date and port on the left, and "5 hits 3 landed" on the right in the data face.
- Probe readings are small ticks above the rows. Tapping one shows depth, temperature and speed.

### Part D acceptance

- With the seeded test angler's log, My data shows D1 to D3 and Trip history shows D4. A trip shows D5.
- Every rate on these screens shows its counts, and the D2 and D3 numbers match the `personal_results` view (a test compares them).
- An angler with no passes sees one plain line per chart ("No passes logged yet") and no empty axes.
- Screenshots at 390px in all three themes are attached to the pull request.
