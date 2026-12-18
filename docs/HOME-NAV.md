# Home with the nav on the bottom (the owner's board "Home · final", D2)

Approved on the design canvas on 17 Dec 2026, after the boards Home with bottom nav, Ask kept apart (C), Less stacked (C8), Answer first and Run this today (A3, then D2 for the dials). The page's primary focus is the answer: what to run today. Everything else on Home serves it or follows it.

## 1. The order, top to bottom

1. **Top bar.** The port and day are one button where the logo was: the pin tile, the port's name with a chevron, and under it the day's line ("Today · Thu Dec 17 · Home port"). It opens Port and day as before. Then the freshness light, the desktop Ask icon and the theme switch. The logo shows only on screens with no port button. (`TripCard` portals into `#appbar-lead`; `.wl-topbar:has(.appbar-lead:not(:empty)) .appbar-home` hides the logo.)
2. **Advisory rows**, only when there is one.
3. **Run this today.** One glass card: its title inside, the low-confidence line when there is one, the fish picker (moved in from the trip card), then the two tiles, then the lure rows as before and "From Clear water · Change water clarity".
4. **Why this, today.** The AI summary, the readings, the radar card and Full conditions. The summary moved here from above the answer card: see section 4.
5. **Go deeper**: the closed panels as before.

## 2. Speed and depth as dials in wells (D2)

Each tile is a sunken well: darker than the card with an inner shadow. In it a 270° dial: the track, nine small ticks, today's range lit (lime mark for speed, sonar for depth, each with a soft glow), the break marked on depth with a dashed line, and the scale's numbers round the outside. The number sits in the dial's middle, the unit under it, clear of the arc. The caption is under the dial ("Can differ from your GPS", the depth line). The dial's `aria-label` reads the same words the bar did ("2.2–2.6 mph on a scale of 1 to 4 mph"). Arithmetic: `dialArc` in `src/components/quiz/home-answer.tsx`, on the same `AnswerScale` the bar used.

## 3. The foot: tabs, the action bar and Ask

`src/components/bottom-bars.tsx`, styles in `src/styles/bottom-bars.css`, steps in `src/lib/bottom-bars.ts`.

- **Tabs**: Today, Map, Weather, Log, each 64px tall with an icon and a word. The current one is bold in lume text with a bar above it, so it is never shown by colour alone. `tabFor` picks it from the path; a port's own pages light none.
- **Action bar** above the tabs. On Home it holds Start a trip (56px, the screen's one lume button, with "· N lines" from the boat) or Back to today on another day. During a trip it holds the trip bar instead on every screen but the log: an ember dot, "Trip on · 1 h 42 min", "Grand Haven · 4 lines down · 2 fish" and Open trip. The Log tab gets a small ember dot and ", a trip is on" for screen readers.
- **Ask** is a round 56px button floating above the right end of the bar, apart from the tabs. From 1024px it is hidden and the top bar's search icon opens Ask, as before.
- The bars are hidden where the old Ask pill was: on the trip screen and the setup flow (they have their own pinned foot) and while the Ask sheet is open.
- The page's foot padding follows the bars' measured height (`--bottom-bars-h`), so nothing sits under them.

The top bar's Map, Weather and Log links and the Ask pill are gone; the tabs and the floating button replace them.

## 4. The AI summary moves below the answer

#243 put the summary back above the answer card earlier on 17 Dec 2026. The board approved here puts it first in "Why this, today", after Start a trip: the answer is the page's focus, and the summary explains it. The card itself is unchanged (fixed height, skeleton while it loads). `docs/HOME-POLISH.md`, section 3, is updated to match.

## Screenshots

`docs/home-nav/`: Home at 390px in Night, Day and Red light, and Night scrolled to Why this, today.
