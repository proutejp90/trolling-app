# Base colors for the lure catalog

Written 2026-11-30. This is a proposal for the owner to approve. It fills the base color that the catalog needs before a color can be recommended.

## What a base color is

- The one color the color rules treat the lure as: the largest painted or taped color on the face of the lure, as an angler would name it at a glance.
- Chosen from the catalog's list: red, orange, yellow, chartreuse, green, blue, purple, pink, white, black, silver, gold, copper.
- A white or glow body with small colored dots is white. Wonderbread is the model case.
- A plain metal blade with no paint is silver, gold or copper.
- When the maker's name carries a plain color word, the base follows the name, even where the photo shows more of another color. Blue Jeans is blue.
- Where a shared pattern exists, every maker's version takes the same base. A version that looks different in its photo keeps the shared base and carries a note.
- The back of a spoon is not the base. It is stored in the colorway's `back` field.
- The secondary color is the next largest, and is optional.

## How these were set

- I opened all 111 photo links in a browser and judged each lure by eye from a contact sheet. No base color was taken from a pattern name alone.
- All 111 links loaded, and each Moonshine photo carries its printed name, which matched.
- 11 plug colors have no photo. Their base comes from a plain color word in the name.
- 6 plug colors have no photo and no color word. They are left blank for the owner.
- Confidence is my own: high where one color clearly leads, medium where two share the face, low where it is a judgment call.

## Counts

| | Colors |
| --- | --- |
| From a photo | 111 |
| From the name | 11 |
| Left blank | 6 |
| High confidence | 52 |
| Medium | 56 |
| Low | 14 |

## Shared patterns

One base per pattern, for review. The full list by color is in `base_colors_proposed.csv`.

| Pattern | Base | Colors using it | Confidence |
| --- | --- | --- | --- |
| 42nd | black | 4 | medium |
| Alewife | silver | 4 | medium |
| Black Ladder | green / purple / white | 3 | medium |
| Bloody Nose | white | 3 | medium |
| Blue Alewife | blue | 1 | medium |
| Blue Dolphin | blue | 4 | medium |
| Blue Jeans | blue | 3 | medium |
| Blueberry Muffin | purple | 2 | high |
| Caramel Dolphin | yellow | 1 | low |
| Carbon 14 | black | 3 | high |
| Chartreuse Alewife | chartreuse | 1 | medium |
| Chilly Willy | chartreuse | 1 | medium |
| Chrome Frog | green | 1 | high |
| Dirty White Boy | white | 2 | low |
| Double Orange Crush | orange | 2 | medium |
| Gerry Green | green | 1 | high |
| Glow Frog | green | 2 | medium |
| Greasy Chicken | orange | 2 | medium |
| Green Alewife | green | 1 | high |
| Green Dolphin | green | 4 | high |
| Green Jeans | green | 3 | medium |
| Hulk | green | 2 | medium |
| Kevorkian | red | 1 | medium |
| Michael Jackson | white | 2 | medium |
| Mixed Veggie | green | 3 | high |
| Mongoose | green | 2 | medium |
| Mountain Dew | chartreuse | 2 | medium |
| NBK | green | 3 | medium |
| Orange Hulk | orange | 1 | high |
| Pink Alewife | pink | 1 | medium |
| Two Face | white | 6 | low |
| Wonderbread | white | 6 | low |

Black Ladder is a marking, not a pattern, which is why it shows several bases. The catalog should store it in `marking` and not as a shared pattern.

## Look at these first

Low-confidence calls, where the owner's eye matters most:

| Maker and model | Color | Proposed | Note |
| --- | --- | --- | --- |
| Dreamweaver Magnum | Caramel Dolphin | yellow | Yellow stripes over a brown-copper lower half; could be filed as copper |
| Dreamweaver Magnum | Dirty White Boy | white | Photo reads gray-silver with green glitter; pattern is known as a white glow |
| Dreamweaver Magnum | Lance's 2 Face | white | This maker's photo reads mostly green with black dots; base follows the shared pattern |
| Dreamweaver Magnum | Sea Sick Waddler | black | Black outline around a pale glow center; could be filed as white |
| Dreamweaver Magnum | UV Two Face | white | Photo shows a blue lure with black dots; base follows the shared pattern. Check the photo matches |
| Dreamweaver Magnum | Blue Leopard Double UV | green | Named Blue Leopard but the photo is green with black dots. Check the photo matches the lure |
| Michigan Stinger Standard | Jordo | pink | Pink and chartreuse with a green ladder |
| Moonshine Lures Moonmaster RV | Atomic Melon | orange | Tan-orange center, pink top, green bottom |
| Moonshine Lures Moonmaster RV | Bad Toad | green | Tan-orange center with brown dots and a green edge |
| Moonshine Lures Moonmaster RV | Mongolian Beef | white | White and pink top, tan-orange lower center, green edge |
| Silver Streak Silver Streak | Monkey Puke | gold | Dark gold scale with a red nose |
| Silver Streak Silver Streak | Black Fin Tuna | green | Teal-green with gold glitter |
| Dreamweaver Spin Doctor | Kevin's Girlfriend | green | White blade with a teal-green edge; teal-blue reverse |
| Dreamweaver Spin Doctor | Chrome WB UV | white | Photo reads pale lavender on chrome; base follows the shared pattern |

Two photos may not match their lure and should be checked against the maker: Dreamweaver Magnum **Blue Leopard Double UV**, whose photo is green, and **UV Two Face**, whose photo shows a blue lure.

## Left blank

No photo and no color word:

- Luhr Jensen J-Plug: MOONGOOSE
- Silver Horde Ace Hi Plug: Herring Aide
- Silver Horde Ace Hi Plug: Double Glow
- Silver Horde Ace Hi Plug: Jambo Special
- Silver Horde Ace Hi Plug: Vivid Mother of Pearl
- Silver Horde Ace Hi Plug: Glow Cop Car

## What was learned about the photos

- FishUSA links load at larger sizes. Replacing `400w` in the path with `1280w` returned a 1280 px image, and `original` returned 1600 px.
- Moonshine links load at full size, 2400 px, when the `width=105` parameter is removed.
- Each photo shows the face of the lure above its back, so one image covers both.

## Loading

1. The owner reviews `base_colors_proposed.csv` and corrects any row.
2. Load `base_color` and `secondary_color` onto each pattern, using the shared pattern where one exists and the colorway's own pattern otherwise.
3. Where a colorway's photo differs from its shared pattern's base, as the notes mark, store the difference in `base_color_override` only if the owner asks for it.
4. Mark a pattern `approved` only after the owner has seen its row. Until then it stays `needs_review`, and the base color is shown as proposed.
5. Rerun the catalog check and report how many colors can now be recommended.

## Tests

- After loading, every colorway with a proposed base color has a pattern with that base, and the six blank ones do not.
- No pattern has two base colors.
- A pattern still marked `needs_review` is not recommended on color grounds, even with a base color present.
- Changing a pattern's base color changes it for every maker's version in the same request.
