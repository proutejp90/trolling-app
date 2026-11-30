# Waterline 2: ember, sky colours and Night glass

Three build steps for Claude Code, one branch and one pull request each, in this order. Each pull request carries its part's acceptance list as a checklist. Record every choice this doc leaves open in DECISIONS.md.

This doc adds three things to Waterline, all from the owner's design review on Nov 29, 2026:

- **Ember**, a vibrant orange that means "this is yours". It's used sparingly, as small marks only.
- **Sky colours**, so the forecast's weather icons are colour-coded.
- **Glass**, a frosted, see-through surface in the spirit of Apple's Liquid Glass, used in the Night theme only. Day and Red light stay flat.

Build it after WATERLINE Part C and CONDITIONS-VIEW are merged. It changes how things look, never what they say or decide.

Design reference: the owner's canvas "Conditions Recommender: Data Viz Designs" (https://claude.ai/artifact/H4jwQeTpmC16qA7T5M577k). The boards for this doc are "Forecast · liquid glass, less orange" and the bottom row, marked "· Glass" (Result, Conditions, Station card, My data, Trip history). The board "Forecast · your time in ember" is the earlier, heavier use of orange: don't copy it. The canvas needs the owner's sign-in, so this doc spells out every value. Where the two disagree, this doc wins.

## Prompts to paste into Claude Code

Part A:

> Read `CLAUDE.md`, then `design-system/waterline/README.md`, then `docs/WATERLINE-2.md`. Build Part A only, on its own branch. Run `npm run lint`, `npm run typecheck` and `npm test`, then `npm run build:e2e` and `npm run test:e2e`. Open a pull request with Part A's acceptance list as a checklist. Then tell me in plain language what you built, what you left out, and what I should look at.

Parts B and C: the same prompt, with the part's letter, each after the one before it is merged.

## What stays the same

- The engine, the rules, the agent, every API and every word on every screen.
- The app never judges conditions. No colour, word or icon says calm, rough, good, bad, safe or unsafe. Sky colours describe the sky (sun is yellow, rain is blue), and every icon has its own shape and an `aria-label`, so colour never carries meaning alone.
- Lume (chartreuse) still means "do this": one primary button per screen, NOW markers, selected states.
- Day and Red light look exactly as they do today, apart from the sky colours and ember marks.
- 48px tap targets. AA contrast for text in all three themes.

---

## Part A: tokens

### A0. Update the rules first

`CLAUDE.md` says "no hex values" and lists Waterline's colours without ember. This doc is the owner's decision to add to that, so change `CLAUDE.md` before any code:

- In "Design system", add `ember` to the colour list, with "ember means 'yours' and is used only as small marks (docs/WATERLINE-2.md, B3)".
- Add: "`src/styles/waterline-additions.css` holds Waterline additions the owner approved in a spec but that aren't in the design system artifact yet (sky colours, glass, the Night scene). It is the only file outside `tokens.css` allowed hex values. Remove each entry once the artifact has it."
- Add: "Glass is Night only. Day and Red light stay flat."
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

### A3. Glass (new, Night only)

Add these to `src/styles/waterline-additions.css`. In Night they make a frosted surface; in Day and Red light they resolve to today's flat surfaces, so the same classes work in every theme.

| Token | Night | Day and Red light |
|---|---|---|
| `--scene` | the backdrop below | `var(--bg)` |
| `--glass-panel` | `linear-gradient(180deg, rgb(18 24 30 / .62), rgb(10 14 18 / .55))` | `var(--surface-2)` |
| `--glass-inner` | `linear-gradient(180deg, rgb(255 255 255 / .07), rgb(255 255 255 / .025))` | `var(--surface-1)` |
| `--glass-control` | `rgb(255 255 255 / .08)` | `var(--surface-2)` |
| `--glass-edge` | `rgb(255 255 255 / .14)` | `var(--border)` |
| `--glass-highlight` | `inset 0 1px 0 rgb(255 255 255 / .28)` | `none` |
| `--glass-shadow` | `0 10px 30px rgb(0 0 0 / .45)` | `none` |
| `--glass-blur` | `blur(28px) saturate(170%)` | `none` |
| `--glass-strip` | `rgb(255 255 255 / .035)` | `var(--surface-1)` |
| `--glass-hair` | `rgb(255 255 255 / .10)` | `var(--border)` |
| `--glass-track` | `rgb(255 255 255 / .09)` | `var(--surface-3)` |
| `--glass-night` | `rgb(0 0 0 / .28)` | `var(--surface-1)` |

`--glass-strip` is a panel's header strip and any band that is `surface-1` inside a panel today. `--glass-hair` replaces `border` for hairlines inside glass (between data fields, list rows, chart grid lines). `--glass-track` replaces `surface-3` for gauge, meter and bar tracks. `--glass-night` shades night hours in charts, where `surface-1` does today; daylight hours get no fill.

**The Night scene** is the page background behind the glass. Glass needs something behind it to blur; on pure black it disappears. It's kept close to neutral, graphite and slate with only a faint trace of teal, so blue stays reserved for data and the charts are the brightest things on the screen. Five soft radial glows on a near-black base:

```css
--scene:
  radial-gradient(120% 22% at 10% 0%,  #1c2227 0%, transparent 60%),
  radial-gradient(90% 20% at 100% 25%, #16201f 0%, transparent 60%),
  radial-gradient(100% 22% at 0% 55%,  #1a1e24 0%, transparent 60%),
  radial-gradient(90% 20% at 100% 80%, #171c20 0%, transparent 60%),
  radial-gradient(100% 18% at 10% 100%, #161d1e 0%, transparent 60%),
  #050607;
```

