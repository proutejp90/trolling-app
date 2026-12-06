# Weather and radar

Three changes that ship together:

1. **Top bar.** The Lake list icon goes, and a **Weather** icon takes its place.
2. **Weather screen.** One weather screen for the port, with a **Radar | Forecast** switch.
3. **Radar card.** A closed card after the water card on Home and the port page. It answers one question: is rain or a storm coming to this port, and when.

Designs: the Data Viz canvas, boards "Navigation · Weather switches between Radar and Forecast (R3)", "Home · with the radar card, forecast as it works now (R2)" and "Weather · radar card". Copies are in `docs/weather-radar/`. All radar shapes and readings in them are made up.

The radar card doesn't change Home's answer or the recommendation. Wind and waves still decide "fishable".

![Home](weather-radar/home.png)

## 1. Top bar

![Top bar](weather-radar/top-bar.png)

- Lake map, **Weather**, Log, Theme. Weather sits where Lake list was, and nothing else moves.
- The icon is a cloud with a sun, with the label "Weather" for screen readers and the title.
- When Weather is open, its icon sits in the same soft ring the other top bar icons use to show where you are. No lime.
- The list isn't lost: the lake map keeps its Map and List tabs, so `/map?view=list` still works.

## 2. Weather screen

![Weather](weather-radar/weather.png)

Route: `/weather?port=<slug>`. It opens on the port you last looked at, and your home port the first time. The **Port** button changes it.

It needs no answers. Weather doesn't depend on clarity or lure depth, so the screen loads conditions for the port and day without asking the day's questions. Today, Full conditions only works after the questions are answered (`step === "conditions" && rec`). This screen replaces that dependency.

Top to bottom:

1. Title "Weather", with the port and time under it. The Port button is in columns 5 and 6.
2. Any active National Weather Service marine warning, using the warning style already in the weather section.
3. The water now: wind, waves and water tiles, with the buoy line under them. These are the same values and units as Home's water card, with wind in mph.
4. The **Radar | Forecast** switch.
   - Two parts, 48px tall, the picked side filled. No lime.
   - It's a tab list: "Weather view, Radar, tab 1 of 2, selected".
   - It opens on the side you used last, kept on the phone. The first time it opens on Radar.
5. The picked side:
   - **Radar** shows the full radar described in section 3, on the page rather than in a sheet.
   - **Forecast** shows the same `Forecast` component Home's water card opens, already open. Under it come the longer reads as rows that open in place: the nearshore marine forecast, wind over the last 48 hours, temperature at depth, water stations and wind stations. These are the sections of today's Conditions screen.

Ways in:

