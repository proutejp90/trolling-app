# Waypoint brand

The app is called **Waypoint** (it was Tern, and before that Fathom). The owner chose the logo on the logo design canvas on 4 December 2026: mark M9 with wordmark J1 (board "Waypoint · M9 + J1, the full set"). It replaced the Y6 ring and the Barlow capitals, which replaced the tern.

## Mark
- **M9, the plotter tile**: a lume rounded square with a dark four-point star with curved sides. It replaced the Y6 ring on 4 December 2026 (logo canvas, board "Waypoint · M9 + J1, the full set").
- Drawn on a 24 by 24 grid: the tile is 19 square with 6 corners, 2.5 in from the edge; the star is 12 across.
- **Small cut** (20px and below, and the browser tab icon): the tile is 21 square and the star 14.8 across and fuller. `WaypointMark` switches by itself at 20px.
- Never smaller than 16px.

## Lockup (the logo)
- The mark, then the word **Waypoint** in Outfit ExtraBold (800), sentence case.
- The word is set as outlines, kerned with the font's own pairs and tracked in by 30 units. It never falls back to another font. The letters are never coloured.
- The mark box is two cap heights, the gap is 0.45 of a cap height, and the mark is centred on the capitals (the y and p hang below).
- Leave clear space of half the mark's width on every side.
- Smallest: a 12px cap height.
- In code: `WaypointLogo` in `src/components/waypoint-logo.tsx`, styled in `src/styles/brand.css`. It sizes from the font size: cap height 0.7em, so 20px in the top bar gives a 14px cap height and a 28px tall mark. Below 400px wide the top bar uses 17.5px (a 12.25px cap height). Below 300px wide (a phone at 150% zoom) it shows the mark alone. Its accessible name is "Waypoint".

## Colour
- The tile is always lume with a dark star, on dark and light alike: the lume button's own colours (`--lume`, `--lume-ink`), so it follows Night, Day and Red light. The word is the text colour (`--ink`).
- On a lume ground the tile goes dark and the star shows lume.

## Icons
- `src/app/icon.svg`: the browser tab icon, the small cut on a clear ground.
- `src/app/apple-icon.png`: 180px home-screen icon for iPhone: full-bleed lime with the star (iOS rounds it).
- `public/icons/icon-192.png`, `icon-512.png`, `icon-maskable-512.png` and `public/manifest.webmanifest`: the same full-bleed tile for Android and installed apps; in the maskable one the star sits inside the safe zone.
- These files hold Night's hex values (#c6ff3d, #0b1000) because icons can't read CSS variables. Regenerate all of them together if the mark changes.

## Voice
- The hands-free wake phrase is "Hey Waypoint". "Way point" and "way-point" also wake it, because speech engines write it those ways. "Hey Tern" no longer does.

## Kept from earlier names on purpose
- Browser storage keys and window events still start with `tern.`, `tern:`, `fathom.` and `fathom:`. Renaming them would wipe each angler's saved boat, home port and settings. They are never shown.
- The repo, the package name, doc file names such as `docs/ASK-TERN.md`, and applied database migrations keep their old names.
