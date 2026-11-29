# ZoneBar

A horizontal bar split into warm, target and cold bands, with a marker for where the lure runs, like the training-zone bar on a sports watch.

## Rules
- Three bands at most: `zone-warm`, `zone-target` (`lume`) and `zone-cold`, separated by 2px gaps of the background.
- Every band is labelled under the bar with its range; the target's label is `ink`, weight 600. The bar alone never carries the meaning.
- The marker, a downward triangle in `ink`, shows the lure's depth.
- The whole bar is `role="img"` with an `aria-label` that reads the bands and the marker.
- For depth and water-temperature bands only. Ranges come from the engine; the consumer passes widths as shares.
