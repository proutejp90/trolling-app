# Waterline

The design system for the Conditions recommender: a rugged, glanceable instrument for Lake Michigan salmon trollers. It takes its cues from outdoor sports watches and marine displays: a black face, big numbers in data fields, one bright signal colour, and modes for sunlight and for pre-dawn darkness. It is its own system, with no watch maker's branding, fonts or icons.

## Principles

1. **Read it in one glance.** An angler looks down between rod checks on a moving boat. Every screen leads with one number (the spread speed, a depth), printed big in the data face. Words explain; numbers lead.
2. **One number per field.** Data sits in fields with a label above and a unit beside, in a grid divided by hairlines, the way a watch shows its readouts. No paragraphs where a field will do.
3. **One signal colour, one personal colour.** `lume`, a glow-lure chartreuse, marks the one thing to act on: the primary button, the chosen answer, the target band. If two things on a screen are lume, one of them is wrong. `ember`, a vibrant orange, marks what is the angler's own: their log, their results, their time on the water, their catches. Lume says "do this"; ember says "this is yours".
4. **Works in any light.** Three themes: Night (true black, the default), Day (black on white for direct sun) and Red light (everything in red, to keep night vision before sunrise). The app follows the phone's setting on first load, and the top bar has a switch.
5. **Wet hands, gloves, waves.** Nothing tappable is under 48px. The primary action is 56px and full width. Text is never under 13px.
6. **Never colour alone.** Every status has a word and a shape or icon. In Red light mode every colour is red, and the app must still make sense.
7. **No decoration.** No gradients, no shadows, no illustrations, no emoji. The only shapes are panels, rings and bands that carry data.

## Content

- Short and plain. Sentence case for everything except labels.
- **Labels and units are capitals** (`label`, `label-sm`), the only capitals in the app: SPEED AT THE LURE, MPH, °F.
- A number always carries its unit. Ranges use an en dash with no spaces: "2.4–3.0 mph", "0–30 ft".
- Say where a number came from, in words: "Water 42 °F · buoy", "Depth · month default". Never call something "your answer" unless the angler gave it in this session; a remembered answer is "last trip".
- Give the true reason. Depth comes from buoy water readings; sky and wind come from the forecast. Don't blame one for the other.
- Lore is labelled Lore. The app never presents captain experience as research.

## Visual foundations

### Colour

| Role | Tokens | Use |
|---|---|---|
| Ground | `bg`, `surface-1`, `surface-2`, `surface-3` | Black screen, header strips, the panel face, pressed and track states |
| Lines | `border`, `border-strong` | Hairlines between fields and rows; control edges (3:1 or better) |
| Text | `ink`, `ink-2`, `ink-3` | Numerals and titles; secondary text; labels and units. All at least 4.5:1 on panels in every theme |
| Signal | `lume`, `lume-ink`, `lume-text`, `lume-edge`, `lume-soft` | The one action and the chosen state. `lume` is a fill; as text use `lume-text` |
| Personal | `ember`, `ember-ink`, `ember-text`, `ember-edge`, `ember-soft` | What is the angler's own: Your log evidence, personal results, Your time, their catches. `ember` is a fill; as text use `ember-text` |
| Data | `sonar`, `sonar-soft` | Measured water data and info |
| Status | `warn`, `alert` and their `-soft` grounds | Stale, defaults, offline; low confidence, failed sync |
| Zones | `zone-cold`, `zone-target`, `zone-warm` | Depth and temperature bands, always labelled |
| Focus | `focus` | 3px keyboard ring, 2px offset |

Ember sits close to `alert` in lightness at night and to `warn` in daylight, so it never stands in for a status: warnings and alerts always carry their icon and word, and ember never does either job.

Night is the primary theme. Day keeps the chartreuse fill on the primary button and gives it an ink edge (`lume-edge`); lume text turns olive (`lume-text`) so it stays readable on white. Red light maps every colour to red shades that differ in lightness, so zones and states are told apart by their labels and shapes.

### Type

Two families, both open source (SIL Open Font License) from Google Fonts:

- **Barlow Condensed** (`--font-data`) for numerals, labels and units: narrow, so big numbers fit two across on a phone. Always tabular figures (`.wl-num`).
- **Barlow** (`--font-ui`) for everything you read: body, buttons, titles.

Styles: `data-xl` 72px (one per screen), `data-lg` 48px, `data-md` 32px, `data-sm` 22px; `title-1` 24px (the h1), `title-2` 18px (panel headers); `body` 16px (the default), `ui` 15px (buttons, tiles, rows), `small` 13px (the floor); `label` 13px and `label-sm` 12px in capitals with open tracking.

The app must self-host both fonts (download the woff2 files into the app), so they work offline on the water. The previews here load them from Google Fonts.

### Shape, space and layout

- **Panels are bezels:** `surface-2`, a `border` hairline and `radius-lg` (20px). No shadows anywhere.
- **Controls** use `radius-md` (12px); chips `radius-sm` (6px); day buttons and lights are pills.
- 4px grid: 12px inside fields, 16px panel padding, 24px between panels, 32px between zones.
- Screens are one column, up to 480px wide, centred on larger screens. The top bar spans the full width.

### Iconography

Lucide-style line icons: 24px grid, drawn at 20px in buttons and 14px in chips, 2.5px stroke, round caps. Icons say what a status is; they never stand alone without a word. No emoji, no filled icon sets, no brand marks.

## Components

| Component | Use |
|---|---|
| DataField | A labelled number in a field grid. The base unit of every screen |
| Gauge | The ring around the screen's one key number (spread speed) |
| ZoneBar | Warm / target / cold bands with the lure's depth marked |
| Panel | The bezel card with an optional header strip |
| ListRow | Ranked finishes, stations, log entries |
| Button | One lume primary per screen; secondary; quiet |
| ChoiceTile | Big radio tiles for the quick questions |
| DayStrip | The scrolling day picker |
| Chip | Status, source and evidence tags |
| StatusLight | Live, stale, sync failed, offline in the top bar |

Class names are in `components/bundle.css` (`.wl-*`). Each component's README says what the consumer provides.

## Applying it to the Conditions recommender

- **Plan panel:** Gauge with the spread speed, then a DataField row for depth and lines, then the source chips. Confidence is a status chip next to the gauge.
- **Setup cards:** Panel with a header strip (lure type, line count), a two-field grid (depth, speed at the lure), a ZoneBar for depth bands, then ListRows for the ranked finishes.
- **Quick questions:** ChoiceTiles in one Panel per group, with "Done" in the header when answered.
- **Conditions:** Panels for Water, Wind and Forecast; station ListRows with the reading as a trailing data value, and "Used for water" or "Used for wind" chips on the stations the engine read.
- **Top bar:** app name, StatusLight and the theme switch (Night, Day, Red light).

This system replaces Meridian on the angler screens. The admin screens can keep Meridian. Update the repo's CLAUDE.md design section when the switch is made, so Claude Code follows Waterline there.
