# Motion audit

Every interactive element and state change in the app, the pattern from `docs/MOTION-SPEC.md` section 3 it uses, and where that is done. Each new screen adds its rows in the same pull request. Written 2026-12-01.

How it is applied:
- **Global** means a rule in `src/styles/motion.css` that covers every instance, so no screen has to remember it.
- **Block** means a shared piece in `src/components/ui/motion/`.
- **Class** means a pattern class from `motion.css` on the element.

## Everywhere

| Element | Trigger | Pattern | How |
|---|---|---|---|
| Every button, choice row, `summary`, link-styled button | pointer down / up | Press | Global (`scale` + veil); `PRESS` on Button, Choice, ListRow |
| Hover colour on controls | hover | Hover and focus | Global; focus ring instant |
| Disabled ↔ enabled controls | state | Disabled and enabled | Global (`--motion-base` colour crossfade) |
| Choice and check tiles, theme menu items, segmented buttons | select | Toggle, checkbox, radio | `m-select` (border and fill), `m-mark` (check mark) |
| Switches (Show AI summaries, Reduce motion, Share my catches, Trip recaps) | toggle | Toggle | Thumb slides over `--motion-base` (`summaries.css`) |
| Status lines, inline errors, saved lines ("Saved.", "Note saved.", "Recap deleted.", "Couldn't …") | appear | Inline error or hint | Global: `[role=status]`, `[role=alert]` fade in; no shake |
| Chart tap-to-read labels (every chart) | tap a mark | Tooltip | Global: `.viz-tap` fades over `--motion-fast`, each new reading keyed |
| Chart lines | first view | First load (fade) | `.viz-draw` fades; no stroke drawing |
| Every screen's `<main>` | route load | First load of a screen | Global: rises `--shift-2`, fades over `--motion-slow` |
| Tab panels (`role=tabpanel`) | tab change | Tabs and segmented control (content) | Global: crossfade with `--shift-1` |
| `<details>` disclosures (Show as a table, season more, Why this setup, rule history) | summary tap | Disclosure | Global `details::details-content` |
| `<dialog>` | open / close | Modal dialog | Global (`dialog` rules) |
| Loops (skeletons, Writing reasons dot) | tab hidden | Performance: pause | `MotionRoot` sets `data-hidden-tab` |
| Theme switch | choose a theme | Theme switch | `data-theme-switching` crossfade; icon keyed fade |
| Reduce motion switch | toggle | Reduced motion | `data-motion="reduce"` on the root; tokens |

## App bar

| Element | Trigger | Pattern | How |
|---|---|---|---|
| Theme menu | button, Escape, tap outside | Menu, popover | Block `usePopover` + `PopoverPanel` |
| Status light Live / Stale / Sync failed / Offline | state | Value refresh (no tint) | Keyed `m-value` |

## Home and setup (phone) — `quiz.tsx`, `result.tsx`, `home-answer.tsx`, `home-details.tsx`, `summaries.tsx`

| Element | Trigger | Pattern | How |
|---|---|---|---|
| Home → Conditions in use → Conditions, and back | Edit, Change, View conditions, Back, Done | Going deeper / Going back | Block `ScreenTransition` (the old screen leaves at once: DECISIONS.md) |
| Pre-port form → result Home | Get setup | Going deeper | Block `ScreenTransition` |
| Port picker under the port name; its chevron | port button | Disclosure; chevron rotate | Block `Disclosure`; `m-chev` |
| Date field under the day strip | Another day | Disclosure | Block `Disclosure` |
| Depth feet field | I know the break / lure depth | Disclosure | Block `Disclosure` |
| Conditions-in-use row editor; Change ↔ Close label | Change | Disclosure; label crossfade | Block `Disclosure`; keyed `m-value` |
| Offline banner, clock notice | fetch fails; window changes | Offline or stale data banner | Block `Banner` |
| See tomorrow at first light | evening | Inline hint | `m-hint` |
| Status line ("Today, now. Data updated …") | data | Value refresh (no tint) | Keyed `m-value` |
| Question panels' "N left" ↔ "Done" | answer | Value refresh (no tint) | Keyed `m-value` |
| Question panels fold away when all are answered | last answer | List remove | Block `Disclosure` |
| A question that arrives late | new question | List add | `m-row-add`, `fade-in` |
| You said row | all answered | Value refresh (fade) | `m-value` |
| Lines − / + count | tap | Value refresh (no tint) | Keyed `m-value` |
| Advisory rows | alerts present | List entrance | Block `Stagger` |
| Answer card placeholder ("Loading…") | before a setup | Loading | Block `LoadingLines` |
| The result arriving | setup ready | Loading (content crossfades in) | `m-value` on the result |
| Confidence chip, speed, depth, On the water now values | 5-minute refresh, new answer | Value refresh | Block `Refresh` (crossfade + `lume-soft` tint over `--motion-attn`) |
| Freshness chip text | data age | Value refresh (no tint) | Keyed `m-value` |
| Template reasons → the agent's words | agent replies | Value refresh (no tint) | Keyed `m-value` around the groups |
| Writing reasons… | agent pending | Loading | `.pulse` (the loading pulse) |
| Brief and digest cards loading | summaries pending | Loading | `SummaryLoading`: nothing for 300ms, then skeleton |
| Brief and digest text | loaded | Conditions brief and reports digest text | `m-block`: the whole block fades; no typewriter |
| Brief and digest vote saved line | thumbs | Inline hint | Global status rule |
| Water column, Why the app thinks so, Lure details panels | header, lure tap, brief rule chip | Disclosure | `Collapsible` → Block `Disclosure` |
| Evidence tag explainer sentence | tag tap | Inline hint | `wl-enter` (fade) |
| Why this setup, per lure card | summary | Disclosure | `<details>` (global) |
| Shared reasons Show / Hide | button | Disclosure | Block `Disclosure` |
| Tip deck: card, dots, topic tabs | swipe, tab, arrows | Tabs and segmented control | Scroll snap (smooth unless reduced); dots stretch by transform; `m-select` tabs |
| Lure picture sheet | tap a lure picture; Escape, scrim, Close, drag, back | Bottom sheet | Block `Sheet` (drag 1:1, 30% or flick closes) |
| Lure photo in the sheet | load | Images | `m-img` over the lure's base colour |

