# Tern brand

The app is called **Tern** (it was Fathom). The owner chose the logo on the logo design canvas: the stacked lockup from the board "Tern · north star, spaced", built on star mark Z6 "North star".

## Stacked lockup (the logo)
- Three parts, centred on one axis: a four-point star, the word TERN, and a water line.
- TERN is Barlow ExtraBold (800), all caps, letter spacing 0.14em. The letters are never coloured.
- The star is lume and about 1.1 times the cap height. The water line is as wide as the word and about a sixth of the cap height thick. It splits into a long ink part and a short lume end (4.6 to 1) with a small gap.
- The gap above and below the word is about 0.45 times the cap height.
- Leave clear space equal to the cap height on every side.
- In code: `TernLogo` in `src/components/tern-logo.tsx`, styled in `src/styles/brand.css`. It sizes from the font size. Colours are Waterline tokens (`--ink`, `--on-glass-lume-text`), so it follows Night, Day and Red light. In Red light lume and ink are the same red, so the gap marks the lume end.
- Used in the angler top bar (`AppBar` with `logo`). Its accessible name is "Tern".

## Mark
- The star over the water line, on a 100 grid. The line is as wide as the star, the gap between them is one arm width, and the lume end is a fifth of the line. The mark is centred in its square.
- In code: `TernMark` (32px at the top of the desktop rail).
- Below about 24px the line gets thin. If a smaller size is ever needed, use the star alone.

## Icons
- `src/app/icon.svg`: the browser tab icon (Night colours, rounded square).
- `src/app/apple-icon.png`: 180px home-screen icon for iPhone (square; iOS rounds it).
- `public/icons/icon-192.png`, `icon-512.png`, `icon-maskable-512.png` and `public/manifest.webmanifest`: Android and installed-app icons. The maskable one keeps the mark inside the safe zone.
- These files hold Night's hex values (#0c0e11, #f4f6f8, #c6ff3d) because icons can't read CSS variables. Regenerate all of them together if the mark changes.

## Kept from Fathom on purpose
- Browser storage keys and window events still start with `fathom.` and `fathom:` (`src/lib/home-port.ts`, `src/components/quiz/summaries.tsx`, the "open why" event). Renaming them would wipe each angler's saved home port and settings. They are never shown.
- The repo, package name and internal docs keep their old names.
