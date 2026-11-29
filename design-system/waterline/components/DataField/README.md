# DataField

A labelled number: the basic unit of every Waterline screen, laid out in a field grid like a sports watch's data screen.

## Anatomy
- **Label** (`.wl-label`): what the number is, in capitals, `ink-3`. Above the number, never beside it.
- **Value** (`.wl-field-value` + a size + `.wl-num`): the numeral in the data face with tabular figures, `ink`. Sizes: `xl` (one per screen), `lg` (setup card), `md` (grids of three or four), `sm` (dense rows).
- **Unit** (`.wl-unit`): straight after the numeral, small capitals, `ink-3`. Never drop a unit.
- **Sub-line** (`.wl-field-sub`, optional): source or age, `small`, `ink-2`.

## Grid
`.wl-fields` with `--cols` (2 to 4). Fields are divided by `border` hairlines, with no gap and no inner cards: the panel is the instrument face and the fields are its readouts. `.wl-rows` stacks them with horizontal hairlines (phones under 360px).

## Rules
- One number per field. A range ("0–30") counts as one number; use an en dash with no spaces.
- No colour on the value. A value that needs a warning gets a chip under it, so colour never carries the meaning alone.
- A missing value shows "—" and a sub-line that says why ("No buoy reading").
- The consumer passes numbers already rounded (one decimal for mph and °F, whole feet).
