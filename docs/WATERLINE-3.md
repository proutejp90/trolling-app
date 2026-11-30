# Waterline 3: glass in every theme, and a desktop dashboard

Two build steps for Claude Code, one branch and one pull request each, in this order. Each pull request carries its part's acceptance list as a checklist. Record every choice this doc leaves open in DECISIONS.md.

WATERLINE-2 (parts A–C) and the Forecast board are built: ember, sky colours, Night glass, the floating top bar at Night, glass on every angler screen at Night, and the line-and-area wind chart. This doc changes two things the owner decided after reviewing them:

- **Part A:** glass in Day and Red light too, not only at Night.
- **Part B:** from 1024px wide, the result becomes a desktop dashboard.

Design reference: the owner's canvas "Conditions Recommender: Data Viz Designs" (https://claude.ai/artifact/H4jwQeTpmC16qA7T5M577k). Boards: "Forecast · glass, Day", "Forecast · glass, Red light", "Desktop dashboard (neutral glass)", "Desktop dashboard · glass, Day", "Desktop dashboard · glass, Red light" and "Desktop dashboard · 12-column grid overlay". The canvas needs the owner's sign-in, so this doc spells out every value. Where the two disagree, this doc wins.

## Prompts to paste into Claude Code

Part A:

> Read `CLAUDE.md`, then `design-system/waterline/README.md`, then `docs/WATERLINE-3.md`. Build Part A only, on its own branch. Run `npm run lint`, `npm run typecheck` and `npm test`, then `npm run build:e2e` and `npm run test:e2e`. Open a pull request with Part A's acceptance list as a checklist. Then tell me in plain language what you built, what you left out, and what I should look at.

Part B: the same prompt with "Part B", after Part A is merged.

## What stays the same

- The engine, the rules, the agent, every API and every word on every screen.
- Night looks exactly as it does now.
- The app never judges conditions. No colour, word or icon says calm, rough, good, bad, safe or unsafe.
- NWS advisories, data marks (lines, bars, dots, zones) and the one lume button stay solid in every theme. Only surfaces are glass.
- 48px tap targets, AA text contrast in all three themes, status never by colour alone.
- Glass still turns off, falling back to that theme's flat surfaces, for `prefers-reduced-transparency: reduce`, `prefers-contrast: more`, or a browser without `backdrop-filter`.

---

## Part A: glass in Day and Red light

### A0. Update the rules first

- `CLAUDE.md`: change "Glass is Night only" (or the line WATERLINE-2 added) to "Glass is used in all three themes, from the tokens in `src/styles/waterline-additions.css`."
- The comment at the top of `waterline-additions.css`: same change. Name the three scenes in the list of hex values it holds.
- `scripts/lint-design.mjs` already allows hex in that file; nothing to change there.

### A1. The glass variables per theme

Today `[data-theme="day"]` and `[data-theme="red"]` set every glass variable to the flat surface. Replace those blocks with these values. Night is unchanged and listed for comparison.

