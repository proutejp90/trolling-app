# Home: answer first, then Start a trip (H1·C)

One build step for Claude Code, on its own branch, in one pull request with the acceptance list below as a checklist. Record every choice this doc leaves open in DECISIONS.md.

The phone Home has the right parts in the wrong order and at the same weight. The port, day and fish pickers and a "no readings" card come before the answer. After the answer come ten blocks that all look alike. There is no way to start a trip from Home. This doc puts the answer first, adds **Start a trip** as the screen's one lume button, and sets everything else in two quieter groups. Every block sits on a tight grid.

Design reference: the owner's canvas "Conditions Recommender: Data Viz Designs" (https://claude.ai/artifact/H4jwQeTpmC16qA7T5M577k). The owner picked these boards on 3 December 2026:
- "Home · H1·C, tight grid, trip card E2" (the whole page, `docs/home-h1c/home.png`, and with both grids, `docs/home-h1c/home-grids.png`).
- "Home · T1 with a little ember", version E2 (`docs/home-h1c/trip-card-ember.png`).
- Home as it was before this step: `docs/home-h1c/home-before.png`.

Where this doc and a board differ, this doc wins. The boards use made-up spread data.

## Prompt to paste into Claude Code

Read `CLAUDE.md`, then `design-system/waterline/README.md`, then `docs/HOME-H1C.md`. Build it on its own branch. Run `npm run lint`, `npm run typecheck` and `npm test`, then `npm run build:e2e` and `npm run test:e2e`. Open a pull request with the acceptance list as a checklist, and test it in Night, Day and Red light at 390px and 360px.

## What stays the same

