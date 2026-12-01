# Lure picture: bottom sheet

Written 2026-12-01 from the owner's pick, "Lure picture · A · bottom sheet", on the design canvas "Conditions Recommender: Data Viz Designs" (with "· A · no photo yet (drawn)").

Tapping a lure's picture (`LureZoom`, `src/components/ui/lure-zoom.tsx`) opens it large so the angler can see the pattern.

## Phone (under 1024px): a bottom sheet

- Rises from the bottom edge, full width, 16px top corners, with the page dimmed behind it. It is at most the window's height less 56px, and scrolls inside if taller.
- **Top strip:** a grabber, then a short label (the type, and "top pick" for the first setup) over the colour's name in 22px bold, with a 48px Close button.
- **Picture:** the photo at its biggest size in a 12px-cornered panel, or the drawn swatch tagged "Drawn, no photo yet".
- **Body:**
  - the lure;
  - its colours as swatch chips (base, then second colour), each a 20px square in the colour it is drawn in, beside its name (`lookChips` in `src/lib/swatch.ts`); "Colour not confirmed yet" when there are none;
  - the finish chips (Glow, UV, House brand);
  - a footer with the photo's credit (or the drawn-swatch note) and "Swipe down to close".
- **Closing:** pull the top strip down more than 96px and let go; Escape; Close; or a tap on the dimmed page. A shorter pull settles back. Focus returns to the picture.
- **Motion:** slides up and back down. With reduced motion it appears and goes with no movement.

## Stepping through the spread

Added from board B ("full screen, swipe through the spread"). When the spread has two or more lures with pictures, the sheet steps through all of them, in the spread's order (`zoomSpread` in `src/lib/lure-zoom.ts`):

- It opens on the lure that was tapped. A chip on the picture says "{n} of {total} in your spread".
- Swipe the picture sideways more than 56px for the next (swipe left) or previous (swipe right) lure. Vertical scrolling still works on the picture.
- Under the picture: a 48px **Previous lure** button, page dots, and a 48px **Next lure** button. Each is disabled at its end.
- The name, label, lure, colours, finishes and credit change with the lure. The name is a polite live region, so a screen reader hears the new one.
- The footer hint reads "Swipe sideways for the next lure". Pulling the top strip down still closes it.
- With one lure, none of this shows.

## Desktop (1024px and up): a centred card

The same contents in a 560px card with 16px corners. There is no grabber, no swipe hint, and it uses the dialogs' scale-in.

## Not changed

- What the sheet says: every word and number is one the lure's row already holds.
- It is a native `<dialog>`, built only while open.
