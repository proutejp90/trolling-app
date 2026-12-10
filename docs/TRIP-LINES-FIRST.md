# The trip screen: lines first

The owner picked direction A, "Lines first", on 10 December 2026. The design is on the Data Viz canvas, board "Log · the trip screen, reworked" (frames A1, A2 and "Still out from Friday?"), with copies in `docs/trip-lines-first/`.

This replaces items 2 to 5 of section 2 of `docs/LOG-SCREENS.md` (the active trip). Everything that section doesn't change here stays as it is: the head's More menu, Fish on, `HitPrompt`, the set-line form, Edit rods, the note sheet, voice, and sync.

| Today (live) | A1 · start of trip | A2 · fishing | A trip left open |
|---|---|---|---|
| ![Today](trip-lines-first/today.png) | ![A1](trip-lines-first/a1-start.png) | ![A2](trip-lines-first/a2-fishing.png) | ![Still out](trip-lines-first/still-out.png) |

## Why

The live screen leads with tools (Probe and Note) and empty instruments. It hides the first job of every trip, getting the lines in, behind a grey "Set a rod" button under a card of loose chips. A trip left open simply keeps counting: the owner's own log showed one at 139 hours.

## 1. The head

- The port name, with one line under it: time out, clarity and the sync word, as today. The name takes columns 1 to 3.
- **Probe** (column 4) and **Note** (column 5) move up from their own row into the head. They are 48px icon buttons: Probe in sonar, with "Probe" and "Note" as their labels for screen readers and as their titles.
- **More** stays in column 6, unchanged.
- The Probe and Note row under the info bar goes.

## 2. The strip

The info bar becomes one slim glass strip, still three cells of two columns each:

- **Speed · GPS** (or "· Probe"): the speed in mph, with today's range under it in small text ("Range 1.0–1.5"). The "a little fast / on pace / a little slow" sentence moves into this cell's small line when the boat is outside the range. With no range for today, the small line is left out.
- **Rods down:** "3/4".
- **Break:** the break depth, or "No probe" in ink-3.

The track and the per-rod segments go. They repeated what the numbers and the list below already say.

## 3. Lines in (no rod down yet)

While no rod is down, the section under the strip is **Lines in**, labeled "Today's setup" on the right.

- One row per rod on the trip, in the order crews set lines (section 3a): the rod icon (column 1), then the rod name and its setup in one line, "Spoon · Green glow · 50 ft" (columns 2 to 4). On the right is a 48px **Down** button (columns 5 and 6).
- The setup comes from `todaysSetupFor` (today's recommendation for this rod, or the boat's rows), then the rod's last setup (`line.last`). A rod with neither shows "Not set yet", and its button reads **Set**.
- **Down** logs the pass at once with that setup and the trip's boat speed. It is the same step as saving the set-line form today. It doesn't open the form.
- **Set**, and a tap on the row anywhere outside the button, opens today's set-line form for that rod, filled with the setup shown. That is how a lure or depth gets changed before it goes in.
- Under the rows is one lime button, **All 4 down now**: it logs every rod that has a setup, all at the same time.
  - The number counts only rods with a setup ("All 3 down now").
  - With fewer than two such rods, the button is left out.
  - This is the screen's one lume button.
- One line under the button: "Or tap Down as each one goes in. Change a lure or depth by tapping the rod."

### 3a. Rod order

Riggers go first, then divers, then everything else. Lines in and In the water use the same order, with down rods before up rods in In the water.

1. Downriggers
2. Divers and slide divers
3. Lead core, copper, secret weapon rigs, torpedoes, inline and mast boards, and bottom bouncers
4. Flat lines

Inside each group, rods keep the trip's own order (`rodOrder`). The order is one list in `src/lib/log-screens.ts` (`SET_ORDER`), not a setting.

## 4. In the water (once a rod is down)

As soon as one rod is down, Lines in becomes **In the water**, labeled "3 down · 1 up" on the right. Every rod on the trip is one row in a single card, down rods first and up rods after.

