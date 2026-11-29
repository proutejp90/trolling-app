# Button

The things an angler presses: big, square-shouldered and obvious, sized for wet hands.

## Kinds
- **Primary** (`.wl-btn-primary`): `lume` fill, `lume-ink` text, full width, `touch-lg` (56px). ONE per screen: the step forward (Show setup, Get setup, Fish on).
- **Secondary** (`.wl-btn`): `surface-2` with a `border-strong` edge, `touch` (48px). Icon first, then a verb.
- **Quiet** (`.wl-btn-ghost`): `lume-text` words with no edge, still 48px tall. For moving to another view (View conditions, Change conditions).
- **Disabled**: `surface-1`, `ink-3` text and a label that says what is missing ("Answer the question to continue"), never a bare greyed-out button.

## Rules
- Labels are verbs in sentence case, two or three words.
- Icons are 20px with a 2.5px stroke, before the label. An icon-only button always has an `aria-label`.
- In daylight the primary keeps its chartreuse fill and gains an ink edge (`lume-edge`), because chartreuse on white has no edge of its own.
- One style per action across the app: Refresh is always a secondary button.
