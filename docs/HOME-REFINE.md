# Home, refined: one grid, three corner sizes, quiet colour

Written 2026-11-30 from the owner's pick, "Option C refined", on the design canvas "Conditions Recommender: Data Viz Designs" (boards "Home · Option C refined" and its "6-column grid overlay"). Pictures: `docs/home-refine/`.

This changes how the phone Home looks. It doesn't change what Home shows or the order set by `docs/HOME-TOP.md`, except for the two moves in section 4. The desktop dashboard is out of scope.

## Why

On today's Home, rows don't share edges, there are about six different corner sizes, and colour is spread across tiles, chips and borders. The owner asked for less rounding, aligned edges and less colour noise, with colour kept in the speed and depth.

## 1. Grid

- Below 1024px, Home sits on **6 columns with 12px outer margins and 12px gutters**. At 390px wide, each column is 51px.
- Every top-level row spans the full grid: the app bar, the port row, the day strip, Fishing for, advisories, the brief, every card and the tile rows. At 390px that's x = 12 to 378.
- Rows split only on column edges:

| Row | Split |
| --- | --- |
| Day strip | 6 buttons, 1 column each |
| Fishing for | 3 options, 2 columns each |
| On the water now | 3 tiles, 2 columns each |
| Speed and depth, inside Run this today | 2 halves, split on the card's centre line |

- **Inside a card**, all text starts 16px in from the card's edge. Labels outside cards ("On the water now", "Targets") start at the 12px margin, with no extra indent.
- Vertical rhythm: 12px between top-level rows; inside a card, 12px top and bottom padding per row, rows split by a hairline (`--glass-hair`).

## 2. Corners

Three sizes on Home, and no fully round shapes except status dots.

| Size | Token (new, Home only) | Used for |
| --- | --- | --- |
| 16px | `--radius-card` | Glass panels: Run this today, the brief and digest, the closed panels, the Forecast toggle, question panels |
| 12px | `--radius-tile` | The app bar, the advisory row, On the water now tiles |
| 8px | `--radius-control` | Day buttons, Fishing for options, every chip (freshness, meta, Top pick, low confidence, rule chips), lure pictures, the round icon buttons become 8px squares |

Add the three tokens to `src/styles/waterline-additions.css` under a Home scope (`.home-top`) with the owner's approval noted, and use them in `src/styles/home.css`. Waterline's own `--radius-md` and `--radius-lg` stay as they are for the other screens.

## 3. Colour

Colour carries meaning only. On Home:

- **Lume:** the selected day, the selected Fishing for option's edge and check, "Top pick", the speed dial's band and the links ("Full conditions", "Why this setup"). Nothing else.
- **Sonar:** the depth column's lure band.
- **Status:** the freshness chip when stale (warn), the advisory (alert), and low confidence. Each keeps its icon and words.
- **Ember:** the angler's own time, unchanged (a dot only).
- **Species squares:** one 8px square per species, beside its name. These are the only new colours (section 6).
- **Tiles and chips are neutral glass.** No tinted tile backgrounds, no coloured borders, no coloured numbers. Numbers are ink, units ink-2.

## 4. Row by row

Order as in `docs/HOME-TOP.md`, with two moves: Fishing for stays directly under the day strip, and the season's Targets line moves out of the season row to sit with it (4.4).

### 4.1 App bar (`AppBar`, `.wl-topbar`)

- 12px corners (was a pill), flush with the 12px margins in every theme. At Night it still floats as glass; in Day and Red light it still runs full width, now with 12px corners on its lower edge only.
- Contents unchanged: the Fathom wordmark, Log, the theme control.

### 4.2 Port row (`.home-bar`)

- Unchanged, except the freshness chip (`.home-fresh`) gets 8px corners.

### 4.3 Day strip (`DayStrip` in `.home-strip`)

- Six equal buttons, one per column, with no scrolling and no fade mask. The buttons are Today plus the next four days, then **Other**, which opens the date field for any later day.
- Each button keeps the weekday over the date number (`.wl-day`), 48px tall, 8px corners. Selected: lume fill (unchanged).

### 4.4 Fishing for and Targets (`TargetPicker`, `SeasonNote`)

