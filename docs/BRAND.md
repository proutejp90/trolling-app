# Fathom brand

The app is called **Fathom**. The owner chose the name and the logo on the "Fathom logo" design canvas (board "Chosen logo", from variation 1d "Under the O").

## Wordmark
- FATHOM in Barlow ExtraBold (800), all caps, letter spacing 0.08em.
- One bar runs the full width of the word, about 5% of the cap height thick, sitting a small gap under the letters.
- Only the stretch under the O is lume. Small gaps on either side of it split the bar into three parts. The letters are never coloured.
- Leave clear space equal to the height of the O on every side.
- In code: `FathomWordmark` in `src/components/fathom-logo.tsx`, styled in `src/styles/brand.css`. Its colours are Waterline tokens (`--ink`, `--on-glass-lume-text`), so it follows Night, Day and Red light. In Red light lume and ink are the same red, so the gaps carry the O's segment.
- Used on the Home top bar (`AppBar` with `logo`). Its accessible name is "Fathom".

## Mark
- The F over a three-part bar: long ink, short lume, short ink. Drawn as shapes on a 64 grid, so it needs no font.
- In code: `FathomMark` (32px at the top of the desktop rail).

## Icons
- `src/app/icon.svg`: the browser tab icon (Night colours, rounded square).
- `src/app/apple-icon.png`: 180px home-screen icon for iPhone (square; iOS rounds it).
- `public/icons/icon-192.png`, `icon-512.png`, `icon-maskable-512.png` and `public/manifest.webmanifest`: Android and installed-app icons. The maskable one keeps the mark inside the safe zone.
- These files hold Night's hex values (#0c0e11, #f4f6f8, #c6ff3d) because icons can't read CSS variables. Regenerate all of them together if the mark changes.
