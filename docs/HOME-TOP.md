# Home: the answer at the top

One build step for Claude Code, on its own branch, in one pull request with the acceptance list below as a checklist. Record every choice this doc leaves open in DECISIONS.md.

HOME-LAYOUT is built: the Change port pill, the You said row, lure tiles and the Forecast toggle. This doc reorders the phone Home again around how the app is used: an angler at the ramp before dawn asks "can I go?", then "what do I put in the water?", then "why?". So the safety line and the answer go first, today's conditions second, and the evidence last, closed. It changes layout and adds no new number: every figure is one the result already has.

Design reference: the owner's canvas "Conditions Recommender: Data Viz Designs" (https://claude.ai/artifact/H4jwQeTpmC16qA7T5M577k), board "Home · most important first (live data, Nov 30)", drawn from the live site's Muskegon result that morning. Where the board and this doc disagree, this doc wins.

## Prompt to paste into Claude Code

> Read `CLAUDE.md`, then `design-system/waterline/README.md`, then `docs/HOME-TOP.md`. Build it on its own branch. Run `npm run lint`, `npm run typecheck` and `npm test`, then `npm run build:e2e` and `npm run test:e2e`. Open a pull request with the acceptance list as a checklist. Then tell me in plain language what you built, what you left out, and what I should look at.

## What stays the same

- The engine, the rules, the agent and every API.
- The first-visit Home ("Get a starting setup").
- The desktop dashboard from 1024px (a desktop doc follows separately).
- The Conditions step, the log, glass, the three themes, 48px targets, AA contrast, one `h1`, one lume button.
- Nothing the phone result shows today is removed. Some of it moves into closed panels.

## 1. Order, top to bottom (phone, under 1024px)

