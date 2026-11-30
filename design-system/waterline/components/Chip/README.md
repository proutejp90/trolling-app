# Chip

Small capitalised tags that say where a number came from, how sure the app is, or what a lure is.

## Kinds
- **Status** (soft fill, icon and word): `wl-chip-alert` (Low confidence, with an X in a circle), `wl-chip-warn` (stale, month default, offline; a clock or warning icon), `wl-chip-lume` (Top pick), neutral (`4 lines`).
- **Source** (`wl-chip-outline` with a dot): what fed the engine. The dot's colour names the source (`sonar` for a buoy, `ink-3` for your answer, `warn` for a month default), and the words say it too: "Water 42 °F · buoy".
- **Personal** (`wl-chip-ember`): the angler's own data, such as "Your log", "Your time" or "6 hits in 14 passes". Ember soft fill with ember text.
- **Evidence tag** (`wl-chip-btn` wrapping a chip): Science, Reports, Lore, Your log. The button is 48px tall for the thumb; the chip inside stays small. Tapping opens one line under the reason.

## Rules
- Every chip has a word. Status chips also have an icon, so nothing depends on colour. That matters most in Red light mode, where every colour is red.
- At most three chips on one row of a list; collapse the rest into "+2".
- Chips aren't buttons, except the evidence tag, which is built as one.
- Never label something "you" that the angler didn't answer in this session; a remembered answer says "last trip".
