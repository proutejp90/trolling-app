# Waterline: switching the angler screens to the new design system

Three build steps for Claude Code, one branch and one pull request each, in this order. Each pull request carries its part's acceptance list as a checklist. Record every choice this doc leaves open in DECISIONS.md.

Waterline is the owner's new design system for this app: a rugged, glanceable instrument look in the spirit of outdoor sports watches and marine displays. It has a black face, big condensed numerals in data fields, one chartreuse signal colour, and three themes: Night, Day and Red light. The full system is in `design-system/waterline/`:

- `README.md` (read it first)
- `tokens.json`
- `components/bundle.css`, with the `.wl-*` classes
- a `README.md` and a `preview.html` per component

The source of truth is the owner's Waterline design system artifact. This folder is a copy of it.

Waterline replaces Meridian on every angler screen. Meridian stays in the repo for the admin screens the build spec plans. There are no admin screens yet, so after this work no current screen uses Meridian.

## Prompts to paste into Claude Code

Part A:

> Read `CLAUDE.md`, then `design-system/waterline/README.md`, then `docs/WATERLINE.md`. Build Part A only, on its own branch. Run `npm run lint`, `npm run typecheck` and `npm test`, then `npm run build:e2e` and `npm run test:e2e`. Open a pull request with Part A's acceptance list as a checklist. Then tell me in plain language what you built, what you left out, and what I should look at.

Parts B and C: the same prompt, with the part's letter, each after the one before it is merged.

## What stays the same

- The engine, the rules, the agent and every API. This doc changes how screens look, not what they say or decide.
- The rule that the engine decides and the LLM explains. No new number reaches the agent's words.
- Every word on every screen, except where this doc names a change.
- The request path reads only the Postgres cache. Tests replay fixtures and never call a live API.
- Meridian's files stay in the repo, untouched, for the admin screens to come.

---

## Part A: foundation

### A0. Update the rules first

`docs/BUILD-SPEC.md` and `CLAUDE.md` both say "build on Meridian". This doc is the owner's decision to change that for the angler screens, so change both before any code. Otherwise the two would disagree with the work below.

- **`docs/BUILD-SPEC.md`, section "Design system":** the angler screens are built on Waterline (`design-system/waterline/`), and the admin screens on Meridian (`design-system/meridian/`). Replace the "How this app's elements map to Meridian" table's angler rows and the "On-water profile" block with a pointer to Waterline's README and to this doc. Leave the admin row as it is. Change the stack table's "styled with the Meridian design system" to name both.
- **`CLAUDE.md`:**
  - Rename the "Design system: Meridian" section to "Design system". It says that angler screens follow `design-system/waterline/README.md` and its tokens; admin screens follow `design-system/meridian/`; there are no hex values and no Tailwind default palette; status is never shown by colour alone; every tappable thing is at least 48px; there is one lume (primary) button per screen; and every screen is tested in `data-theme` night, day and red.
  - Remove the on-water profile paragraph.
  - Change the Layout line for `design-system/` to name both folders and keep "Do not edit here".
  - Change the `npm run tokens` line to name `design-system/waterline/tokens.json`.

### A1. Two design systems in the repo

- Move Meridian's files from `design-system/` to `design-system/meridian/`, with no edits. Waterline is already in `design-system/waterline/`. Both folders are copies of the owner's design system artifacts: never edit them here.
- Change `scripts/gen-tokens.mjs` to read `design-system/waterline/tokens.json` and write `src/styles/tokens.css`.
- Waterline's token shape differs from Meridian's, so update the generator:
  - Theme ids are `night`, `day` and `red`, with Night first. `color-scheme` is `dark` for night and red, and `light` for day.
  - Font families are `data` and `ui`: write `--font-data` and `--font-ui`.
  - Non-colour families are `spacing`, `radius`, `size` and `stroke`. There is no `shadow` and no `zIndex`.
  - Keep the z-index values the app uses today as plain CSS variables in `src/styles/globals.css`, with a comment.
  - Colour values may be aliases (`"{lume}"`): resolve an alias to `var(--lume)`.
- `npm run tokens:check` keeps working against the new source.
- Update the comment at the top of `scripts/lint-design.mjs` and its failure message to say Waterline. The rules stay: no hex colours, and no default Tailwind palette.

### A2. Tailwind names for Waterline

Replace `theme.colors`, `fontFamily`, `fontSize` and `borderRadius` in `tailwind.config.js` with Waterline's names, still replacing the palette rather than extending it:

