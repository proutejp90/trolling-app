# Waterline 2: ember, sky colours and Night glass

Four build steps for Claude Code, one branch and one pull request each, in this order. Each pull request carries its part's acceptance list as a checklist. Record every choice this doc leaves open in DECISIONS.md.

This doc adds three things to Waterline, all from the owner's design review on Nov 29, 2026:

- **Ember**, a vibrant orange that means "this is yours". It's used sparingly, as small marks only.
- **Sky colours**, so the forecast's weather icons are colour-coded.
- **Glass**, a frosted, see-through surface in the spirit of Apple's Liquid Glass, used in all three themes: dark smoked glass at Night, frosted white in Day, dark red in Red light.
- **A desktop dashboard** for the result, at 1024px and wider.

WATERLINE Parts A–C, CONDITIONS-VIEW and DATA-VIZ are already built; this builds on them. It changes how things look, never what they say or decide.

Design reference: the owner's canvas "Conditions Recommender: Data Viz Designs" (https://claude.ai/artifact/H4jwQeTpmC16qA7T5M577k). The boards for this doc are "Forecast · liquid glass, less orange" (with its Day and Red light versions) and the bottom row, marked "· Glass (neutral)" (Result, Conditions, Station card, My data, Trip history), and "Desktop dashboard (neutral glass)" (with its Day and Red light versions) for Part D. The board "Forecast · your time in ember" is the earlier, heavier use of orange: don't copy it. The canvas needs the owner's sign-in, so this doc spells out every value. Where the two disagree, this doc wins.

## Prompts to paste into Claude Code

Part A:

> Read `CLAUDE.md`, then `design-system/waterline/README.md`, then `docs/WATERLINE-2.md`. Build Part A only, on its own branch. Run `npm run lint`, `npm run typecheck` and `npm test`, then `npm run build:e2e` and `npm run test:e2e`. Open a pull request with Part A's acceptance list as a checklist. Then tell me in plain language what you built, what you left out, and what I should look at.

Parts B, C and D: the same prompt, with the part's letter, each after the one before it is merged.

## What stays the same

- The engine, the rules, the agent, every API and every word on every screen.
- The app never judges conditions. No colour, word or icon says calm, rough, good, bad, safe or unsafe. Sky colours describe the sky (sun is yellow, rain is blue), and every icon has its own shape and an `aria-label`, so colour never carries meaning alone.
- Lume (chartreuse) still means "do this": one primary button per screen, NOW markers, selected states.
- 48px tap targets. AA contrast for text in all three themes.

---

## Part A: tokens

### A0. Update the rules first

`CLAUDE.md` says "no hex values" and lists Waterline's colours without ember. This doc is the owner's decision to add to that, so change `CLAUDE.md` before any code:

- In "Design system", add `ember` to the colour list, with "ember means 'yours' and is used only as small marks (docs/WATERLINE-2.md, B3)".
- Add: "`src/styles/waterline-additions.css` holds Waterline additions the owner approved in a spec but that aren't in the design system artifact yet (sky colours, glass, the scenes). It is the only file outside `tokens.css` allowed hex values. Remove each entry once the artifact has it."
- Add: "Glass is used in all three themes, from the tokens in `waterline-additions.css`."
- Add the new file to the Layout list.

### A1. Ember

