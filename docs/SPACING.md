# Spacing rhythm

Owner, 11 Dec 2026. Mock: the HomeSpacing board on the design canvas.

## The three steps

| Name | Size | Use |
|---|---|---|
| `--gap-in` | 8 (`--space-2`) | Inside a block: a label to its value, a section label to its card |
| `--gap-group` | 16 (`--space-4`) | Between the cards of one group |
| `--gap-section` | 40 (`--space-10`) | Between sections |

They live in `src/styles/waterline-additions.css`, with `--space-10: 40px`, the one step the generated scale (4, 8, 12, 16, 24, 32) lacks. Card side padding stays 12.

## Section labels

Every section label sits outside its card, in a 32px row, 8 above the card. A link in that row (Full conditions) keeps its 48px target by overhanging the row.

## Home (first screen on the rhythm)

- **Today's plan**: the trip card, the answer card and Start a trip, 16 apart.
- **Sections**: On the water now, Radar and Go deeper, 40 apart.
- Radar's label moves out of its card to match. This shows on Port too, which uses the same radar card.
- In the answer card: 24 from the brief's line to Run this today, 4 to the confidence line, 16 above and below speed and depth.
- The AI summary at the top of the answer card: 16 above its label, 8 from the label to the line, 24px lines, 8 under More (owner, 11 Dec: "a little bit more space").
- Unchanged: the 16 under the top bar, and the footer.

## Next

The other screens move to these names one pull request at a time: Port, Log, My data, Lake, Weather, Catches, Reports. Each one swaps its hand-typed gaps (about 60 `gap: 12px` across the stylesheets) for the three names.

## Checks

e2e `home-h1c`: the plan's cards are 16 apart, sections 40 apart, each label row 32 tall and 8 above its card, and the label link is still 48 tall.
