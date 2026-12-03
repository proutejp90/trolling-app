# Waypoint: Motion Spec

For Claude Code. Written 2026-12-01. Applies to every screen in the app.

## Goal

Everything that opens, closes, changes state or responds to a tap gets a deliberate transition. Nothing appears or disappears with a hard cut. The motion stays inside Meridian's existing rules (design-system/README.md, "Motion"): fast, functional, no bounce.

## What exists today

- Meridian defines 100ms, 150ms and 200ms durations, a 250ms cap, and two easing curves. None of these are tokens yet.
- Components use `transition-colors duration-100` and nothing else.
- `tailwind.config.js` has one easing, `ease-out` mapped to `cubic-bezier(0.16, 1, 0.3, 1)`.
- `globals.css` turns off all transitions and animations under `prefers-reduced-motion`. The README says to keep opacity fades. Section 6 fixes that mismatch.
- No animation library is installed. `implementation.md` allows Framer Motion for panel and modal enter and exit only.

## 1. Principles

1. **Motion explains.** A transition shows where something came from or where it went. If it does neither, it is a plain fade.
2. **Feedback inside 100ms.** Every tap shows a pressed state before the action finishes.
3. **Exits are quicker than entrances.** An exit uses the next shorter duration than its entrance.
4. **Never block input.** Controls work during a transition. A second tap interrupts and reverses the animation from its current position.
5. **On-water first.** The angler reads this at arm's length on a moving boat. Numbers and recommendations never move after they land. No count-up animations on values, no parallax, no decorative loops.
6. **Opacity and transform only.** Do not animate width, height, top, left, margin or box-shadow directly. Section 3 gives the approved way to animate height.

## 2. Tokens

Add a `motion` group to `design-system/tokens.json` so `npm run tokens` generates these in `src/styles/tokens.css`.

| Token | Value | Use |
|---|---|---|
| `--motion-fast` | 100ms | Hover, press, color, small exits |
| `--motion-base` | 150ms | Menus, popovers, toggles, crossfades |
| `--motion-slow` | 200ms | Modals, panels, disclosures, screen changes |
| `--motion-max` | 250ms | Bottom sheets and full-screen entrances only |
| `--motion-attn` | 600ms | Data-changed tint only (see Open questions) |
| `--ease-standard` | `cubic-bezier(0.25, 0.1, 0.25, 1)` | State changes, movement on screen |
| `--ease-enter` | `cubic-bezier(0.16, 1, 0.3, 1)` | Anything entering |
| `--ease-exit` | `cubic-bezier(0.4, 0, 1, 1)` | Anything leaving (new curve) |
| `--shift-1` | 4px | Modals, crossfaded content |
| `--shift-2` | 8px | Toasts, screen entrances |
| `--shift-3` | 16px | Panels, step-to-step slides |
| `--scale-enter` | 0.98 | Menus and popovers |
| `--scale-press` | 0.97 | Pressed controls |
| `--stagger` | 30ms | Delay between list items, 5 items at most |

Map them in `tailwind.config.js`: `transitionDuration` (`fast`, `base`, `slow`, `max`), `transitionTimingFunction` (`standard`, `enter`, `exit`; keep `out` as an alias of `enter`), and named `keyframes` and `animation` entries for each pattern in section 3.

## 3. Pattern catalog

Each interactive element in the app must use exactly one of these patterns.

### Controls

| Pattern | Behavior |
|---|---|
| Press | On pointer down: scale to `--scale-press` and shift background one surface step, `--motion-fast`. On release: return over `--motion-base`. Applies to buttons, choice rows, tappable cards and list rows. The action fires on release without waiting for the animation. |
| Hover and focus | Color change over `--motion-fast` (already in place). The focus ring appears instantly with no animation. |
| Toggle, checkbox, radio | Thumb slides or mark fades over `--motion-base`, `--ease-standard`. A selected choice row crossfades border and background over `--motion-fast`. |
| Tabs and segmented control | The selected indicator slides to the new position over `--motion-slow`, `--ease-enter`. The content crossfades over `--motion-base` with a `--shift-1` move in the direction of travel. |
| Disabled and enabled | Crossfade colors over `--motion-base`. |

### Things that open and close