| Variable | Night (as built) | Day | Red light |
|---|---|---|---|
| `--glass-panel` | `linear-gradient(180deg, rgb(18 24 30 / .62), rgb(10 14 18 / .55))` | `linear-gradient(180deg, rgb(255 255 255 / .46), rgb(255 255 255 / .24))` | `linear-gradient(180deg, rgb(34 7 6 / .62), rgb(16 3 2 / .55))` |
| `--glass-inner` | `linear-gradient(180deg, rgb(255 255 255 / .07), rgb(255 255 255 / .025))` | `linear-gradient(180deg, rgb(255 255 255 / .48), rgb(255 255 255 / .22))` | `linear-gradient(180deg, rgb(255 122 107 / .06), rgb(255 122 107 / .02))` |
| `--glass-control` | `rgb(255 255 255 / .08)` | `rgb(255 255 255 / .45)` | `rgb(255 122 107 / .08)` |
| `--glass-edge` | `rgb(255 255 255 / .14)` | `rgb(255 255 255 / .90)` | `rgb(255 122 107 / .22)` |
| `--glass-highlight` | `inset 0 1px 0 rgb(255 255 255 / .28)` | `inset 0 1px 0 rgb(255 255 255 / .95)` | `inset 0 1px 0 rgb(255 150 140 / .22)` |
| `--glass-shadow` | `0 10px 30px rgb(0 0 0 / .45)` | `0 10px 30px rgb(15 23 32 / .16)` | `0 10px 30px rgb(0 0 0 / .50)` |
| `--glass-blur` | `blur(28px) saturate(170%)` | same | same |
| `--glass-strip` | `rgb(255 255 255 / .035)` | `rgb(255 255 255 / .28)` | `rgb(255 122 107 / .04)` |
| `--glass-hair` | `rgb(255 255 255 / .10)` | `rgb(5 7 10 / .10)` | `rgb(255 122 107 / .16)` |
| `--glass-track` | `rgb(255 255 255 / .09)` | `rgb(5 7 10 / .08)` | `rgb(255 122 107 / .12)` |
| `--glass-night` | `rgb(0 0 0 / .28)` | `rgb(5 7 10 / .05)` | `rgb(0 0 0 / .45)` |
| `--glass-day` | `transparent` | `transparent` | `transparent` |
| `--glass-yours` | `rgb(255 255 255 / .05)` | `rgb(5 7 10 / .035)` | `rgb(255 122 107 / .05)` |
| `--glass-grid` | `rgb(255 255 255 / .12)` | `rgb(5 7 10 / .12)` | `rgb(255 122 107 / .12)` |
| `--glass-dial` | `rgb(255 255 255 / .08)` | `rgb(5 7 10 / .06)` | `rgb(255 122 107 / .08)` |
| `--glass-dial-edge` | `rgb(255 255 255 / .18)` | `rgb(5 7 10 / .18)` | `rgb(255 122 107 / .18)` |
| `--glass-sheen` | `linear-gradient(135deg, rgb(255 255 255 / .16) 0%, transparent 28%, transparent 72%, rgb(255 255 255 / .06) 100%)` | the same with `.65` and `.35` | the same with `rgb(255 122 107 / .14)` and `rgb(255 122 107 / .05)` |
| top bar variables | floating pill | the same as Night | the same as Night |

The fallback blocks (`prefers-reduced-transparency`, `prefers-contrast`, no `backdrop-filter`) must now cover `[data-theme="day"]` and `[data-theme="red"]` too, setting the flat values that those themes use today.

### A2. The scenes

The same five glows in every theme, with these colours. Night is unchanged.

```css
--scene:
  radial-gradient(120% 22% at 10% 0%,  A 0%, transparent 60%),
  radial-gradient(90% 20% at 100% 25%, B 0%, transparent 60%),
  radial-gradient(100% 22% at 0% 55%,  C 0%, transparent 60%),
  radial-gradient(90% 20% at 100% 80%, D 0%, transparent 60%),
  radial-gradient(100% 18% at 10% 100%, E 0%, transparent 60%),
  BASE;
```

| | A | B | C | D | E | BASE |
|---|---|---|---|---|---|---|
| Night (as built) | #1c2227 | #16201f | #1a1e24 | #171c20 | #161d1e | #050607 |
| Day | #a9c0d3 | #b5d4c3 | #c3c2dc | #adc5d6 | #b5d4c3 | #dde4ea |
| Red light | #220606 | #1c0505 | #1e0606 | #1a0404 | #1c0505 | #000000 |

The Day scene is more tinted than the others on purpose: white glass on an even light page looks like plain white cards, so it needs soft blue-grey, sage and lavender-grey behind it. Keep it muted, and don't add a warm glow (the owner turned one down). Red light stays black and red only, to keep night vision.

### A3. Glass in every theme