- **Top bar Weather:** opens on the side you used last.
- **Home or port page radar card:** opens on Radar, with the slider at Now.
- **Full conditions** (Home, the port page and Ask's "Conditions" link): opens on Forecast.

Back returns to where you came from.

## 3. Radar

### The closed card (Home and the port page)

![Card states](weather-radar/radar-card-states.png)

- Its own card titled "Radar", placed right after the water card in On the water now. It's built once as a shared component.
- Home's Forecast row keeps opening in place inside the water card and remembering whether you left it open. The radar card goes under the water card, not inside the Forecast row.
- What it shows:
  - The summary line, with an icon: a sun for dry, a rain cloud for rain, a storm cloud for storms, a snow cloud for snow.
  - The source under the line, in the secondary text style: "Model forecast, 10 AM run", or "Live radar, heavy returns 14 mi west" for "Storms near now".
  - A still map, 160px tall, centered on the port, showing the newest live radar frame with the port marked and the frame's time ("Radar 10:35 AM").
- Nothing animates. Tapping the card opens Weather on Radar.
- Storm lines are amber like the warning, and always contain the word "Storms" plus the storm icon. Status is never shown by colour alone.
- If a marine warning is active, it sits above the radar line inside the card, and the radar line stays under it.
- The port is an ink dot, not ember. Every port gets this card, so it isn't a "yours" mark.

### The radar side of Weather

- The summary line and its source.
- The map: 342px wide (the full card width on a 390px phone) and about 300px tall. It's framed to roughly 60 miles around the port, with pinch and pan inside the current lake's bounds. A dashed ring marks the 10 miles the summary line samples.
- The frame time under the map:
  - Observed frames: "Radar 10:35 AM · Observed".
  - Forecast frames: "Forecast for 2:00 PM · from the 10 AM model run", in sonar blue.
- The slider, with a 48px play button beside it:
  - Observed frames take the left 30% of the track: white and solid, labeled "Observed". The past hour is never drawn to scale against 18 hours, because it would be too thin to drag.
  - "Now" is a tick with a label.
  - Forecast frames take the rest: sonar blue and dashed, labeled "Model forecast".
  - Labels under the track: "−1 hr", "Now", "+6 h", "+18 h".
  - Play loops the frames. Dragging stops the loop. With Reduce motion on, play never starts by itself.
  - Screen readers hear each step as "2:00 PM, forecast, 10 AM model run" or "10:15 AM, observed".
- The legend: rain and snow strips with Light, Moderate and Heavy under them. Below that: "Radar: NOAA, via Iowa Environmental Mesonet. Radar coverage is weaker far from shore."
- Frames cross-fade at `--motion-fast`. No new motion patterns.

### Colour

The radar uses a ramp from Waterline's tokens (see Drawing the radar, 6), as data colours inside the map only. (This replaced the standard reflectivity ramps on 2026-12-06.) Everything around the map is ink on glass. There is no lime on any of these screens, except links that already use it.

### Drawing the radar

Added 2026-12-06 at the owner's request. Applies to the card's still and the Radar side's map.

1. **Smooth and slightly blurred.** The radar pictures are smoothed when scaled and blurred by about a third of a radar cell (`src/lib/radar-draw.ts`), so the data's squares don't show.
2. **70% opacity.** The radar layer sits at 70%, so the lake, the shore and the ring show through. One opacity on the whole layer, so frames cross-fading inside it don't dim where they overlap.
3. **A plain dark base.** Land, slightly lighter water, the shore and the port, with no roads or place names. Night's own colours in Night and Day (`--radar-map-*`); Red light keeps to its reds.
4. **Cross-fade.** Frames cross-fade over `--motion-fast`, linearly (`--ease-crossfade`), so halfway both frames are at half.
5. **Zoom stops at the data's detail.** NOAA's mosaic is a grid of 0.005° cells, about 1.8 by 2.5 tile pixels at zoom 9 over the lake; zoom 10 and 11 tiles only repeat each cell. The Radar side zooms in until one cell is 4 screen pixels tall (about 30 miles across at Muskegon).
6. **Recoloured on the phone.** The Mesonet's tiles send `Access-Control-Allow-Origin: *`, so the phone reads their pixels (`src/components/weather/use-radar-tiles.ts`, arithmetic in `src/lib/radar-recolor.ts`). Each pixel is read back to dBZ through the Mesonet's palette (`src/lib/radar-palette.ts`), returns below `radar_light_dbz` are dropped, and the rest take a seven-step ramp: `viz-1` to `viz-5` in equal steps from `radar_light_dbz` to `radar_heavy_dbz`, `warn` from `radar_heavy_dbz`, `alert` from 10 dBZ above it. Night's ramp in Night and Day (the map is dark in both), Red light's own in Red. The legend shows the same seven colours. A tile that can't be read leaves the map saying "Radar picture unavailable"; nothing is proxied.

### Times

AM and PM in capitals, like the rest of the app ("10:35 AM").

## 4. The summary line

Worked out on the server once per model run, per port, and stored.

- Sample the forecast frames at the port and within `radar_near_miles` of it.
- "Dry for the next N hours" when no frame in that span reaches light rain (`radar_light_dbz`).
- "Rain likely around [time]" for the first frame at or above light rain.
- "Storms possible around [time]" for the first frame at or above heavy (`radar_heavy_dbz`).
- "Snow likely around [time]" when that first frame is snow.
- "Storms near now" comes from live radar only, when heavy returns are within `radar_storm_miles`. Its source line says live radar and how far.
- Any time the line names says "likely" or "possible". Never a bare time.
- The source always follows, in the secondary text style.

Thresholds go in `seed/thresholds.ts`:

| Name | Value | Unit |
|---|---|---|
| `radar_near_miles` | 10 | mi |
| `radar_storm_miles` | 25 | mi |
| `radar_light_dbz` | 20 | dBZ |
| `radar_heavy_dbz` | 45 | dBZ |

## 5. Data

Both sources come from the Iowa Environmental Mesonet at Iowa State University, which republishes NOAA data as map tiles. Its HRRR page says commercial use is allowed.

**Live radar (past hour)**

- Tile base: `https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0`.
- Layers: `nexrad-n0q` (current), and `nexrad-n0q-m05m` through `nexrad-n0q-m55m` (5 to 55 minutes ago, in 5-minute steps).
- The loop uses every second frame: six past frames plus now.

**Forecast radar (next 18 hours)**

- NOAA's HRRR model, simulated reflectivity.
- Latest run: read `model_init_utc` from `https://mesonet.agron.iastate.edu/data/gis/images/4326/hrrr/refd_1080.json`.
- Tiles: `.../cache/tile.py/1.0.0/hrrr::REFP-F{minutes}-{YYYYMMDDHHMM}/{z}/{x}/{y}.png`.
  - `minutes` is four digits (`F0060`), and the stamp is the run time. Use the explicit run time, not `0`.
  - `REFP` is coloured by rain, snow and ice.
- Frames exist every 15 minutes out to 1080 minutes. The slider shows every 30 minutes for the first 6 hours and hourly after that: 12 + 12 = 24 forecast frames.
- A new run is ready about 50 minutes after each hour. The existing conditions job (`refresh-conditions`) checks for one every 30 minutes and works out each port's line.

**Rules for using the source**

- Tiles are requested from the angler's device directly, with normal caching. They are not proxied or re-hosted.
- Before building, confirm the exact tile path against the Mesonet's own example, since only the HRRR example shows the full `/{z}/{x}/{y}.png` form.
- If the Mesonet is unreachable, or the newest run is more than 3 hours old: hide the forecast half of the slider and say "Forecast radar unavailable". The past hour still plays.
- If live radar is more than 20 minutes old: replace the card's map with "Radar unavailable" and its age. The forecast line stays.
- If the source can't be reached at all: the card shows one line, "Radar unavailable", with when it was checked, and no map.
- The rest of the weather section is unaffected in every case.
- Fallback if the source ever stops being usable: build the same frames from NOAA's raw HRRR and MRMS files in the lake model job. Not built now.

## 6. Cost on the water

- The closed card loads one small still, cached for 5 minutes, and only once On the water now scrolls into view. Home's answer doesn't wait on it.
- On the Radar side, frames load only after it is shown, starting with the frames near the slider position.
- Leaving the Radar side, or the screen, stops loading frames.
- Nothing loads in the background.

## 7. Coverage

All four lakes are inside the US radar and HRRR area, so the card works for Huron, St. Clair and Erie ports with no extra source. Radar coverage thins over the open water of northern Lake Huron and the Canadian side of Erie, which the legend notes.

## 8. Acceptance checks

- The top bar shows Lake map, Weather, Log and Theme. `/map?view=list` still opens the list.
- Weather opens with no questions answered, on the last-used side, for the last-viewed port.
- A port with no rain in the next 18 hours shows "Dry for the next 18 hours" and a clear still.
- The slider shows real frames left of Now, and labeled model frames right of it, each with its time.
- Switching Radar, Forecast, Radar loads no frame more than once.
- With the source blocked, the card shows its unavailable line and the rest of the weather section is unaffected.
- The summary line never states a time without "likely" or "possible".
- Screen readers hear the summary line first. The switch is a tab list. Each slider step announces its time and whether it is observed or forecast.
- Night, Day and Red all pass the design lint. In Red, the map keeps its data colours inside the map only.

## 9. Build order

1. Top bar change and the Weather screen with the Forecast side: conditions without answers, plus the routing from Full conditions.
2. The closed radar card: summary line, still, source line, thresholds, and the conditions job step.
3. The Radar side with the live loop.
4. Forecast frames on the slider with the model label.
5. Unavailable states and the stale checks.

## Notes for the build

- **Colours.** The rain and snow ramps are data colours. They become tokens (`--radar-rain-1` to `--radar-rain-7`, `--radar-snow-1` to `--radar-snow-3`) in `src/styles/waterline-additions.css`, the only file allowed hex values. They are used only inside the radar map.
- **First remote tiles.** The lake map uses a local style with no tile server. Radar is the first layer drawn from remote tiles, loaded by the phone from the Mesonet as section 5 says. This gets a DECISIONS.md entry when it's built.
- **Request path.** The server never fetches radar while answering a request. The conditions job reads the Mesonet's run JSON and the frames it samples, and stores the line. The request reads it from Postgres, like every other source.
- **Fixtures.** Record the run JSON and a few tiles once and replay them in tests. Tests never call the Mesonet.
- **Units.** Wind stays in mph on every weather screen, as Home shows it.

## Open

- Whether the radar summary line should also appear in trip alerts ("Storms possible around 2 PM"). Recommended: yes, later, once the line has proved accurate.
- Red light: whether the radar's data colours are acceptable at night, or the map should switch to a single-hue ramp in Red. Placeholder: keep the data colours.

## Changes from the first draft

The first draft came from the owner's notes. These are the changes from it:

- The open view is the Radar side of the new Weather screen, not a sheet over Home.
- The radar card sits right after the water card, not inside it. Home's Forecast row stays as it is.
- Times use capital AM and PM.
- The past hour takes 30% of the slider, rather than being drawn to time scale.
- The Weather screen, the Radar | Forecast switch, and the top bar change are new.
