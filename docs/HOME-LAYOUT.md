# Home layout: the setup first, the forecast in a toggle

One build step for Claude Code, on its own branch, in one pull request with the acceptance list below as a checklist. Record every choice this doc leaves open in DECISIONS.md.

This reorders the phone Home (the Quiz's home step once a port is known) so the answer comes first and the forecast sits right under it, in a panel that opens and closes. Today the forecast is only on the separate Conditions step, so an angler has to leave the setup to check the wind. It changes layout, never what the app decides or says.

Design reference: the owner's canvas "Conditions Recommender: Data Viz Designs" (https://claude.ai/artifact/H4jwQeTpmC16qA7T5M577k), boards "Home · forecast closed" and "Home · forecast open". The canvas needs the owner's sign-in, so this doc spells out what matters. Where the two disagree, this doc wins. The boards use made-up July data.

## Prompt to paste into Claude Code

> Read `CLAUDE.md`, then `design-system/waterline/README.md`, then `docs/HOME-LAYOUT.md`. Build it on its own branch. Run `npm run lint`, `npm run typecheck` and `npm test`, then `npm run build:e2e` and `npm run test:e2e`. Open a pull request with the acceptance list as a checklist. Then tell me in plain language what you built, what you left out, and what I should look at.

## What stays the same

- The engine, the rules, the agent, every API and every word the app already says.
- The first-visit Home ("Get a starting setup" with the port field and Get setup).
- The desktop dashboard from 1024px, which already shows the forecast beside the plan.
- The Conditions step and everything on it. The Forecast panel there stays.
- Glass, themes, 48px tap targets, AA contrast, one `h1` and one lume button per screen.

## 1. The new order

From top to bottom on the phone:

1. **Advisories:** any active NWS alert, as today (`AlertNotice`), above everything.
2. **Header:** the date in `label` ("Wed Jul 15"), the port as the `h1` ("Grand Haven") and, on the right, a **Change port** glass pill with a pin icon (48px tall). Tapping it opens the same port choice `portField` gives today, in a sheet or an inline panel that closes once a port is picked. This replaces the port panel that takes a whole card today.
3. **Day and time controls:** the existing `DayStrip` (Today, the next days, Other) and the date input it opens, unchanged. Under it, one row with a **Your time** pill on the left (ember dot, the window's name and hours, such as "Your time · Morning 6–10 AM", tap to change; on today with no window chosen it reads "Now") and the data status on the right ("Updated 5:12 AM", or what the status line says today). **Refresh** stays as a secondary button in this row.
4. **Notices:** the offline note, the clock notice and "See tomorrow at first light", as today.
5. **Questions:**
   - While any question is unanswered, its group panels show here as today (When, Your trip, On the water, Depth), with their "N left" chips.
   - Once every question is answered, the panels shrink to one **You said** row: an inner-glass card with "You said" in `label`, the answers joined with " · " (for example "Clear water · Sunny · Light wind · 125 ft"), and **Edit** (lume text, 48px) on the right, which opens the existing edit step (`setStep("questions")`).
   - A question that turns up late still appears as its panel above the row.
6. **"Your setup"** (a `label` heading), then the `PlanPanel` as today.
7. **Lure tiles:** one tile per lure type in the spread, two across (one tile alone spans the width; three or more wrap two per row). Each is inner glass with the type name, the line count ("2 lines"), Depth (`data-lg`), Speed and a small depth bar (a 6px `--glass-track` for 0 to the water depth, with the type's range in `viz-4`). The engine's top pick shows "▲ Top pick" in `lume-text`. Tapping a tile scrolls to that type's `SetupCard`, the same way tapping a lure in the water column does (`toLure`). Every number is one the setup cards already show.
8. **Forecast,** a `Collapsible` (see 2), **closed by default**.
9. **Everything else the phone result shows today, in its current order:** the water column with speed by lure type, the setup cards, the notes and the rest. (The owner removed the "Left out" panel on 2026-11-30.) Nothing is removed.
10. **Full conditions:** at the bottom, a full-width glass control (56px, pill-shaped) reading "Full conditions" with a chevron, going to the Conditions step. "View conditions" in the plan panel stays.

The `SeasonNote` and "Your notes" stay where `Result` puts them today.

## 2. The Forecast toggle

- **Reuse, don't rebuild.** Lift the `Forecast` component and the summary line (`forecastLine`, built from `forecastSummary`, `yourTimeLine` and `summaryLine`) out of `conditions-view.tsx` into something Home can import too, such as `src/components/quiz/forecast-panel.tsx`. The Conditions step and Home then render the same thing from the same `rec.conditions`.
- **Closed header:** the title "Forecast" and the summary line, exactly as Conditions shows it ("Your time: 10–14 mph SW, waves 2 ft" on a chosen day; the now line on today). Add the rain range when it's in the summary data ("rain to 42%"), and only then.
- **A small wind line** sits in the closed header, between the words and the chevron: 76 × 26px, the day's wind as a `viz-5` line over a `viz-1` area, a 2px ember bar over the angler's hours (only when there are chosen hours), and a lume dot at now (only on today). It's decorative (`aria-hidden`), because the summary line says the same in words. Hide it when the panel is open, and hide it on screens narrower than 360px.
- **Open:** the `Forecast` body as on Conditions: the During your time fields (or the day's fields on today), the wind chart, the hour cards, the source line and "Show as a table".
- **Open state is remembered** on the phone, with its own key (`home-forecast-open`), the same way `useSections` remembers Conditions' sections. Opening it on Home doesn't open it on Conditions, and the reverse.
- **No new data:** if `rec.conditions.forecast_panel` has no hours, the toggle shows the summary Conditions shows in that case, and the open body shows Conditions' empty state.

## 3. Details

- **Spacing:** 14px between blocks on Home (today it's 24px), so the setup and the forecast summary fit in about two screens on a 390 × 844 phone.
- **Headings:** the port is the only `h1`. "Your setup" is a `label`, not a heading. The Forecast toggle's title stays an `h2`, as `Collapsible` makes it.
- **Focus:** after "Change port" picks a port, focus returns to the `h1`, as `data-screen-heading` does today.
- **The lume button:** Home still has at most one. The selected day in the `DayStrip` keeps the style it has today.
- **Text:** every new word is in this doc ("Change port", "You said", "Edit", "Your setup", "Full conditions", "Your time", "2 lines", "▲ Top pick"). Nothing else new.

## Acceptance

- On a 390px phone, with all questions answered and the forecast closed: the advisory (when there is one), header, day and time controls, "You said", the plan panel, the lure tiles and the Forecast header are all reached within two screens of scrolling. A Playwright test checks that the Forecast toggle's top is above 1700px at 390 × 844.
- The Forecast toggle opens and closes from the keyboard and by tap, starts closed, and remembers its state after a reload. Conditions' Forecast section keeps its own state.
- Home's forecast and Conditions' Forecast show the same numbers for the same fixture (a test compares them).
- With an unanswered question, its panel shows and the "You said" row doesn't; once answered, the row replaces the panels.
- Tapping a lure tile scrolls to its setup card.
- "Change port" changes the port and returns focus to the `h1`.
- Nothing the phone result showed before is missing (a test lists the result's sections before and after).
- The desktop dashboard is unchanged.
- Screenshots at 390px in Night, Day and Red light, with the forecast closed and open, are attached, in `docs/home-layout/`.
- `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e` pass.

## Open for the owner

- **Lure tiles and setup cards:** the tiles repeat the depth and speed the setup cards show further down. The tiles are the glance; the cards keep the colours, lures and reasons. If that feels like too much repetition, the setup cards could start collapsed.
- **Forecast open by default on rough days:** it starts closed every time. It could open on its own when there's an advisory.
