# Waypoint: mobile polish (≤ 640px)

The owner's request, Dec 3 2026, as given. Keep the existing tokens, components and Garmin-style look; no new dependencies.

1. Freshness copy: use one rule everywhere. The app check time and the data age are different things. Replace "Data updated 8:01 AM" / "UPDATED 8:01 AM" with "Checked 8:01 AM", and show reading age separately ("Readings from 1:00 AM"). The header "Stale" dot stays.
2. Remove duplicates: drop the "TARGETS · Brown trout" line under the Fishing for buttons (the selected button already says it). Show "Brown trout rules" once, not on both the Run this today card and above You said.
3. Speed by lure type (inside Lure details): when every lure type has the same range, replace the chart with one line: "Whole spread 1.0–1.5 mph". Only draw the chart when the ranges differ, and fit the axis to the data so labels stay inside the card.
4. Minimum text size 12px. Bump the 10–11px uppercase labels and chips (4 LINES, 61 FT OF WATER, FROM THE READINGS, READINGS 7 H OLD, LOW CONFIDENCE, LINES under counts). Keep uppercase only for section labels.
5. Ask Waypoint pill: hide it while scrolling down and show it on scroll up or at rest, so it stops covering links like "See the readings" and "Full conditions". Keep enough bottom padding that the last card clears it.
6. "Low confidence" badge: use the amber/warning token, not the same red as the Small Craft Advisory.
7. Boat card: collapse to one row ("Default · 4 lines" + "Set up my rods"); drop the empty space and the extra "My boat" line, since My boat is also in the settings menu.
8. "Show as a table" buttons: style them as text links like "Full conditions".
9. Close the settings menu on scroll and on outside tap.
10. Spelling: "Colours" → "Colors" in Lure details.

Then check at 375px and 430px wide, Night/Day/Red light, the largest text size, and keyboard only.
