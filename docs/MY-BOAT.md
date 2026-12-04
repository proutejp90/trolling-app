# My boat: the rods you run (D2)

One build step for Claude Code, on its own branch, in one pull request with the acceptance list below as a checklist. Record every choice this doc leaves open in DECISIONS.md.

Live `/boat` today is a plain list: home port, a setups row, the rods as counts, then targets. The owner picked a new design for it on 2 December 2026 (D2), but its spec (PR #118) was closed without merging. This doc specs D2 again. It matches the boat data that shipped in PR #121, the Home rules from `docs/HOME-H1C.md` (tight grid, ember for "yours"), and the name Waypoint.

Design reference: the owner's canvas "Conditions Recommender: Data Viz Designs" (https://claude.ai/artifact/H4jwQeTpmC16qA7T5M577k). The boards:
- "My boat · the whole page" (`docs/my-boat/page-1.png` first visit, `page-2.png` with rods, `page-3.png` further down).
- "My boat · the flow on a tight grid" (`docs/my-boat/flow.png`: My boat, the quick sheet, and More settings for a diver and a copper).

**Where this doc and a board differ, this doc wins.** The boards were drawn before the shipped data. They show fields and states it doesn't have. Section 2 lists each difference and what to build instead. The boards also predate the rename, so their "Ask Tern" is now **Ask Waypoint**.

## Prompt to paste into Claude Code

Read `CLAUDE.md`, then `design-system/waterline/README.md`, then `docs/SETUP-FLOW-SPEC.md`, then `docs/MY-BOAT.md`. Build it on its own branch. Write tests first for any new arithmetic (section 3). Run `npm run lint`, `npm run typecheck` and `npm test`, then `npm run build:e2e` and `npm run test:e2e`. Open a pull request with the acceptance list as a checklist, and test it in Night, Day and Red light at 390px and 360px.

## What stays the same

- The data's shape: `Boat`, `BoatSetup` and `RodRow`, `profiles`, `boat_setups`, `boat_rods`, `/api/account/boat`, device storage and the sign-in merge. The one change is two new rod details, diver setting and line weight (section 12), with one new migration.
- The engine's rod helpers in `packages/engine/src/rods.ts` (`ROD_TYPES`, `MORE_ROD_TYPES`, `rodWithDefaults`, `rodKey`, `rodLineNames`, `TYPICAL_BOAT`, `addRod`, `setRodCount`, `updateRod`, `MAX_RODS`) and `buildSpread`.
- The rod details form, `RodDetails` in `src/components/boat/rods-list.tsx`: which fields each rod type has.
- The first-time setup flow (`SetupFlow`), the Boat card and Go deeper's My boat row on Home.
- Glass, the three themes, 48px targets, AA contrast, one lume button per screen.

## 1. Rules

The same tight grid as Home (docs/HOME-H1C.md, section 7):
- **Page**: six columns, 12px margins, 12px gutters.
- **Cards and sheets**: 12px padding and their own six columns. Icons in column 1, names in 2 to 4 or 2 to 5, tags, counts and chevrons in 5 to 6 or 6. Halves are three and three.
- **Rows**: list rows 56px, text lines 48px, blocks 12px apart. Dividers run the full width inside a card. Text outside a card starts 12px in.
- **Corners**: 24, 16, 12 and 8, as on the log screens.

Colour:
- **Lime**: a rod that is in the setup (its check and a faint lime edge), the Rods on bar, the screen's one lume button (Use a typical boat, Save or Save rod), and links.
- **Ember**: only what's yours. The home port's pin, the dot on a rod's **Yours** tag, and the check on each fish you're after (as on Home's fish switch). Small marks, never fills.
- **Warn**: "Over by 1" with its icon.
- **Off** is a dashed edge and an empty circle, never colour alone.

## 2. Where the boards bend to the data

| The board shows | The data has | Build this |
|---|---|---|
| Each rod as its own row, with a side (Port, Starboard) | Rows of one type and its details, with a **count** | A card per row; one tile per rod in its count, named by `rodLineNames` (section 4) |
| "Tap a side to turn that rod on or off **today**", and an off rod that stays listed (Lead cores) | No on-today flag. Rods are on or off a trip at Start a trip. A **setup** holds the rods it runs; a boat can have several setups | Tiles show whether a rod is **in the setup you're looking at**. A rod in another setup but not this one shows off (section 4) |
| Divers with Setting; coppers and lead cores with Line weight | Not yet stored | **Added in this step** (section 12) |
| Divers with Model and Mono line | Divers: line (wire, braid), size (standard, magnum), position (low, high) | Leave them out (section 9) |
| More settings with Rod type and Side | A row's type is fixed; there are no sides | More settings has no type or side. To change type, remove the row and add one |
| Default or Yours against "the build spec's default boat" | `rodWithDefaults(type)` for each row | **Yours** when any detail differs from `rodWithDefaults(rod_type)`; **Default** when none does |
| People fishing kept on the phone | `people_fishing` on the boat and on each setup | Keep today's behaviour: the stepper sets both, as `MyBoatScreen` does |

## 3. Arithmetic (`src/lib/my-boat-view.ts`, tests first)

- `boatRows(boat)`: every row across all setups, one per `rodKey`, with the largest count any setup gives it, in `ROD_TYPES` then `MORE_ROD_TYPES` order. This is "the rods on your boat".
- `inSetup(setup, key)`: how many of that row the setup runs (0 if none).
- `isYours(row)`: true when any detail differs from `rodWithDefaults(row.rod_type)`.
- `rodsAllowed(people, perAngler)`: people × lines per angler (the existing `rodLimit`, 3 in Michigan).
- `overBy(on, allowed)`: how many rods on are over the limit, or 0.

## 4. My boat (`/boat`)

Top to bottom (`docs/my-boat/page-2.png`):

1. **Head.** "My boat" as the `h1`. Under it, in `small`: "Kept on this phone until you sign in." when signed out. Nothing when signed in.
2. **Home port row** (a card with one 56px row):
   - The pin in a 36px tile in column 1: `ember-text` on `ember-soft` once a home port is picked, the sonar tint before.
   - "Home port" as a `label` and the port name in columns 2 to 5, then a chevron in column 6. With no port: "Not picked yet".
   - A line under it in `small`, `ink-2`: "Opens on this port's water and reports." Before a pick: "Pick one and the app opens on its water and reports."
   - The row opens the existing port choice.
3. **Two tiles**, three columns each:
   - **People**: the count in `data`, then "9 rods allowed". Tapping it opens the people stepper (section 7).
   - **Rods on**: the count of rods in this setup, "of 9 allowed", and a thin bar with one segment per allowed rod, lume when on. Over the limit: "Over by 1" in `warn` with the warn icon, and the extra segments in `warn`. A reminder, not a block.
4. **Setups**, when the boat has more than one: a segmented control with one segment per setup name (the default first, with a small "Default" under its name), scrolling sideways past three. Then **New setup** as a quiet chip. The chosen setup is what the cards below show and change. With one setup, this row doesn't show; **New setup** sits under the rod cards instead. The setup name field and Make default stay as today, under the control, for the chosen setup.
5. **One card per row** from `boatRows`, in order:
   - Head row (56px): the type icon (`RodIcon`) in column 1. The type name and its details in columns 2 to 4 ("Low divers", "Wire · standard · low"). The **Default** or **Yours** tag and a chevron in columns 5 to 6. Yours carries an `ember` dot. The head opens the quick sheet (section 5).
   - **Tiles**: one per rod in the row's largest count, named by `rodLineNames` (two make "Port" and "Starboard"; one makes the type's short name; three or more number them). Two tiles share a row, three columns each; an odd last tile spans six. 56px tall.
     - **In this setup**: a slightly lighter fill, a faint lume edge and a solid lume check.
     - **Not in this setup**: a dashed edge and an empty circle.
     - A tap puts that rod in or takes it out of the chosen setup (`setRodCount` on that setup's row). The last rod of a row can be taken out; its card stays while another setup has it, and goes when no setup does.
6. **Add a rod**: a full-width quiet button. It opens a type choice (`ROD_TYPES`, then More types for `MORE_ROD_TYPES`), then More settings for the new row (section 6), added to the chosen setup.
7. **The limit line**, in `small`, `ink-2`, with an info icon: "Michigan allows up to 3 lines per angler. Check the current rules before you fish."
8. **Fish you're after** (a card): "Fish you're after" as a `label`, the hint "The season still decides what's offered on a given day. With none on, we use the season's." Then one tile per `PREFS` value, three columns each: the fish's square (`--fish-*`), its name, and a check in `ember-text` when on, or a dashed edge and an empty circle when off.
9. **More** (a card with 56px rows): **Run setup again** ("4 steps", chevron) and **My data** ("Export, sharing, delete", chevron).
10. **Privacy**, 12px in, then room for the Ask Waypoint button at the foot.

**First visit** (`page-1.png`, a boat with no setups): after the home port row comes an **Add your rods** card instead of the tiles and rod cards:
- The boat icon, "Add your rods", "We build today's spread from the rods you own."
- A hint box: "Most boats here run 2 riggers, 4 divers and 2 coppers. Start there and change what's different." (the shape of `TYPICAL_BOAT`).
- **Use a typical boat**: the screen's lume button. It saves `TYPICAL_BOAT` as the default setup, named "My rods".
- **Add rods one at a time**: a quiet button that opens Add a rod.
- People fishing and Fish you're after follow.

## 5. Quick change (sheet)

From a card's head (`flow.png`, screen 2). A bottom sheet over My boat, 12px in from the phone's edges, on its own six columns. It changes that row's details in **every setup that has it**, so the row stays one rod type across the boat.

- Head: the type icon, the name, its count ("Both sides" for two, "All 3" for three, the line name for one), and the Default or Yours tag.
- The fields from `RodDetails` for that type that change trip to trip:
  - **Divers and slide divers**: Setting, Line, Size, Position (and lead length for slide divers), then Line weight.
  - **Coppers**: Length, then Line weight.
  - **Lead cores and SWR**: Colours, then Line weight.
  - **Downriggers, torpedoes and flat lines**: nothing changes trip to trip, so the head opens More settings directly.
- Choices are tiles of two or three columns, chosen marked as on the cards (lume check). Steppers sit on the card's grid: label and hint across six, then minus, value and plus at two columns each, every button 48px.
- **More settings** (a row with a chevron) opens section 6.
- **Back to default** (two columns, quiet) and **Save** (four columns, lume).

## 6. More settings (one row)

A screen titled by the row ("Low divers"), with "Only what this kind of rod needs." under it (`flow.png`, screens 3 and 4).

- Every `RodDetails` field for that type, in its order: the quick sheet's fields, then On a board, Runs sliders, Probe on one, Weight and Line out where the type has them.
- **How many**: a stepper for the row's count in the chosen setup, 1 to what `MAX_RODS` allows.
- **Save rod** (full width, lume), then **Back to default** and **Remove rod** (three columns each). Remove rod is in alert text, takes the row out of the chosen setup, and confirms inline as today.
- No Rod type and no Side (section 2).

## 7. People fishing

A stepper sheet from the People tile: "People fishing", "Sets how many rods you can run.", "Setting", "Higher runs wider and a little shallower.", "Line weight", "N lb", minus, the count and plus at two columns each, 1 to 6. It sets `people_fishing` on the boat and on the chosen setup, as today. Rods allowed and Rods on update as it changes.

## 8. Where My boat opens from

Already built: Go deeper's My boat row on Home, the Boat card, and the setup flow's end. This step adds nothing else. The trip's Edit rods links here too (docs/TRIP-EDIT-RODS.md).

## 9. Open questions (build with the placeholder)

1. **Diver model and Mono line.** The boards show them; the data has neither. Placeholder: leave them out. (Diver setting and line weight were settled: section 12.)
2. **Using setting and line weight in the spread.** This step stores and shows them. `buildSpread` doesn't read them yet; turning them into depth needs dive tables and their own spec. Placeholder: stored, shown, not used by the engine.
3. **An on-today flag.** The board's "turn that rod on or off today" isn't in the data; Start a trip and setups cover it. Placeholder: tiles mean "in this setup".
4. **Quick sheet scope.** It changes the row in every setup that has it. The alternative is only the chosen setup, which would split the row into two keys.
5. **New words** in section 10.

## 10. New words

"Kept on this phone until you sign in.", "Not picked yet", "Opens on this port's water and reports.", "Pick one and the app opens on its water and reports.", "People", "N rods allowed", "Rods on", "of N allowed", "Over by N", "Default", "Yours", "New setup", "Add a rod", "More types", "Michigan allows up to 3 lines per angler. Check the current rules before you fish.", "Fish you're after", "The season still decides what's offered on a given day. With none on, we use the season's.", "Run setup again", "Add your rods", "We build today's spread from the rods you own.", "Most boats here run 2 riggers, 4 divers and 2 coppers. Start there and change what's different.", "Use a typical boat", "Add rods one at a time", "Both sides", "All 3", "More settings", "Only what this kind of rod needs.", "How many", "Back to default", "Remove rod", "Save rod", "People fishing", "Sets how many rods you can run."

## 11. Acceptance

- [ ] With no setups, My boat shows the first-visit card; Use a typical boat saves `TYPICAL_BOAT` as the default setup "My rods".
- [ ] With rods, the page order is: head, home port, People and Rods on, setups (when more than one), rod cards, Add a rod, the limit line, Fish you're after, More, Privacy.
- [ ] The home port pin and tag are ember once a port is picked; before, the row says "Not picked yet".
- [ ] Each row from `boatRows` has a card with one tile per rod, named by `rodLineNames`.
- [ ] A tile shows whether that rod is in the chosen setup; tapping it changes only that setup; on and off differ by edge and icon, not colour alone.
- [ ] Switching setups changes the tiles, the Rods on count and bar; the setups control doesn't show with one setup.
- [ ] Rods allowed is people × lines per angler; over it, the tile says "Over by N" with the warn icon.
- [ ] A row tagged Yours differs from `rodWithDefaults`; Back to default makes it Default.
- [ ] The quick sheet shows only that type's trip-to-trip fields and changes the row in every setup that has it; types with none open More settings.
- [ ] More settings shows every `RodDetails` field for the type and How many; Remove rod confirms inline.
- [ ] Fish you're after uses ember checks; none on means the season's targets.
- [ ] Diver setting and line weight save, sync, survive sign-in and show on the cards, sheet and More settings (section 12); no other field from section 2's left column is built.
- [ ] The new migration adds `diver_setting` and `line_lb` with their checks, and the RLS tests still pass.
- [ ] Every block sits on the page and card grids at 390px and 360px; nothing spills sideways at 150% zoom; every control is at least 48px.
- [ ] Night, Day and Red light pass AA.
- [ ] Unit tests cover `boatRows`, `inSetup`, `isYours`, `rodsAllowed` and `overBy`.

## 12. Diver setting and line weight (settled by the owner, 4 December 2026)

Two new rod details, stored, synced and shown. The engine doesn't use them yet (section 9, question 2).

**Data**
- A new migration (never edit an applied one) adds to `boat_rods`:
  - `diver_setting integer check (diver_setting between 0 and 3)`: the diver's release setting, 0 straight down to 3 widest, for `diver` and `slide_diver` only.
  - `line_lb integer check (line_lb between 6 and 80)`: the main line's breaking strength in pounds, for every type except `downrigger` (a rigger's depth comes from its cable and ball).
- `RodRow` in `packages/engine/src/rods.ts`, `rodInput` in `src/lib/boat.ts`, the server's read and write in `src/server/boat.ts`, device storage and `encodeSetupParam` all carry both, as nullable fields like the others.
- **Defaults** in `rodWithDefaults`, so nothing has to be filled in (placeholders, editable, record in DECISIONS.md):
  - Diver setting: low divers 1, high divers 3, slide divers 3.
  - Line weight: wire 30, braid 50, copper 45, lead core 27, SWR 30, torpedo 30, flat line 20.
- `rodKey` adds `diver_setting` for divers and slide divers, so a setting-1 and a setting-3 diver are two rows. `line_lb` stays out of the key: changing it never splits a row.
- `isYours` counts both: a rod whose setting or line weight differs from its default is Yours.
- An existing row without them reads as its type's defaults; no backfill.

**Screens**
- **Card details line**: the setting and line weight join the details, "Wire · low · setting 1 · 30 lb", "300 ft · 45 lb".
- **Setting**: a stepper on the card grid, 0 to 3, with the hint "Higher runs wider and a little shallower." and the default under the label ("Default 1").
- **Line weight**: a stepper, in steps of 5 from 10 to 80 (6 is allowed by the data for light mono, set with the field's own input), unit "lb", default under the label.
- Both show in the quick sheet (section 5) and More settings (section 6), and in the first-time setup's rod details through `RodDetails`, so every place rods are edited agrees.

**Tests**: the zod limits, `rodWithDefaults`, `rodKey` with and without a setting, `isYours` for each, the server round trip, the sign-in merge, and an RLS test that the new columns follow the table's rules.

