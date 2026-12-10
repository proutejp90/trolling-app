# Trip: edit rods mid-trip

One build step for Claude Code, on its own branch, in one pull request with the acceptance list below as a checklist. Record every choice this doc leaves open in DECISIONS.md.

Today a trip's rods are fixed when it starts. An angler who puts out another rod, or takes one in for the rest of the day, has no way to tell the log. This step adds **Edit rods** to the trip's More menu. It opens a sheet listing every rod on the boat with a switch. Turning a rod on adds it to the trip and goes straight to choosing its bait. Turning one off pulls it with no hit. Rods themselves are still added and renamed in My boat.

Design reference: the owner's canvas "Conditions Recommender: Data Viz Designs" (https://claude.ai/artifact/H4jwQeTpmC16qA7T5M577k). The owner picked these boards on 3 December 2026:
- "Trip · add a rod mid-trip, on the grid, with ember" (the four screens: `docs/trip-edit-rods/step-1.png` to `step-4.png`; with both grids: `grids.png`).
- "Trip · edit rods, three ways": version R1, the sheet from More (`three-ways.png`, left pair).

Where this doc and a board differ, this doc wins. The boards use made-up data: a boat with six rods, four on the trip; the angler adds Port copper and takes Port diver out.

## Prompt to paste into Claude Code

Read `CLAUDE.md`, then `design-system/waterline/README.md`, then `docs/LOG-SCREENS.md`, then `docs/TRIP-EDIT-RODS.md`. Build it on its own branch. Write the tests for the new trip steps in `src/lib/trip.ts` first. Run `npm run lint`, `npm run typecheck` and `npm test`, then `npm run build:e2e` and `npm run test:e2e`. Open a pull request with the acceptance list as a checklist, and test it in Night, Day and Red light at 390px and 360px.

## What stays the same

- The engine, the rules, every API and the database schema. No migration is needed: the trip already re-sends its line names with every trip entry, and the server's upsert updates `trips.lines`.
- My boat and its rods (`src/lib/boat.ts`). This step never adds, removes or renames a rod on the boat.
- Start a trip, Edit trip, End trip, the rod cards, Set a rod, Change, Pull no hit, the Fish on pads, Talk and Hey Waypoint.
- Glass, the three themes, 48px targets, AA contrast, one lume button per screen.

## 1. The flow

1. **Open More.** The trip's More menu (`MoreMenu` in `trip-parts.tsx`) gets **Edit rods** as its first item, with the downrigger rod icon, above Edit trip and End trip. The menu stays three columns wide, right-aligned under the More button.
2. **Pick the rods.** Edit rods opens the **Rods on this trip** sheet (section 2). The angler turns rods on and off. Nothing changes until Done.
3. **Done.** For each rod turned off that is down, its pass closes with no hit, as Pull no hit does. Then rods turned on are added. Then a line confirms what came up (section 4). If any rod was turned on, its **Set a rod** form opens at the top of the rod list (section 3).
4. **Set its bait.** The angler checks or changes the starting setup and taps **Line down**. The rod gets its own card and Fish on button, first in the list. With two or more rods turned on, their forms open one after another, in boat order. **Not now** leaves a rod in Rods up, set later from there.

**Cancel** (or a tap outside the sheet, or Escape) closes the sheet and changes nothing.

## 2. Rods on this trip (the sheet)

A bottom sheet in glass, 12px in from the phone's left, right and bottom edges, 24px corners, over a dimmed trip screen. Focus moves into it and is trapped there; it closes with Escape and returns focus to More. It uses the motion blocks for sheets (`docs/MOTION-SPEC.md`).

On its own six columns, 12px in from its edges:

