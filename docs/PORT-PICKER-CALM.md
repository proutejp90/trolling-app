# Port and day, calmer on phones

Owner, 12 Dec 2026. Mock: option A on the PortPickerLight board.

## What changed in Home's Port and day sheet

- **Done sits at the top**, beside the title. It's the first thing the sheet focuses, so the search box no longer opens the keyboard on a phone.
- **The day comes first**, then the port.
- **Lakes are segments** across the top of the list. A lake you're not on shows the port you used there last ("last: Tawas").
- **One plain list** of the lake's ports in a single card. The current port is shaded with a check. With location allowed, the list is sorted nearest first and shows the distance; otherwise it's north to south with basin headings.
- **No home buttons on the rows.** A small house marks the home port. When the port you're on isn't your home port, one line under the list offers "Make Grand Haven my home port".
- **No Near me section.** Sorting nearest first replaces it, so ports aren't listed twice.
- **The species line shows only where a lake's ports differ.** On Lake Michigan every port says "Salmon and trout", so it goes.
- Search still covers every lake and names each result's lake.

## Unchanged

- The picker on Weather and in setup (tabs, Near me, home buttons).
- The plain port menu anglers see while only one lake is on.

## Checks

e2e `port-picker` (lakes project): Done focused and not the search, the day before the port, the segments and their last port, the current port checked, Make home, search, and all three themes.
