# The lake drawer

> **Revised 10 December 2026.** On the live site the chip looked like a button stacked on the port's heading, so the owner chose a simpler design. It is "H1 + H2" on the Data Viz canvas, in the board "Lakes · less on Home: lakes move into Port and day". It replaces sections 1 to 3 below:
>
> - **Home has no lake button.** When more than one lake has a port, the lake is named as plain words at the start of the trip card's date line: "Lake Erie · Today, Wed Oct 14".
> - **Port and day holds the lakes.** The picker's lake tabs become rows at the top of the sheet, one per lake (`lakeRows` on `PortPicker`). Each row shows the lake's shape and name.
>   - Tapping a row's name swaps the list below ("Ports on Lake Erie"), as a tab did.
>   - On the right, the current lake shows a check and the current port.
>   - Another lake shows the port last used there as a button that goes straight to it. This button is "Go to Test Monroe, Lake Erie" to a screen reader.
>   - A lake with no remembered port says "Pick a port".
> - **What goes away:** the separate drawer and its chip. Weather keeps the tabs.
>
> Sections 4 to 6 still hold where they apply (words, grid, 48px targets, all three themes).

The owner picked D3 on 10 December 2026. The design is on the Data Viz canvas, in the boards "Lakes · switching lakes: five other ways" (D1) and "Lakes · the lake chip opens a drawer (D)" (D3 and D4). Copies are in `docs/lake-drawer/`.

This adds one way to switch lakes from Home. Everything else in section 2 of `docs/LAKES-WALLEYE-SPEC.md` stays as it is: the port picker with lake tabs (`src/components/ports/port-picker.tsx`), what a switch changes, what is remembered, and the lake map.

| D1 · the chip on Home | D3 · the drawer | D4 · a lake opened |
|---|---|---|
| ![D1](lake-drawer/d1-chip.png) | ![D3](lake-drawer/d3-drawer.png) | ![D4](lake-drawer/d4-lake-opened.png) |

## Why

Switching lakes today takes three steps: tap the port, tap a lake tab, find the port. Most anglers who fish two lakes go back to the same port on each. The drawer takes them there in two taps, and shows where each lake will take them before they tap.

## 1. The lake chip

- Home's trip card (`TripCard` in `src/components/quiz/quiz.tsx`) gets a chip on its own line above the port name: the lake's shape, then "Lake Michigan", then a down chevron. It is 48px tall to tap, and draws 32px. It takes columns 1 to 6, sized to its words.
- The chip replaces the "Lake Michigan" line under the port name. The date line stays.
- Tapping the port name still opens Port and day, as it does now.
- With only one lake active, the chip is hidden and the card is as it is today (the lake line too).

## 2. The drawer (D3)

A bottom sheet built from the motion blocks' `Sheet` (`src/components/ui/motion/`), like Port and day and Edit rods. It is titled "Lake" and sized to what it holds, about half the screen with four lakes.

- One 72px row for each active lake, in the order of the port picker's tabs (`lakeTabs`). A lake in testing is listed for admins only, labelled "Testing", as in the picker.
- Each row:
  - Column 1: the lake's shape, from the same shorelines as the map (`src/lib/lake-shores.ts`). The current lake's shape is in sonar, the others are in ink-3.
  - Columns 2 to 4: "Lake Huron", with its fish under it ("Salmon, trout and walleye"), the same words as the picker.
  - Columns 5 and 6: where the lake goes.
    - The current lake: a lime check and the current port. The check is the drawer's only lime.
    - Another lake with a port in `last_port_by_lake` (`readLastPorts`): a clock icon and that port ("Port Clinton").
    - A lake with none: "Pick a port".
- **Tapping the current lake** closes the drawer and changes nothing.
- **Tapping another lake** with a remembered port closes the drawer and switches to that port. It goes through the same path as picking it in Port and day: the lake, fish, rules and conditions follow, `recordLastPort` runs, and the first switch of the visit shows the toast. The day stays as it was.
- **Tapping a lake with no remembered port** opens Port and day on that lake's tab.
- A line under the rows: "A lake opens on the port you used there last. Tap the port to pick another."

## 3. A lake opened (D4)

- Tapping the port side of a row (columns 5 and 6, a 48px target of its own) opens that lake's ports under the row instead of switching. Only one lake is open at a time. It opens and closes with the motion blocks.
- It lists up to four ports: the remembered one first, marked with the clock, then the rest north to south, each with its basin in small text on the right. Each port row is 48px. Tapping a port switches to it, as above.
- When the lake has more than four ports, the last row is "All 8 Huron ports ›", which opens Port and day on that lake's tab.
- On the current lake, the ports listed are the other ports on that lake.

## 4. Words and access

- The chip is a button named "Lake Michigan. Change lake". The drawer is a dialog named "Lake". The lake rows are a radio group, with the current lake checked.
- The port side of a row is its own button, named "Huron ports".
- The check and the clock pair with words, so nothing depends on colour alone.

## 5. Grid

The 6-column grid with 12px margins and gutters, as on Home:

- The chip spans the columns its words need, starting at column 1.
- Lake rows: the shape in column 1, the lake and its fish in 2 to 4, where it goes in 5 and 6.
- Port rows in D4: columns 2 to 6, so they line up under the lake's name.

Test it at 360px and 390px, in Night, Day and Red.

## 6. Acceptance

- With two or more lakes active, Home shows the lake chip above the port. With one, it doesn't.
- The drawer lists each active lake with its fish and where it goes. The current lake has the check.
- Tapping a lake with a remembered port switches Home to that port in one tap. The toast shows on the first switch of the visit, and the port is recorded for its lake as any switch is.
- Tapping a lake with no remembered port opens Port and day on that lake's tab.
- Opening a lake lists its ports. Tapping one switches, and "All N ports" opens the picker on that lake.
- Every target is at least 48px, there's no sideways scroll at 360px, and the drawer reads in all three themes.

## Open (build with the placeholder)

1. **Who sees the chip.** Placeholder: everyone, whenever two or more lakes are active, even an angler who has only ever fished Lake Michigan.
2. **The drawer on Weather and the map.** Placeholder: Home only. Weather keeps its port picker, and the map keeps its own lake chip, which views a lake without switching.
