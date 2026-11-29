# StatusLight

A small light with a word, for the top bar: live data, stale, sync failed, offline.

## Rules
- Each state has its own shape as well as colour: live is a round `lume` light, stale a rounded square in `warn`, failed a diamond in `alert`, offline an empty ring.
- The word is always shown next to the light.
- One status light in the top bar at a time: the most serious state wins.