| Tailwind | Variable |
|---|---|
| `bg-bg`, `surface-1` … `surface-3` | `--bg`, `--surface-1` … |
| `border` (DEFAULT), `border-strong` | `--border`, `--border-strong` |
| `ink` (DEFAULT), `ink-2`, `ink-3` | `--ink`, `--ink-2`, `--ink-3` |
| `lume` (DEFAULT), `lume-ink`, `lume-text`, `lume-edge`, `lume-soft` | the same names |
| `sonar`, `sonar-soft`, `warn`, `warn-soft`, `alert`, `alert-soft` | the same names |
| `zone-cold`, `zone-target`, `zone-warm`, `focus` | the same names |
| fonts `data`, `ui` | `--font-data`, `--font-ui` |
| text sizes `data-xl`, `data-lg`, `data-md`, `data-sm`, `title-1`, `title-2`, `body`, `ui`, `small`, `label`, `label-sm` | Waterline's type styles, with their line heights, weights and letter spacing from `tokens.json` |
| radius `sm`, `md`, `lg`, `full` | 6px, 12px, 20px, 9999px |
| heights `touch`, `touch-lg`, `touch-xl` | 48px, 56px, 72px |

Remove Meridian's 28px control heights and its shadow scale from the config. Then update every screen's classes to the new names in this same pull request, so the build passes. Keep the swap mechanical; Parts B and C change the layouts.

### A3. Fonts that work offline

- Add the `@fontsource/barlow` (weights 500, 600, 700) and `@fontsource/barlow-condensed` (weight 600) packages from npm. Both fonts are under the SIL Open Font License.
- Import them in `src/app/layout.tsx`, so the fonts ship with the app.
- Add the font files to the service worker's precache, so the first screen draws in Barlow with no signal.
- Remove Inter and JetBrains Mono from the app; the admin screens can add them back later.
- Turn on tabular figures (`font-variant-numeric: tabular-nums`) for every numeral set in `--font-data`.

### A4. Three themes

- The pre-paint script in `layout.tsx` reads `localStorage.theme` and accepts `night`, `day` or `red`. It maps the old values `dark` to `night` and `light` to `day`, and saves the new value. With nothing saved, it follows `prefers-color-scheme`: dark gives night, light gives day.
- `theme-toggle.tsx` becomes a three-way control in the top bar: Night, Day, Red light. It's a 48px button that opens a small menu, with each option's name in words and the current one checked. Its label says the current theme ("Theme: Night").
- `darkMode` in Tailwind matches `[data-theme="night"], [data-theme="red"]`.

### Part A acceptance

- BUILD-SPEC.md and CLAUDE.md say Waterline for the angler screens and Meridian for admin, as A0 lists.
- `npm run tokens:check`, `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e` all pass.
- Every screen renders in Night, Day and Red light with no default-palette or hex colour anywhere in `src/`.
- With the network off (Playwright offline mode), the first screen draws in Barlow, not a fallback font.
- A browser that saved `theme=light` under Meridian opens in Day.
- `scripts/contrast.mjs` runs against Waterline's tokens and passes AA for text in all three themes. Update the script if it reads Meridian's names.

---

## Part B: components

Build or restyle the shared components in `src/components/ui/` to match each Waterline component's `README.md` and `preview.html`. Use the `.wl-*` classes in `design-system/waterline/components/bundle.css` as the reference for every measurement: either import that file into `globals.css`, or rebuild each class in Tailwind. Pick one and record which in DECISIONS.md. Don't mix the two.

| Waterline component | Code | Change |
|---|---|---|
| Panel | `ui/card.tsx` → rename to `ui/panel.tsx` | 20px radius, `surface-2`, hairline edge, optional 48px header strip on `surface-1`, a muted variant. No shadows |
| DataField and field grid | new `ui/data-field.tsx` | Label in capitals above, numeral in the data face, unit after it, optional sub-line. Grid with `cols` 2 to 4, divided by hairlines; stacks under 360px |
| Gauge | new `ui/gauge.tsx` | 270° ring, `lume` live arc over a `surface-3` track, printed value in the centre, `role="img"` with an `aria-label`. Scale constants (1.0 to 4.0 mph) in `src/lib/gauge.ts` with a unit test for the arc maths |
| ZoneBar | new `ui/zone-bar.tsx` | Warm, target and cold bands with labels and a marker. Bands come from the caller; the component never invents them |
| Button | `ui/button.tsx` | Primary: `lume` fill, `lume-ink` text, `lume-edge` border, 56px, full width, one per screen. Secondary: 48px with a `border-strong` edge. Quiet: `lume-text`. Disabled: `surface-1` with a label that says what's missing |
| ChoiceTile | `ui/choice.tsx` | 48px tiles; selected is `lume-soft` with a `lume-text` edge and a filled check mark |
| DayStrip | new `ui/day-strip.tsx` | Weekday over date, 48 × 64px toggles, the selected one `lume`, a fade on the right edge, and `scrollIntoView` on change. The last item is "Other", which opens the date field |
| Chip | `ui/badge.tsx` → rename to `ui/chip.tsx` | Status (soft fill, icon and word), source (outline with a dot) and evidence tag (a 48px button around a chip). Capitals, data face |
| ListRow | new `ui/list-row.tsx` | Rank, 44px lead tile (takes `lure-picture`), title with up to three chips, sub-line, trailing value |
| StatusLight | replaces `connection-badge.tsx` | Light and word: Live data (round), Stale (rounded square), Sync failed (diamond), Offline (empty ring) |

