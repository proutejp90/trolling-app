# Waypoint brand

The app is called **Waypoint** (it was Tern, and before that Fathom). The owner chose the logo on the logo design canvas: mark Y6 (board "Waypoint · Y6"), with the full set on the board "Waypoint · Y6, the full set". It replaces the tern.

## Mark
- A lume ring with four short ticks at north, south, east and west, around an ink four-point star with curved sides. It reads as a waypoint on a chart and a crosshair on the water.
- Drawn on a 24 by 24 grid with a 1-unit live area: ring radius 8.5, stroke 2.5; ticks 2.5 wide with round ends; star 10.4 across.
- **Small cut** (20px and below, and the browser tab icon): no ticks, the ring 3.6 wide, the star 12.4 across. `WaypointMark` switches by itself at 20px.
- Never smaller than 16px.

## Lockup (the logo)
- The mark, then the word WAYPOINT in Barlow ExtraBold (800), all caps.
- The word is set as outlines, kerned with the font's own pairs (WA, AY), tracked in by 30 units with a little less on the diagonal pairs and 8 units more between Y and P. It never falls back to another font. The letters are never coloured.
- The mark box is two cap heights, the gap is half a cap height, and the mark is centred on the capitals.
- Leave clear space of one cap height on every side.
- Smallest: a 12px cap height.
- In code: `WaypointLogo` in `src/components/waypoint-logo.tsx`, styled in `src/styles/brand.css`. It sizes from the font size: cap height 0.7em, so 20px in the top bar gives a 14px cap height and a 28px tall lockup. Below 400px wide the top bar uses 17.5px (a 12.25px cap height) so the bar fits a 360px phone. Below 300px wide (a phone at 150% zoom) it shows the mark alone. Its accessible name is "Waypoint".

## Colour
- The ring and ticks are lume (`--on-glass-lume-text`, dark green on Day). The star and the word are the text colour (`--ink`). Both follow Night, Day and Red light.
- On a lume ground everything goes dark.

## Icons
- `src/app/icon.svg`: the browser tab icon, the small cut on Night (rounded square).
- `src/app/apple-icon.png`: 180px home-screen icon for iPhone (square; iOS rounds it).
- `public/icons/icon-192.png`, `icon-512.png`, `icon-maskable-512.png` and `public/manifest.webmanifest`: Android and installed-app icons. The mark is 72% of the icon's width; in the maskable one it is 60%, inside the safe zone.
- These files hold Night's hex values (#0c0e11, #f4f6f8, #c6ff3d) because icons can't read CSS variables. Regenerate all of them together if the mark changes.

## Voice
- The hands-free wake phrase is "Hey Waypoint". "Way point" and "way-point" also wake it, because speech engines write it those ways. "Hey Tern" no longer does.

## Kept from earlier names on purpose
- Browser storage keys and window events still start with `tern.`, `tern:`, `fathom.` and `fathom:`. Renaming them would wipe each angler's saved boat, home port and settings. They are never shown.
- The repo, the package name, doc file names such as `docs/ASK-TERN.md`, and applied database migrations keep their old names.
