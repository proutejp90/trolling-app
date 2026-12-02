# Start a trip: rods, lines and trip details

The owner picked these on the design canvas (Conditions Recommender: Data Viz Designs) on 2 December 2026:

| Part | Pick | Board |
|---|---|---|
| Layout | Edit rods on the Setup row, a hint on each of Setup and Lines, clarity and speed folded into Trip details | Start a trip · Edit rods, revised |
| Colour | K2 · icons, bar and swatches | Start a trip · more colour · K1 to K3 |

This is `StartTrip` in `src/components/log/trip-screens.tsx`. It builds on the Edit rods button in PR #123, which opens the same rods sheet as the Boat card on Home (`docs/SETUP-FLOW-SPEC.md`). Nothing here changes what a trip stores.

The mockups use fabricated data: the typical boat (`TYPICAL_BOAT`) with the lead core off for the day.

## 1. Rules

The rules in `docs/LOG-SCREENS.md`, section 1, hold here too: six columns with 12px margins and gutters, 12px between blocks, corners 24/16/12/8/2, 48px targets, three themes at 390 and 360px. On this screen:

- **Start trip** is the one lume button.
- **Lume** marks what is on: a line tile that is on, the setup that is picked, the lines-on count and bar, and the edge of the today's setups card.
- **Sonar** marks the water and the rods: the Port icon's tint and the rod icon on each line tile.
- **Off** is a dashed edge and an empty circle, so on and off never rest on colour alone.
- Ember is not used here.

## 2. Start a trip

![Start a trip](start-trip/start-trip-390-night.png)

From top to bottom:

1. **Head.** "Start a trip", the date and time, and Back. Back does what Cancel does.
2. **Port.** A row across six columns: the pin icon in column 1 on a faint sonar tile, "Port" and the port name in columns 2 to 5, and a chevron in column 6. It opens today's port picker. The default port is the same as today: the last one used, otherwise the first in the list.
3. **Setup.** Shown only when My boat has at least one setup.
   - The label "Setup" in columns 1 to 3, with **Edit rods** in columns 4 to 6, right-aligned. Edit rods is a glass button, 48px, with the pencil icon.
   - The hint "Edit rods changes your boat in My boat."
   - One tile per setup and a last tile, "Lines one by one", three columns each. A setup's tile reads its name and its rod count ("My rods · 8") and shows the boat icon. The picked tile has a lume edge, a faint lume wash and a solid lume check; the others are dashed with an empty circle.
4. **Lines.**
   - The label "Lines" in columns 1 to 3. In columns 4 to 6, right-aligned, the count: the number on in lume (`font-data`) and "of N on" in ink-2.
   - Under it, one thin segment per line, lume when the line is on.
   - The hint "Turn a line off for today only. Each line that is on gets its own Fish on button."
   - One tile per line, three columns each, 48px tall. Each tile has its rod icon in sonar (rigger, diver or coil for lead core and copper), the line's name and the check. Off tiles are dashed, with the icon and name in ink-3. Long names wrap to two lines inside the tile.
   - The line names come from `rodLineNames` for a setup, or `LINE_NAMES` for lines one by one, as today.
5. **Today's setups.** The card shown today when the phone has a recommendation for this port, now with a 3px lume edge on its left. Under "Start with today's N setups" sit the lure colour of each setup as a small square, drawn with `swatchParts`, then "From the [port] recommendation". The check on the right turns it on or off, as today.
6. **Trip details.** A closed row (section 4).
7. **Start trip** (six columns, 56px, lume) and **Cancel** (six columns, quiet). Start trip stays off until at least one line is on.

## 3. Lines one by one

![Lines one by one](start-trip/lines-one-by-one-390-night.png)

With "Lines one by one" picked, or with no setup in My boat:

- **Edit rods is hidden.** It edits a setup, and none is picked.
- The Setup hint becomes "No setup. Pick today's lines below." With no setup in My boat, the Setup block is not shown at all, as today.
- Lines lists `LINE_NAMES`, and the saved choice (`log-lines`) is remembered as today.

## 4. Trip details

![Trip details open](start-trip/trip-details-open-390-night.png)

Water clarity and Speed comes from fold into one row, so Start trip sits higher on the page.

- **Closed:** "Trip details" with a summary line under it: a sonar dot and "Clarity: not set" (or the clarity picked), then a lume dot and "Speed: phone GPS" (or "Speed: probe at the ball"). Chevron on the right. The row is 48px or more and opens on tap and by keyboard.
- **Open:** the hint "Asked once per trip. You can change them later.", then Water clarity (Clear, Stained, Murky, Not sure) and Speed comes from (Phone GPS, Probe at the ball), as tiles of three columns. These are today's two choices with their values and defaults unchanged: clarity starts unset, speed starts at Phone GPS.
- It opens and closes with the motion spec's `Disclosure` (`docs/MOTION-SPEC.md`). Closed content stays off the page.
- It starts closed every time Start a trip opens.

## 5. Edit rods (sheet)

![Edit rods](start-trip/edit-rods-sheet-390-night.png)

As built in PR #123:

- Edit rods opens the `RodsList` sheet that the Boat card on Home uses, with the same handle and Done button.
- Changes save to My boat through `useMyBoat().save`, into the picked setup.
- After a change, that setup's lines start over from its new rods, all on.
- Done closes the sheet.

## 6. New words (for the owner to approve)

- "Edit rods changes your boat in My boat."
- "No setup. Pick today's lines below."
- "Turn a line off for today only. Each line that is on gets its own Fish on button." This replaces "The lines you will run today. Each gets its own Fish on button."
- "N of M on"
- "Trip details"
- "Clarity: not set" and "Speed: phone GPS", with their other values
- "Asked once per trip. You can change them later." (moved from the clarity choice)

## 7. Open questions (build with the placeholder)

1. **Rod icons.** The app has no rod-type icons yet. Placeholder: three simple line icons (rigger, diver, coil) drawn in the style of the Lucide set at 16px. Confirm or replace.
2. **A lure with no colour.** If a setup's lure has no base colour, its square uses `swatchParts`' unknown colour. Should it be left out instead?
3. **The new words** in section 6.

## 8. Acceptance

- [ ] Edit rods sits on the Setup row and shows only when a setup is picked. It is hidden for Lines one by one.
- [ ] Edit rods opens the same rods sheet as the Boat card on Home, and a change saves to the picked setup in My boat.
- [ ] Turning a line tile off changes only this trip. My boat is unchanged.
- [ ] The lines-on count and bar match the tiles that are on.
- [ ] Trip details starts closed. Its summary shows the picked clarity and speed source, and opening it shows the same two choices as today.
- [ ] Start trip stores the same trip as today: port, lines, clarity, speed source and setup.
- [ ] On and off differ by more than colour: dashed edge and empty circle when off.
- [ ] e2e: every cell on a column edge, corners only 24/16/12/8/2, every control at least 48px, at 390 and 360px.
- [ ] Night, Day and Red light pass AA.