1. **Header row** (48px): "Rods on this trip" in `title-3` (22px, bold) in columns 1 to 4. Under it, in `small`: the count in `lume-text` and bold, "of 6 on", then a dot and **your boat** in `ember-text` with a small boat icon. **Cancel** in columns 5 to 6, right-aligned, `ink-2`.
2. **Bar**: one segment per boat rod, 4px tall, lume for each rod on, `--glass-hair` for each off. It updates as switches change.
3. **Hint** in `small`, `ink-2`: "Turn a rod on to give it a Fish on button. Turning one off pulls it; what you logged on it stays."
4. **Rod list**: one 56px row per rod on the boat, in My boat's order, split by full-width `--glass-hair` lines:
   - Column 1: a 36px tile with the rod's icon (`RodIcon`, `rodIconFor(name)`), `ink-2` when on and `ink-3` when off.
   - Columns 2 to 5: the rod's name (16px, 600, `ink` when on, `ink-2` when off), and under it one status line in `small`:
     - On the trip and down: "Down · 24 min" (`ink-2`).
     - On the trip and up: "Up".
     - Not on the trip: "Off this trip" (`ink-3`).
     - Turned **off** in this sheet while down: a warning icon and "Comes up with no hit at Done" in `warn`.
     - Turned **on** in this sheet: a plus icon and "You'll set its bait next" in `lume-text`.
     - A rod with a hit waiting for landed or lost can't be turned off: its switch is disabled and the line reads "Finish the hit first".
   - Column 6: a switch (`role="switch"`, 52 × 32, inside a 48px target), lume when on. Its name is the rod's name.
5. A 48px line in `small`, `ink-3`: "Add or rename rods in **My boat**". "My boat" is a link to `/boat` in `ember-text` with the boat icon. Following it keeps the trip as it is; the sheet's changes are dropped.
6. **Done**: the sheet's lume button, full width, 56px. While the sheet is open it is the screen's one lume button.

A boat with no rods set up (only the default line names) lists the trip's line names plus `LINE_NAMES`, as Start a trip does.

**Rods that aren't on the boat** (a trip started with "Lines one by one" can use names that aren't in My boat) are listed too, after the boat's rods, with the same switch and status line.

## 3. Set a rod for a new rod

- The existing Set a rod form (`SetLineForm`) for the new rod, in a rod card at the top of In the water, with a 1px lume edge at 35% so it reads as the one to finish. The card's head: the rod icon in a lume-tinted tile, the rod's name (18px, bold), and "New on this trip" in `small`, `ink-2`.
- **Starting setup**, in this order:
  1. The setup today's recommendation gives this rod (the spread built for the boat's rods, as Start a trip's "Start with today's setups" uses). Its first field's label carries "· from today's setup" in `lume-text`.
  2. Otherwise the last setup run on this rod name on this trip (`line.last`).
  3. Otherwise `defaultSetup` from the other lines, as today.
- A rod turned off and on again on the same trip starts from **today's setup** too, by the same order: the recommendation first, then its last setup.
- **The fields are the form's own, unchanged**: Lure type, Lure (or a typed name, size and colour), Finish, Attractor and its finish, Leader (inches), Depth, Water depth and Break depth. The board's "Copper out · your rod" field and its "8 ft" leader don't match the form: there is no rod-length field today, and the leader is in inches. Don't add fields in this step (see Open questions).
- **Line down** is the form's lume button, as today. **Not now** is a quiet button under it.
- Fields the form already sets side by side are three and three columns.

## 4. What the trip shows after Done

- A quiet line under the info bar, 48px, glass, with a check icon, said once and announced (`role="status"`): "Port diver came up, no hit. Its passes are saved." With two rods: "Port diver and Starboard lead core came up, no hit." It leaves when the angler next taps anything.
- "4 of 6 rods" beside In the water counts rods on the trip out of rods on the boat.
- **Rods down** in the info bar counts down out of on, as now (2/4 after Port diver comes up; 3/4 once Port copper is down).
- *(Replaced on 10 Dec 2026 by `docs/TRIP-LINES-FIRST.md`, 3a: rows and pads run riggers, divers, the rest, then flat lines, and a rod added mid-trip is first inside its own group.)* A rod added mid-trip goes to the **top of the list** and stays there for the rest of the trip, newest first, with "Just down" in `lume-text` under its time for its first minute. Rods the trip started with keep their order under it.
- A rod turned off disappears from the rod list, Rods up and the Fish on pads. Its passes stay in the log, the trip's summary and the recap.

## 5. The trip on the phone (`src/lib/trip.ts`)

