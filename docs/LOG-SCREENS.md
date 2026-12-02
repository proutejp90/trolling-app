# Your log screens: the trip, Your log, Stats, My data and Notes

The owner picked these on the design canvas (Conditions Recommender: Data Viz Designs) on 1 and 2 December 2026:

| Screen | Pick | Board |
|---|---|---|
| On the water (active trip) | Concept 2, layout C: info bar A with one boat speed, balanced rod cards with no side bar, lume-edge Fish on pads, Talk T2 pinned to the bottom | Your log · On the water · one boat speed, up top |
| Your log (main page) | L2 with the H2 last-trip card and E1 earlier trips, without the mini water columns | Your log · main page · the picks |
| Stats | S2b: season on top, depth × speed boxes on a blue-to-green gradient | Your log · Stats · S2b on a gradient |
| My data | D1 with D3's progress rings, plus the Passes list it opens | Your log · My data · Final, tight grid |
| Notes | N1 · Pinned, then recent, with ember at strength O2 | Your log · Notes · N1 with ember |
| New note | T2 · Sheet over the trip | Your log · Notes · Four ways to take a note |

The mockups are drawn with a fabricated log: a 2026 season of 9 trips out of Ludington, Pentwater and Manistee. Every number in them is made up.

Each screen keeps its current behaviour, data and words unless this spec says otherwise. Where a mockup shows something the app does not have yet, sections 8 and 10 say how it is settled.

## 1. Rules that hold for all of them

- **Grid.** The page is 6 columns with 12px margins and 12px gutters. Every card has its own 6-column grid, 12px in from its edge, with 12px gutters. Every label, value, icon, chip, switch and button starts on a column edge (see the grid overlay on the My data board).
- **Rhythm.** 12px between blocks. List rows are 56px tall at least. Section labels are 13px caps in ink-3, with a count on the right where there is one.
- **Corners.** Phone sheets 24px at the top, cards 16px, tiles and inner cards 12px, controls and chips 8px, bars 2px. Dots and rings are round.
- **Colour only where it means something.**
  - Lume is the screen's one primary action (Start a trip, Fish on, Add a note, Save note) and what worked (the best box on Stats, a port whose own results count).
  - Sonar is the probe and the water: the Probe icon, the break, "under the break".
  - viz-1 to viz-5 are magnitude in charts. The Stats boxes use the gradient in section 4.
  - Ember means yours, and only as small marks: the pin, the Pinned tag, the ring on a pinned note's icon, the typing cursor, the Pin switch when on. Never a fill bigger than a switch.
  - Species colours (chinook, coho, steelhead) mark species only, always next to the species name or a count.
  - Warn and alert keep their status meanings. The Delete card is the only alert edge.
  - Text uses the text tokens, never a data colour.
- **Counts.** Every rate shows its counts ("4 of 9", "9 of 17"). Every chart has a table view with the same numbers (`ChartFrame`).
- **Touch.** Every control is at least 48px. Fish on pads are 96px.
- **Words.** All sentences that exist today keep their words. The new ones are listed in section 7; the owner has approved them.
- **Themes.** Build and check in Night, Day and Red light, at 390 and 360px. Red light has no blue: the Stats gradient and the sonar marks fall back to that theme's tokens.

## 2. On the water (the active trip)

![The active trip](log-screens/trip-390-night.png)

This is `ActiveTrip` and `LineCard` in `src/components/log/trip-screens.tsx`. From top to bottom:

1. **Head.** Port name (title-2), then one line: time out, clarity and the sync word ("1:12 out · Clear water · Synced"). On the right, a 48px "More" button that opens a menu with Edit trip (today's This trip panel: clarity and where speed comes from) and End trip (today's confirm, unchanged). The This trip panel and the End trip button leave the page.
2. **Info bar.** One glass bar, three cells of two columns each:
   - **Speed.** Label "Speed · GPS" (or "· Probe" when speed comes from the probe), the boat's speed in mph, and a small track: today's range as a lume band and a tick for where the boat is now. Under the bar, one line says it in words: "Today's range 1.8–2.2 mph. You're a little fast." (or "on pace" / "a little slow"). With no range for today, the line reads "Speed from the phone's GPS."
   - **Rods down.** "2/4", and one segment per rod: lume when down, grey when up.
   - **Break.** The break depth in sonar with a mini column marking it. Before a probe reading, it shows "No probe yet" in ink-3.
