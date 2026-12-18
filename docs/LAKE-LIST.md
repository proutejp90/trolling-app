# The lake map's List view (`/map?view=list`)

The owner's board "Lake map · List view, redesigned" (approved 18 Dec 2026), in the final Home's style. It answers "where on the lake is it best right now?", so the numbers line up and the list can be re-sorted. Everything comes from what `/api/lake` already returns; nothing new is fetched. Component: `src/components/lake/port-list.tsx`. Arithmetic: `src/lib/lake-list.ts` (tests in `tests/lake-list.test.ts`). Styles: `src/styles/lake.css`.

## 1. Lake now

A section labelled with the lake's name ("Lake Michigan now"), with its label outside the card:

- **One line**, built in code from the numbers: "Warmest water at St. Joseph, lightest wind at South Haven." (`glanceLine`). It is left out when there are not two readings to compare.
- **The strip**: one cell per port, north to south, in the lake map's temperature colours (`--temp-1` to `--temp-7`, on the map's own scale when the lake grid is in, otherwise a scale fitted to the ports' readings). A port with no reading is hatched. The home port gets a notch under its cell. The strip is decorative (`aria-hidden`): the rows below carry every number.
- The ends say North and South with the first and last port.
- **Three ranges** in sunken tiles: Surface (°F), Wind (mph) and Break (ft, or Mixed when no port has a break) (`lakeRanges`).

## 2. Your home port

When a home port is set, its row also sits on its own under "Your home port". It keeps its place and its star in the full list.

## 3. Sorting

Three chips, each 48px tall, in a group named "Sort the ports": **North to south** (the default), **Warmest**, **Calmest** (`sortPorts`). Ties keep the north-to-south order, and ports with no reading go last. The list's label follows the sort ("Ports, north to south", "Warmest water first", "Lightest wind first"). The sort is not kept between visits.

Near me was on the board and is left out: it needs the phone's location, which the list does not ask for.

## 4. Rows

Each row is 88px and opens the port page. It shows:

- **The surface temperature** in a sunken tile, with a short bar in the port's temperature colour under the number. The number is always there, so colour is never the only signal.
- **The name**, with a star for the home port.
- **The headline**.
- **Where the readings came from**, in words: "Water and wind measured", "Water modeled · wind forecast" (`sourceLine`).
- **The wind**: speed and an arrow pointing the way it blows (`compassDeg`), with "from SW" under it.

North to south, the tiles sit on a rail like the shore. Sorting drops the rail, since the order is no longer the shore's.

The foot says whether the headlines were written by AI or filled in from the readings, with the time.

## Screenshots

`docs/lake-list/`: 390px in Night, Day and Red light.