`design-system/waterline/tokens.json` already has ember (it was copied from the owner's Waterline artifact). Check that `npm run tokens` writes these five variables and that `tailwind.config.js` exposes them as `ember`, `ember-ink`, `ember-text`, `ember-edge`, `ember-soft`:

| Token | Night | Day | Red light | Use |
|---|---|---|---|---|
| `ember` | #ff6a1a | #ff6a1a | #ffb3aa | Marks: dots, 3px bars, underlines |
| `ember-ink` | #140600 | #140600 | #000000 | Text on a solid ember fill (rare) |
| `ember-text` | #ff7a33 | #b23c00 | #ffb3aa | Ember words, such as "YOUR TIME" |
| `ember-edge` | #ff6a1a | #05070a | #ffb3aa | Not used on these screens |
| `ember-soft` | #2e1406 | #ffe9dc | #2a0a08 | Only the "Your log" chip background |

### A2. Sky colours (new)

Add these to `src/styles/waterline-additions.css` as CSS variables per theme, and to Tailwind as `sky-sun`, `sky-moon`, `sky-cloud`, `sky-cloud-fill`, `sky-rain`. They're additions to Waterline approved here: record them in DECISIONS.md so the owner can add them to the Waterline design system artifact.

| Token | Night | Day | Red light | Draws |
|---|---|---|---|---|
| `sky-sun` | #ffd23f | #9a6700 | #ffb3aa | Sun disc and rays; lightning bolt |
| `sky-moon` | #b8c4ff | #4552b0 | #e05a4c | Moon |
| `sky-cloud` | `{ink-2}` | `{ink-2}` | `{ink-2}` | Cloud outline |
| `sky-cloud-fill` | `{surface-3}` | `{surface-3}` | `{surface-3}` | Cloud body |
| `sky-rain` | `{sonar}` | `{sonar}` | `{sonar}` | Raindrops (the same colour as the rain % printed under the icon) |

Each one meets 3:1 against `surface-2` in its theme: sun 12.2, moon 10.4 at Night; 4.9 and 6.8 in Day; 11.6 and 5.4 in Red light. Add them to `scripts/contrast.mjs` as non-text colours with a 3:1 floor.

`sky-sun` is not `warn`. Status colours stay reserved for status.

### A3. Glass (new, all three themes)

Add these to `src/styles/waterline-additions.css`, per theme. Glass is used in Night, Day and Red light: dark smoked glass at Night, frosted white glass in Day, dark red glass in Red light. The same classes work in every theme.

| Token | Night | Day | Red light |
|---|---|---|---|
| `--glass-panel` | `linear-gradient(180deg, rgb(18 24 30 / .62), rgb(10 14 18 / .55))` | `linear-gradient(180deg, rgb(255 255 255 / .46), rgb(255 255 255 / .24))` | `linear-gradient(180deg, rgb(34 7 6 / .62), rgb(16 3 2 / .55))` |
| `--glass-inner` | `linear-gradient(180deg, rgb(255 255 255 / .07), rgb(255 255 255 / .025))` | `linear-gradient(180deg, rgb(255 255 255 / .48), rgb(255 255 255 / .22))` | `linear-gradient(180deg, rgb(255 122 107 / .06), rgb(255 122 107 / .02))` |
| `--glass-control` | `rgb(255 255 255 / .08)` | `rgb(255 255 255 / .45)` | `rgb(255 122 107 / .08)` |
| `--glass-edge` | `rgb(255 255 255 / .14)` | `rgb(255 255 255 / .90)` | `rgb(255 122 107 / .22)` |
| `--glass-highlight` | `inset 0 1px 0 rgb(255 255 255 / .28)` | `inset 0 1px 0 rgb(255 255 255 / .95)` | `inset 0 1px 0 rgb(255 150 140 / .22)` |
| `--glass-shadow` | `0 10px 30px rgb(0 0 0 / .45)` | `0 10px 30px rgb(15 23 32 / .16)` | `0 10px 30px rgb(0 0 0 / .50)` |
| `--glass-sheen` | `rgb(255 255 255 / .16)` | `rgb(255 255 255 / .65)` | `rgb(255 122 107 / .14)` |
| `--glass-blur` | `blur(28px) saturate(170%)` | same | same |
| `--glass-strip` | `rgb(255 255 255 / .035)` | `rgb(255 255 255 / .28)` | `rgb(255 122 107 / .04)` |
| `--glass-hair` | `rgb(255 255 255 / .10)` | `rgb(5 7 10 / .10)` | `rgb(255 122 107 / .16)` |
| `--glass-track` | `rgb(255 255 255 / .09)` | `rgb(5 7 10 / .08)` | `rgb(255 122 107 / .12)` |
| `--glass-night` | `rgb(0 0 0 / .28)` | `rgb(5 7 10 / .05)` | `rgb(0 0 0 / .45)` |
| `--scene` | the Night scene below | the Day scene below | the Red scene below |

`--glass-strip` is a panel's header strip and any band that is `surface-1` inside a panel today. `--glass-hair` replaces `border` for hairlines inside glass (between data fields, list rows, chart grid lines). `--glass-track` replaces `surface-3` for gauge, meter and bar tracks. `--glass-night` shades night hours in charts, where `surface-1` does today; daylight hours get no fill.

**Day glass needs three more things** to read as glass on a light page, because white glass on a light background otherwise looks like plain white cards:

- The Day scene is more tinted than the others (soft blue-grey, sage and lavender-grey, all low saturation), so there's colour for the glass to blur.
- A rim: a 1px outline in `rgb(5 7 10 / .06)` outside every glass surface, and a `::after` with `box-shadow: inset 0 0 0 1px rgb(255 255 255 / .55), inset 0 12px 24px -12px rgb(255 255 255 / .9), inset 0 -10px 20px -14px rgb(15 23 32 / .10)`, `pointer-events: none`. That's the bright top edge and the soft shade at the bottom that make it look thick.
- **Darker accent text on Day glass.** The glass is see-through enough that, over the darkest part of the scene, `ink-3`, `lume-text`, `sonar` and `ember-text` drop under 4.5:1. Inside glass in Day only, use these instead (scoped to `[data-theme="day"] .wl-glass-*`, as glass-only variables, not changes to the tokens): ink-3 `#47505b`, lume-text `#3f5c00`, sonar `#00566f`, ember-text `#963200`. Measured worst case on Day glass: 5.0, 4.8, 5.1 and 4.8:1. Fills (the lume button, ember dots, chart lines) keep their usual colours.

Inside glass, chart overlays that are white at Night (direction dials, the "your time" wash, grid lines) use `ink` at the same low opacity in Day, and `ink` (red) in Red light. Rings around dots use `bg`.

**The scenes** are the page backgrounds behind the glass. Glass needs something behind it to blur; on a flat colour it disappears. Each is kept close to neutral, so blue stays reserved for data and the charts are the brightest things on the screen. Five soft radial glows on a base, the same shapes in every theme:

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
| Night | #1c2227 | #16201f | #1a1e24 | #171c20 | #161d1e | #050607 |
| Day | #a9c0d3 | #b5d4c3 | #c3c2dc | #adc5d6 | #b5d4c3 | #dde4ea |
| Red light | #220606 | #1c0505 | #1e0606 | #1a0404 | #1c0505 | #000000 |

The glows are sized as a share of the page's height, so long screens get more of them. Don't make a scene bluer or brighter, and don't add a warm glow: the owner tried both and turned them down. Red light stays black and red only, so night vision is kept.

These hexes are approved here and live only in `waterline-additions.css`. Allow that one file in `scripts/lint-design.mjs`'s hex rule, with a comment saying why.

**Contrast, measured.** Over the darkest part of the Day scene and the brightest part of the Night and Red scenes, text passes AA on panels and inner cards in every theme, with one exception: `ink-3` on `.wl-glass-inner` is 4.6:1 at Night and 4.5:1 in Red light, too close, so small labels on inner glass use `ink-2` in all themes (B1). In Day, with the glass-only accent colours above, every text colour is at least 4.8:1 on glass over the darkest part of the scene.

**Turning glass off.** In any theme, glass falls back to that theme's flat surfaces (`surface-2` panels, `surface-1` inner cards, `border` edges, no blur, `bg` instead of the scene) when any of these is true:

- `@media (prefers-reduced-transparency: reduce)`
- `@media (prefers-contrast: more)`
- `@supports not (backdrop-filter: blur(1px))` (and not the `-webkit-` form)

### Part A acceptance

- `ember-*`, `sky-*`, the glass variables and the scenes exist in all three themes, with the values above.
- `npm run tokens:check`, `npm run lint`, `npm run typecheck`, `npm test` all pass. The only hex values outside `tokens.css` are the scene and sky values in `waterline-additions.css`.
- `scripts/contrast.mjs` checks the sky colours at 3:1 and passes.
- No screen looks different yet.

---

## Part B: components

### B1. Glass surfaces

Three classes in `waterline-additions.css`, used instead of the flat panel styles:

- **`.wl-glass-panel`:** section panels (Forecast, Stations and so on). Radius 28px, `--glass-panel` fill, 1px `--glass-edge`, `--glass-highlight` and `--glass-shadow`, `backdrop-filter: var(--glass-blur)` (and the `-webkit-` form).
- **`.wl-glass-inner`:** cards inside a panel ("During your time", the chart's frame, the sky key) and hour cards. Radius 20px (hour cards 22px), `--glass-inner` fill, same edge and highlight, no shadow.
- **`.wl-glass-control`:** pills, chips, the collapse button, "Show as a table". Radius full, `--glass-control` fill, same edge and highlight.

Every glass surface also gets a soft sheen with a `::before`: `linear-gradient(135deg, rgb(255 255 255 / .16) 0%, transparent 28%, transparent 72%, rgb(255 255 255 / .06) 100%)`, `pointer-events: none`, using `--glass-sheen` for the first stop. The sheen sits under the content: give the surface's children `position: relative; z-index: 1`, or the sheen fades titles in the top-left corner (most visible in Day).

**Contrast on glass.** Measured over the brightest part of the scene, text on `.wl-glass-panel` passes AA for `ink`, `ink-2`, `ink-3`, `lume`, `ember-text` and `sonar`. On `.wl-glass-inner`, `ink-3` only just passes (4.6:1), and a brighter spot behind the glass would push it under, so small labels on inner glass use `ink-2` instead. Add a Playwright check that samples text on inner glass at Night.

### B2. Top bar as glass

In every theme the top bar is a floating pill: 56px tall, 10px from the top and 12px from each side, `.wl-glass-control` styling with the panel shadow. It stays sticky.

### B3. Ember marks

Ember appears only as small marks, never as a fill or a panel border:

- an 8px dot before the words "Your time" in a chip or pill
- a 3px bar, radius 1.5px, along the top of the "your time" hours in a chart
- a 22px × 3px underline under an hour card's time label for your hours
- `ember-text` words, `label-sm`, for a chart's "YOUR TIME" label
- the "Your log" chip on `ember-soft` (already in Waterline)

No ember backgrounds on cards or bands, no ember outlines, no solid ember chips. A test (`tests/ember-usage.test.ts`) greps `src/` and fails if `bg-ember` (other than `bg-ember-soft` on the log chip), `border-ember` or `ring-ember` appears.

### B4. Sky icons

Replace the single-colour icons in the hour strip with two-tone icons drawn with the sky tokens, 24px (20px in the sky key), 2px stroke, round caps:

| Kind | `aria-label` | Drawn as |
|---|---|---|
| `sun` | Clear | Filled `sky-sun` disc, eight `sky-sun` rays |
| `moon` | Night, clear | Filled `sky-moon` crescent |
| `partly` | Partly cloudy | Small `sky-sun` disc at top left, behind a small cloud |
| `night-partly` | Night, partly cloudy | Small `sky-moon` crescent at top left, behind a small cloud |
| `cloud` | Cloudy | Cloud: `sky-cloud-fill` body, `sky-cloud` outline |
| `showers` | Showers | Small sun behind a small cloud, two `sky-rain` drops |
| `rain` | Rain likely | Cloud with three `sky-rain` drops |
| `storm` | Thunderstorms | Cloud with a `sky-sun` lightning bolt and two `sky-rain` drops |

Update `skyIcon()` in `src/lib/forecast-view.ts` (from CONDITIONS-VIEW) to these eight kinds, in this order:

1. `storm` when that hour's NWS short forecast mentions thunder. If `forecast_panel` doesn't carry the short forecast text, skip this rule and note it in DECISIONS.md; don't add a new API call.
2. `rain` when the rain chance is at least 50%.
3. `showers` in daylight when the rain chance is 30–49% and cloud cover is under 70%.
4. `cloud` from 70% cover.
5. `partly` (daylight) or `night-partly` (dark) from 30% cover.
6. Otherwise `sun` or `moon` by daylight.

The thresholds stay named constants. Update the unit tests first.

### B5. Sky key

Under the hour strip's legend, an inner-glass card titled "Sky key" (`label`) lists all eight icons at 20px with their labels, in two columns, `small` text in `ink-2`. It's always shown, not hidden behind a tap.

### Part B acceptance

- The three glass classes render as glass in Night, Day and Red light.
- With `prefers-reduced-transparency: reduce` emulated in Playwright, every theme is flat.
- `tests/ember-usage.test.ts` passes.
- `skyIcon()` returns all eight kinds on fixtures, and its tests were written first.
- Every sky icon has an `aria-label`, and the rain % is still printed under each one.

---

## Part C: screens

### C1. Conditions and the Forecast panel

Match the board "Forecast · liquid glass, less orange":

- **Page:** the theme's scene (A3) behind everything.
- **Under the title:** a glass pill with an ember dot and "Your time 6–10 AM" (the angler's chosen time), and the existing "Forecast · NWS" source pill.
- **Forecast panel:** `.wl-glass-panel`. The collapse chevron sits in a 36px glass circle inside the 56px header button.
- **"During your time" card:** `.wl-glass-inner`. Title in `ink`, and a glass pill on the right with an ember dot and the time range. The three fields (Wind, Waves, Rain) keep their numbers and sub-lines.
- **Wind chart,** inside a `.wl-glass-inner` frame. Today's `ForecastChart` (`src/components/ui/forecast-chart.tsx`) draws one bar per hour. Redraw it as a smooth area line, in every theme:
  - **Line:** one smooth line through each hour's wind speed (a Catmull-Rom curve through the points, clamped so it never dips below zero), 2.5px in `viz-5`. The scale tops out at 25 mph or the day's highest wind, whichever is larger. One colour only.
  - **Area:** under the line, down to the zero line. A gradient from `viz-5` at 45% at the top to `viz-1` at 5% at the baseline, in every theme.
  - **Gridlines:** dashed at 10 and 20 mph, labelled at the left edge in `label-sm`, and a solid zero line. They use `--glass-hair`.
  - **Direction dials:** a row above the chart. Every third hour gets a 22px circle holding an arrow in `ink` that points downwind, with the compass letters (where the wind comes from) under it in `label-sm`. At Night the circle is white at 8% with a white edge at 18%; otherwise `surface-3`.
  - **Now:** when the date is today, a dashed 2px `lume` line at the current hour, a 10px `lume` dot on the curve ringed in `bg`, and the current speed with "NOW" beside the dot.
  - **Peak:** a 10px `viz-5` dot ringed in `bg` at the day's highest wind, with "22 PEAK" above it. If peak and Now are the same hour, show Now only.
  - **Day and night:** night hours get `--glass-night`. Daylight hours have no fill.
  - **Your time:** a 5% overlay (white at Night, `ink` at 3.5% in Day, red in Red light) and a 3px `ember` bar along the top, with "YOUR TIME" in `ember-text`, `label-sm`, under it. This replaces today's `lume-soft` band and "Your time" label.
  - **Hour labels** every third hour under the zero line; **waves** under them, "WAVES FT" then the height every third hour, only when `forecast_waves` exists.
  - **Header:** "Wind by hour · mph" in `label` on the left, "Peak 22 at 10 PM" in `label-sm` on the right.
  - Keep today's `aria-label` summary, tap-to-read and the table. In Red light the Now line and peak dot are the same red as the line, so their words carry them.
- **Hour cards:** `.wl-glass-inner`, 22px radius. The NOW card keeps its lume label, with a lume edge at 85% and a soft lume ring. Your hours get the ember underline from B3. Every other card has no accent.
- **Legend:** Your time (a 14px × 3px ember bar), Now (lume line), Night (dark swatch).
- **"Show as a table":** a `.wl-glass-control` capsule, 48px tall, lume text.

### C2. Every other angler screen, in every theme

On every screen: the theme's scene behind the page, the floating top bar (B2), panels as `.wl-glass-panel`, cards inside panels as `.wl-glass-inner`, chips, pills, selects and secondary buttons as `.wl-glass-control`, and the swaps below. Where a screen has no "yours" marks today, don't add any. Nothing moves, and no number or word changes.

The swaps, everywhere inside glass:

| Today | With glass |
|---|---|
| `surface-1` header strips and bands inside a panel | `--glass-strip` |
| `border` hairlines inside a panel, and chart grid lines | `--glass-hair` |
| `surface-3` tracks (speed gauge, progress meters, bars) | `--glass-track` |
| `surface-1` / `surface-2` night and day shading in charts | `--glass-night` for night hours, nothing for daylight |
| Top bar on `surface-1` with a bottom border | Floating glass pill (B2) |

Things that stay solid on purpose:

- **NWS advisories** keep their `alert-soft` panel. A warning should never be see-through.
- **Data marks:** bars, lines, dots, the break band, lure range bars and the water-column zones keep their `viz-*`, `lume`, `sonar` and `zone-*` colours at full strength. Glass is for surfaces, never for data.
- **The one lume button** on each screen stays a solid lume fill.

Per screen:

- **Result:** the plan panel (speed gauge, "Run the whole spread", evidence chips) and the Water column panel are glass panels. The gauge track uses `--glass-track`. The water column's zones and lure bars stay solid. This screen has the most empty glass, so check that the scene's glow shows through the panels and isn't hidden behind `bg`.
- **Conditions:** C1 for the Forecast panel. Every collapsible section is a glass panel, and its 56px header button sits on `--glass-strip`. The hour cards are inner glass, with the NOW card's lume edge and ring from C1.
- **Station card:** the "Last 48 hours" panel is glass, with each sparkline row separated by `--glass-hair`. The source chips (Used for water, NDBC, GLOS) are glass controls; "Used for water" keeps its `lume-soft` fill and check icon. The "Open … port" button below is a glass control.
- **My data:** the "Your own results" panel and the "Hits per hour by lure type" panel are glass. Progress meter tracks use `--glass-track`; fills stay `lume` (at the threshold, with the check) and `viz-4`. The Port and Month selects are glass controls, 48px tall.
- **Trip history:** the "Season at a glance" panel and each trip's timeline panel are glass. Season columns and the trip timeline's pass bars stay solid `viz-*`. The landed and lost dots keep their lume fill and ring, so the ring still reads against glass.

### Part C acceptance

- Screenshots of Result, Conditions (Forecast open), the station card, My data and Trip history at 390px and 1440px, in Night, Day and Red light, are attached to the pull request. All three themes show glass, matching the Forecast and Desktop dashboard boards in Night, Day and Red light.
- Every screen still has exactly one lume button and one `h1`.
- Ember appears only in the B3 forms.
- NWS advisories, data marks and the lume button are solid in every theme; only surfaces are glass.
- Text contrast is AA on every screen in all three themes, including text on inner glass.
- The airplane-mode Playwright tests still pass.

---

## Part D: desktop dashboard

Today every angler screen is a 448px phone column (`max-w-md`), centered even on a wide monitor. From 1024px wide, the result becomes a dashboard: the plan, the conditions and the water on one screen with no scrolling to compare them. Below 1024px nothing changes.

### D1. Where it applies

- Only the result (the Quiz's `questions` step once `rec` exists). Home, the questions, the separate Conditions step and the log keep their phone column at every width, centered.
- The dashboard is built from data the result already has: `rec`, `rec.conditions` and `forecast_panel`. No new API call and no new number. If a tile below needs a value that isn't in `rec`, leave the tile out and say so in the pull request.
- It works in all three themes, in glass.

### D2. Layout and grid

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
7. **Content inside a card can't break the grid.** Charts draw to the card's width, never past it. Numbers that could wrap (ranges like 2.2–2.6) use `white-space: nowrap` and the size D4 gives them.
8. Spacing values come from Waterline's spacing tokens (4px steps), never one-off pixel values.

Add a Playwright check at 1440px that reads every card's left and right edges in the dashboard and fails if any edge isn't on a column edge (within 1px), and that the cards in each row share a top and a bottom.

### D3. Side rail

A 72px `.wl-glass-panel` (radius 28px) running the content's full height:

- At the top, the app mark (32px), with `aria-label="Conditions recommender"`.
- Navigation, 56px wide and at least 60px tall, each a 22px icon with its name under it in 11px text (always visible, never icon-only): **Plan** (this screen), **Conditions** (the Conditions step) and **Your log** (`/log`). The current one gets a `--glass-control` fill, a lume icon and `aria-current="page"`. These are the app's real screens: don't add more.
- At the bottom: the theme control (a 48px round button, `aria-label` naming the current theme, opening the same three-way menu) and the status light with "Live" and the data age under it.
- The phone app bar is hidden at these widths, because the rail does its job.

### D4. Rows

The order follows the angler's question: what to run first, then the weather, then the evidence.

1. **Header** (12 columns): the date in `label` ("Plan · Wed Jul 15"), the port as the `h1`. On the right: the **Port** select (the same ports as Home, 48px, glass control), the "Your time" pill (ember dot, 48px), and the screen's one lume button, **Start a trip**, which goes to `/log?start=1`. Add that: `log-home.tsx` opens `StartTrip` when the page loads with `start=1` and the angler is signed in (otherwise sign-in first, then Start trip), then drops the parameter from the address. Source labels don't go in the header; each card names its own source in its footer.
2. **The plan** (one row, all `.wl-glass-inner` except the first):
   - **Plan card** (4 columns): the phone result's plan panel as it is: the speed gauge, "Run the whole spread", the plan sentence, the confidence chip, and the evidence chips under a hairline.
   - **One tile per lure type** in the spread (2 columns each): name in `title-2` with a "2 lines" pill, Depth (`data-lg`, 36px), Speed (26px), both `nowrap`. At the bottom, a depth bar: a 6px `--glass-track` for 0 to the water's depth, with the lure's range as a 12px `viz-4` bar on it, labelled 0 and the water depth. The engine's top pick gets "▲ Top pick" in `lume-text` under its bar, the same words as the water column.
   - **Break** (2 columns): the break depth, the same depth bar with the break's range in `lume`, then the source and age.
   - **Water fished** (2 columns): the water depth at the chosen point, a full depth bar in `viz-1`, then the point and model ("Mid point · NOAA lake model").
   - If the spread has one lure type, its tile is 4 columns. If it has three, the plan card stays 4 and the three lure tiles and Break share the remaining 8 (2 each) and Water fished drops to the Why card's chips.
3. **Forecast** (8 columns) and **During your time** (4 columns):
   - **Forecast · next 24 hours:** the wind chart from C1, drawn to the card's width, with a 72px label gutter on the left. Under the hour labels, four rows lined up with the chart's hours, one value per hour, each row labelled in the gutter in `label-sm`: **Sky** (the 18px sky icon, with its `aria-label` naming the hour and sky), **Rain %** (`sonar`), **Waves ft** and **Wind mph**. This replaces the separate hour strip on desktop, so wind isn't shown three times. Footer: the legend (Your time, Now, Night), the source and age ("NWS · fetched 23 min ago"), and "Show as a table" on the right.
   - **During your time:** Wind, Waves, Rain and Air for the chosen hours in a 2 × 2 grid, then sunrise and sunset, then any NWS advisory as its solid `alert-soft` panel. Footer: its sources. Without a chosen time, the card is "Next 4 hours" and has no ember dot.
4. **The evidence** (4 + 4 + 4):
   - **Water column**, as on the phone.
   - **Why the app thinks so:** the counts by kind of evidence, as on the phone, then "Top reasons": the first four of the result's reasons, each a row with its kind in a pill (Science, Reports, Lore, Your log) and the reason's text, then "All 7 reasons" (the real count) in the footer, which opens the full list.
   - **Station · 48 hours** (the station the result used, by name): Wind, Waves and Water temp, each a row with the latest value on the right in `data-md` and a 56px sparkline under it (`viz-5` line, `viz-1` area at 55%, a lume dot on the latest reading, a gap labelled "NO DATA" where readings are missing), with "48 h ago" and "Now" under it. Footer: the station id and "Show as a table". This replaces the three buoy tiles, so each reading appears once.

Every chart keeps its table. Tapping or clicking any chart still reads its value.

**One day of data.** Every card shows the same date and place. In tests and screenshots, use one fixture day for the result, the forecast and the station; never mix days.

### D5. What not to do

- Don't add new figures, scores or summaries. Every number on the dashboard is one the phone screens already show.
- Don't hide anything that's on the phone result. If something doesn't fit the rows above, add it under them.
- One `h1` and one lume button on the screen.

### Part D acceptance

- At 1440px the result shows the D4 rows with no horizontal scroll, matching the board "Desktop dashboard (neutral glass)".
- The grid check passes: every card edge sits on a column edge, cards in a row share a top and bottom, and the rail's bottom meets the last row. Below 1024px the phone layout is unchanged.
- Every number on the dashboard matches the phone result and conditions for the same fixture (a test compares them).
- Rail navigation and the port select work with the keyboard; focus is visible; every target is at least 48px.
- Screenshots at 1024px, 1440px and 1920px, in Night, Day and Red light, are attached to the pull request.
- Text contrast is AA in all three themes.

---

## Open for the owner

- **Glass in bright sun:** Day uses glass, as the owner asked. If it's hard to read on the water at midday, the reduced-transparency fallback already gives a flat Day; a quick toggle could be added later.
- **Thunderstorms:** if the forecast data doesn't carry the NWS short forecast, the storm icon never shows until that's added.
- **Desktop beyond the result:** this doc gives a dashboard only to the result. Say so if Conditions or the log should get desktop layouts too.
- **Waterline artifact:** the sky colours, glass tokens and glass classes should be added to the Waterline design system so the repo copy matches.