- Remove the `:root:not([data-theme="day"]):not([data-theme="red"])` guard from the glass rules (the surfaces, their sheen, the hour cards' radius, the small-text rule and the glass controls), so they apply in all three themes. Where a rule only reads the variables, it needs no other change.
- **Small text on glass** stays `ink-2` in every theme. In Red light `ink-3` measures 4.5:1 on inner glass, too close.
- **The NOW card's** lume edge and ring use `lume-edge` in Day (near-black there), so the edge is visible on white glass.

### A4. Day needs three more things

To read as glass on a light page:

1. **A rim.** Every glass surface in Day gets a 1px outline in `rgb(5 7 10 / .06)`, and an `::after`, `pointer-events: none`, `border-radius: inherit`, with `box-shadow: inset 0 0 0 1px rgb(255 255 255 / .55), inset 0 12px 24px -12px rgb(255 255 255 / .9), inset 0 -10px 20px -14px rgb(15 23 32 / .10)`. That's the bright top edge and soft shade at the bottom that make the glass look thick.
2. **Content above the sheen.** The Day sheen is bright, so make sure everything written on a glass surface sits above its `::before` and `::after` (`position: relative; z-index: 1` on the children). Otherwise titles in the top-left corner fade.
3. **Darker accent text on Day glass.** The Day glass is see-through enough that, over the darkest part of the scene, `ink-3`, `lume-text`, `sonar` (as text) and `ember-text` fall under 4.5:1. Inside glass, in Day only, use these glass-only variables instead (`--on-glass-ink-3`, `--on-glass-lume-text`, `--on-glass-sonar`, `--on-glass-ember-text`). They aren't changes to the tokens:

| Text | Day token | On Day glass | Worst case on Day glass |
|---|---|---|---|
| ink-3 | #56606b | #47505b | 5.0:1 (but A3 already uses ink-2: 6.2:1) |
| lume-text | #4b6c00 | #3f5c00 | 4.8:1 |
| sonar | #006b8a | #00566f | 5.1:1 |
| ember-text | #b23c00 | #963200 | 4.8:1 |

Fills (the lume button, ember dots and bars, chart lines and areas) keep their usual Day colours. The ember marks in Day stay as DECISIONS.md records (2.5:1 floor for marks, each beside its words).

### A5. Contrast check

Extend `scripts/contrast.mjs` so it checks text on glass in all three themes. For each theme, blend the panel and inner glass over the scene's darkest glow (Day) or brightest glow (Night and Red light), at the gradient's lower stop, and check every text colour used on glass against AA. With the values above, the worst cases are 4.8:1 in Day, 4.8:1 in Red light (ink-2 on inner glass) and the Night figures already recorded.

### Part A acceptance

- Glass shows in Night, Day and Red light. Night is pixel-for-pixel unchanged (compare against the WATERLINE-2 screenshots).
- The top bar is a floating pill in all three themes.
- With `prefers-reduced-transparency: reduce` emulated in Playwright, every theme is flat; the same with `prefers-contrast: more`.
- `scripts/contrast.mjs` passes for text on glass in all three themes.
- Screenshots of Result, Conditions (Forecast open), the station card, My data and Trip history at 390px and 1440px in Day and Red light are attached, in `docs/waterline-3/`.
- `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e` pass.

---

## Part B: desktop dashboard

Today every angler screen is a 448px phone column (`max-w-md`), centered even on a wide monitor. From 1024px wide, the result becomes a dashboard: the plan, the conditions and the water on one screen with no scrolling to compare them. Below 1024px nothing changes.

### B1. Where it applies

- The result (the Quiz's `questions` step once `rec` exists) and, since Nov 2026, the Conditions step (B6). Home, the questions and the log keep their phone column at every width, centered.
- The dashboard is built from data the result already has: `rec`, `rec.conditions` and `forecast_panel`. No new API call and no new number. If a tile below needs a value that isn't in `rec`, leave the tile out and say so in the pull request.
- It works in all three themes, in glass (Part A).

### B2. Layout and grid

At 1440px (the reference), with padding 16px top, 24px right, 24px bottom and 16px left:

- **Two columns:** a 72px side rail and the content, 24px apart. The rail runs the full height of the content: its top lines up with the header and its bottom with the last row of cards.
- **Content:** one 12-column grid with 16px gutters, both ways. At 1440px a column is 94px and the content is 1304px. Build it once with CSS grid (`grid-template-columns: repeat(12, minmax(0, 1fr))`, `gap: 16px`) and place every card with `grid-column: span N`. No card sets its own width, margin or offset.
- The content stops growing at 1600px and centers.

**Grid rules.** These are what keep the grid solid. The board "Desktop dashboard · 12-column grid overlay" shows the columns over the design.

1. **Every card spans whole columns** (2, 4, 8 or 12 here), so every card edge on the screen falls on a column edge.
2. **Rows stretch.** Cards in the same row are the same height (`align-items: stretch`, the grid default). Nothing ends partway down a row.
3. **Content fills its card.** Cards are flex columns: the footer (sources, "Show as a table") sits at the bottom with `margin-top: auto`, so a stretched card has its spare space above the footer, never as a blank band at the bottom. If you ever stack two cards in one span, the stack is a flex column with a 16px gap and its last card grows (`flex: 1`).
4. **One gutter, everywhere:** 16px between cards, between stacked cards and between rows. The only other gap is the 24px between the rail and the content.
5. **One inner spacing:** every card has 16px padding on all sides. Card headers are at least 56px tall, with the title on the left and a label or pill on the right, on `--glass-strip` with a `--glass-hair` line under them. Data fields inside cards use 12px top and bottom, 16px left and right.
6. **One radius per level:** cards 28px, tiles and inner cards 22px, controls full.
7. **Content inside a card can't break the grid.** Charts draw to the card's width, never past it. Numbers that could wrap (ranges like 2.2–2.6) use `white-space: nowrap` and the size B4 gives them.
8. Spacing values come from Waterline's spacing tokens (4px steps), never one-off pixel values.

Add a Playwright check at 1440px that reads every card's left and right edges in the dashboard and fails if any edge isn't on a column edge (within 1px), and that the cards in each row share a top and a bottom.

### B3. Side rail

A 72px `.wl-glass-panel` (radius 28px) running the content's full height:

- At the top, the app mark (32px), with `aria-label="Fathom"` (the F mark in docs/BRAND.md).
- Navigation, 56px wide and at least 60px tall, each a 22px icon with its name under it in 11px text (always visible, never icon-only): **Plan** (this screen), **Conditions** (the Conditions step) and **Your log** (`/log`). The current one gets a `--glass-control` fill, a lume icon and `aria-current="page"`. These are the app's real screens: don't add more.
- At the bottom: the theme control (a 48px round button, `aria-label` naming the current theme, opening the same three-way menu) and the status light with "Live" and the data age under it.
- The phone app bar is hidden at these widths, because the rail does its job.

### B4. Rows

The order follows the angler's question: what to run first, then the weather, then the evidence.

1. **Header** (12 columns): the date in `label` ("Plan · Wed Jul 15"), the port as the `h1`. On the right: the **Port** select (the same ports as Home, 48px, glass control), the "Your time" pill (ember dot, 48px), and the screen's one lume button, **Start a trip**, which goes to `/log?start=1`. Add that: `log-home.tsx` opens `StartTrip` when the page loads with `start=1` and the angler is signed in (otherwise sign-in first, then Start trip), then drops the parameter from the address. Source labels don't go in the header; each card names its own source in its footer.
2. **The plan** (one row, all `.wl-glass-inner` except the first):
   - **Plan card** (4 columns): the phone result's plan panel as it is: the speed gauge, "Run the whole spread", the plan sentence, the confidence chip, and the evidence chips under a hairline.
   - **One tile per lure type** in the spread (2 columns each): name in `title-2` with a "2 lines" pill, Depth (`data-lg`, 36px), Speed (26px), both `nowrap`. At the bottom, a depth bar: a 6px `--glass-track` for 0 to the water's depth, with the lure's range as a 12px `viz-4` bar on it, labelled 0 and the water depth. The engine's top pick gets "▲ Top pick" in `lume-text` under its bar, the same words as the water column.
   - **Break** (2 columns): the break depth, the same depth bar with the break's range in `lume`, then the source and age.
   - **Water fished** (2 columns): the water depth at the chosen point, a full depth bar in `viz-1`, then the point and model ("Mid point · NOAA lake model").
   - If the spread has one lure type, its tile is 4 columns. If it has three, the plan card stays 4 and the three lure tiles and Break share the remaining 8 (2 each) and Water fished drops to the Why card's chips.
3. **Forecast** (8 columns) and **During your time** (4 columns):
   - **Forecast · next 24 hours:** the wind chart already built on the Forecast board (`ForecastChart`), drawn to the card's width, with a 72px label gutter on the left. Under the hour labels, four rows lined up with the chart's hours, one value per hour, each row labelled in the gutter in `label-sm`: **Sky** (the 18px sky icon, with its `aria-label` naming the hour and sky), **Rain %** (`sonar`), **Waves ft** and **Wind mph**. This replaces the separate hour strip on desktop, so wind isn't shown three times. Footer: the legend (Your time, Now, Night), the source and age ("NWS · fetched 23 min ago"), and "Show as a table" on the right.
   - **During your time:** Wind, Waves, Rain and Air for the chosen hours in a 2 × 2 grid, then sunrise and sunset, then any NWS advisory as its solid `alert-soft` panel. Footer: its sources. Without a chosen time, the card is "Next 4 hours" and has no ember dot.
4. **The evidence** (4 + 4 + 4):
   - **Water column**, as on the phone.
   - **Why the app thinks so:** the counts by kind of evidence, as on the phone, then "Top reasons": the first four of the result's reasons, each a row with its kind in a pill (Science, Reports, Lore, Your log) and the reason's text, then "All 7 reasons" (the real count) in the footer, which opens the full list.
   - **Station · 48 hours** (the station the result used, by name): Wind, Waves and Water temp, each a row with the latest value on the right in `data-md` and a 56px sparkline under it (`viz-5` line, `viz-1` area at 55%, a lume dot on the latest reading, a gap labelled "NO DATA" where readings are missing), with "48 h ago" and "Now" under it. Footer: the station id and "Show as a table". This replaces the three buoy tiles, so each reading appears once.

Every chart keeps its table. Tapping or clicking any chart still reads its value.

**One day of data.** Every card shows the same date and place. In tests and screenshots, use one fixture day for the result, the forecast and the station; never mix days.

### B5. What not to do

- Don't add new figures, scores or summaries. Every number on the dashboard is one the phone screens already show.
- Don't hide anything that's on the phone result. If something doesn't fit the rows above, add it under them.
- One `h1` and one lume button on the screen.

### B6. Desktop Conditions (added Nov 2026)

From 1024px the Conditions step uses the same rail (Conditions current) and grid, following the board "Desktop · Conditions (12-column)". Every section is an open card; there are no collapsibles. The content is the phone Conditions screen's, built from the same pieces in `conditions-view.tsx`, with no new number.

- Header: "Conditions · day" over the port name (the one `h1`), with the port select and the freshness chip on the right. No lume button.
- The angler's hours (ember dot) and each advisory row, as on the Plan screen.
- Forecast · next 24 hours (8) and Next 4 hours with the sun times (4): the same two cards as the Plan screen (`DeskForecast` in `desk-shell.tsx`).
- Temperature at depth (4), Break depth, coming days (4) and Wind, last 48 hours (4). With no break forecast, Temperature at depth takes 8.
- Water stations (6) and Wind stations (6); one alone takes 12 and lists its stations two across.
- Nearshore marine forecast (12): named periods three across, word for word, the rest behind "Show all N periods".
- Farther stations, not used (12), two across. Then the data credit.
- A station row still opens that station's card, in a full-width row under the header.

### Part B acceptance

- At 1440px the result shows the B4 rows with no horizontal scroll, matching the board "Desktop dashboard (neutral glass)".
- The grid check passes: every card edge sits on a column edge, cards in a row share a top and bottom, and the rail's bottom meets the last row. Below 1024px the phone layout is unchanged.
- Every number on the dashboard matches the phone result and conditions for the same fixture (a test compares them).
- Rail navigation and the port select work with the keyboard; focus is visible; every target is at least 48px.
- Screenshots at 1024px, 1440px and 1920px, in Night, Day and Red light, are attached to the pull request.
- Text contrast is AA in all three themes.

---

## Open for the owner

- **Glass in bright sun:** Day uses glass, as the owner asked. If it's hard to read on the water at midday, the reduced-transparency fallback already gives a flat Day; a quick toggle could be added later.
- **Desktop beyond the result:** this doc gives a dashboard only to the result. Say so if Conditions or the log should get desktop layouts too.
