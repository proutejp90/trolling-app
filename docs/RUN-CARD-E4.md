# Run this today: speed and depth on their scales (E4)

Chosen by the owner on 14 Dec 2026 from the "Run this today" boards on the design canvas (E4, on the grid). It replaces the "no bars" rule in `docs/HOME-H1C.md`, 3.4. Nothing else on the card changes.

## What the card shows

Speed and depth sit in two tiles side by side, built on the same rows so their bars sit level:

| Row | Height | Speed | Depth |
|---|---|---|---|
| Label | 16 | Speed at the lure (HOME-H1C 3.4 keeps this label) | Depth |
| Number | 32, then 4 | 1.8–2.2 mph, lume | 60–80 ft, sonar |
| Line | 16, then 8 | Can differ from your GPS | `depthLine`: "Below the 60 ft break", "Above…", "Across…", or "140 ft of water"; "down" when there is neither |
| Bar | 16 | today's range lit in lume | today's range lit in sonar, the break as a dashed mark |
| Scale | 16 | 1, 2, 3, 4 | 0, "60 break", the end |

Padding is 12 all round, with 4 under the number and 8 before the bar, so each tile is 132 tall (option A, 15 Dec 2026; it was 112 at first). The card still fits the first screen at 390 × 844 with Start a trip (tested). To make room, the confidence line on Home no longer adds the readings time, and the break-depth reason reads "Depth comes from your break depth."

## The scales

- Speed uses the Gauge's scale, 1 to 4 mph (`SPEED_SCALE`), one tick a mph.
- Depth runs from 0 to the water depth when the engine has it, otherwise a quarter past the deepest number on the card (`depthScale`), rounded up to the next 10 ft.
- The break is the water column's (probe, buoy or lake model) or, failing that, the one the rules read (`Recommendation.break_ft`: the angler's probe or answer, or a DNR report). With no break, the scale has a middle tick.
- An end tick within 25% of the break's tick is left out so labels never touch.

The arithmetic is `answerScale` in `src/lib/home-top.ts`, with tests in `tests/home-top.test.ts`.

## Colour and size

The speed bar's lit range is filled lume. Home keeps lume fills for things you tap (Start a trip); the bar is a mark on a scale, not a control, so the check in `e2e/home-refine.spec.ts` leaves `.h1c-scale-fill` out. Scale numbers are 12px, Home's smallest text.

## Words

Each bar is `role="img"` with its numbers in words ("60–80 ft on a scale of 0 to 100 ft, break at 60 ft"). The numbers are also printed above it, so the bar adds no figure the card doesn't say. There are no drawings: the owner turned down the illustrated versions.
