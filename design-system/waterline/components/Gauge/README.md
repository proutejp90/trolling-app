# Gauge

A three-quarter ring that shows where a value sits on its scale, with the value printed in the middle: the plan panel's spread speed.

## Anatomy
- **Track**: a 270° arc in `surface-3`, `stroke-gauge` wide, round caps.
- **Live arc**: the target range in `lume`, same width. A range draws as an arc segment; a single value as a short arc 2% long.
- **Centre**: label, numeral (44px in the data face) and unit.

## Rules
- One gauge per screen, for the number the screen is about. Everything else is a DataField.
- The numeral is always printed; the ring only shows where it sits. The SVG carries `role="img"` with an `aria-label` that says the value and the scale.
- Scale for speed at the lure: 1.0 to 4.0 mph. With `pathLength="100"`, the track is `stroke-dasharray="75 100"`; the live arc's length is the range's share of the scale × 75, and its `stroke-dashoffset` is minus the start's share × 75 (the ring starts at 135°).
- No needle and no animation on load. Where motion is allowed, the live arc may grow in once over 200ms.