Rules:

- Icons: Lucide, drawn at 20px in buttons and 14px in chips, `strokeWidth={2.5}`. Today they're 16px at 1.5.
- Every tappable thing is at least 48px. Replace the old 44px touch height with Waterline's `touch` (48px) and delete the `.on-water` class. Waterline's body size is the default everywhere.
- Status never by colour alone: every chip has a word, every status a word and an icon or shape.
- Update the tests that find components by their old names.

### Part B acceptance

- A test page at `/dev/components` (development builds only, never linked) shows every component in the states its README lists. Screenshots of it in all three themes are attached to the pull request.
- Unit tests cover the gauge arc maths, the DayStrip's scroll-into-view on selection, and the StatusLight's "most serious state wins".
- Every interactive element measures at least 48px tall in the Playwright run.

---

## Part C: screens

Apply the components to each screen. Follow "Applying it to the Conditions recommender" in `design-system/waterline/README.md`.

### C1. Top bar

App name on the left. On the right: the StatusLight (one at a time, the most serious state), Log, and the theme control. Full width on `surface-1` with a hairline bottom.

### C2. Home and the questions

- Port picker and Use my location (secondary button) in one Panel.
- The DayStrip replaces today's day chips. The separate Date field shows only after "Other".
- Each question group is a Panel with a header strip ("Your trip", "On the water", "Depth") and "Done" with a check once it's answered. Questions are ChoiceTiles.
- The page gets an `h1` at the top (it can be visually hidden), so the questions' headings come after it.

### C3. Result

- **Plan panel:**
  - Top: the Gauge with the spread speed on the left; on the right, "Run the whole spread" in a label, "on 4 lines" and the confidence chip.
  - Below a hairline: the confidence reason in one sentence.
  - Then the source chips in one row that wraps.
  - Then View conditions and Change conditions as quiet buttons.
- **Your spread:** one Panel per lure type, each with:
  - a header strip with the lure type and the line count chip;
  - a two-field grid with depth and speed at the lure in `data-lg`;
  - the ZoneBar, only when the engine returns water-temperature bands for the depth (the probe or buoy profile the depth chart already uses);
  - the ranked finishes as ListRows with their pictures, Top pick and trait chips;
  - "Why this setup" with evidence tag chips.
- **If nothing bites** and **Good to know** keep their content; Good to know is the muted panel.
- The swatch that "Why this setup" repeats from row 1, and its "A drawn swatch, not a photo" caption, leave the screen. The caption stays as the picture's alt text.

### C4. Conditions

- Panels for Water, Wind and Forecast.
- Station rows are ListRows: name and age on the left, the main reading as a trailing data value (`data-sm` with its unit), and source chips.
- The stations the engine read get a "Used for water" or "Used for wind" lume chip with a check.
- Sunrise and sunset are two DataFields. The data credit moves to the footer line.

### C5. Log screens

The sign-in panel, trip list, Active trip, probe and note screens use the same components:

- Fish on and Probe are primary buttons at `touch-xl` (72px).
- Readings are DataFields.
- Log entries are ListRows.

The one-primary-per-screen rule holds. On the Active trip screen, Fish on is the primary button, and Probe is a secondary button at 72px.

### Part C acceptance

- Screenshots of Home, Quick questions, Result (April 1 and a July date), Conditions, Log sign-in and Active trip are attached to the pull request, at 390px and 1440px, in Night, Day and Red light.
- The airplane-mode Playwright tests still pass, including the last setup on Home offline.
- Every screen has exactly one primary (lume) button, and one `h1`.
- Contrast is AA for text in all three themes on every screen, checked by `scripts/contrast.mjs` or the Playwright run.

---

## Open for the owner

- **Admin screens:** this doc leaves them on Meridian. If you'd rather the admin screens use Waterline too, say so before they're built.