| Pattern | Enter | Exit |
|---|---|---|
| Menu, popover, select | Fade and scale from `--scale-enter`, origin at the trigger, `--motion-base`, `--ease-enter` | Fade only, `--motion-fast`, `--ease-exit` |
| Tooltip | Fade, `--motion-fast`, after a 300ms hover delay. No delay on keyboard focus | Fade, `--motion-fast` |
| Disclosure ("Why this pick", details rows) | Height opens with the grid-rows technique (`grid-template-rows: 0fr` to `1fr`) over `--motion-slow`. Content fades in over `--motion-base` after a 50ms delay. Chevron rotates over `--motion-base` | Content fades over `--motion-fast`, height closes over `--motion-base` |
| Modal dialog | Scrim fades over `--motion-slow`. Dialog fades and rises `--shift-1`, `--motion-slow`, `--ease-enter` | Dialog fades over `--motion-base`, scrim over `--motion-base` |
| Bottom sheet (mobile: add catch, voice log, filters, port picker) | Slides up from the bottom edge over `--motion-max`, `--ease-enter`. Scrim fades over `--motion-slow` | Slides down over `--motion-slow`, `--ease-exit` |
| Side panel (desktop, 360px) | Slides in `--shift-3` and fades, `--motion-slow`, `--ease-enter` | Slides out and fades, `--motion-base`, `--ease-exit` |
| Toast | Rises `--shift-2` and fades in, `--motion-slow`. Stays 4 seconds, pauses while touched | Fades over `--motion-base` |
| Inline error or hint | Height opens over `--motion-base`, text fades in. No shake | Fades over `--motion-fast`, then height closes |

Bottom sheet dragging: the sheet follows the finger 1:1. Releasing past 30% of its height, or a quick downward flick, dismisses it. Otherwise it returns over `--motion-base`. Focus moves into the sheet when it opens and returns to the trigger when it closes.

### Screen changes

| Change | Behavior |
|---|---|
| Going deeper (list to detail) | New screen fades in and slides from the right by `--shift-3`, `--motion-slow`, `--ease-enter`. Old screen fades out over `--motion-fast`. |
| Going back | The same, mirrored. |
| Switching top-level tabs | Crossfade only, `--motion-base`. No slide. |
| Setup flow and quiz steps | Next: old step fades and moves left `--shift-3`, new step enters from the right. Back is mirrored. The progress bar grows over `--motion-slow`, `--ease-standard`. |
| First load of a screen | Content fades in and rises `--shift-2`, `--motion-slow`. Scroll position is restored on back with no animation. |

### Content and data

| Pattern | Behavior |
|---|---|
| Loading | Show nothing for the first 300ms. After that show a skeleton that matches the final layout, pulsing opacity between 0.6 and 1 on a 1.2 second loop. Real content crossfades in over `--motion-base` with no layout shift. |
| List entrance | Items fade in and rise `--shift-1`, staggered by `--stagger`, for the first 5 items only. The rest appear with the fifth. |
| List add | Row height opens over `--motion-slow`, then the row fades in. |
| List remove | Row fades over `--motion-fast`, then height closes over `--motion-base`. |
| Value refresh (conditions, confidence badge) | The old value crossfades to the new one over `--motion-base`. The cell background tints with `accent-soft` and fades back over `--motion-attn`. No count-up. |
| Conditions brief and reports digest text | The whole block fades in over `--motion-slow`. No typewriter effect. |
| Images (lure photos) | Fade in over `--motion-base` on load, over a placeholder in the lure's base color. |
| Season calendar | Cells fade in column by column, 150ms in total. Selecting a month slides the highlight over `--motion-slow`. Rating bars grow from zero over `--motion-slow` on first view only. |
| Sticky header | Shadow fades in over `--motion-fast` once the page scrolls. |
| Theme switch | Colors crossfade over `--motion-base`. The icon swaps with a fade. |

### Confirmation and status

| Pattern | Behavior |
|---|---|
| Saved or logged | The button label crossfades to a check and "Saved" over `--motion-base`, holds 1.2 seconds, then returns. |
| Sign-in link sent | The form crossfades to the "Check your email" state over `--motion-slow`. |
| Destructive confirm | Uses the modal pattern. The confirm button has no entrance animation of its own. |
| Offline or stale data banner | Height opens over `--motion-slow` at the top of the screen and closes over `--motion-base`. |

### Voice logging

