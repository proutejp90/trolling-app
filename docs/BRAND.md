# Tern brand

The app is called **Tern** (it was Fathom). The owner chose the logo on the logo design canvas: lockup P5b on the board "Tern · P5, leaving the N", built on mark U5 "Bold tern" from his own drawing of a bird (board "Tern · your bird as the mark"). It replaces the stacked star lockup.

## Lockup (the logo)
- Two parts: the word TERN and a small tern leaving the top right of the N, climbing at 12°.
- TERN is Barlow ExtraBold (800), all caps, letter spacing 0.14em. The letters are never coloured. There is no line under the word.
- The tern is lume, about 1.5 times the cap height wide. It sits 0.8 cap heights above the top of the word and its right edge is 0.8 cap heights past the N.
- Leave clear space equal to the cap height on every side, measured from the tern on the top and right.
- In code: `TernLogo` in `src/components/tern-logo.tsx`, styled in `src/styles/brand.css`. It sizes from the font size (20px in the top bar). Its padding holds room for the tern, so the word's left edge lines up with the content below it. Colours are Waterline tokens (`--ink`, `--on-glass-lume-text`), so it follows Night, Day and Red light.
- Used in the angler top bar (`AppBar` with `logo`). Its accessible name is "Tern".

## Mark
- The tern alone, centred in a square: wings up, the right wing long and level, a notched tail. The path is `BIRD` in `src/components/tern-logo.tsx`, 100 wide and 37.4 tall.
- In code: `TernMark` (32px at the top of the desktop rail).
- The wing tips are thin. It holds up at 16px; below that, don't use it.

## Icons
- `src/app/icon.svg`: the browser tab icon (Night colours, rounded square).
- `src/app/apple-icon.png`: 180px home-screen icon for iPhone (square; iOS rounds it).
- `public/icons/icon-192.png`, `icon-512.png`, `icon-maskable-512.png` and `public/manifest.webmanifest`: Android and installed-app icons. The tern is about three quarters of the icon's width; in the maskable one it is 60%, inside the safe zone.
- These files hold Night's hex values (#0c0e11, #f4f6f8, #c6ff3d) because icons can't read CSS variables. Regenerate all of them together if the mark changes.

## Kept from Fathom on purpose
- Browser storage keys and window events still start with `fathom.` and `fathom:` (`src/lib/home-port.ts`, `src/components/quiz/summaries.tsx`, the "open why" event). Renaming them would wipe each angler's saved home port and settings. They are never shown.
- The repo, package name and internal docs keep their old names.
