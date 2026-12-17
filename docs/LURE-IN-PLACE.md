# Lures open in place (Home)

Owner, 10 Dec 2026. Mock: the LureInline board on the design canvas.

## What changed

- Tapping a lure row in **Run this today** opens that lure's panel right under the row. Before, it opened Lure details further down the page and scrolled there. A panel that opens below the bottom of the screen is brought up just enough to be seen once it has opened; one already in view stays put.
- One panel is open at a time. Tapping the open row closes it. The row has a chevron and `aria-expanded`, and its panel is `#lure-panel-<type>`.
- The panel holds the lure type's colors, best first, each with its picture, chips and lure name. Tapping a picture still opens the lure drawer (`docs/LURE-SHEET.md`).
- **No repeated speed or depth.** The card already shows them up top. The panel adds a line, "This lure: 50 to 90 ft down · 2.0 to 2.2 mph at the lure", only for the figure that differs from the card's.
- Why this setup stays at the foot of each panel, still hidden behind `HOME_HIDDEN.setupWhy`.
- Tapping a bar in the water column opens that lure's panel too.

## Lure details is now Tips and notes

- The Go deeper row keeps what wasn't about a single lure: your notes, tips, recent reports, the last report and Good to know. It's called **Tips and notes** ("Tips, DNR reports and notes").
- It isn't called "How to run it" because the cold-season tip deck already has that title.
- The setup cards and the speed-by-lure chart are gone from it. The chart was already hidden (`HOME_HIDDEN.speed`), and a lure's own speed now shows in its panel when it differs.

## Checks

- e2e: `home-h1c` (row opens and closes its panel, no chips on the closed card), `quiz` (one panel open at a time, no sideways scroll, the drawer opens from a picture, each panel names its own depth only when it differs), `mobile-polish` 3/10, `motion` and the lure sheet tests now open the lure from its row.