## Desktop dashboard — `dashboard.tsx`, `desk-plan.tsx`

| Element | Trigger | Pattern | How |
|---|---|---|---|
| Phone ↔ dashboard layout | width crosses 1024px | Switching top-level tabs (crossfade) | `ScreenTransition` key changes with the layout |
| Forecast Show as a table | button | Disclosure | Block `Disclosure` |
| Top reasons ↔ all reasons | All N reasons | Tabs and segmented control (content) | Keyed `m-crossfade` |
| Writing reasons…, brief and digest | as on the phone | Loading; brief text | As on the phone |
| Lure thumbnails | tap | Bottom sheet (a centred modal from 1024px) | Block `Sheet` |

## Conditions — `conditions-view.tsx`, `profile-chart.tsx`, `station-card.tsx`

| Element | Trigger | Pattern | How |
|---|---|---|---|
| Seven sections, Open all / Close all | header, button | Disclosure | `Collapsible` |
| Station row → station card, and Back | row tap | Going deeper / Going back | Block `ScreenTransition` |
| Marine "Show all N periods" | button | List add | Added rows `m-value` |
| Model sample point (near / mid / off) | tap | Tabs and segmented control | `m-select`; content keyed `m-tab-content` in the direction of travel |

## Lake map — `lake-view.tsx`, `lake-gl-map.tsx`

| Element | Trigger | Pattern | How |
|---|---|---|---|
| Map / List | tab | Switching top-level tabs | Keyed `m-crossfade`; `m-select` tabs |
| Loading the lake | fetch | Loading | Block `LoadingLines` |
| Surface temp / Break depth | switch | Tabs and segmented control | MapLibre raster opacity crossfade (`--motion-base` style transition); legend title keyed |
| Water reading chip and its ring | tap water | Value refresh (no tint); mark fades | Global status rule; mark keyed `m-value` |
| Selected port ring | tap a port | Value refresh (fade) | `m-value` on the ring |
| Port details under the map | tap a port | Value refresh (no tint) | Keyed `m-value` |
| Pan to the selected port | selection off screen | Movement on screen | `easeTo` over `--motion-slow`; instant when reduced |

## Port page, reports, catch reports

| Element | Trigger | Pattern | How |
|---|---|---|---|
| Port page Today / Reports / Stations | tab | Tabs and segmented control | Global tabpanel rule; `m-select` tabs |
| Port page loading | fetch | Loading | Block `LoadingLines` |
| Station card on the port page | row tap | Going deeper / Going back | Block `ScreenTransition` |
| Reports This port / With nearby | tab | Tabs and segmented control | Keyed tabpanel, direction of travel |
| Reports loading; report list | fetch | Loading; List entrance | `LoadingLines`; `Stagger` |
| Reports paused banner | data | Inline hint | Global status rule |
| Catches This port / With nearby | tab | Tabs and segmented control | Keyed tabpanels |
| Catches loading | fetch | Loading | Block `LoadingLines` |
| Invitation, Sharing card | state | Value refresh (fade) | `m-value` |
| Share explainer | What is shared / Turn on | Disclosure | Block `Disclosure` |
| What is shared table (My data) | button | Disclosure | Block `Disclosure` |
| Delete what I shared ↔ confirm | tap | Destructive confirm (inline crossfade) | `m-value`; see DECISIONS.md |
| Turning on…, shared count line | busy, result | Value refresh (no tint) | Keyed `m-value` |

## Log — `log-home.tsx`, `trip-screens.tsx`, `voice.tsx`, `history.tsx`, `recap.tsx`, `account.tsx`

