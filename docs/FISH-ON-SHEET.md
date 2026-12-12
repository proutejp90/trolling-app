# Fish on sheet and End trip

Owner, 12 Dec 2026. Mock: the FishOnFlow board on the design canvas.

## 1. Why

- Tapping FISH ON made that pad disappear. The question about the fish opened inside the rod's row, up the page and often off screen.
- Species was a dropdown already set to the first fish, so a quick Landed could save the wrong species.
- End trip was the last item in the ⋯ menu. Nothing on the screen said how to finish.

## 2. Fish on

- Tapping a FISH ON pad still stamps the time and place. It also opens the **Fish on** sheet at the bottom of the screen.
- The sheet shows the rod, its lure and depth, and how long you've been fighting the fish.
- **What is it?** lists the trip's species as big choices, three across, with the first already picked. A walleye trip shows Walleye and Other.
- **Lost** and **Landed** sit side by side at the bottom.
- **Undo** sits in the corner for 30 seconds and puts the line back down. After that, **Skip** keeps the hit without saying how it ended, as before.
- The rod's row still says "Fish on at 9:42", with **Finish** to open the sheet again.

## 3. After the fish

- The sheet says what was saved: "Coho landed · 3rd fish today", or "Lost one".
- Then the rod's next job, one tap: **Back down, same lure**. The other choices are **Change lure**, which opens the rod's form, and **Leave it up**.

## 4. Never lost

- Closing the sheet mid-fight leaves the hit open. That rod's pad turns solid lime and keeps a clock: "FIGHTING 1:12 · tap to finish". Tapping it opens the sheet again.

## 5. End trip

- An **End trip** button always sits under the rods, outlined in red, so it's never taken for FISH ON. It's still in ⋯ too.
- When every rod has been up for 20 minutes after some fishing (`END_NUDGE_MINUTES`), a card replaces the button: "All lines are up · 22 min. Done for today?"
- The **End the trip?** sheet shows time out, landed and lost, in thirds.
- When the last log was more than 10 minutes ago, you can end the trip **Now** or at the **Last log**. From the nudge, Last log is picked first.
- The trip summary screen after ending is unchanged.

## Grid

Six columns with 12px margins and gaps: species three across, buttons in pairs, the tally in thirds.