The board draws the fish as one quiet line at the top. Today's app has two fish rows: the **Fishing for** choice (Chinook, Brown trout, Lake trout, `TargetPicker`) and the season's **Targets** chips in `SeasonNote`. They split like this:

- **Fishing for** stays the interactive row under the day strip, redrawn in the quiet style.
  - Three equal 48px options (2 columns each), neutral glass, 8px corners. Each shows its species square and name.
  - Selected: a 1.5px lume edge and a check icon, ink text, no lume fill. It keeps `role="radio"` and `aria-checked`.
- **Targets** (the season's species list) becomes the quiet line the board shows: the label "Targets", then each species as an 8px square and its name, 13px semibold, on one line, no boxes.
  - It sits directly under Fishing for, so all the fish information is at the top.
  - The rules line and its details stay where they are in the season row.
  - The screen-reader sentence (`data-season-targets`) is unchanged.

### 4.5 Advisories (`AdvisoryRow`)

- 12px corners. Otherwise unchanged.

### 4.6 Brief

- The conditions brief from `docs/AI-SUMMARIES.md` follows this spec's corners and spacing: a 16px card, 8px badge and chips.

### 4.7 Run this today (`AnswerShell`, `AnswerBody`)

No boxes inside the card. From top to bottom:

1. **Header strip:** "Run this today" and the confidence chip (8px).
2. **Speed and depth (`.home-big`):** two halves of the card split by a hairline on the card's centre line, with no inner tiles. Each half has 12px top and bottom padding and 16px sides, and contains:
   - **Speed:** the label "Speed", with the dial top right (64 × 44px). The dial is a 1–4 mph arc in a quiet track, with the speed range as a lume band. Under the label, the range in 32/36 Barlow Condensed with "mph", then "At the lure · 1–4 scale".
   - **Depth:** the label "Depth", with the water column top right (24 × 44px). The column runs from the surface to the water depth, with the lure depth as a sonar band and the break as a dashed line. Under the label, the range with "ft", then "Above the {break} ft break". With no break it reads "{water} ft of water". With neither, the line is left out.
   - The dial and the column are `aria-hidden`; the number and the line under it are the text. Both graphics take their numbers from the same values as the text, and add none.
3. **Meta (`data-answer-meta`):** today's sentence becomes chips: lines, break, water depth. Neutral, 8px, 28px tall, wrapping as needed.
4. **Your spread (`.home-spread`):** a label row, then one full-width row per lure type, split by hairlines. Each row is the 44px lure picture (8px corners), the type with Top pick, the finish, the lure, and the line count on the right. Each row is still a button that opens that lure.
5. **Footer:** the rules line and "Why this setup", unchanged.

### 4.8 On the water now (`WaterNow`, `.home-now-tile`)

- Three tiles, 2 columns each, 12px gaps, 12px corners (was 22px). Contents unchanged.

### 4.9 The rest

- The Forecast toggle, You said, and the closed panels (Water column, Why the app thinks so, Lure details) get 16px corners. Their round chevron buttons become 8px squares, still 48px.

## 5. What not to change

- No new numbers or words beyond the two sub-lines in 4.7 and the Targets line in 4.4. Both sub-lines restate values already on the card.
- Every tappable thing stays at least 48px.
- One lume (primary) fill on the screen: the selected day.
- Three themes. Day and Red light use the same corners and grid; the species squares use Red light's ink there (section 6).

## 6. New colours: species squares

These are Waterline additions, so they need the owner's approval, as for the sky colours. Add them to `src/styles/waterline-additions.css` as `--fish-*` and name them in `tests/waterline-additions.test.ts`.

| Species | Night and Day | Red light |
| --- | --- | --- |
| Chinook | #9fb4ff | Red light ink |
| Coho | #c9a6ff | Red light ink |
| Steelhead | #ff9eb5 | Red light ink |
| Brown trout | #e0b070 | Red light ink |
| Lake trout | #a8c4b8 | Red light ink |

They're kept clear of lume, ember, sonar and the status colours. A square never stands alone: the name always sits beside it. In Red light every square is the same red, and the names carry the meaning.

## 7. Acceptance

- At 390px and 360px, in Night, Day and Red light, a Playwright check reads the left and right edge of every top-level Home row and finds each on the grid (within 1px):
  - every row spans the full grid;
  - the day buttons sit on the 6 column edges;
  - Fishing for and the now tiles sit on the 2-column edges;
  - the speed and depth hairline sits on the card's centre line.
- A check reads `border-radius` on every Home element that has one and finds only 16, 12, 8 (or a status dot's full round).
- No tinted backgrounds or coloured borders on Home tiles and chips: a check reads computed colours against the allowed list in section 3.
- The design lint passes (no hex outside the additions file), and `node scripts/contrast.mjs` passes in all three themes.
- Screenshots at 390px in all three themes are attached to the pull request, next to the board.
- Every existing Home test still passes, updated only where it reads a class or a radius this spec changes.

## Open for the owner

1. **Fish rows.** The board shows one fish line at the top. Since the app now has the Fishing for choice there, this spec puts Fishing for first (redrawn quietly) and the season's Targets line right under it. Confirm, or say if the Targets line should go.
2. **Species colours.** Approve the five colours in section 6.
3. **Day strip.** Six buttons means Today plus four days and Other. Days 5 to 7 move behind Other. Confirm.

## Added 2026-12-01: motion on what opens and closes

The owner asked for "nice interaction design transitions on anything that opens or closes". Everywhere in the app, not only Home:

- **Panels** (`Collapsible`, the Forecast toggle, Water column, Why the app thinks so, Lure details, and the desktop's "Show as a table") grow from nothing and fade in over 220 ms, and shrink and fade out the same way. Their chevron turns with them.
- **The port picker and the date field** on Home, and **the log's edit rows**, slide open and closed the same way.
- **The theme menu** drops in a few pixels and fades, and back out.
- **Every `<details>`** (the season row, chart tables, the profile's readings) grows and fades where the browser supports it, and opens at once where it doesn't.
- **Dialogs** (the lure zoom) fade and settle in over a fading backdrop.
- **Small things that appear** (an evidence tag's explanation, a chart bar's figure) fade and rise into place.
- **Closed content is gone,** not just invisible: off the page, out of the tab order and out of what a screen reader reads, as before.
- **With reduced motion nothing moves**; everything opens and closes at once.

The pieces: `src/components/ui/reveal.tsx` (`Reveal` and `useReveal`), and the motion rules at the foot of `src/styles/globals.css`.

## How this phase built it

| Piece | Where |
| --- | --- |
| The three corner tokens, the species colours, the app bar's corners on Home | `src/styles/waterline-additions.css` (tested in `tests/waterline-additions.test.ts`) |
| Grid, corners, Fishing for, Targets, the answer card | `src/styles/home.css` |
| Species colour by name | `src/lib/fish.ts` |
| Fishing for and the Targets line | `src/components/quiz/target-picker.tsx` |
| The dial, the column and the depth line, worked out | `src/lib/home-top.ts` (`speedDial`, `depthColumn`, `depthLine`), tested in `tests/home-top.test.ts` |
| The answer card | `src/components/quiz/home-answer.tsx` |
| Grid, corner, colour and motion checks | `e2e/home-refine.spec.ts` |

Where the build differs from the text above, and why:

- **The app bar.** Today's app floats the bar as glass in every theme, and runs it full width only when glass is off. On Home it now has 12px corners wherever it floats, and stays the flat full-width bar when glass is off.
- **The depth line says where the lures run against the break.** "Above the {break} ft break" is true only when the spread sits above it; in summer the spread usually starts at the break and runs below. So the line reads "Above", "Below" or "Across the {break} ft break", from the same numbers. The break is the one the water column draws (a probe, a buoy's profile or the lake model); a break the angler typed is not drawn there, so with only that, the line falls back to the water depth or is left out.
- **The column's scale.** It runs to the water depth; with no water depth, to a quarter past the deepest number on the card.
- **Rule chips on the brief** keep their code in lume, as the AI summaries spec draws them; and a pressed thumb keeps its lume edge. Both mark a choice the angler can act on. Owner to confirm.
- **The chevron squares** are 36px drawn squares inside a 56px header button; the button is the touch target.
- **Days 5 and 6** sit behind Other on the phone. The desktop keeps seven days.