| State | Behavior |
|---|---|
| Idle to listening | The mic button fills with the accent color over `--motion-base`. A ring appears around it. |
| Listening | The ring's scale follows input volume between 1 and 1.08. This is the only loop tied to live input. |
| Transcript | Words fade in over `--motion-fast` as they arrive. |
| Parsed result | Each field (species, lure, depth, speed) fades in over `--motion-base`, staggered by `--stagger`. |
| "Hey Waypoint" heard | The mic button appears with the menu pattern and goes straight to listening. |
| Error or not understood | The ring fades out and an inline hint opens. No shake. |

### Trip recap

Sections use the list entrance pattern once, the first time the recap opens. Reopening shows it without animation. The share image shows the loading pattern while it generates.

## 4. Coverage audit

The repo on this machine has few screens (`page.tsx`, `quiz`, `ui/`), and more are specified than built. So:

1. Create `docs/motion-audit.md` with one row per interactive element or state change in the app: screen, element, trigger, pattern from section 3.
2. Any element with no matching pattern is listed under "Unmapped" with a proposed pattern. Do not invent one-off animations in component code.
3. Each new screen adds its rows in the same pull request.

## 5. Shared building blocks

Put these in `src/components/ui/motion/` so screens do not write their own transitions:

- `Pressable`: press feedback wrapper used by Button, Choice and tappable cards.
- `Presence`: mounts and unmounts children with an enter and exit pattern.
- `Disclosure`: the grid-rows height pattern.
- `Sheet`, `Dialog`, `Popover`, `Toast`: each with its pattern built in, plus focus handling and Escape to close.
- `Stagger`: list entrance with the 5-item cap.
- `Skeleton`: the loading pattern with the 300ms delay.
- `ScreenTransition`: forward, back and tab changes, driven by navigation direction.

Use CSS transitions and keyframes for everything that stays mounted. Exit animations on elements that unmount, and sheet dragging, may use Framer Motion, as `implementation.md` already allows. See Open questions.

## 6. Reduced motion

Replace the blanket rule in `globals.css`. Under `prefers-reduced-motion: reduce`:

- Remove all transforms: no slides, rises or scales. Sheets, panels and screens fade instead.
- Keep opacity fades, capped at `--motion-base`.
- Stop loops. The skeleton is static, and the listening ring is a fixed ring.
- Keep the data-changed tint.
- Height changes are instant.

## 7. Performance

- Only `opacity` and `transform` animate, plus `grid-template-rows` for disclosures.
- Set `will-change` only for the length of the animation.
- Never animate more than 20 elements at once.
- Pause loops when the tab is hidden.
- Target 60 frames per second on a mid-range phone. Check with 4x CPU throttling in Chrome.

## 8. Lint

Extend `scripts/lint-design.mjs` to fail on, in component code:

- `transition-all`
- Arbitrary durations and easings such as `duration-[180ms]`, `ease-[...]`, raw `ms` values and `cubic-bezier(` outside `tokens.css` and `tailwind.config.js`
- `animate-bounce`, `animate-ping` and `animate-spin` outside `Skeleton` and the loading indicator

## 9. Acceptance checks

- Every row in `docs/motion-audit.md` names a pattern, and "Unmapped" is empty.
- Each thing that opens has a matching close animation, including when it is closed with Escape, the scrim or the back button.
- A tap during a transition registers. Playwright: open a sheet and tap a control inside it within 100ms.
- Playwright with `reducedMotion: 'reduce'`: no element has a transform animation, and sheets still open and close.
- No layout shift when skeletons are replaced by content.
- `npm run lint` passes with the new rules.
- Record the token additions and the two exceptions below in `DECISIONS.md`.

## Open questions for Evan

1. **Framer Motion.** Adding it makes exit animations and sheet dragging much simpler. Staying CSS-only keeps the app lighter but needs custom unmount handling. Recommendation: add it, limited to `Presence`, `Sheet` and `ScreenTransition`.
2. **Two exceptions to Meridian's 250ms cap.** The 600ms data-changed tint and the looping skeleton and listening ring. Recommendation: allow both and record them.
3. **In-app "Reduce motion" switch.** A setting in My boat for anglers who want less motion without changing their phone settings. Recommendation: yes.
4. **Haptics.** A short vibration on "catch logged" and on voice start, on phones that support it. Recommendation: yes for those two only.

## Decisions (2026-12-01)

The owner said all decisions are recorded at the end of this file, which are the four recommendations above: all four are yes. How each was built, and where the build differs from this spec, is in DECISIONS.md under "Motion".