| Element | Trigger | Pattern | How |
|---|---|---|---|
| Checking sign-in, Opening your log, Loading your log, Loading trips, Loading your choices, Loading your sharing choice | load | Loading | Block `LoadingLines` |
| Sign-in form ↔ Check your email | link sent / different email | Sign-in link sent | Keyed `m-block` (`--motion-slow`) |
| Sending…, Saving…, Preparing…, Deleting… labels | busy | Value refresh (no tint) | Keyed `m-value` |
| Log home → Stats, My data, a trip, Start trip, Active trip, Trip ended; Back | buttons | Going deeper / Going back | Block `ScreenTransition` |
| Trips list | loaded | List entrance | `List stagger` |
| Note form in place of Add a note | Add a note / Save / Cancel | List add / crossfade | `m-row-add`; button `m-value` |
| Active trip → Probe form, and back | Probe | Going deeper / Going back | Block `ScreenTransition` |
| Probe temperature rows | Add / Remove | List add | `m-value` on the new row |
| Your probe panel | probe saved | Value refresh (fade) | Keyed `m-value` |
| Line chip Down ↔ Up | set / pull | Value refresh (no tint) | Keyed `m-value` |
| Fish on prompt | Fish on | List add | `m-row-add` |
| Undo Fish on ↔ Skip | 30s window | Value refresh (no tint) | Keyed `m-value` |
| A line's set / down / up views | Change, Set line, save | Value refresh (no tint) | Keyed `m-value` |
| This trip edit ↔ summary | Edit / Done | Value refresh (no tint) | `m-value` |
| End trip ↔ confirm | End trip / Keep fishing | Destructive confirm (inline crossfade) | `m-value`; see DECISIONS.md |
| Landed (button or by voice) | tap / voice | Saved or logged + haptic | 20ms vibration |
| Talk: idle → listening | hold | Voice: idle to listening | `m-mic` fill, `voice-ring` (`m-ring`); 12ms vibration |
| Talk label (Hold to talk / Listening / Reading that…) | state | Value refresh (no tint) | Keyed `m-value` |
| Listening ring | listening | Voice: listening | Fixed ring (no volume level: DECISIONS.md) |
| What was understood (said, problems, Undo) | parsed | Voice: parsed result | Keyed `m-stagger` |
| Which line? / Save anyway | unsure / doubt | Inline hint | `m-hint` |
| Not understood, microphone not allowed | error | Voice: error | Global alert rule; ring removed |
| Undo bar (pass, probe, note removed) | remove | Toast (enter); 30s undo window | `m-toast` |
| Removed pass, probe or note row | remove | List remove | `m-row-remove`, then gone |
| Pass editor; species when landed | row tap; outcome | Disclosure | Block `Disclosure` |
| My data charts | Port / Month filter | Value refresh (no tint) | Keyed `m-value` on each chart |
| Writing a recap | trip synced | Loading | Block `LoadingLines` |
| Recap card | written | Trip recap: List entrance once | `Stagger play={first}`; reopened from the log, no animation |
| Recap edit form ↔ card | Edit / Cancel / Save | Value refresh (no tint) | `m-value`, `m-block` |
| Recap share options, delete confirm | Share, Delete | Inline hint | `m-hint` |
| Share image being made | Share image | Loading | Block `LoadingLines` |
| Delete my log / account ↔ typed confirm | tap | Destructive confirm (inline crossfade) | `m-value`; see DECISIONS.md |

## Admin (Meridian) — `admin-app.tsx`, `rule-panel.tsx`

| Element | Trigger | Pattern | How |
|---|---|---|---|
| Checking who you are, rule history Loading… | load | Loading | Block `LoadingLines` |
| Rule or threshold panel | row click, Close, Escape | Side panel | `.adm-panel` slides `--shift-3` and fades (`admin.css`) |
| Mobile nav drawer | menu, Escape | Side panel | `.adm-side` transform over `--motion-slow`; instant when reduced |
| ⌘K palette | ⌘K, Escape, backdrop | Modal dialog | `.adm-backdrop` fades; box rises `--shift-1` |
| Toast with Undo | toggle, save | Toast | `m-toast`, 4s (`admin-app.tsx`) |
| Details / Edit / History / Test tabs | tab | Tabs and segmented control | Global tabpanel rule |
| Saving…, Running… labels | busy | Value refresh (no tint) | Keyed `m-value` |
| Errors, merged line, test result | result | Inline error or hint | Global status and alert rules |

## Privacy

Static. Its first load uses the global `<main>` rule.

## Unmapped

None.

## Notes

- **Selected-tab indicators.** These crossfade (`m-select`) rather than slide. Every tab bar in the app marks the selected tab with that tab's own fill, and none has a separate indicator to slide. When a screen gets a separate indicator, give it `m-indicator`.
- **Inline destructive confirms.** Sharing, end trip, recap and account deletion crossfade in place. They are not modals, because the screens' own specs put them inline. Changing them to dialogs is a product decision (DECISIONS.md, Motion).
- **Spec patterns with no element yet.** The season calendar, sticky header shadow, filters sheet, port picker sheet and add-catch sheet have no screens yet. They take the spec's patterns when they are built.
