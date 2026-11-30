# Trout and body bait catalog, photos and base colors

Written 2026-11-30. This is a proposal for the owner to approve. It adds the body baits, dodgers and stickbaits that the brown trout and lake trout rules name, with a photo and a proposed base color for each color.

## Files

All in `_from-chat/seed-catalog/`. (In this repository: `seed/catalog/trout/`.)

| File | Rows | Holds |
| --- | --- | --- |
| `trout_models_sizes.csv` | 13 | Maker, model, lure type, body style, size, length, weight, dive notes, source |
| `trout_colorways.csv` | 171 | One row per color, in the same columns as `colorways.csv` |
| `trout_base_colors_proposed.csv` | 171 | Proposed base color, secondary color, confidence, basis and note per color |
| `trout_lures.csv` | 22 | Lures the brown trout and lake trout sources name, for the rules |

## What is covered

| Maker and model | Colors | Photos | Base color from |
| --- | --- | --- | --- |
| Bay Rat Lures Short Shallow Diver | 36 | 36 | photo |
| Yakima Bait Mag Lip | 95 | 95 | photo |
| Luhr Jensen Jensen Dodger | 8 | 8 | photo |
| Cotton Cordell Wally Diver | 21 | 21 | photo |
| Rapala Jointed (J-11) | 11 | 0 | name |

- Spin-N-Glo has two sizes in the models file and no colors, since no per-color photos were found.
- Rapala Jointed colors carry the maker's part number and no photo.
- These lures have no shared patterns yet. Each color gets its own pattern.

## Lure types

- Bay Rat, Mag Lip, Wally Diver and Rapala Jointed load as `plug`, with `body_style` of `stickbait` or `crankbait`.
- They are trout body baits. The cold-season rule that drops salmon plugs does not drop them, and no salmon rule recommends them.
- Jensen Dodger loads as `attractor` with `body_style` of `dodger`.

## Photos

- All 160 links loaded when tested on 2026-11-30.
- They are FishUSA retailer photos at 1280 px. Each is stored with `photo_source_type` of `retailer` and `photo_rights_status` of `unverified`, the same as the first seed file.
- Six Bay Rat glow colors have a photo that shows the lure lit above and glowing below. Show it uncropped.

## Base color for a body bait

The rules in the base colors section apply, with these additions for a lure that has a side and a back:

- The base is the largest color on the side of the body, as seen in a side-on photo.
- The back, belly, bill and head are not the base. The largest of them is the secondary color.
- A chrome or plated body is silver, gold or copper, even with a painted back.
- When the name carries two plain color words, the one that covers more of the side is the base.
- Brown is not on the color list. Brown, olive-brown and goby colors are filed as copper or gold at low confidence until the owner decides.

## How these were set

- I viewed all 160 photos on a contact sheet in a browser and judged each by eye.
- The 11 Rapala colors come from the color words in the maker's name.
- Confidence is my own: high where one color clearly leads or the name states it, medium where two share the side, low where it is a judgment call.

## Counts

| | Colors |
| --- | --- |
| From a photo | 160 |
| From the name | 11 |
| High confidence | 69 |
| Medium | 81 |
| Low | 21 |

## Look at these first

The 21 low-confidence calls are listed in `trout_base_colors_proposed.csv` (confidence `low`), and `npm run catalog:base-colors` prints them first.

Four colors follow the name where the photo disagrees: Bay Rat **Gold Finger**, Mag Lip **Gold Double Trouble**, Mag Lip **Goldmember** and Wally Diver **Chartreuse Perch**.

One photo may not match its lure and should be checked against the maker: Mag Lip **Irish Step Sister**, whose photo is red with no green.

## Loading

1. Load `trout_models_sizes.csv` into makers, models and model sizes. Create any maker that is missing.
2. Load `trout_colorways.csv` through the same loader as `colorways.csv`. Strip the `Exclusive Color - ` prefix from six Mag Lip names and set an `exclusive` flag in its place.
3. Load `trout_base_colors_proposed.csv` onto each color's pattern as `base_color` and `secondary_color`.
4. Every pattern stays `needs_review` and its base color is shown as proposed until the owner has seen its row.
5. Low-confidence rows are listed first on the review screen.
6. Rerun the catalog check and report how many trout colors can now be recommended.

## How the rules use them

- The brown trout rules B01 to B09 and lake trout rules L01 to L08 pick a lure type and a color family. The catalog then offers the approved colors of that type whose base matches.
- A trout body bait is offered only when the target is brown trout or lake trout, or when the cold season is on.
- A dodger is offered as the attractor ahead of a Spin-N-Glo for lake trout, as rule L04 states.

## Open questions for the owner

- Should brown be added to the color list? It would settle 9 low-confidence rows.
- Is the Jensen Dodger photo set size 0 or 2/0? The retailer page says both.
- Should the six Mag Lip retailer-exclusive colors be kept, given they are sold by one retailer?

## Tests

- After loading, 171 trout colors exist, 160 with a photo link and 171 with a proposed base color.
- No trout color is recommended on color grounds while its pattern is `needs_review`.
- With target Chinook in the warm season, no lure from this file appears.
- With target brown trout, a stickbait or crankbait from this file can appear once approved.
- With the cold season on and no plugs allowed, salmon plugs are dropped and these body baits are kept.
- Every photo link returns an image.
