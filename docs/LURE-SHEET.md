# Lure picture: a bottom sheet you can swipe through

Written 2026-12-01 from the owner's pick on the design canvas "Conditions Recommender: Data Viz Designs":

- "Lure picture · A · bottom sheet", the layout;
- "Lure picture · A · no photo yet (drawn)", the drawn state;
- "Lure picture · B · full screen, swipe through the spread", for its swiping only.

Pictures: `docs/lure-sheet/`.

Tapping a lure's picture opens it large, so the angler can see the pattern. Today that's a plain centred box (`LureZoom`, `src/components/ui/lure-zoom.tsx`). This spec replaces it on phones with a bottom sheet that steps through every lure in the spread.

## 1. Where it opens

Anywhere a lure's picture is a `LureZoom` button today:

- the lure rows in Lure details on the phone;
- the lure lines on the desktop Plan.

The picture button stays as it is: at least 48px, with `aria-label` "See the pattern: {colour name}".

## 2. The sheet (under 1024px)

Picture: `docs/lure-sheet/sheet-390-night.png`.

**Frame**

- It rises from the bottom edge, full width, with 16px top corners and a hairline along its top edge. The page behind dims, as for the app's other dialogs.
- Its height is at most the window's height less 56px. Taller content scrolls inside the sheet; the page behind never scrolls.
- It respects the phone's bottom safe area.

**Top strip** (the part you pull)

- A grabber: 40 × 4px, centred.
- A short label: the lure type, plus "· top pick" for the first setup ("Body bait · top pick").
- Under the label, the colour's name: 22/28px, bold. It's the dialog's name and its `h2`.
- On the right, a 48px Close button: an 8px-cornered square with an X, `aria-label` "Close".

**Picture** (drawer A, picked 2026-12-15 from "Home · Drawer A, on a strong subgrid"; picture `docs/lure-sheet/drawer-a-390-night.png`)

- One well, 264px tall, 16px corners, 12px side margins, on the plain surface: the colour no longer floods it.
- Inside: the photo shown whole (contain), or the drawn swatch at 160px, centred.
- Written on the well: at its top left, the photo's credit ("Photo: the app's own." when there's none), or "Drawn from the color record, not the exact pattern".
- With two or more lures: 48px Previous and Next buttons sit 12px inside its bottom corners, with "{n} of {total} in your spread" between them. There's no separate row of arrows and dots.

**Body** (16px sides)

1. Three fact rows, 40px each, labels in the first third and values after: **Lure** ("{lure name} · {type}"), **Colors** (a 14px swatch and the name for each colour, or "Not confirmed yet"), **Marks** (Glow, UV, House brand, joined with " · "; the row is left out when there are none).
2. A quiet hint, hidden from screen readers: "Swipe the picture for the next lure" with two or more lures, otherwise "Swipe down to close".

**Closing**

- Pull the top strip down more than 96px and let go. While you pull, the sheet follows your finger; a shorter pull settles it back.
- Escape, Close, or a tap on the dimmed page also close it.
- A press on a button inside the top strip is never taken as a pull.
- Focus returns to the picture that opened it.

## 3. Stepping through the spread

From board B. When the spread has two or more lures with pictures, the sheet steps through all of them, in the spread's order.

- It opens on the lure that was tapped.
- A chip on the picture's top right reads "{n} of {total} in your spread".
- **Swipe** the picture sideways more than 56px: left for the next lure, right for the previous one. Vertical scrolling still works over the picture.
- **Under the picture:**
  - a 48px **Previous lure** button on the left;
  - page dots in the middle, with the current one longer and in ink;
  - a 48px **Next lure** button on the right.
  Each button is disabled at its end of the spread.
- Everything in the sheet changes with the lure: the label, name, picture, lure line, colours, finishes and credit. The name is a polite live region, so a screen reader hears the new lure's name.
- Pulling down still closes the sheet from any lure.
- With one lure, the count, the buttons and the dots don't show.

Setups with no picture are skipped.

## 4. Desktop (1024px and up)

- The same contents in a centred card, 560px wide, with 16px corners on all sides, using the dialogs' scale-in.
- No grabber, no pulling and no swipe hint. Previous and Next work as on the phone, and so do the left and right arrow keys.

## 5. Motion

- The phone sheet slides up from the bottom edge and slides back down when closed (about 200ms, easing out). The desktop card uses the dialogs' existing fade and scale.
- With reduced motion, the sheet appears and goes with no movement, and stepping between lures doesn't animate.

## 6. Data and words

- Nothing new is worked out. Every word on the sheet is already on the lure's row or in its colour record: name, type, top pick, lure, colours, finishes and credit.
- The colour chips' fills come from the swatch's own colour table (`src/lib/swatch.ts`), which is the same source as the drawn swatches.
- It stays a native `<dialog>`, and its contents are built only while it's open.

## 7. Acceptance

- At 390px, the sheet's bottom sits on the window's bottom edge and it spans the full width. At 1440px it's a centred card no wider than 560px.
- Its colours show as chips (or "Colour not confirmed yet"), and the drawn state carries its tag and note.
- A pull of more than 96px from the top strip closes it; a 30px pull doesn't. Tapping Close always closes it.
- With two or more lures:
  - it opens on the tapped lure, showing "1 of {total}" for the first;
  - Next shows the second lure's name and "2 of {total}";
  - a sideways swipe back shows the first again;
  - Previous is disabled on the first lure and Next on the last.
- Escape closes it and focus returns to the picture.
- Every target is at least 48px. It's checked in Night, Day and Red light, and passes the contrast script.
- Every existing lure picture test still passes, updated only where it reads wording this spec changes.

## Open for the owner

1. **Desktop arrow keys.** The left and right arrow keys step through the spread on desktop. Keep that?
2. **Top pick wording.** The label says "top pick" only for the first setup, as the rows do. Should it also show the line count ("2 lines"), as board B did?
