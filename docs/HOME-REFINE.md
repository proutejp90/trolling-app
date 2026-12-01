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

- **Lume:** the selected day, the selected Fishing for option's edge and check, "Top pick", the speed half of Run this today (4.7) and the links ("Full conditions", "Why this setup"). Nothing else.
- **Sonar:** the depth half of Run this today (4.7).
- **Status:** the freshness chip when stale (warn), the advisory (alert), and low confidence. Each keeps its icon and words.
- **Ember:** the angler's own time, unchanged (a dot only).
- **Species squares:** one 8px square per species, beside its name. These are the only new colours (section 6).
- **Tiles and chips are neutral glass.** No tinted tile backgrounds, no coloured borders, no coloured numbers. Numbers are ink, units ink-2. The one exception is the speed and depth halves of Run this today (4.7, updated 2026-12-01).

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
2. **Speed and depth (`.home-big`), updated 2026-12-01:** Option A's coloured cards, kept as the two halves of the card split by a hairline on its centre line, so they stay on the grid. Board: "Home · Option C refined, with A's coloured speed and depth" (picture: `docs/home-refine/home-refine-speed-depth-390-night.png`). The halves have no inner tiles. Each half has 12px top and bottom padding and 16px sides. From top to bottom:
   - **A tint** over the whole half. Speed uses lume and depth uses sonar, each as a gradient from about 20% at the top left to about 5% at the bottom right. There are no coloured borders.
   - **The label** ("Speed", "Depth"), in ink.
   - **The range,** in 32/36 Barlow Condensed with its unit. Both are in the half's colour: `--lume-text` for speed, `--sonar` for depth. They're on glass, so use the on-glass text colours where Day and Red light have them.
   - **A scale bar**, 6px tall with 3px corners. Its track is the quiet glass track; its band is the range, in the half's colour.
     - Speed runs from 1 to 4 mph, with "1 mph" and "4 mph" under its ends.
     - Depth runs from the surface to the scale the water column used (the water depth; with none, a quarter past the deepest number on the card), with "Surface" and "{n} ft" under its ends.
   - **The line,** in ink-2: "At the lure" for speed. For depth it's the depth line as built: "Above", "Below" or "Across the {break} ft break", "{water} ft of water", or left out.
   - The bars are `aria-hidden`. The range and the line are the text. The bars use the same values the text does and add no number.

   The dial and the water column graphics are removed from the card. `speedDial` and `depthColumn` become the bars' arithmetic, or are replaced by one `scaleBand` helper; keep the tests on the numbers they give.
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
- No tinted backgrounds or coloured borders on Home tiles and chips: a check reads computed colours against the allowed list in section 3. The speed and depth halves are the one exception: the check expects a lume tint, lume number and lume band on speed, and the same in sonar on depth.
- The speed and depth halves meet on the card's centre line, and each bar's band starts and ends where its range sits on its scale (within 1px).
- Contrast: the coloured numbers pass AA over their tint in Night, Day and Red light (`node scripts/contrast.mjs`).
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
| The scale bars and the depth line, worked out | `src/lib/home-top.ts` (`scaleBand`, `depthScale`, `depthLine`; the speed scale is `SPEED_SCALE` from `src/lib/gauge.ts`), tested in `tests/home-top.test.ts` |
| The answer card | `src/components/quiz/home-answer.tsx` |
| Grid, corner, colour, band and motion checks | `e2e/home-refine.spec.ts` |
| The coloured numbers over their tints | `scripts/contrast.mjs` (the "half" rows) |

Where the build differs from the text above, and why:

- **The app bar.** Today's app floats the bar as glass in every theme, and runs it full width only when glass is off. On Home it now has 12px corners wherever it floats, and stays the flat full-width bar when glass is off.
- **The depth line says where the lures run against the break.** "Above the {break} ft break" is true only when the spread sits above it; in summer the spread usually starts at the break and runs below. So the line reads "Above", "Below" or "Across the {break} ft break", from the same numbers. The break is the one the water column draws (a probe, a buoy's profile or the lake model); a break the angler typed is not drawn there, so with only that, the line falls back to the water depth or is left out.
- **The depth bar's scale** runs to the water depth; with no water depth, to a quarter past the deepest number on the card (the lures or the break), rounded to a whole foot.
- **The depth half's tint in Day is 10%, fading to 3%, not 20% to 5%.** Day's sonar is a dark blue, so its tint darkens the ground under the dark sonar number: at 20% the pair measures 4.0:1 against the worst-case glass, under AA; at 10% it is 4.6:1. Speed keeps 20% in every theme, and depth keeps it at Night and in Red light. The other way to keep 20% is a darker on-glass sonar for Day, which is a palette change for the owner.
- **The board picture `docs/home-refine/home-refine-speed-depth-390-night.png` was not supplied.** The halves were built from the text; `docs/home-refine/built-speed-depth.png` shows them in all three themes.
- **The scale bars' 3px corners** are the one radius on Home outside 16, 12 and 8 (and status dots), as 4.7 draws them; the corner check allows them on the bars alone.
- **A single speed** (the same at both ends) still shows a sliver of band, 2% of the bar.
- **Rule chips on the brief** keep their code in lume, as the AI summaries spec draws them; and a pressed thumb keeps its lume edge. Both mark a choice the angler can act on. Owner to confirm.
- **The chevron squares** are 36px drawn squares inside a 56px header button; the button is the touch target.
- **Days 5 and 6** sit behind Other on the phone. The desktop keeps seven days.

## Added 2026-12-01: Why the app thinks so, on a grid
The open panel was hard to read: reasons were squeezed beside a 96px tag column, a reason with two tags floated out of line with its text, the source chips wrapped unevenly, and the bars and links lined up with nothing. It now sits on the panel's own 6-column grid (12px padding, 12px gutters). Styles are in `src/styles/why.css`.
- **Lead:** the data age chip, the fish line, and the confidence reason at 16/24.
- **Based on:** one input per row, split by hairlines. The label takes columns 1–2, the value 3–4, the source 5–6 with its dot. Depth has no value, so its source takes columns 3–6. The words stay the chip words ("Sky bright · you"), from `basisRows` in `src/lib/chips.ts`.
- **Reasons:** a label with the count. Each reason has its tags on one line and the sentence under them at full width, with a hairline between reasons. Why this setup and Good to know use the same row.
- **What these reasons rest on:** the name in columns 1–2, a 6px bar with 2px corners in 3–5, the count right-aligned in 6. Screen readers hear "Science · 4 of 8 reasons".
- **Actions:** Change conditions and Fishing reports as two equal 48px buttons, three columns each.
- `e2e/home-refine.spec.ts` checks that every kind of cell starts on one edge, the reasons run the full width, and the buttons match, at 390 and 360px.