1. **Top bar:** the port name as a button with a chevron (opens the same port choice as Change port today, which this replaces) on the left. On the right, the data freshness chip: a clock icon and the time of the last update ("2:30 AM"). When the data is stale by the existing `isStale` rule, the chip uses the `warn` tone and reads "Stale · 2:30 AM", so the word carries it, not the colour. Tapping the chip refreshes (it does what Refresh does today, and Refresh leaves the controls row).
2. **Day strip:** the existing `DayStrip`, unchanged, scrolling sideways with a fade at the right edge when it doesn't fit. The Your time pill and date input follow it as they do now, only when the day isn't today.
3. **Advisory:** each active NWS alert as one tappable row on its solid `alert-soft` ground: a warning icon, the headline in `alert` and bold ("Small Craft Advisory"), and under it the end time and office ("Until 4:00 PM today · NWS Grand Rapids"), with a chevron. Tapping opens the full text, as "Read the full text" does today. It's at least 48px tall.
4. **Unanswered questions:** if any question is still open, its panels show here, above the answer, as today. The answer card below waits for them as the result does today.
5. **Run this today** (the answer card, section 2).
6. **On the water now** (section 3).
7. **Forecast:** the existing toggle, closed by default, unchanged.
8. **Targets:** the existing season chips row and its rules line, unchanged, moved here from the top.
9. **You said:** the existing row with Edit, moved here (only once every question is answered).
10. **Closed panels,** each a `Collapsible` remembered on the phone like the Forecast toggle (`home-*-open` keys), in this order:
    - **Water column:** the existing chart. Summary: "Spread at 25–37 ft, just above the break at 39–42 ft" (from the same numbers the chart uses; when there's no break: "Spread at 25–37 ft").
    - **Why the app thinks so:** the evidence counts and top reasons. Summary: "8 reasons: Lore 6, Science 2, Reports 1" (counts from the explanation, largest first).
    - **Lure details:** the speed by lure type chart, the setup cards (colours, lures, why this setup), the notes, How to run it, the last report and Good to know, in their current order. Summary: "Colours, lures and how to run them".

`PlanPanel` and `LureTiles` leave the phone Home: everything they showed is in the answer card. The gauge stays on the desktop dashboard.

## 2. Run this today

One `.wl-glass-panel` in three clearly separate segments, each with its own `label` heading so the eye can find speed, then lures, at a glance:

- **Header strip:** "Run this today" as the page's `h1` (`title-2` size), and the confidence chip on the right (the existing `CONFIDENCE` chip with its icon and word). On a day that isn't today, the title reads "Run this on Tue Dec 1".
- **Segment 1, "Speed and depth"** (12px padding):
  - Two inner-glass tiles side by side, 10px apart, radius 18px: "Speed at the lure" (`spread_speed_mph`) and "Lure depth" (the spread's depth range across all setups), each `data-xl` at 36px with its unit ("mph", "ft"), `nowrap`. With one lure type the numbers are that type's own.
  - Under them, a wrapping row of small glass pills in `ink-2`: the line count ("4 lines"), the break when known ("Break 39–42 ft") and the water fished when known ("62 ft of water"). Leave out any pill that has no value.
- **Segment 2, "Your spread"**, after a `--glass-hair` line:
  - One inner-glass card per lure type, in rank order, 10px apart, radius 18px, at least 64px tall. Each card has three parts: a 44px picture of the first setup's finish from `LurePicture` (catalog photo, or its drawn look), rounded 12px; the type name in bold with a "▲ Top pick" pill in `lume-text` on the engine's first setup's card, then the finish name in `ink` and the lure name in `ink-2`; and on the right the line count for that type in `data-md` with "lines" under it in `label-sm`.
  - Tapping a card opens Lure details and scrolls to that type's setup card.
- **Footer strip** on `--glass-strip`: the rules line on the left ("Cold-water rules · surface 46 °F", the same words as the season row) and "Why this setup" (lume text, 48px) on the right, which opens Why the app thinks so and scrolls to it.
- **No setup fits:** the card keeps its header and shows "Nothing in the catalog passes the rules for these conditions." in place of the two segments.

## 3. On the water now

- A `label` row: "On the water now" on the left, "Full conditions" (lume text, 48px) on the right, going to the Conditions step.
- Three inner-glass tiles in one row, equal width:
  - **Wind:** the latest wind from the station the result used (or the forecast's current hour when no station has one), `data-md`, unit "mph" plus the compass point. A 22px sparkline of the next 24 forecast hours (`windSpark`), with a lume dot at now. Sub-line: how it changes by the day's end, from the forecast: "Eases to 6 by 6 PM" when it drops by 3 mph or more, "Rises to 22 by 10 PM" when it climbs by 3 or more, otherwise "Steady". Words describe; they never rate.
  - **Waves:** the forecast range for the next 4 hours in ft, a sparkline of the forecast waves when they exist, and the buoy's latest height as the sub-line when there is one ("Buoy 4.6 ft now").
  - **Water:** the surface water temperature the result used, unit "°F", with "Air 35°, 20% rain" as the sub-line from the forecast's current hour.
- A tile with no value shows "—" and "No reading", never a guess.
- On a day that isn't today the heading is "On the water, Tue Dec 1" and the tiles show that day's forecast for the chosen time, without a buoy line.

## 4. Details

- **Spacing:** 12px between blocks.
- **Headings:** "Run this today" is the only `h1`. The section labels are `label`, not headings; the closed panels keep their `h2`.
- **Focus:** after the port changes, focus goes to the `h1`.
- **The lume button:** the selected day in the strip is the screen's lume control, as now; nothing new is lume-filled.
- **New words:** only those in this doc ("Run this today", "Run this on", "Lure depth", "lines", "of water", "Why this setup", "On the water now", "On the water,", "Full conditions", "Eases to", "Rises to", "Steady", "Buoy", "now", "No reading", "Water column", "Spread at", "just above the break at", "Lure details", "Colours, lures and how to run them", "Stale").

## Acceptance

- On a 390 × 844 phone, with all questions answered: the top bar, day strip, advisory (when there is one), the whole "Run this today" card and the "On the water now" tiles are all on the first two screens. A Playwright test checks that the tiles' bottom is above 1100px.
- Every number on the answer card and the tiles equals the one the result or conditions already give for the same fixture (a test compares them, including the dashboard's).
- With an unanswered question, its panel shows above the answer card.
- Tapping a spread row opens Lure details at that type's card; "Why this setup" opens Why the app thinks so.
- The freshness chip says "Stale" in words when the data is stale, and refreshes when tapped.
- Each closed panel remembers its state after a reload.
- Nothing the phone result showed before is missing (a test lists the result's sections before and after).
- Screenshots at 390px in Night, Day and Red light, all panels closed and with Lure details open, in `docs/home-top/`.
- `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e` pass.

## Open for the owner

- **The gauge** leaves the phone; the two big numbers say the same faster. Say so if you want the arc back in the answer card.
- **Wind tile source:** the buoy's latest wind or the forecast's current hour. This doc uses the buoy when there is one, because it's measured.