Two new pure steps, tests first:
- `addLines(s, names, at)`: appends a `LineState` for each name not already on the trip, or turns back on a line that was turned off. Each new line takes its starting setup as section 3 says (passed in, so the step stays pure).
- `removeLines(s, names, at)`: for each line that is down, closes its pass with no hit at `at` (the same entry as `pull`); then marks the line `off: true`. A line with a waiting hit is refused and left as it is.

`LineState` gets `off?: boolean`. Screens skip lines that are off. `tripOp` keeps sending **every** line name the trip has had, on or off, so `trips.lines` lists all the rods fished that day and no history is lost. Both steps queue a trip entry, so the change syncs like Edit trip does. Voice applies to lines that are on only.

## 6. The grid

The same tight grid as Home (docs/HOME-H1C.md, section 7):
- **Page**: six columns, 12px margins, 12px gutters.
- **Cards, the sheet and the menu**: 12px padding and their own six columns, 12px gutters. Icons in column 1, names and status in 2 to 5, switches, counts and menu buttons in 6. Depth and time down are three and three.
- **Rows**: list rows 56px, text lines 48px, blocks 12px apart. Dividers run the full width inside a card.
- Text outside a card (In the water, the count) starts 12px in.

## 7. Colour

- **Lime**: Done and Line down (one lume button at a time), switches that are on, the count, "You'll set its bait next", "from today's setup", "Just down".
- **Ember**: only what's yours. On these screens: "your boat" in the sheet's header and the My boat link. Small marks, never fills or switches.
- **Warn**: "Comes up with no hit at Done" and a rod past its swap time, each with its icon.
- Everything else is ink on glass.

## 8. New words

"Edit rods" (the menu item), "Rods on this trip", "4 of 6 on", "your boat", "Off this trip", "Comes up with no hit at Done", "You'll set its bait next", "Finish the hit first", "Add or rename rods in My boat", "New on this trip", "from today's setup", "Not now", "Port diver came up, no hit. Its passes are saved.", "Just down".

## 9. Acceptance

- [ ] More lists Edit rods first, then Edit trip and End trip.
- [ ] The sheet lists every boat rod in My boat's order with its icon, status line and a switch; the count and bar follow the switches.
- [ ] Nothing changes until Done; Cancel, Escape and a tap outside drop the changes.
- [ ] Turning off a rod that is down warns "Comes up with no hit at Done"; Done closes its pass with no hit, and the quiet line says so.
- [ ] A rod with a waiting hit can't be turned off.
- [ ] Turning a rod on opens its Set a rod form after Done, filled from today's setup when the recommendation has one, and labelled so.
- [ ] Two rods turned on open two forms in turn; Not now leaves a rod in Rods up.
- [ ] A rod turned off and on again starts from today's setup.
- [ ] Rods added mid-trip sit at the top of the list for the rest of the trip, newest first.
- [ ] The sheet lists the trip's rods that aren't on the boat, after the boat's rods.
- [ ] After Line down the new rod has its own card at the top of the list, and its own Fish on pad.
- [ ] A rod turned off leaves the rod list, Rods up and the Fish on pads; its passes stay in the log and the summary.
- [ ] `trips.lines` lists every rod the trip had, and the change syncs offline and later like any trip entry.
- [ ] The My boat link opens `/boat` and leaves the trip as it was.
- [ ] Ember appears only on your boat and the My boat link.
- [ ] The sheet traps focus, closes with Escape and returns focus to More; every switch has the rod's name.
- [ ] Every block sits on the page and card grids at 390px and 360px; nothing spills sideways at 150% zoom.
- [ ] Night, Day and Red light all pass AA.
- [ ] Unit tests cover `addLines` and `removeLines`, including a line turned off and on again, and a refused line with a waiting hit.

## 10. Open questions

- **A rod-length field.** The board shows "Copper out 300 ft · your rod", taken from the angler's rod in My boat with an ember mark. `SetLineForm` has no such field, and passes store no line length. Adding it (for copper, lead core and divers) needs a schema change and its own spec. Until then, the ember "your rod" mark has nothing to sit on.

Settled by the owner on 3 December 2026:
- **A rod turned off and on again** starts from today's setup (section 3).
- **Rods added mid-trip** stay at the top of the list for the rest of the trip (section 4).
- **Rods that aren't on the boat** are listed in the sheet, after the boat's rods (section 2).