3. **Probe and Note.** Two equal 48px buttons, three columns each. Probe has the sonar thermometer. Note opens the note sheet (section 6.2).
4. **In the water.** Section label and "2 of 4 rods". One card per rod that is down:
   - The lure picture (44px, column 1), then the rod name (16px, 600) with the lure and colour under it. The colour name takes the finish's own colour where it has one.
   - Two tiles, three columns each. **Depth:** the depth in feet, and in sonar how far it sits from the break ("5 ft under the break"), with a mini column showing the lure against the break. **Down:** minutes down and a ring filling toward the swap time, with "Swap at 45 min" under it (settled, section 10).
   - Change and Pull, no hit, three columns each.
   - The per-rod Speed field is gone from the card. Speed lives once, in the info bar: the boat runs one speed for every line, and the trip copies that boat speed onto each line it logs (settled, section 10).
   - Fish on opens `HitPrompt` inside the card, as today.
5. **Rods up.** One dashed card for all rods that are up: "2 rods up", their names, and Set a rod (full width), which opens today's set-line form for the first rod up. A rod with a last setup still offers Reset inside that form.
6. **Pinned to the bottom.**
   - **Fish on pads.** One per rod down, side by side, three columns each (a single rod down spans six). Lume edge and lume text on a dark fill, "FISH ON" with the rod name under it. More than two rods down: two per row.
   - **Talk.** The T2 raised mic: a round button sitting half above the bottom bar, "Hold to talk" under it. To its left, "Hey Tern: Off/On"; to its right, the sync word. It is `VoicePanel` restyled; what it hears and does does not change.
   - The pinned area scrolls nothing under it: the page gets bottom padding equal to its height.

The probe panel ("Your probe") folds into the Break cell; its sentence moves under the info bar when a reading is new and fades after 10 seconds.

## 3. Your log (the main page)

![Your log](log-screens/your-log-390-night.png)

This is `Log` and `Trips` in `src/components/log/log-home.tsx`. From top to bottom:

1. **Head.** "2026 season" (the current year) and "9 trips · Synced". On the right, a More button with Signed in as … and Sign out (the line at the bottom of today's page moves here).
2. **Start a trip.** Full width, 56px, lume. The only lume button on the page.
3. **Note, Stats, My data.** Three buttons, two columns each, each with its icon (note, bar chart, database). Note opens the note sheet; Stats and My data open their screens as today.
4. **Last trip.** One card for the most recent ended trip:
   - Label "Last trip", then "Ludington, Oct 14" and "6:10 to 11:40 · Clear water".
   - Passes, Hits, Landed in three cells of two columns.
   - **Where they were.** A water column from the surface down: depth ticks on the left, warmer to colder, the break as a dashed sonar line with its depth, and each fish at the depth it hit as a dot in its species colour with "Chinook · 55". A lost fish is a short tick with "Lost · 58". The label on the right sums it up in sonar ("All just under the break") when every hit sits within 10 ft below it; otherwise there is no summary. Use `hitPlot` and the trip's probe.
   - **What caught fish.** One row per landed fish: lure picture, species square and name, time, lure and colour, and the depth on the right.
   - Open this trip (full width) opens `TripView`.
   - With no trips yet, the card is replaced by today's empty line.
5. **Season.** The same three-cell bar as the trip screen: **Hits** with one small bar per trip (lume, height by hits), **Landed** with one bar split by species colour, and **Hit rate** as a percentage with its bar. Under it, one sentence: "23 hits from 105 passes over 9 trips. Most landed: chinook."
6. **Earlier trips.** Label and count, then one card per trip after the last one: port, "date · N passes", a square per landed fish in its species colour with "N landed" (or "No fish"), and the hit count on the right with "hits" under it. Zero hits shows in ink-3. Tapping a card opens the trip. After five, "All 9 trips" opens the full list.

The "Season at a glance" chart leaves this page.

## 4. Stats

![Stats](log-screens/stats-390-night.png)

This is `StatsView` in `src/components/log/history.tsx`. From top to bottom:

1. **Head.** "Stats", "Your own log · 2026 season", and Back.
2. **Season bar.** Passes, Hours, Hits per hour. Under it: "23 hits on 9 trips. A hit is a fish on, landed or not." (today's definition, kept).
3. **Port.** A segmented control with one segment per port in the log, most passes first. Everything below is for that port.
4. **What has worked at Ludington.** The card's lead is "68 passes · 17 hits · 6 trips". Inside, the **Depth by speed** grid:
   - Rows are depth bands of 10 ft, columns speed bands of 0.2 mph (`DEPTH_BAND_FT`, `SPEED_BAND_MPH`), from the port's passes. Use `depthSpeedGrid` or extend it to one port.
   - Each box shows hits large and "of N" passes small, centred.
   - **Colour.** A box with no hits is the dark surface with ink-3 text. A box with hits takes its colour straight from its hit rate along one smooth gradient: deep blue at 0%, through blue at 20%, green at 33%, to full green at 50% and above. No steps. Text on a coloured box is white with a soft shadow, never black.
   - The box with the most hits (ties go to fewer passes, then shallower) gets a 2px lume ring.
   - Under the grid: the legend (a "No hits" swatch and the gradient bar marked 0%, 25%, 50%+), then "Best: 50–60 ft at 2.2–2.4 mph · 4 hits in 9 passes".
   - The table view lists every box with depth, speed, hits and passes.
   - Under the floor (`portView` says `needed`), the card shows today's waiting sentence in place of the grid.
5. **Top lures here.** A podium of the three lures with the most hits at this port: lure picture and name over a step, the step showing hits and "N passes". The winner stands in the middle, raised, its picture with a soft lume glow. Fewer than three lures with hits: show only those.
6. **Hits by lure type.** Label and "17 hits here". One stacked bar in viz blues, darkest for the most hits, 2px gaps. Then one row per type, full width: square, name, and "9 of 17" on the right. Its own sub-grid: name spans four columns, count two.

The By lure type and By lure lists and the per-port Best fields leave this screen; the grid, podium and type bar replace them.

## 5. My data

![My data](log-screens/my-data-390-night.png)

This is `DataView` in `src/components/log/history.tsx`. Now that the charts live on Stats, My data is your records and your settings. From top to bottom:

1. **Head.** "My data", "Yours alone. No other angler sees it.", and Back.
2. **Three tiles.** Trips, Passes, Probes, two columns each.
3. **Your own results.** "After 20 passes at a port, your setups learn from your own log." (20 is `min_personal_passes`). One ring per port, two columns each, filling toward the floor, the count in the middle with "of 20". A port at the floor has a lume ring and "Counts now" in lume; the others a grey ring and "8 to go". More than three ports: a second row.
4. **Records.** One card, one row each: Trips, Passes, Probe readings, Notes. The icon in column 1, the name and a short line in columns 2 to 5, the count and a chevron in column 6. Each opens its own list:
   - **Trips:** the full trip list (as "All N trips").
   - **Passes:** section 5.1.
   - **Probe readings:** today's probe list and `ProbeEditor`, on its own page.
   - **Notes:** the Notes page (section 6.1).
5. **Export.** One card: "Every trip, pass, probe reading and note in one CSV." and Download CSV (full width), with today's busy and failed states.
6. **Privacy and sharing.** One card of switches, each in column 6 with its words in columns 1 to 5:
   - Improve the app for everyone (`ChoicesPanel`, with `IMPROVE_QUESTION` as its line).
   - Sharing (`SharingCard`, its own words).
   - Trip recap (`RecapSetting`, its own words).
   - A Privacy page row with the lock icon and a chevron, showing "you saw version N" when it applies.
   Each switch saves as today and shows Saved or the failed line under its row.
7. **Delete.** A card with an alert edge: "Export first if you want a copy. Neither can be undone." and Delete my log and Delete account, three columns each. Both open today's `DeletePanel` confirm steps.

The "What produced hits" charts and "What your log shows" leave this page; Stats has them.

### 5.1 Passes

![Passes](log-screens/passes-390-night.png)

Passes grouped by trip, newest first. Each trip is a card headed "Ludington · Oct 14" with "3 passes" on the right. Each pass row: lure picture in column 1; rod name, then "lure · depth ft · time" in columns 2 to 4; the outcome chip starting on column 5 (species square and name for a landed fish, or Lost, Hit, No hit) and a chevron on the right edge. The outcome chips line up down the list. Tapping a row opens `PassEditor` in place, as today. After five trips, "Earlier trips" loads more.

## 6. Notes

### 6.1 The Notes page

![Notes](log-screens/notes-390-night.png)

A new page, opened from Records → Notes. From top to bottom:

1. **Head.** "Notes", "12 notes. Pinned ones show with your setups.", and Back.
2. **Add a note.** Full width, 56px, lume. Opens the note sheet.
3. **Pinned.** Label and count, then one card of the pinned notes, newest first.
4. **Recent.** Label and count, then one card of every other note, newest first.

Each note row:
- Column 1: what it is about. A port shows an anchor, a pattern waves, a trip the trip mark, each in a 36px tile. A lure shows its picture.
- Columns 2 to 4: the subject (16px, 600) and "Port · Oct 14" in ink-3.
- Columns 5 and 6: the Pinned tag in ember with the pin icon, then a chevron.
- Columns 2 to 6, under it: the note itself at 15/22 in ink.
- A pinned note's icon tile gets a 1px ember ring (a lure picture gets the ring around it). That is the O2 strength.
- Tapping a row opens `NoteEditor` in place (edit, pin, delete with undo), as today.

With no notes: "No notes yet." under Add a note.

### 6.2 The note sheet (T2)

![The note sheet over the trip](log-screens/note-sheet-390-night.png)

`NoteForm` becomes a bottom sheet. It opens from the Note button on the trip and on Your log, and from Add a note. On the trip, it slides up over the rods; the page behind it dims and stays put, Fish on included under the dim.

- A grab handle, then "Note" on the left and, on the right, "Pin" with the pin icon and its switch (ember when on). The Pin switch shows only when the chosen subject can be pinned.
- The text box, 17/24, at least three lines, with the ember cursor. It takes the keyboard's own dictation as today.
- **About.** The `NoteAbout` options as chips in one row that scrolls sideways: This trip, the port, each lure in the water, A pattern on its own. The chosen one is filled. The first option is chosen when the sheet opens, as today.
- A mic button (two columns) and Save note (four columns, lume, 56px). Save is disabled until there is text.
- **Voice notes.** Hold the mic and talk; let go to stop. The words land in the text box as you speak, using the same speech recognition as Talk (`recognizer` in `src/lib/voice/speech.ts`, on-device where the phone has it). The angler can fix the words before saving. While it listens, the mic button shows "Listening" with a small ember dot. The note is saved as text only: no audio is recorded or stored (`docs/VOICE-AND-RECAP.md`). Spoken words go straight into the note and never through the voice parser, so a note that says "fish on" logs nothing. Where the phone has no speech recognition, the mic button is hidden and the keyboard's own dictation still works.
- Dragging the sheet down, tapping the dim, or Back closes it without saving. "Note saved." shows as today after a save.
- With reduced motion, the sheet appears without sliding.

## 7. New words (approved by the owner, 2 December 2026)

- On the water: "Today's range A–B mph. You're a little fast." / "on pace" / "a little slow"; "Speed from the phone's GPS."; "Swap at N min"; "N ft under the break" / "over the break"; "N rods up"; "Set a rod"; "Hold to talk"; "No probe yet".
- Your log: "N season"; "Last trip"; "Where they were"; "All just under the break"; "What caught fish"; "Open this trip"; "N hits from N passes over N trips. Most landed: species."; "Earlier trips"; "N landed"; "No fish"; "All N trips".
- Stats: "Your own log · N season"; "What has worked at Port"; "Depth by speed"; "Hit rate"; "No hits"; "Best: A–B ft at C–D mph · N hits in N passes"; "Top lures here"; "Hits by lure type"; "N hits here".
- My data: "Yours alone. No other angler sees it."; "After N passes at a port, your setups learn from your own log."; "Counts now"; "N to go"; "Records"; "Privacy and sharing"; "Export first if you want a copy. Neither can be undone."; "Tap a pass to edit it."
- Notes: "N notes. Pinned ones show with your setups."; "Pinned"; "Recent"; "Show it with my setups at Port."; "Listening"

## 8. Open questions

None. Everything the mockups left open is settled in section 10.

## 9. Acceptance

- [ ] On the water:
  - [ ] Speed shows once, in the info bar; no rod card has a Speed field.
  - [ ] Rods down segments and "N of M rods" match the lines.
  - [ ] "N ft under the break" uses the trip's latest probe; with none, the Break cell says "No probe yet" and the tiles drop the line.
  - [ ] One Fish on pad per rod down; tapping one opens that rod's `HitPrompt`.
  - [ ] Talk and the pads stay pinned while the page scrolls, and nothing hides under them.
  - [ ] Edit trip and End trip work from the More menu.
- [ ] Your log:
  - [ ] Last trip's numbers match `TripView` for that trip.
  - [ ] Each earlier trip's squares match its landed fish by species.
  - [ ] Season numbers match Stats.
- [ ] Stats:
  - [ ] Every box shows hits and passes; colours come from hit rate alone, so equal rates are equal colours.
  - [ ] The best box is the only lume ring.
  - [ ] Under the floor, the waiting sentence shows instead of the grid.
  - [ ] Every chart has its table view.
- [ ] My data:
  - [ ] Rings match `progress` and `min_personal_passes`.
  - [ ] Each Records row opens its list, and edits and undo work there as today.
  - [ ] Each switch saves, and shows Saved or the failed line.
- [ ] Notes:
  - [ ] Pinned notes list first, then the rest, newest first.
  - [ ] Ember appears only on pin marks, the cursor and the Pin switch.
  - [ ] The sheet opens from all three places, and Save is disabled with no text.
  - [ ] Pin shows only for subjects that can be pinned.
  - [ ] Holding the mic fills the text box with what was said; nothing is logged from it, and the no-audio e2e checks still pass.
- [ ] e2e in `e2e/log.spec.ts`:
  - [ ] every cell on these screens starts on a column edge;
  - [ ] corners are only 24, 16, 12, 8 and 2 (and round);
  - [ ] every control is at least 48px;
  - [ ] checked at 390 and 360px.
- [ ] The tests that read these screens are updated, not removed.
- [ ] Night, Day and Red light all pass AA. Red light has no blue.

## 10. Settled with the owner (2 December 2026)

1. **One boat speed.** The trip keeps one boat speed, shown once in the info bar. Every line it logs takes that speed in `Setup.speed_mph`, which stays in the data. No rod card shows a speed of its own, even when a probe reads a different speed at the ball. The set-line form no longer asks for a speed.
2. **Voice notes.** The mic on the note sheet takes voice notes: hold to talk, and the words become the note's text. No audio is kept.
3. **The swap time** is 45 minutes: the build spec's `changeup_minutes` threshold (Spread builder), added to the thresholds seed (it is not there yet) and read from there, not a new constant. The ring fills toward it; nothing alerts when it passes. The spread builder's change-up suggestion (a quiet rod while another has a hit) comes with Phase 3b.
4. **Today's speed range** comes from today's recommendation for this port, the same speed Home shows. With no recommendation for today, the band and the "fast/slow" words are hidden.
5. **Ember on Notes** is O2: the pin marks plus a 1px ring on each pinned note's icon.
6. **The new words** in section 7 are approved.