- **A rod down** is 68px tall:
  - Column 1: the rod icon.
  - Columns 2 to 4: the rod name, with the lure and colour under it.
  - Column 5: the depth in feet.
  - Column 6: a 44px ring holding the minutes down. The ring fills toward the swap time (section 8 of `docs/LOG-SCREENS.md`, still 45 minutes).
  - At swap time, the ring and the line under the name turn warn, and that line reads "Swap now · 48 min" with the alert icon. It's never colour alone.
- **Tapping a down rod** opens its card as it is today: the depth against the break, Change, and Pull, no hit. Only one rod opens at a time. The card closes with the rod's row, using the motion blocks.
- **A rod up** keeps its row, with a dashed icon tile, "Up · Spoon · Carmel Dolphin" in ink-3, and **Down** (or **Set**) in columns 5 and 6, as in section 3.
- The dashed "rods up" card and its chips go.
- **Fish on pads** stay as `docs/LOG-SCREENS.md` section 2 has them, pinned to the bottom. The mockup draws one pad "swipe for the others" only for room. That is not a change.

## 5. A trip left open

When the trip screen opens, or comes back to the front, on a trip where nothing has been logged for `trip_stale_hours` (4), a warn card sits at the top, under the head. It says "Still out from Friday?" and "This trip started Fri 6:12 AM. Nothing logged since 11:58 AM." It has three buttons:

- **End it at Fri 11:58 AM:** ends the trip at the last thing logged on it (a pass, a hit, a note or a probe reading), or at its start if nothing was. It uses today's End trip step with that time instead of now.
- **Pick an end time:** a time picker between the trip's start and now, then the same step.
- **I'm still out:** hides the card until another `trip_stale_hours` pass with nothing logged.

"Nothing logged" counts only what the angler did. A sync, the app being opened, or GPS speed don't count.

The day name follows the phone's clock: "today" and "yesterday" where those fit, otherwise the weekday.

While the card shows, the Lines in button is left out, so the screen has no lume button.

## 6. Talk

Talk stays pinned at the bottom as one 64px bar: Hey Waypoint on the left, a 56px mic in the middle, and the sync word on the right. What it hears and does doesn't change. The line explaining the microphone still shows only until Talk is first used, as today.

## 7. Top bar

`/log` uses the same top bar as every other screen, with its own Log icon marked as where you are (`current="log"` on `AppBar`, a soft ring). The "← Setups" link goes.

## 8. Grid

The 6-column grid with 12px margins and gutters, as on Home:

- The head: name in columns 1 to 3, Probe in 4, Note in 5, More in 6.
- Rows: icon in 1, words in 2 to 4, then depth in 5 and the ring in 6, or Down in 5 and 6.
- Buttons are 48px, and the lime button is 56px.

## 9. Walleye trips

The same screen. A walleye rod's setup line says how it gets down: "Crawler harness · 2 oz snap weight · 50 + 50 back". Down logs the delivery record with the pass. A rod whose depth comes from nothing known shows "—" in column 5, as on the spread.

## 10. Acceptance

- Opening a new trip shows Lines in, with every rod's setup filled in where one is known. **All N down now** puts those rods down at the same time, and the screen becomes In the water.
- Down on one row logs that rod without opening a form. Tapping the row opens the form, filled.
- A rod with no known setup shows Set, and isn't counted in the lime button.
- In the water lists every rod: down rods first, then up rods with Down. At swap time a row shows "Swap now" in words, not just colour.
- A trip with nothing logged for 4 hours opens with the warn card. End it ends the trip at the last logged time, so the trip's length and its passes are right in Your log and Stats.
- `/log` shows the standard top bar with Log marked, and no "Setups" link.
- At 360px and 390px, in Night, Day and Red: every target is at least 48px, and the page has no sideways scroll.

## Settled

1. **`trip_stale_hours`:** 4 hours. The owner set this on 10 Dec 2026. It's a constant in `src/lib/log-screens.ts`.
2. **Rod order:** riggers first (section 3a). The owner set this on 10 Dec 2026.
