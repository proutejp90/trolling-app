# ChoiceTile

A large radio tile for the quick questions: time on the water, clarity, sky, wind, depth.

## Anatomy
A `<label class="wl-choice">` wrapping a real `<input type="radio">` (visually hidden, still focusable), a 20px round mark and the option text. Tiles sit in `.wl-choices`, a `<fieldset>` with a `.wl-label` legend: two across on phones, `--cols` up to 4 on wider screens.

## States
- **Unselected**: `surface-2`, `border-strong` edge, empty ring.
- **Selected**: `lume-soft` background, `lume-text` edge, and the ring filled `lume` with a check, so the state reads by shape as well as colour.
- **Focus**: a 3px `focus` ring outside the tile.

## Rules
- At least 48px tall; the text wraps rather than shrinks.
- Never preselect a value the angler didn't give, unless the screen says where it came from ("From your last trip").
- A question card's header says "Done" with a check once its tiles are answered.
