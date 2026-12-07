# Walleye seed files (first pass, 2026-12-01)

Same formats as the trout seed files.

| File | Rows | What it holds |
|---|---|---|
| `walleye_models_sizes.csv` | 20 | Models and sizes with length, weight and dive depth where a maker or retailer page states them |
| `walleye_colorways.csv` | 395 | Color names for six models, as listed by retailers on 2026-12-01 |
| `walleye_colorways_excluded.csv` | 40 | FishUSA exclusive and custom colors, left out to match the trout catalog decision |
| `walleye_lures.csv` | 19 | Lures and harness colors that published articles name for Lake Erie and Saginaw Bay, with how they were run |

## Colors by model

- Reef Runner 800 Series Deep Diver: 137
- Wolverine Tackle Silver Streak Mini: 83
- Bandit Walleye Deep Diver: 81
- Wolverine Tackle Silver Streak Jr.: 58
- Moonshine Walleye Spoon: 18
- Rapala Down Deep Husky Jerk: 18

## Known gaps

- No photos and no base colors yet. `color_words_in_name` is read from the name only and is blank for most names.
- `shared_pattern` is filled only when the same pattern name appears on two or more models.
- Color lists reflect what one retailer showed that day, so discontinued or out-of-stock colors may be missing. Bandit in particular has more colors than this list.
- Not yet captured: Berkley Flicker Minnow and Flicker Shad colors and Flicker Minnow specs, Silver Streak standard size, Moonshine RV Walleye Spoon colors, Storm ThunderStick and Hot 'N Tot, Reef Runner Ripstick, Rapala Husky Jerk.
- Every row is `needs_review`. Rows in `walleye_lures.csv` are `verified = no`.
- Spoon weights are mostly missing because the retailer pages do not list them.

## Added 2026-12-05: stations for Lake Huron, Lake Erie and Lake St. Clair

`walleye_stations.csv` lists 68 buoys and shore stations with the candidate ports each one serves.

- Sources: the GLOS Seagull dataset list and NDBC's Great Lakes station list, both read on 2026-12-05.
- `status_2026_12_05` is the deployment state that day. Almost every buoy is pulled between late September and November and returns in spring, so in winter only shore stations report.
- 19 stations have no coordinates yet because they came from NDBC's name-only list. Take them from each station's NDBC page.
- `serves_ports` is a first guess from the map. The app's own station discovery should compute real distances once ports have confirmed coordinates.
- Which stations report temperature at depth is not known. Check each with Seagull's `/parameters` call, as the build spec describes.
- Left out: water intakes, river gauges, research sampling points, and Canadian shore sensors. Canadian mid-lake buoys are kept.
- Lake St. Clair ports are new and not yet in the walleye spec: St. Clair Shores, Harrison Township, New Baltimore, Fair Haven (Anchor Bay), Algonac, Grosse Pointe.

## Added 2026-12-07: loaded into the catalog file

`npm run catalog:add-csv -- seed/walleye --target walleye --write` put these into `seed/catalog/catalog.json`:

- Six models with their 395 colors: Bandit Walleye Deep Diver, Reef Runner 800 Series Deep Diver, Rapala Down Deep Husky Jerk (three sizes), Wolverine Tackle Silver Streak Jr. and Mini, Moonshine Walleye Spoon. Every size is marked as a walleye size.
- A crankbait's deepest dive is the deepest figure its rows' notes state: 27 ft, 28 ft and 20 ft.
- Left out, because the colorways file gives them no color: Rapala Jointed Deep Husky Jerk, Berkley Flicker Shad and Flicker Minnow, Wolverine Tackle Silver Streak (standard), Moonshine RV Walleye Spoon.
- No photos and no base colors, so no walleye color can be recommended on color yet.
- Wolverine Tackle is a new maker row. The salmon Silver Streak spoons already in the catalog are under a maker named "Silver Streak"; the two were not joined.

Added by hand, as the spec's generic harnesses: four crawler harness models under the maker "Generic", one a blade style (Colorado, Indiana, Willow, Smile), each with the four colors `walleye_lures.csv` names for Lake Erie: red blade with red beads, black blade with black beads, watermelon, and purple/black. The files do not say which blade each color was on.