The glows are sized as a share of the page's height, so long screens get more of them. Don't make the scene bluer or brighter, and don't add a warm glow: the owner tried both and turned them down.

These six hexes are approved here and live only in `waterline-additions.css`. Allow that one file in `scripts/lint-design.mjs`'s hex rule, with a comment saying why.

**Turning glass off.** Glass falls back to flat Night surfaces (`surface-2` panels, `surface-1` inner cards, `border` edges, no blur, `bg` instead of the scene) when any of these is true:

- `@media (prefers-reduced-transparency: reduce)`
- `@media (prefers-contrast: more)`
- `@supports not (backdrop-filter: blur(1px))` (and not the `-webkit-` form)

### Part A acceptance

- `ember-*`, `sky-*` and the glass variables exist in all three themes; Day and Red light glass values are the flat surfaces above.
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

Every glass surface also gets a soft sheen with a `::before`: `linear-gradient(135deg, rgb(255 255 255 / .16) 0%, transparent 28%, transparent 72%, rgb(255 255 255 / .06) 100%)`, `pointer-events: none`, Night only.

**Contrast on glass.** Measured over the brightest part of the scene, text on `.wl-glass-panel` passes AA for `ink`, `ink-2`, `ink-3`, `lume`, `ember-text` and `sonar`. On `.wl-glass-inner`, `ink-3` only just passes (4.6:1), and a brighter spot behind the glass would push it under, so small labels on inner glass use `ink-2` instead. Add a Playwright check that samples text on inner glass at Night.

### B2. Top bar as glass

At Night the top bar is a floating pill: 56px tall, 10px from the top and 12px from each side, `.wl-glass-control` styling with the panel shadow. It stays sticky. Day and Red light keep today's full-width bar.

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

- The three glass classes render as glass at Night and as today's flat surfaces in Day and Red light.
- With `prefers-reduced-transparency: reduce` emulated in Playwright, Night is flat.
- `tests/ember-usage.test.ts` passes.
- `skyIcon()` returns all eight kinds on fixtures, and its tests were written first.
- Every sky icon has an `aria-label`, and the rain % is still printed under each one.

---

## Part C: screens

### C1. Conditions and the Forecast panel

Match the board "Forecast · liquid glass, less orange":

- **Page:** the Night scene (A3) behind everything.
- **Under the title:** a glass pill with an ember dot and "Your time 6–10 AM" (the angler's chosen time), and the existing "Forecast · NWS" source pill.
- **Forecast panel:** `.wl-glass-panel`. The collapse chevron sits in a 36px glass circle inside the 56px header button.
- **"During your time" card:** `.wl-glass-inner`. Title in `ink`, and a glass pill on the right with an ember dot and the time range. The three fields (Wind, Waves, Rain) keep their numbers and sub-lines.
- **Wind chart,** inside a `.wl-glass-inner` frame:
  - The area fill becomes a gradient: `viz-5` at 45% at the top fading to `viz-1` at 5% at the baseline. The line stays `viz-5`, 2.5px.
  - Night hours get a black overlay at 28%; daylight hours have none.
  - Your time: a white overlay at 5% and a 3px ember bar along the top, with "YOUR TIME" in `ember-text` under it. This replaces the `lume-soft` band in CONDITIONS-VIEW.
  - Grid lines are white at 12%, dashed. Direction dials are white at 8% with a white edge at 18%.
  - NOW stays lume.
- **Hour cards:** `.wl-glass-inner`, 22px radius. The NOW card keeps its lume label, with a lume edge at 85% and a soft lume ring. Your hours get the ember underline from B3. Every other card has no accent.
- **Legend:** Your time (a 14px × 3px ember bar), Now (lume line), Night (dark swatch).
- **"Show as a table":** a `.wl-glass-control` capsule, 48px tall, lume text.

### C2. Every other angler screen at Night

On every screen: the Night scene behind the page, the floating top bar (B2), panels as `.wl-glass-panel`, cards inside panels as `.wl-glass-inner`, chips, pills, selects and secondary buttons as `.wl-glass-control`, and the swaps below. Where a screen has no "yours" marks today, don't add any. Nothing moves, and no number or word changes.

The swaps, everywhere inside glass:

| Today | At Night with glass |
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

- Screenshots of Result, Conditions (Forecast open), the station card, My data and Trip history at 390px and 1440px, in Night, Day and Red light, are attached to the pull request. Night shows glass; Day and Red light look as they did before this doc, apart from sky colours and ember marks.
- Every screen still has exactly one lume button and one `h1`.
- Ember appears only in the B3 forms.
- NWS advisories, data marks and the lume button are solid at Night; only surfaces are glass.
- Text contrast is AA on every screen in all three themes, including text on inner glass at Night.
- The airplane-mode Playwright tests still pass.

---

## Open for the owner

- **Glass in Day:** this doc keeps Day flat, because glass is harder to read in bright sun. Say so if you want to try it.
- **Thunderstorms:** if the forecast data doesn't carry the NWS short forecast, the storm icon never shows until that's added.
- **Waterline artifact:** the sky colours, glass tokens and glass classes should be added to the Waterline design system so the repo copy matches.
