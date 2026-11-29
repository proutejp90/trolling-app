# ListRow

A row at least 48px tall inside a panel: a ranked finish, a station, a log entry.

## Anatomy
- **Rank** (optional): the number in the data face, `ink-3`.
- **Lead** (optional): a 44px tile on `surface-3` holding a lure swatch or photo.
- **Main**: the title (`ui`) with up to three chips, and a sub-line (`small`, `ink-2`).
- **Trail** (optional): a right-aligned data value with its unit, and a sub-line.

## Rules
- Rows are divided by `border` hairlines, never boxed one by one.
- Titles wrap to two lines; nothing is cut off with an ellipsis.
- A row that opens something is a full-width button with a chevron at the end; otherwise it isn't tappable.
