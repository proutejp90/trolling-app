# DayStrip

A sideways-scrolling row of day buttons, weekday over date, like a watch's calendar complication.

## Rules
- Each day is a toggle button (`aria-pressed`) at least 48px tall and 64px wide: the weekday in `label` capitals, the date in the data face.
- The selected day is filled `lume`. When the selection changes, scroll it into view (`scrollIntoView({inline: "nearest"})`), so the chosen day is never off-screen.
- The right edge fades out, which tells the eye the row scrolls.
- The last button is "Other", which opens a date field. The date field never shows beside the strip at the same time.