- The engine, the rules, the agent, every API and every stored key.
- The first visit to Home ("Get setup"), and the questions that show before the answer.
- Home from 1024px stays the phone Home, centred (PR #133). This doc applies at every width.
- The sections hidden by `HOME_HIDDEN` stay hidden (Why the app thinks so, Speed by lure type, Good to know, Ask about today).
- The Ask Waypoint button at the foot of the screen.
- Glass, the three themes, 48px targets, AA contrast, one `h1`, one lume button.

## 1. Order, top to bottom

1. Top bar (unchanged, but the logo now links to Home; section 8).
2. **Trip card**: where, when and what (section 2).
3. **The answer card**: the AI summary, then Run this today (section 3).
4. **Start a trip** (section 4).
5. Section label "On the water now", with **Full conditions** on the right. Then the **water card** (section 5).
6. Section label "Go deeper". Then the **Go deeper list** (section 6).
7. Privacy.

These leave Home or move:
- The port dropdown, the Change button, the day strip and the fish chips move into the trip card. The day strip opens from it (section 2).
- The separate "Today at Muskegon" brief card moves into the top of the answer card.
- The "no readings" text moves into the water card.
- The confidence chip becomes a quiet line in the answer card.
- You said and **Change conditions** become the "From …" line with Edit, inside the answer card.
- The Forecast toggle becomes a row in the water card.
- Season notes, Water column, Lure details and **Fishing reports** become the Go deeper list.
- The boat row ("Default · 4 lines · Set up my rods") folds into Start a trip.

Nothing Home shows today is removed. Every screen and panel it links to stays one tap away.

## 2. Trip card

One glass card, 12px side padding, two parts split by a `--glass-hair` line.

**Where and when** (one 56px row on the card's six columns):
- Column 1: a 36px rounded tile with the map pin. When the port is the angler's home port (`boat.default_port`), the tile is `ember-soft` and the pin is `ember-text`. Otherwise the tile is the sonar tint and the pin is `sonar`.
- Columns 2 to 5: the port name in `title-3` (20px, bold), with a small **Home port** tag after it when it is the home port: `ember-text` on `ember-soft`, 11px, 600, 20px tall. Under the name, in `small` and `ink-2`: the day and the time of the last update, "Today, Wed Oct 14 · 10:02 AM" (or "Thu, Oct 15 · 10:02 AM").
- Column 6: a chevron in `ink-3`.
- The whole row is one button. It opens a sheet with today's port choice and the existing `DayStrip`, with Today first. The Your time pill and date input follow the strip there as they do now, when the day isn't today.

**Fish** (12px above and below):
- A segmented control across all six columns: one `radiogroup` with a segment per target the season offers (Chinook, Brown trout, Lake trout today), equal widths, 44px segments in a 4px-padded track. The values and behaviour are `TargetPicker`'s; only the look changes.
- Unselected: `ink-2` text and the target's colour swatch (8px square).
- Selected: a light fill (`rgba(255,255,255,.14)` with a 1px inset edge, as a Waterline addition) and `ink` text, with a check in `ember-text` in place of the swatch. **Never lume**: lime belongs to Start a trip.
- There are always three targets today (`TARGETS`). At 360px the three fit with names in full. If a fourth is ever added, the track scrolls sideways with a fade at the right edge, like the day strip; names are never cut.
- The season's rules line (`TargetsLine`) moves into Season notes (section 6).

## 3. The answer card

One `.wl-glass-panel`, 12px padding, a slightly brighter edge than the other cards. Top to bottom:

1. **Today at Muskegon** (the brief, from `BriefCard`): the heading as a `label` on the left ("Today at Muskegon", or "Thursday at Muskegon"), and on the right the source tag it shows today ("AI summary" with the sparkle, or "From the readings"). Under it, the brief's text in `body` (16/22), cut at **three lines** with an ellipsis. When it is longer, **More** in `lume-text` (48px target) shows the rest in place, and **Less** folds it back; the choice isn't remembered. Then a `--glass-hair` line. While the brief loads, its existing loading line shows here. The brief's rule chips stay hidden with Why.
2. **Run this today** as the page's `h1` (26px, bold, 12px above). On a day that isn't today it reads "Run this on Thu, Oct 15", as now.
3. **Confidence** as one line under the title, in `small` and `ink-2`, with the confidence icon: "Low confidence · no live readings yet". The word comes from `CONFIDENCE`; the short reason after the dot comes from the explanation's confidence reason, cut to its first clause. No chip, no amber fill.
4. **Speed and depth**, 12px below, three columns each. Since 14 Dec 2026 each sits in a tile with a line and its bar on its scale: see `docs/RUN-CARD-E4.md`, which replaces any "no bars" here:
   - "Speed at the lure" as a `label` (never just "Speed": anglers read speed off GPS at the boat, which differs), then `spread_speed_mph` as a range in `data` (30px), `lume-text`, unit "mph" at 13px.
   - "Depth" as a `label`, then the spread's depth range, 30px, `sonar`, unit "ft".
   - Both `nowrap`. No bars, no scale and no tinted tiles. The ranges and the scale stay in Water column.
5. **The spread**, 12px below: one 56px row per lure type, split by full-width `--glass-hair` lines:
   - Column 1: the existing lure swatch tile.
   - Columns 2 to 5: the lure type's name (16px, bold) and, for the first, "▲ Top pick" in `lume-text`; under it the colour and lure in `small`, `ink-2`, cut with an ellipsis.
   - Column 6: the line count in `data` (22px) with "lines" under it, right-aligned.
   - A row opens that type's setup in Lure details, as tapping a tile does today.
6. **From …**, a 48px row after a line: "From breezy · clear · 60 ft" in `small` (`ink-2`, with the answers in `ink`), and **Edit** in column 6 (`lume-text`, 600). Edit does what You said's Edit and Change conditions do today. It shows once every question is answered.

## 4. Start a trip

- The screen's one lume button, full width, 56px, with a play icon: **Start a trip**. It opens the log at Start a trip, using the existing start intent (`src/lib/start-intent.ts`), so the wish is kept through a sign-in.
- Under it, a 48px line with 12px text inset:
  - Left, in `small` and `ink-2`: "Your default spread · 4 lines" (the default setup's line count). With no setups: "No rods set up yet".
  - Right: **Edit rods** in `lume-text`, opening the same rods sheet as Start a trip's Edit rods (docs/START-TRIP.md). With no setups it reads **Set up my rods**.
- **Only for today.** A trip can only start today, so Start a trip and its line show only when the day picked is today. On any other day the slot holds a quiet secondary button (glass, not lume), **Back to today**, which picks today. That day's screen then has no lume button, which is fine: there's nothing to start.
- Before a port is picked, Home's lume button is Get setup. Once a port is on screen, Start a trip shows today whether or not the questions are answered (owner, 4 December 2026): before an answer it starts a trip without today's setups.

## 5. On the water now

- The section label row (36px): "On the water now" as a `label` in `ink-2`, 12px in, and **Full conditions** on the right, 12px in (opens Conditions, as now).
- One glass card, 12px padding:
  - Wind, Waves and Water as three tiles, two columns each, 80px tall: the `label`, the value in `data` (24px), and the source or "No reading" in `small`, `ink-3`. Same values and rules as `WaterNow` today.
  - **When all three have no reading**, the tiles don't show. One 48px line takes their place, with the readings note in it: a clock icon and "No buoy readings yet · checked 10:02 AM" in `small`, `ink-2`. When one or two have readings, all three tiles show.
  - Under them, the readings note in `small`, `ink-3`, 12px above and below: what the "no readings" card says today, cut to one or two lines ("Muskegon's buoy hasn't reported for this time. Checked 10:02 AM."). With fresh readings, the note says only when they're from.
  - **Forecast** as a 56px row after a line: "Forecast" (16px, bold), the existing summary line under it, and a down chevron in column 6. The row opens and closes the existing forecast in place, remembered like today's toggle.

## 6. Go deeper

- The section label row: "Go deeper".
- One glass card holding one list of 56px rows, split by full-width lines. Each row: a 36px icon tile in column 1, the title (16px, 600) and a one-line summary in columns 2 to 5, a chevron in column 6:
  1. **Water column**: "Where 60–80 ft sits today" (the depth range). Opens the existing chart in place.
  2. **Lure details**: "Colors, lures and how to run them". Opens the existing panel in place.
  3. **Fishing reports**: "What's working near Muskegon". Goes to the reports screen, as the button does today.
  4. **Season notes**: the season's short line ("Chinook rules and what's open"). Opens `SeasonNote` in place, with the targets line.
  5. **My boat**: the setup the spread is built from ("Your default spread · 4 lines", or "No rods set up yet"). Goes to the My boat screen. Added by the owner Dec 3 2026: it is the one way to the rods and setups that is there every day, and before the questions are answered Go deeper shows this row alone.
- **Two kinds of row, two chevrons.** A row that opens in place has a down chevron, which turns up when open; its open state is kept in the existing `home-*-open` keys. A row that goes to another screen (Fishing reports, My boat) has a right chevron. The Forecast row in the water card opens in place, so it has the down chevron too.

## 7. The grid

- **Page**: six columns, 12px margins, 12px gutters. Every block starts and ends on a column edge.
- **Cards**: 12px padding and their own six columns, 12px gutters. Icons and swatches sit in column 1, names in 2 to 5, counts, Edit and chevrons in 6. Halves are 3 and 3; thirds are 2, 2 and 2.
- **Rows**: list rows are 56px; text lines (From …, your spread, Privacy) are 48px. Blocks are 12px apart. A section label row is 36px.
- **Text inset**: text outside a card (section labels, your spread, Privacy) starts 12px in, on the cards' inner edge, so text lines up down the page.
- Dividers run the full width inside a card, never broken by gutters.
- At 360px nothing spills sideways; names cut with an ellipsis before anything wraps.

## 8. The logo goes Home

The Waypoint logo in the top bar is a link to Home (`/`). Since Dec 2026 every screen's bar shows it (DECISIONS, "The logo on every screen"). Its target is at least 48px tall, its accessible name is "Waypoint, Home", and it shows focus like the bar's other controls. It is built in this doc's pull request.

## 9. Colour

- **Lime**: Start a trip (the one lume button), the speed, Top pick, and text links.
- **Sonar blue**: depth.
- **Ember**: only what's yours. On this screen: the home port's pin and tag, and the check on your fish. Small marks, never fills or buttons (docs/WATERLINE-2.md).
- Everything else is ink on glass. Status still pairs colour with a word or icon.

## 10. New words

"Home port", "Go deeper", "Your default spread · 4 lines", "No rods set up yet", "From …", "Low confidence · no live readings yet" (the pattern: confidence word, then its short reason), "Waypoint, Home" (the logo link's name), "Speed at the lure", "Back to today", "More" / "Less" (the brief), "No buoy readings yet · checked 10:02 AM".

## 11. Acceptance

- [ ] On the phone, the order is: top bar, trip card, the answer card, Start a trip, On the water now, Go deeper, Privacy.
- [ ] At 390 × 844, the trip card, the answer card and Start a trip are on the first screen with Muskegon's test data.
- [ ] The trip card's row opens the port and day sheet; changing either updates the answer as today.
- [ ] Fish is one radio group; the selected segment has a light fill and an ember check, never lime.
- [ ] The pin and Home port tag are ember only when the port is the home port.
- [ ] The brief opens the answer card with its source tag; no separate brief card remains.
- [ ] Confidence is a line with its icon and word, not a chip.
- [ ] Speed and depth show without bars, labelled "Speed at the lure" and "Depth"; the spread rows open Lure details.
- [ ] The brief cuts at three lines, with More and Less when it is longer.
- [ ] From … with Edit replaces You said and Change conditions.
- [ ] Start a trip is the only lume button after an answer, and opens the log at Start a trip, also after a sign-in.
- [ ] On a day that isn't today, Start a trip is gone and Back to today (glass) picks today.
- [ ] Edit rods opens the rods sheet; with no setups the words read "No rods set up yet" and "Set up my rods".
- [ ] The water card holds the three tiles, the readings note and the Forecast row; with no readings at all, one line replaces the tiles.
- [ ] Rows that open in place have a down chevron; Fishing reports has a right chevron.
- [ ] Go deeper holds Water column, Lure details, Fishing reports, Season notes and My boat; open states are remembered. Before a setup, Go deeper holds My boat alone.
- [ ] Every block and row sits on the page and card grids (a layout test checks left edges at 390px and 360px).
- [ ] The logo links to Home, with a 48px target and the name "Waypoint, Home".
- [ ] Nothing spills sideways at 360px or at 150% zoom.
- [ ] Night, Day and Red light all pass AA, including ember text on ember-soft.
- [ ] `HOME_HIDDEN` sections stay hidden.

## 12. Open questions

- **A GPS speed.** Anglers steer by GPS speed at the boat, and the app has no figure for the difference at the lure (no current data). Later, a line under Speed at the lure could say "About 2.4 mph on GPS" once the app knows the current. Not in this step.

- **What the trip card opens.** A sheet with the port and day is the placeholder. The alternative is opening in place, under the row.
- **The time on the date line.** It shows the last update time. If there is no update yet today, it shows nothing after the day.
- **Day contrast for ember.** Ember text on ember-soft in Day needs checking; if it falls under 4.5:1, use the Day `ember-text` (#b23c00) already in the tokens.
- **The confidence reason.** Cutting the explanation's reason to its first clause may read badly for some rules. A short reason per confidence level is the fallback.
