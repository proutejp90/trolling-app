# My boat: the rods you run

The owner picked these on the design canvas (Conditions Recommender: Data Viz Designs) on 2 December 2026:

| Screen | Pick | Board |
|---|---|---|
| My boat | B3, the pairs, in colour D2 (a lume check and a faint lume edge on rods that are on) | My boat · the flow on a tight grid |
| Quick change | E4 · a short sheet over My boat | the same board |
| One rod | E1 · only what that kind of rod needs, behind More settings | the same board |

This is the screen for the build spec's boat setup (`docs/BUILD-SPEC.md`, Spread builder, "Boat setup, entered once"). It covers the screens and the rod list only. Placing lures on rods (`buildSpread`, `spread_plans`, dive tables, the boat diagram) stays in Phase 3b as the build spec has it.

The mockups use the build spec's default boat, with the high divers changed to setting 2 to show a rod that is yours. Everything else is fabricated.

## 1. Rules

The rules in `docs/LOG-SCREENS.md`, section 1, hold here too: the page and every card on six columns with 12px margins and gutters, 12px between blocks, corners 24/16/12/8/2, 48px targets, three themes at 390 and 360px. On this screen:

- **Lume** marks a rod that is on today (its check and a faint edge), the Rods on bar, and Save.
- **Ember** marks a rod you changed from the default: a small dot on its "Yours" tag. Never more than that.
- **Off** is a dashed edge and an empty circle, so on and off never rest on colour alone.

## 2. Data

From the build spec, unchanged:

- `boat_rods`: user_id, rod_type (downrigger, diver, lead_core, copper, flat_line), position (port, starboard, center), line_type (wire, braid, mono), diver_tier (low, high), diver_model, diver_size, diver_setting, leadcore_colors, copper_ft, line_lb, on_board, active, sort_order.
- An angler with no rows gets the default boat, labelled Default: 2 downriggers, 2 low divers on wire (Dipsy Diver #1, setting 1), 2 high divers on braid (Dipsy Diver #1, setting 3), 2 coppers (300 ft of 45 lb, on boards), 2 lead cores (10 colors of 27 lb, on boards).

Added here:

- `diver_setting` and `line_lb` were implied by the default boat table; add them as columns.
- **Yours or Default.** A rod is "Default" when every setup field matches the default for its type and position, and "Yours" otherwise. This is worked out, not stored. Back to default writes the default values back.
- **People fishing** is kept on the phone with the boat (`people_fishing`, default 1), since it changes trip to trip.
- **Lines per angler** is a threshold, `lines_per_angler` (3), from Michigan law (MCL 324.48703). Rods allowed is people × lines per angler.
- A first change to the default boat writes all ten rows, so the angler's boat stands on its own from then on.
- Row-level security as for the log: an angler reads and writes only their own rows. Tests for both.

## 3. My boat

![My boat](my-boat/my-boat-390-night.png)

1. **Head.** "My boat", "Tap a side to turn that rod on or off today.", and Back.
2. **Two tiles**, three columns each:
   - **People:** the count and "9 rods allowed". Tapping it opens a stepper.
   - **Rods on:** the count, "of 9 allowed", and one thin segment per allowed rod, lume when on.
   - Over the limit, the tile says "Over by 1" in warn with the warn icon, and the extra segments show in warn.
3. **One card per rod type**, in the build spec's order from the boat outward (downriggers, low divers, high divers, coppers, lead cores, flat lines):
   - The type icon in column 1. The name and its setup in columns 2 to 4 ("Dipsy Diver #1 · setting 2"). The Default or Yours tag and a chevron in columns 5 and 6.
   - Port and Starboard as two tiles, three columns each, 56px tall. On: a slightly lighter fill, a faint lume edge and a solid lume check. Off: a dashed edge and an empty circle. A tap turns that one rod on or off for today (`active`).
   - A center rod is one tile across all six columns.
   - Tapping the name or chevron opens the quick sheet (section 4).
4. **Add a rod**, full width, for a boat that runs something the default doesn't. It opens section 5 with nothing filled in.
5. **The limit line:** "Michigan allows up to 3 lines per angler. Check the current rules before you fish." It is a reminder, not a check the app enforces.

## 4. Quick change (sheet)

![Quick sheet](my-boat/quick-sheet-390-night.png)

A bottom sheet over My boat (the motion spec's sheet), for what changes most from trip to trip. It changes both sides of that rod type together.

- Head: the type icon, the name, "Both sides · Dipsy Diver #1", and the Default or Yours tag.
- What it holds depends on the type:
  - **Divers:** Setting as a stepper, then Line (Wire, Braid, Mono).
  - **Coppers:** Length in feet, then line weight.
  - **Lead cores:** Colors, then line weight.
  - **Downriggers and flat lines:** nothing changes trip to trip, so the name opens section 5 directly.
- **Steppers** sit on the card's grid: the label and its hint across six columns ("Default 3. Higher runs shallower and wider"), then minus, the value and plus at two columns each, every button 48px.
- **Choices** are tiles of two columns, with the chosen one marked as on My boat.
- A More settings row ("Model, side") opens section 5 for the port rod.
- Default (two columns, quiet) and Save (four columns, lume).

## 5. One rod (More settings)

![A diver](my-boat/rod-diver-390-night.png) ![A copper](my-boat/rod-copper-390-night.png)

A screen for one rod, titled by it ("Starboard high diver"), under "Only what this kind of rod needs."

- **Rod type:** Rigger, Diver, Lead core, Copper, Flat line, as tiles of two columns.
- **Side:** Port, Center, Starboard.
- **Then only that type's fields:**
  - **Diver:** Low or High (three columns each); Wire, Braid or Mono; Model and size (a row with Change, picking from the diver models in the catalog of dive tables); Setting (stepper).
  - **Copper:** Length in feet and line weight (steppers).
  - **Lead core:** Colors and line weight (steppers).
  - **Flat line:** the line.
  - **Downrigger:** nothing more; the ball depth is set on each pass.
- **On a planer board:** a switch with a hint ("Coppers usually run on boards.").
- Save rod (full width, lume), then Back to default and Remove rod (three columns each; Remove rod in alert text, with today's inline confirm).

## 6. New words (for the owner to approve)

"My boat"; "Tap a side to turn that rod on or off today."; "People"; "N rods allowed"; "Rods on"; "of N allowed"; "Over by N"; "Default"; "Yours"; "Add a rod"; "Michigan allows up to 3 lines per angler. Check the current rules before you fish."; "Both sides"; "More settings"; "Only what this kind of rod needs."; "Back to default"; "Remove rod"; "Save rod"; the stepper hints ("Higher runs shallower and wider", "Coppers usually run on boards.").

## 7. Open questions (build with the placeholder)

1. **Where My boat opens from.** Placeholder: a My boat row in Your log's More menu, and a "My boat" link on Start a trip beside the rod picker.
2. **The diver setting hint.** "Higher runs shallower and wider" is the build spec's S09 rule, an owner estimate. Confirm the wording and the setting range for each diver model.
3. **People fishing.** Kept on the phone (placeholder), or saved with the boat?
4. **The new words** in section 6.

## 8. Acceptance

- [ ] With no rows, My boat shows the default boat, every rod tagged Default.
- [ ] Turning a side off sets that rod's `active` to false and drops it from Rods on; it is still listed.
- [ ] Rods allowed is people × `lines_per_angler`; over it, the tile says "Over by N" with the warn icon.
- [ ] A rod tagged Yours differs from its default; Back to default makes it Default again.
- [ ] The quick sheet changes both sides of a type; the one-rod screen changes one rod.
- [ ] Each type shows only its own fields.
- [ ] RLS tests: an angler can't read or write another angler's `boat_rods`.
- [ ] e2e: every cell on a column edge, corners only 24/16/12/8/2, every control at least 48px, at 390 and 360px.
- [ ] Night, Day and Red light pass AA.
