# Lake Michigan cameras

For Claude Code. Written 2026-12-05. Covers the ten Lake Michigan ports only. It replaces `PORT-WEBCAMS-SPEC.md` for these ports; that file still describes the other lakes.

## Goal

An angler can look at the lake at their port from inside the app: waves, fog, the pier heads and the ramp, before driving to the launch.

## Where it goes

**The port page is the home for cameras.** Add a "Look at the lake" card directly under the current conditions on the port's Today view, above the stations list.

**Home gets a shortcut, not the cameras.** In the "On the water now" card, add one row: a camera icon, "Look at the lake" and the newest still's age when the port has a NOAA camera ("3 min ago"). Tapping it opens the port page scrolled to the card. Home stays about the answer; no video loads there.

Ports with no camera show neither the card nor the row.

## Cameras

Seed: `_from-chat/seed-catalog/port_webcams.csv`, rows where `lake` is `michigan`.

| Port | Camera | Operator | Expected type |
|---|---|---|---|
| St. Joseph | Silver Beach and lighthouse | EarthCam | Link until permission |
| South Haven | Beach cams | City of South Haven | Check: a YouTube stream was reported |
| South Haven | 360 lighthouse cam | Historical Association of South Haven | Check |
| South Haven | Harbor light | NOAA GLERL | Still image |
| Holland | MiHollandCAM, Holland State Park | City of Holland with NOAA, Michigan DNR, Park Township | Check |
| Grand Haven | Pier and lighthouse | EarthCam with Surf Grand Haven | Link until permission |
| Grand Haven | Steelheaders cam, WGHN pier cam | Grand Haven Steelheaders; WGHN | Check |
| Muskegon | Channel, pier light, beaches | NOAA GLERL | Still image |
| Muskegon | Channel from USS Silversides | City of Muskegon / museum | Check |
| Frankfort | Frankfort live camera; Garden Theatre cam | Tourism gallery; theatre | Check |
| Leland | The Cove, Fishtown | The Cove restaurant | YouTube stream |
| Pentwater, Ludington, Manistee | None found yet | | |

"Check" means: open the camera's own page and record how it is delivered before loading the row.

## Three ways a camera shows

Each row gets `embed_kind`:

1. **`youtube`**: the camera is a YouTube live stream with embedding allowed. Show it in YouTube's standard embedded player, unmodified, with the channel name beside it. If the player reports that embedding is disabled, change the row to `link`.
2. **`noaa_still`**: a NOAA camera. Show the latest still image with "NOAA GLERL" and the image time. Load it from NOAA when the card is opened and refresh every 5 minutes while it is on screen. Never store it. If the newest image is older than 2 hours, say "Camera offline since [time]" and hide the image.
3. **`link`**: everything else. Show the camera's name, what it shows, the operator, and an "Open camera" button that opens the operator's page in a new tab.

Never take a stream address out of someone else's page and play it in the app's own player. A camera moves from `link` to an embedded form only when the operator gives written permission, recorded in `DECISIONS.md`.

## The card

- Title: "Look at the lake". One entry per camera, in `sort` order, at most three per port. NOAA stills first, then embedded streams, then links.
- Each entry: camera name, a line saying what it shows ("Channel and both piers"), the operator, and the image, player or button.
- **Nothing loads until asked.** The card opens with stills only. A YouTube entry shows a poster with a play button and the line "Live video uses data". The stream starts on tap and stops when the angler leaves the page or the tab is hidden.
- Tapping a still opens it full screen with pinch to zoom, using the existing lure zoom pattern.
- Follow the motion spec: the card is a disclosure, the full-screen image uses the dialog pattern, and Reduce motion applies.
- Offline: the card shows "Cameras need a connection" and no broken images.

## Data

`port_webcams`: `port_id`, `name`, `operator`, `operator_type` (federal, local, commercial), `view`, `url` (operator page), `embed_kind` (youtube, noaa_still, link), `embed_ref` (YouTube video or channel id, or the NOAA station and camera number), `permission_note`, `checked_at`, `active`, `sort`.

Public read, owner write. Admin can add, edit, reorder and retire cameras per port.

## Keeping it working

- A weekly job checks each `url`, each NOAA image's age, and that each YouTube stream is still live and embeddable. Two failed checks in a row set `active` to false, which hides the entry and lists it in admin.
- YouTube live streams change their video id when a stream restarts. Store the channel where possible so the embed follows the channel's current live stream, and have the weekly job refresh the id otherwise.
- Camera views count toward the performance budget only when opened; the port page's load time must not change.

## Tests

- A port with a NOAA camera shows the still and its time; a 3-hour-old image shows the offline line.
- A YouTube entry loads no player code until its play button is tapped, and stops when the page is hidden.
- A `link` entry never renders an image or player.
- A port with no cameras shows no card and no Home row.
- The Home row opens the port page at the card.
- Two failed checks hide an entry; one success restores it.
- With Reduce motion on, the card opens without movement.

## Build order

1. Table, seed load for rows already confirmed as `operator page` or NOAA, and the admin editor.
2. The card with NOAA stills and link entries. This is shippable.
3. YouTube embedding for cameras confirmed as embeddable streams.
4. The Home row and the weekly check.

## Permission email (for `link` cameras)

Subject: Showing your [camera name] camera in a local fishing app

Hello,

I'm Evan Prout, a Lake Michigan angler in Grand Rapids. I built a free app for trollers that shows lake conditions by port. Anglers have asked to see the pier heads before they drive to the launch, and your camera at [location] is the best view of [port].

Would you allow the app to show your camera on its [port] page, with your name on it and a link back to your site? If you'd prefer that it only links to your page, I'll keep it that way.

Thank you,
Evan Prout
[app address]

## Open items for Evan

1. Cameras for Pentwater, Ludington and Manistee, if you know local ones.

## How it was built (steps 1 and 2)

Where this differs from the spec above, the spec loses and DECISIONS.md (Dec 2026, Lake Michigan cameras) says why.

- **Table:** `supabase/migrations/20261230000000_port_webcams.sql`. The spec's columns plus `failed_checks` for the weekly check. Read by anyone for active rows; written only by the server for the owner.
- **Seed:** `seed/webcams.ts`, the seven rows of `port_webcams.csv` already confirmed as an operator page or NOAA. Rows marked "check" are not loaded until someone opens the camera's page and records how it is delivered.
- **`embed_ref` for a NOAA still is the full address of NOAA's latest image**, pasted from NOAA's page, not a station and camera number. The app never builds a NOAA address from a pattern. Until those addresses are pasted, the two NOAA rows are links to NOAA's station list, so step 2 ships with links only.
- **Card:** `src/components/port/look-at-lake.tsx`, under the water card on Today; fetches `/api/webcams?port=` after the page draws, so the port page is no slower, and shows nothing for a port with no camera. `cardEntries` in `src/lib/webcams.ts` orders and caps the list; `checkWebcam` holds the rules the admin form enforces, including that an embedded camera needs a permission note.
- **Admin:** the Cameras tab (`src/components/admin/cameras-tab.tsx`, `/api/admin/webcams`): add, edit, move up or down, retire and bring back.
- **Not built yet:** NOAA stills with image time and the offline line (needs the image addresses), YouTube, the Home row, the weekly check.
