# Home polish (17 Dec 2026)

The owner's home screen UI polish spec: 12 fixes to Home. Start a trip is the screen's primary action and nothing competes with it. This file says what is built, numbered as the spec numbers it. Where it differs from the spec, DECISIONS.md says why.

## 1. One value a measure, with its source and age

On the water now shows three tiles. Each has one number, where it came from and how old it is, and the forecast on its own line, named as a forecast.

| Tile | Number | Source line | Forecast line |
| --- | --- | --- | --- |
| Wind | the station's reading | `Buoy · 8 hr old` | `Forecast: rises to 21 by 7 PM` |
| Waves | the buoy's height | `Buoy · 8 hr old` | `Forecast: 2–3 ft, next 4 hr` |
| Water | the surface, whole degrees | `Buoy · 20 min old` or `Lake model · 3 hr old` | `Forecast: air 35°, 69% rain` |

- A measured value leads. With no reading, the forecast is the number and the source line says so: `NWS forecast · 9 AM` (the forecast hour), or `NWS forecast · next 4 hr` for waves.
- The source line has the kind of station (`Buoy`, `Airport`, `Station`) so it fits a tile. The stations' full names are in one line under the tiles: `Readings from Muskegon Buoy, MI and Holland Buoy, MI · checked 9:40 AM`.
- A forecast value is never said to be "now". The Forecast row's closed line gives the hour: `Wind 16 mph SSE at 9 AM`.
- The surface is a whole number on the tile, as the AI summary says it. The summary is written from the same readings (`docs/AI-SUMMARIES.md`).
- Season notes says which surface temperature it means: `Chinook rules · surface averaged 61 °F` (a station's average over several days) or `model surface 61 °F`. It is not today's reading and can differ from the tile by a degree.
- The top bar's light says `Live data` only while the newest reading on screen is under 60 minutes old (`LIVE_MINUTES` in `src/lib/status.ts`). Older than that it is `Updated 8h ago`, drawn as a flat, unlit dash. Stale, Sync failed and Offline are unchanged and still come first.

Code: `waterNow`, `ageWords`, `stationKind`, `measuredFrom`, `readingStations` and `rulesLine` in `src/lib/home-top.ts`; `summaryLine` in `src/lib/forecast-view.ts`; `readingsNote` in `src/lib/home-h1c.ts`; `conditionsLight`, `newestReadingMinutes` and `updatedWords` in `src/lib/status.ts`.

## 2. Nothing moves after the first paint

- The AI summary is its own card above the answer card (the owner moved it back up on 17 Dec 2026; it was first built under Start a trip). Closed, it is always the same height: a label row, two lines of text and the More row. While the summary is on its way the card is there, empty for 300ms and then with skeleton bars. A one-line summary sits in the same two lines.
- If the summary fails, the card says `Summary unavailable` with a Retry button, in the same height. With Show AI summaries off, the card is not drawn at all, from the first paint.
- Before the server's first answer, Home draws the trip card and a holder a screen tall, and no answer card. Nobody knows yet whether questions come first, and a card drawn early would be pushed down by them. When the answer arrives everything is drawn in its place at once; questions that are open then are open without the opening animation.
- Reduce motion: the skeleton does not pulse (`docs/MOTION-SPEC.md`).

Measured on the built app (Muskegon, the autumn fixture): layout shift 0.03 or less at 375px, 0 at 768px and 1440px, in all three themes. Start a trip is drawn once and does not move.

Code: `BriefBlock` and `useSummaries` in `src/components/quiz/summaries.tsx`; the fallback branch in `src/components/quiz/quiz.tsx`; `.home-brief*` and `.home-wait` in `src/styles/home.css`.

## 3. Lime in Day

`--lume-mark` (`src/styles/waterline-additions.css`) is the colour of a small lime mark that carries meaning: the speed bar's fill and the dot at now on a sparkline. It is lime at Night and in Red light. In Day it is the olive the links use (`--on-glass-lume-text`), because lime on a light card measured 1.07 to 1.20:1. The olive measures 5.3 to 5.9:1. `node scripts/contrast.mjs` checks it against the panel, an inner tile and the speed half's tint, with a floor of 3:1.

The species dots are not changed here: the open pull request for the season card gives them new Day colours.

## 4. The radar card's three states

- **Loading**: a skeleton in the still's own 160px that says `Loading radar`.
- **Shown**: the map and the radar, with the frame's time.
- **Unavailable**: `Radar unavailable`, `Last radar 9:55 AM` (the last frame this card showed, or the last one the conditions job read) and a Retry button. Retry asks for the frame's time and its tiles again.

The map (water, shoreline, port) is drawn only under a radar picture. A shoreline with no radar on it reads as clear sky. The Retry button sits over the still, outside the card's link. The card's one-line forecast and its source are unchanged in every state.

Code: `src/components/weather/radar-card.tsx`, `stillState` and `lastRadarWords` in `src/lib/radar-still.ts`, `forget` in `src/components/weather/use-radar-tiles.ts`.

## 5. Settings

The top bar's last button has the settings icon and is named `Settings`. It used to show the current theme's icon (a moon at Night). It opens the same drawer and menu.

## 6. One heading

`Run this today` is the only large heading. The AI summary's `Today at Muskegon` is a label, in the label style, on its compact card above the answer card. Start a trip is not on the first screen of a 375 × 812 phone: with the summary above the answer its bottom edge is at 882px (it was 724px with the summary below). The owner chose the summary's place over the button's (17 Dec 2026).

## 7. Lure names

A lure's line under its type reads color · model · maker and wraps to a second line before it is cut. The maker goes last, so it is what a cut loses. `lureLine` in `src/lib/home-top.ts`; the model and maker come from the catalog through `lure_parts` in `src/server/ruleset.ts`.

## 8. Labels

- Depth with no break says `below the surface`, not `down`.
- The From line's button says what it changes: `Change water clarity` when clarity is the one answer, otherwise `Change answers` (`changeLabel` in `src/lib/home-view.ts`).
- The low-confidence line has the Info icon, not a circled X: it is a note, not an error.

## 9. Section labels

Every section label is the same: the label style, no icon. The radar's icon is gone.

## 10 to 12. The top bar

- The bar is as wide as the content column and centred, at every width. This is true on every angler screen, because they share the bar.
- It holds icons only, as it did on a phone: the status light is its dot (its words are its title and its accessible name), and Log is its icon.
- Every button in it is 48 × 48 and does not shrink.
- The line under the tiles has no trailing full stop: `checked 8:31 AM`.
