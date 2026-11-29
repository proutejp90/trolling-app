# Panel

The bezel: a rounded `surface-2` card that groups one thing (a setup, the plan, a question group, a station list).

## Anatomy
- **Header strip** (`.wl-panel-head`, optional): `surface-1`, 48px tall, `title-2` on the left, a chip or status on the right.
- **Body**: a field grid flush to the edges, a list, or `.wl-panel-body` with 16px padding.
- **Muted panel** (`.wl-panel-muted`): `surface-1` with no edge, for fine print (Good to know).

## Rules
- `radius-lg` (20px) on panels only; controls inside use `radius-md`.
- No shadows. A panel is set apart by its edge and 24px of space.
- Zone labels above a group of panels use `.wl-label`, with 32px between zones.
