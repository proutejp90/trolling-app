# Decisions

Every choice the build spec left open, and why it was made. Newest phase last. Items marked **Owner to confirm** are proposals, not settled.

## Phase 0: foundation

### Repo and tooling

| Decision | Why |
|---|---|
| npm workspaces: the Next.js app at the root, the engine at `packages/engine` | The spec wants the engine in a standalone package with no framework imports. An ESLint rule blocks Next, React, Supabase and Anthropic imports there. |
| Next.js 16, React 19, Tailwind 3.4 | Tailwind 3 takes Meridian's `tailwind.config.js` mapping exactly as `implementation.md` section 2 gives it. |
| Fonts load from Google Fonts by CSS import, as `implementation.md` shows | Keeps the build free of network calls. Revisit self-hosting for offline use in Phase 5. |
| Migrations are plain SQL in `supabase/migrations`, applied by `scripts/db.mts` | The same files run on Supabase and on plain Postgres. Local and CI use plain Postgres plus `supabase/local-shim.sql`, which adds `auth.users`, `auth.uid()` and the `anon`, `authenticated` and `service_role` roles. The shim is skipped when an `auth` schema exists. |
| Re-seeding never overwrites existing rules or thresholds | The owner edits those in admin. A re-seed inserts only missing rows. |
| Supabase project `conditions-recommender` (ref `eyegnwclepsypoejhrmj`, us-east-2), created for this app | The account's other project was left untouched. The build environment cannot open a Postgres connection to Supabase, so the migrations were applied through Supabase's migration tool and the seed through `npm run db:seed:sql`, which prints the same rows as `db:seed` as one SQL script. A checksum over rules, thresholds, finishes and port links matches the local database. `db:migrate` recognises migrations Supabase already recorded. |
| `is_admin()` is not executable by signed-out callers | Supabase's security check flags security-definer functions open to `anon`. Its other two findings are by design: `app_admins` has no policies, and `public.personal_results` is a definer view filtered by `auth.uid()`. |

### Schema

| Decision | Why |
|---|---|
| `rules.tags` is a `text[]` of one or two tags, strongest first | R05 is Science + Lore and R12 is Science + Reports. A single tag column cannot hold them. |
| `rules.lakes` and `rules.species`; `ports.lake`; `stations.lake` | The spec asks to keep species and lake as fields. |
| P08 is seeded disabled | Its only evidence is a Lake Ontario poster, and the spec says to seed Lake Ontario-only evidence as disabled notes. |
| R08 and P09 are seeded enabled but cannot fire | They read `upwelling_shift_ft` and `warm_water_f`, which have no value. A rule that reads a null threshold is skipped. Golden scenario G8 needs `upwelling_shift_ft` before Phase 1 can pass. |
| Thresholds beyond the spec's table are rows too: per-type speed ranges, the presentation depth cutoffs (55, 80, 100 ft), leader lengths, default lines, probe trust limits, personal-results minimums, freshness limits | So the owner can tune them without editing rules. |
| `passes` rows are written when a pass ends; `outcome` and `ended_at` are `not null` | The spec requires an outcome on every pass. A line still down lives in the device queue until it closes. |
| `passes.line_name`, `passes.hit_at`, `passes.notes`; `trips.lines`, `trips.clarity`, `trips.speed_source` | The log flow names lines once per trip, stamps Fish on, records bait type as a note, and asks clarity and speed source once per trip. |
| `report_rows.source_paragraph` and `report_rows.passed_validation`; view `usable_report_rows` | The review queue shows the source paragraph. The view is the one place that applies "auto rows that pass validation, and approved rows". |
| `personal_results` is a materialized view in a `private` schema, read through `public.personal_results` filtered by `auth.uid()` | Row-level security does not apply to materialized views. |
| Depth bands are 10 ft and speed bands 0.2 mph, lower edge; month uses America/Detroit | The spec names the bands but not their width. **Owner to confirm.** |
| `app_admins` table and `is_admin()` gate owner writes | The spec says owner write but not how the owner is identified. |
| Anglers' trips, passes, readings and notes have no admin read policy | The spec says they are private to the angler. Log-versus-rule conflicts for the admin screen (G21) will be written as counts by the server, without exposing rows. |
| `recommendations` also stores `prompt_version`, `used_fallback`, `confidence`, `cache_key` | The spec asks to store the prompt version, and these make the 30 minute cache and the fallback rate measurable. |

### Rule conditions

Rules keep the spec's shape. A leaf compares a context field with a literal `value` or a named `threshold`, so rules like R10 read `red_max_ft` and `yellow_max_ft` and move when the owner tunes them. `{ "all": [] }` means always. The `recommend` payload is free-form JSON per stage in Phase 0; Phase 1 tightens it as the golden scenarios are written.

### Seed data, all placeholders

| Item | Status |
|---|---|
| Ports | Ten Michigan-side ports, St. Joseph to Leland. Coordinates are approximate, from memory. **Owner to supply the launch list.** |
| Stations | The six NDBC stations the spec names. Coordinates are approximate and **unverified**: NDBC, GLOS Seagull and NWS were not reachable when Phase 0 was built. They are allowed now, through the `conditions-recommender` cloud environment. With only these six, Pentwater, Ludington, Manistee, Frankfort and Leland have no buoy within 25 miles. Phase 2 rebuilds the table from the live station lists. |
| Lures | Generic archetypes: three spoons, two flashers, one fly, one meat rig, and two unnamed house-brand plugs with a placeholder speed range of 1.8 to 3.0 mph. Finishes cover every color rule's boundary case. |

### Design system

Meridian was copied from the owner's design system into `/design-system` (README, tokens.json, implementation.md, components). `src/styles/tokens.css` is generated from `tokens.json`; CI fails if it is stale.

On-water profile, angler screens only, as the spec lists:

| Meridian default | Angler screens | Status |
|---|---|---|
| 36px list rows | 44px rows (`h-touch`) | Meridian's own touch rule |
| 28px controls | 44px controls; Fish on and Probe 56px (`h-touch-lg`) | 56px is beyond Meridian. **Owner to confirm.** |
| 13px default text | 14px body as default (`.on-water`); key numbers at title-1 | Reading at arm's length |
| Dark theme first | Follows the phone on first load; one-tap switch in the top bar; choice saved on the device | Meridian's `implementation.md` also defaults to the OS preference |
| Sidebar | Overlay drawer under 768px | Meridian's own responsive rule |
| One accent-filled button per view | Every Fish on button on Active trip is accent-filled | Beyond Meridian. **Owner to confirm.** |
| Keyboard shortcut for every action | Shortcuts and command palette on desktop and admin only | Beyond Meridian. **Owner to confirm.** |

The design lint (`scripts/lint-design.mjs`) fails the build on any hex color or default Tailwind palette class under `src/`, and Tailwind's default palette is removed by the mapping.

## Phase 1: rules engine

### Changes to the seeded rules and thresholds

| Change | Why |
|---|---|
| `upwelling_shift_ft` is 15 ft | From six summers of Ludington buoy history (`docs/research/upwelling-shift.md`). The owner approved using it. It stays flagged as an estimate. |
| R05 fires whenever a profile or a break depth is known, not only at source level 1 | G17 needs it at level 0 (the angler's probe), and an angler who answers the break-depth question (level 4) would otherwise get no depth at all. |
| P03 ranks flasher and fly first | The spec says "flasher and fly and meat only". Without a ranking, meat alone would take every line over 100 ft. |

These went to existing databases as a guarded migration that changes a row only while it still holds its Phase 0 value.

### How the engine reads the spec

| Decision | Why |
|---|---|
| A rule whose condition reads a missing input is skipped with the reason recorded, not treated as false | The app has to say what it does not know. P06 without a time of day, or P05 without a water depth, shows up in the skipped list with the missing input named. |
| Unknown clarity is a value, not a gap | R13 allows UV only in clear water. With clarity unknown, UV stays out. A property test over random contexts caught this. |
| G1, G2, G3 and G7 to G10 run with only plugs available | They predate the Presentation stage. G1 expects 2.4 to 2.8 mph, which is the plug band; with every lure type available the same trip is G11. |
| R01 supplies the depth in April and May | G3 expects 0 to 30 ft in May, so the location rule's "top 30 ft" is the default. June, September and October still have none and ask the angler. |
| A lure depth the angler states replaces the Depth stage | G4 and G14. The depth rules are listed as skipped with that reason. |
| R08 shifts month and report defaults, not a measured profile | A live profile already shows the upwelling; shifting it again would double count. R08 still fires and says no shift was applied. |
| Wind "from the north or east" is 315° through 135° | The spec does not give the sectors. |
| `murky_factor` rescales the five color bands (red, orange, yellow, green, blue) in stained or murky water | The owner turned it on (2026-11-27) at the seeded 0.5. Golden scenario G4 changes with it: at 15 ft in murky water R10 now fires where the spec listed R09. `uv_max_ft` and `glow_lead_ft` are not scaled; the spec says "color band depths". |
| R11 also allows chartreuse and fluorescent finishes; new rule R20 allows only silver, chrome and glow past the blue limit | Both approved by the owner (2026-11-27). Without the first, the colors R14 ranks first in stained water were excluded between 22.5 and 55 ft. Without the second, no color rule applied below the blue limit, so plain red came back at 60 ft in murky water and below 110 ft in clear. R20 is tagged Science as an extension of R11; the spec had 19 R rules and now has 20. |
| Finish ranking: Science outweighs Reports outweighs Lore, then catalog order | "When Science and Lore rankings disagree, Science ranks first and the Lore pick ranks second." |
| Lines in a spread take the best finish of each ranking tier in turn | So a four-line spread shows glow and the chrome pick, not four glows. `finish_ranking` on the result holds the full order. |
| Every setup carries the full depth range; meat lines are flagged `deepest` | The spec gives one depth range. Splitting it into per-line depths would be the engine inventing numbers. |
| Speed overlap is checked in rank order against the running spread band | G11: spoons overlap flasher and fly alone, but not flasher and fly plus meat, and the scenario expects them dropped for speed. |
| "Keep one spoon line" (P02) and "add one glow plug" (P04) mean exactly that many lines, taken from the type with the most | Read literally. They do not count toward the two-type limit under six lines. |
| When no rule-ranked type can run, the engine falls back to spoon, plug, flasher and fly, meat, in that order | G16, and any angler who carries only some lure types. |
| Meat rigs get no leader length | The spec seeds leaders for flies only. |
| The quiz runs the engine in the browser on the bundled seed ruleset | "A manual quiz that needs no live data." Phase 2 moves rules, thresholds and catalog to the rows in Postgres. |
| The quiz always shows Low confidence | Every answer is month defaults or the angler's own. The spec's confidence levels arrive with live data. |
| Templated reasons state no numbers | Depths and speeds are read from the engine output, so an owner's edit to a rule can never leave a stale number in the text. |

## Phase 2: live conditions

### Where the sources differ from the spec

Found against the live APIs on 2026-11-27 and reported to the owner.

| Spec | What the source does | What the app does |
|---|---|---|
| Seagull `/api/v1/obs` returns history | It serves the last 30 days only. Older ranges answer `[]` with an `X-Note` header. | Reads the last three days each cycle. The upwelling research used the archive files instead. |
| Seagull `/api/v1/obs-latest` returns latest values | The endpoint does not exist. The API definition lists `/api/v2/obs-latest`. | Uses `/obs`, which covers it. One request fetches every dataset. |
| Seagull and NDBC give the same readings | For the same buoy Seagull lagged NDBC by nine days (Port Sheldon). Seagull reports kelvin and timestamps with no zone. | Each buoy is two station rows: NDBC for surface readings and wind, Seagull for temperature at depth. |
| A buoy is in the water or pulled | Muskegon's buoy lost its wind sensor on Oct 14 and still reports waves and water temperature in late November. | The newest row can be partial, so gaps are filled from the same station's earlier rows inside the age limit. |

### Open questions the spec asked to resolve

| Question | Answer |
|---|---|
| Which Seagull platforms near each port report temperature at depth? | Cook (dataset 33), South Haven (37), Port Sheldon (3), Grand Haven Spotter (671), Muskegon (49), Whitehall Spotter (672), Ludington (62), Sleeping Bear Dunes (58). Parameter ids are in `seed/stations.ts`, generated by `scripts/build-stations.mts`. In the 2026 season several of these reported only the surface. |
| How to source 48 hours of wind out of season? | The nearest NWS observation station to each port, usually the airport, found once through `/points` and stored as a station. In season the buoy is nearer and wins. |

### Choices

| Decision | Why |
|---|---|
| Server code talks to Postgres with `pg` and `DATABASE_URL` | One path for local, CI and production. Without `DATABASE_URL` the app still answers from the bundled rules and says live data is not connected. |
| The station list is generated: Michigan side only (east of 86.7° W), within 40 miles of a seeded port, open lake only | West-shore buoys see the opposite upwelling. Inland-lake and bay buoys (Muskegon Lake, Lake Macatawa, Grand Traverse Bay) say nothing about the open lake. |
| One row per station per clock hour in the cache; observations pruned after 7 days | Sources report every 10 minutes. The rules need hourly wind and the latest water reading. |
| Readings up to 24 hours old are used and flagged stale past 6 hours | The spec names the 6 hour state but not a cut-off. `obs_max_age_hours` is a threshold. |
| Buoy readings are used only for trips within 2 days of now | Today's water says little about a trip next week. Beyond that the result uses month defaults and says so. |
| Time on the water is asked as four choices and placed on the clock from sunrise and sunset | A date alone does not say when. The forecast is read at that hour. |
| Sky is overcast at 70% forecast cover or more, bright below; calm is 6 mph or less | The spec gives no numbers. Both are thresholds flagged as estimates. |
| Before sunrise and after sunset the sky is low light whatever the cloud | It is dark. |
| The angler's answer for sky or wind beats the forecast | They are looking at it. |
| A break depth the angler gives is used only when no buoy profile is | The ladder ranks a buoy profile (1) above the angler's answer (4). A lure depth they state outright always wins. |
| Confidence never reaches High yet | High needs an agreeing fishing report from the last 21 days. Reports arrive in Phase 4. |
| Hazards come from the forecast grid's own hazard series and are shown as codes | The app gives no safety guidance. |
| `FIXED_NOW` pins the clock only when `FIXTURES=replay:<set>` is also set | So a test clock can never leak into production. |
| The 30 minute recommendation cache is not built yet | It matters once the agent call exists (Phase 3). Engine-only requests take milliseconds. |

### Known limits

- NOS harbor stations (Holland, Ludington) report water temperature from inside the channel. When no buoy nearby reports, that reading can stand in as the surface temperature. It affects only what is shown and the confidence level, never the depth.
- The winter fixture set answers 404 for every NDBC station. In a real winter the shore towers keep reporting wind.
- The Netlify scheduled function is written but untested until the site is deployed.
- Fixtures were recorded in late November, when most buoys were pulled. The July profile fixture is assembled from real archive readings because the live API can no longer serve July.

## Phase 3: agent

### How "the engine decides and the LLM explains" is enforced

The spec has the agent return the whole recommendation as JSON and the server compare every lure, depth and speed with the engine's. This build goes one step further: **the agent never returns those fields at all.** It returns words only (a summary, reasons with rule codes, report notes, a confidence reason, caveats), and the server attaches the engine's lures, finishes, depths, speeds and evidence tags. A wrong number in a structured field is impossible, not just detected.

What can still go wrong is the prose, so the server checks it and rejects the whole answer on any failure:

| Check | Why |
|---|---|
| Every number in the text is one the engine or the cached conditions produced | "Never invents a depth or speed" |
| A lure type, color or finish word appears only where the engine put it, or in the text of a rule cited in that same reason | "Never invents a color or lure" |
| Every rule code fired and shaped that lure type; one reason never mixes rules with different evidence tags | Tags are attached by the server from the rules, so a reason must map to one tag |
| No promise of a catch; no safety, weather or navigation advice; no exclamation marks | Product principles |
| A report note cites only a report that was provided | Reports are untrusted data |

One retry tells the model what was rejected. After a second failure, a refusal, an error or 12 seconds, the templated explanation is shown and the angler sees no error.

### Choices

| Decision | Why |
|---|---|
| One structured-output call, no tools | The spec lists five tools "so the agent can re-run with an answer to its follow-up question". Here the route computes the unanswered questions in code and the screen re-posts with the answers, so the agent has nothing to fetch. One call also meets the cost target. Tools can be added when the predictive model arrives (Phase 7). |
| `needs_input` is decided in code, not by the agent | Whether clarity "changes the result" is testable: the engine is run once per clarity and the spreads compared. The agent is only called once every question is answered. The spec's second worked example (a `needs_input` case) is replaced by a no-live-data case with a conflicting, instruction-bearing report. |
| The engine result and templated reasons come back first; `POST /api/explain` swaps in the agent's words | "Show the engine result immediately." The explain route rebuilds the recommendation from the same inputs, so nothing the browser sends is trusted as engine output. |
| Explanations are cached 30 minutes by port, date, hour and answers, in the `recommendations` table | The spec's cost target. Serverless instances share no memory, so the cache is in Postgres. |
| Model `claude-opus-5-5` by default, from `ANTHROPIC_MODEL`; effort `low`; system prompt cached | The model name is an env var as the spec asks. Low effort suits a short, tightly specified writing task and the 6 second target. The owner can pick a cheaper model by setting the variable. |
| No server-side refusal fallback to another model | The templated explanation is the fallback for every failure, including a refusal. |
| The prompt version (`PROMPT_VERSION`) and model are stored with each recommendation | Spec. |
| Eval results are committed under `evals/results/<prompt version>.json` | "Store results with the prompt version." |

### Not yet verified

The eval suite (32 contexts) and the latency target need a real API key and have **not been run**. Everything else is covered by tests with a stubbed model. The CI eval job runs only when agent, rule or prompt files change and an `ANTHROPIC_API_KEY` repository secret exists; without the secret it warns and skips.

## UI review fixes, Part A

Source: `docs/UI-REVIEW-FIXES.md`.

- **"A forecast covers part of the date"** means a cached forecast hour sits within 90 minutes of any of the four times of day the angler can pick (the same window the trip-time lookup uses). It is `forecast_covers_date` on the conditions. With no database connected it is always false, so sky and wind are asked at once.
- **In the dark, a sky answer is not used.** Sky is now on screen before the time is chosen, so an angler can answer "Bright" and then pick "Before sunrise". Before sunrise and after sunset the light is low whatever was answered, and the result says the sky came from the time of day. The question stays on screen (a question once asked stays) with the hint "Not used in the dark: light is low." Before this change the answer won, which only happened if the angler changed the time after answering.
- **Focus on a new screen** goes to the element marked `data-screen-heading`. The first page load is left alone, so the browser's own focus order applies there. The result and conditions headings are still `h2`; Part C4 makes them `h1`.
- **A question counts as added late** when it arrives after the first answer for that port and date. Late questions fade in and are announced together ("Added: Sky, Wind"). The fade-in path only runs when a forecast covers part of the date, which none of the recorded in-season fixtures do, so it is not covered by a browser test.
- **The offshore or staging sentence** shows when the "Where are you fishing" question was on screen, which today is August only.

## UI review fixes, Part B

- **Date check timing.** The date is checked when the angler leaves the field and when they press Get setup, not on each keystroke: a date field passes through years like 0002 while "2027" is being typed. The error clears as soon as the date changes.
- **Date range** is by calendar year on the device: last year through two years ahead. The server still accepts any four-digit-year date; it now answers a bad date with `field: "date"` and the same "Enter a date like 07/15/2027." message.
- **The opening-day note** shows while the date is the opening day the app filled in. It goes when the angler picks another date.
- **"Remember the choice for the session"** is the sorted list of port names in `sessionStorage`. The coordinates are used once to sort and are never stored or sent. Closing the tab forgets it.
- **Location messages.** A refusal, or a browser with no location support, says "Location is off. Pick a port from the list." A timeout or other failure says "Couldn't get your location. Pick a port from the list." Success says "Nearest port: [name]."
- **Browser tests pin the device clock** to the fixture time, so the date-range check does not start failing them in a later year.

## UI review fixes, Part C

- **Saying the depth source once.** The confidence reason is the one place. The "Depth comes from ..." line is added under it only when the confidence reason does not already contain the source's words (for example "month defaults"), so the fact shows once whether the agent or the template wrote the reason. The check is done on screen, so explanations cached before this change are covered too.
- **Which caveats count as restating it.** A caveat is dropped when it contains the depth source's words, or says "month defaults", "depth comes from / is ...", or "no water data / no buoy reading". The speed-at-the-lure caveat and caveats about other things stay. The rule is `caveatsToShow` in `src/lib/reasons.ts`, with tests.
- **The summary line** now says only where the fish are this time of year, from the agent and from the template. The buoy reading that used to follow it in the template still shows in the confidence box.
- **Prompt version `2026-11-28.2`.** The agent is told to keep data sources out of the summary and caveats and to name the depth source in the confidence reason. This is an instruction, not a server check: an agent answer that ignores it still passes, and the screen rules above keep the depth source to one mention in the box and caveats but not in the summary line.
- **Section headings** under each screen's `h1` moved from `h3` to `h2` so the levels do not skip. Their styles are unchanged. "Out of season" is that screen's `h1`.
- **Tag chips are an on-water departure from Meridian.** Meridian says badges are not buttons. A tag chip is a button that draws a badge inside it, so the badge itself stays a badge. Tag buttons are 44px tall with the badge centered inside, and the reason text is centered against them. The sentence opens under the reason; one tag's sentence shows at a time per reason. "If nothing bites" tips use the same tappable tags.
- **Wide screens** means Tailwind's `md` breakpoint, 768px.

## UI review fixes, Part D

- **Why "Wind, last 48 hours" was empty (D4).** The cache was not short. On 2026-11-28 the Muskegon Coast Guard station, the GLOS feed for the same place, the GLOS Muskegon buoy feed and the airport each had 47 or 48 hourly wind readings in the last 48 hours, and the refresh job keeps 72 hours. The review looked at April 1 and July 15, months away, and for a trip more than `trip_max_days_ahead` away the app deliberately gives the engine no wind history. The screen reused that empty list and said "Too little wind history to say", which was wrong. The 24-hour bar is unchanged.
- **What the wind line says now.** With a day or more of readings: "[station]: [n] of [h] hours from the north or east." For a trip too far off to use them it adds "Not used for this trip: it is [n] days away." With less than a day: "Wind history needs a day of readings. [n] hours so far."
- **Merging stations (D1)** uses each station's own position: feeds within 0.1 mile of each other become one row. It applies to the Conditions list only. The engine's inputs (water temperature source, wind history) still read each feed on its own, and a test checks that merging changes nothing else.
- **In a merged row** the name comes from the NDBC feed when there is one, then GLOS, then NWS. Water, waves and air each show the newest value any feed has. Wind speed and direction are taken together from the newest feed that reported wind. The row's age is the newest feed's. Sources read "NDBC", "GLOS" (the Seagull feed) and "NWS".
- **"In range" (D2)** is `station_max_miles` from the thresholds, not a number in the screen.
- **Reading ages (D3).** `ago()` moved to `src/lib/format.ts`. Under a minute reads "just now". Hours run up to 36, then days, as before, so the smallest day count is 2 and "1 day ago" cannot occur with today's cut-over; the singular is in place and tested for when it can.
- **Known and unchanged:** a trip date in the past still reads as "[n] days away".

## UI review fixes, Part E

Where the doc's own parts pull against each other, and what was chosen:

- **Condition chips replace the "Depth from month defaults · Sky from your answer" line (E4 against E6 and C1).** The chips say the same thing with a word and a dot. Showing both would state each source twice, and C1 asks for the depth source once. The depth source now reads in the confidence reason as a sentence and in one chip ("Depth · month default").
- **Condition chips wrap; other badge rows cap at three (E6).** The doc asks for one wrapping row of condition chips and also for at most three badges in a row. The cap is applied where Meridian means it, on list rows: finish rows and station rows collapse the rest into "+2".
- **The check on a chosen option sits inside the radio dot, not beside it (E6 against A2).** Beside it, longer labels ("Breezy or more", "Use the default") wrap to two lines when chosen and the form below moves, which A2 forbids.
- **The progress bar is hidden, not removed, when every group is done**, so Show setup does not move (A2).
- **Freshness limits.** The data-age chip is success up to `obs_fresh_hours` (3) and warning past it. The "Stale" badge on a station row uses `obs_stale_hours` (6), the threshold whose description is "show the stale state". Both reach the screen in `conditions.limits`; no component carries a number.
- **Question groups.** A question still needs an answer while the server lists it, so "On the water" counts only what the engine needs. The "On the water" card shows only when one of its questions is asked, so the progress bar has two segments on dates where a forecast answers sky and wind and clarity changes nothing. The Depth card's question is labeled "What you know", since the card is already titled Depth.
- **Key numbers** are drawn with the figures at `title-1` and the unit in `small` beside them ("2.4 to 3.0 mph"). At full title size the unit wraps under the figures in a two-column row at 390px.
- **Reason tags** sit in an 80px column. A reason with two tags stacks them.
- **"Left out"** is not in the doc's four zones. It sits at the end of the spread zone as a muted panel, since it explains what is missing from the spread.
- **Conditions zones.** In-range stations with water temperature or waves are under Water (with their wind on the same row); in-range stations with wind only are under Wind. In-range stations reporting neither are not listed. "Used for water / wind" comes from the server (`used_for`), and for a trip too far off to use live data no station is marked. "Not used" shows only on the farther stations, as the doc lists it.
- **Finish traits** come from the catalog: "Glow" and "UV" from the finish's types, "House brand" from the lure. **The shop link on house-brand rows is not built**: the catalog has no shop URLs yet.
- **"Your log" tag chip** has no reasons to attach to until Phase 5b.
- **Zone labels** are `h2` in `micro`; card titles under them are `h3`. On the questions screen the three cards are the zones, so their titles are `h2` at `title-3`.
- **Screenshots** are in `docs/ui-review/part-e`, made by `scripts/screenshots.mjs` on the autumn fixtures. Contrast is checked by `scripts/contrast.mjs`.

## Build spec, second version: forecast panel

The spec in `docs/BUILD-SPEC.md` replaces the one this build started from. It adds the forecast panel, the lake model, day selection and prefilled conditions. This section covers the forecast panel, built first because it needs no new data source.

### What the spec asked to be confirmed (checked live 2026-11-28)

- **A port's marine zone** is `forecastZone` in the `/points` answer for the port's own position, such as `LMZ847` for Muskegon. The job stores it in `ports.marine_zone`, with the port's time zone from the same answer. The ten seeded ports fall in seven zones across two offices (GRR and APX).
- **Zone alerts** come from `/alerts/active?zone={zone}`.
- **The marine zone forecast has no API route.** `/zones/forecast/{zone}/forecast` answers 404 for marine zones. The text comes from the Nearshore Marine Forecast product: `/products/types/NSH/locations/{office}` lists them newest first and `/products/{id}` holds the text, one section per zone. The section is stored word for word.
- **NWS gridpoint data does carry wave height for Lake Michigan**, but not at the port itself. At Muskegon's own grid cell `waveHeight` is a single zero for the week. At a cell about four miles offshore it is populated (metres, with period and direction). So the simpler path the spec asks to check first looks usable for forecast waves at the offshore sample points. That work belongs with the sample points in Phase 2b and is not built here; the GRIB2 wave model may not be needed.

### Choices

- **Marine text and alerts sit in their own table, `marine_forecasts`, one row per port**, not on the hourly `forecasts` rows as the spec's table lists them. They cover a zone and several days, not one hour.
- **Alerts refresh every 15 minutes** through `/api/jobs/alerts` and a second scheduled function at :15 and :45. The half-hourly full refresh fetches them too.
- **The alert link** is the zone's page, `https://forecast.weather.gov/shmrn.php?mz={zone}`, where the alert and forecast can be read in full. This build session cannot reach that host, so the link format is **unverified**; the owner should open one.
- **An alert shows only on today, and only until it ends.** The trip date is compared with today at the port, in the port's time zone.
- **The alert box uses a neutral surface and border**, not the warning or danger colors, since the spec rules out any color that implies safe or unsafe.
- **Marine text shows for today through six days ahead**, the span the product covers, and never for a past date.
- **Observed waves show for today only**, from the nearest in-range buoy that reports wave height, with its period when the station gives one (`observations.wave_period_s`, from NDBC's `DPD`). No forecast wave value exists in the panel until Phase 2b, so there is nothing to fill with a guess.
- **The marine text is reflowed for a phone.** The product is typed in 69-column lines. Line breaks inside a paragraph are removed; no word is changed, and a test checks that.
- **Staleness limits are thresholds**: `forecast_stale_hours` (3) and `alerts_stale_minutes` (30).
- **The agent is given nothing from the panel.** The facts it receives hold no alert, marine text or hazard, and a test checks that (G33 by construction).
- **Fixtures.** The alert and marine forecast were recorded on 2026-11-28, a day after the rest of the `november` set. The `autumn` and `winter` sets hold the empty answers the API gives when nothing is active.

### Not changed yet, though the new spec changes them

These wait for the day-selection and prefilled-conditions work: the time windows (now, first light, morning, midday, evening), the calm limit in knots, the 30% bright cutoff, the five-day forecast horizon, the today-first Home screen, and the confidence rule that lets a fresh buoy profile alone reach High. The owner's earlier rule decisions (R20, chartreuse in R11, `upwelling_shift_ft` of 15) stay in force; the new spec's text does not include them.

## Build spec, second version: day selection and prefilled conditions

### Where this replaces earlier work
- **Home** no longer has a date field and a Get setup step. It opens on today's recommendation for the last port used. Get setup shows only on a first visit, when no port is known.
- **The questions screen** is gone as a step. What no source can supply is asked in one card on Home, above the result. The spec's Quick questions screen is "Conditions in use", reached from "Change conditions" on the plan card.
- **UI review B1** (default to opening day out of season) gives way to the spec's "opens on today". Out of season, Home shows the out-of-season card at once, with one tap to opening day, so the angler still does not have to press anything to find out.
- **UI review Part A's rule that the dark beats a sky answer** is reversed. The spec says an angler's change always wins and is marked as theirs.
- **Buoy readings apply to today only**, as the spec's day table says. Before, they were used up to two days ahead (`trip_max_days_ahead`, now retired). Until the lake model is built, tomorrow through five days ahead falls back to month defaults for water, with the weather forecast for that day.

### Choices the spec left open
- **Time windows.** First light is 30 minutes before sunrise; morning is 2 hours after sunrise; midday is halfway between sunrise and sunset; evening is 30 minutes before sunset. "Now" is the current time and only applies today. The first quiz's four windows are still accepted by the API, so stored requests and the engine tests keep working.
- **Low light** is the dark, plus `low_light_minutes` (45) either side of sunrise and sunset. So first light and evening are low light whatever the cloud cover.
- **Cloud cover between 30% and 70%** counts as bright. The spec gives 30% as the top of bright and 70% as the bottom of overcast and says nothing of the gap; the engine has only bright, overcast and low light. No `sky_bright_max_cover_pct` threshold was added, since nothing would read it. **Open question for the owner.**
- **Calm** is 5 knots (`wind_calm_max_kt`), replacing 6 mph. Today it is read from the nearest in-range station on the water with a reading under `obs_fresh_hours` old; airports do not count. Otherwise, and on other days, it comes from the forecast.
- **Source labels.** Low light worked out from the sun's position with no forecast behind it is labeled Default, since nothing measured it. With a forecast for the hour it is labeled Forecast, as scenario G46 expects.
- **"Today" is today at the port.** The day strip, the trip date and the alerts all use the port's time zone.
- **Past dates** get month defaults, low confidence and a "Past date" label. The stored snapshot beside a logged trip (G40) needs the trolling log and is not built.
- **Remembered answers** (clarity per port, line count) live in the browser's local storage, since there is no sign-in yet. Clarity is offered again only within `clarity_answer_max_age_days` (3); the server checks the age.
- **Overrides** are stored in `recommendations.context.overrides`, each with the value it replaced and that value's source. No new table.
- **Refresh.** Today's result refreshes every five minutes, when the angler returns to the app, and from a Refresh button. A pull-to-refresh gesture is not built: browsers already use that gesture to reload the page.
- **The calendar field** takes a typed date once typing stops for a moment or the field is left. Typing a date passes through other valid dates on the way.
- **Confidence** follows the spec's list in `src/server/confidence.ts`. A fresh buoy profile now reaches High on its own. Nothing raises or lowers a step for reports or the log yet, since neither exists.
- **The agent's explanation** is requested after a short pause on a result, so moving along the day strip does not ask for one per day.

### Not built here
- Water depth fished (near, mid, offshore sample points), the lake model's forecast profile and forecast waves: Phase 2b.
- Turbidity from a buoy: no seeded station reports it.
- "Plan card above the fold" is no longer checked by a browser test: with questions on screen the plan card sits below them. With nothing to ask it starts about 330px down at 390px wide.

## Phase 2b, part one: the lake model job

### What the spec asked to be confirmed (checked 2026-11-28)

- **Where the files are.** NOAA's THREDDS server and tidesandcurrents.noaa.gov are not reachable from this build session. The model's public archive on AWS is, and it is the documented alternative: `https://noaa-nos-ofs-pds.s3.amazonaws.com/lmhofs/netcdf/YYYY/MM/DD/`. The job reads from there.
- **File naming.** `lmhofs.tCCz.YYYYMMDD.fields.nHHH.nc` for the nowcast (n000 to n006, the six hours up to the run) and `...fields.fHHH.nc` for the forecast (f000 to f120, hourly). There are also `regulargrid` files and small `stations` files.
- **Run times.** Four runs a day, at 00, 06, 12 and 18 UTC. On 2026-11-27 each run's last file reached AWS 3 h 15 to 3 h 17 min after the run time. The job runs at 03:35, 09:35, 15:35 and 21:35 UTC and waits for 3 h 20 min.
- **Grid.** 90,806 nodes and **20** vertical layers (21 levels, which is where the spec's "21 layers" comes from). Each file is about 188 MB and holds one hour.
- **Subsetting.** The server has no subsetting service, but `temp` is stored uncompressed, so the netCDF library reads just our nodes over HTTP byte ranges (`#mode=bytes`). No file is downloaded. Reading 12 files took 57 seconds from this session through its proxy.
- **The stations files** hold modeled profiles at 48 fixed points (the buoy positions, such as 45161 off Muskegon in 70 ft). They are small, but they are not over 60, 120 and 200 ft off each port, so the job uses the gridded files as the spec says.

### Choices

- **Sample points** are found on a line due west of an east-shore port (due east from the west shore), stepping a tenth of a mile. For each target depth the first node at least that deep is taken, or the node before it when that one is closer in depth. Real results on 2026-11-28: all ten ports have three points; most are within a few feet of the target (Muskegon 62, 116 and 200 ft); steep shores are further off (Manistee's nearest usable node for 60 ft is over 92 ft). The actual bottom depth is stored and should be shown, not the target. **Open question for the owner**, as in the spec: are these the right contours?
- **The points are recomputed on every run** from the grid, so a grid change at NOAA cannot leave a stale node index behind.
- **Break depth** is the midpoint between the two layers with the steepest cooling per metre. It is null when the water does not cool with depth anywhere.
- **Band depth** is where the profile first cools to the top of `temp_band_f`, interpolated. It is 0 when the surface is already that cold, and null when the water never gets that cold.
- **The job posts to the app; the app writes to the database.** `GET /api/jobs/model` gives the job the ports and the band; `POST` stores points and profiles. GitHub holds no database password.
- **The job proves who it is with a token GitHub signs, not a stored secret.** GitHub Actions gives the workflow a short-lived token naming the repository, branch and workflow file. The app checks the signature against GitHub's published keys and accepts it only from `proutejp90/trolling-app`, on `main`, from `lake-model.yml`, addressed to this site (`src/server/github-oidc.ts`). So nothing has to be entered in GitHub's settings. `CRON_SECRET` is still accepted, for a run from anywhere else. The site address defaults to the live site in the workflow; a repository variable `SITE_URL` overrides it. If the repository is renamed or moved, set `LAKE_MODEL_REPOSITORY` in Netlify.
- **A newer run replaces an older run's value for the same hour, never the reverse.** Profiles more than 48 hours past are deleted; yesterday's is kept so an upwelling can be seen arriving.
- **The netCDF library is not thread-safe**, so each file is read in its own process (six at a time). Threads crash it.
- **Each file's surface height (`zeta`) is added to the bottom depth** when layers are turned into depths.

### Not built in this part
Using the profiles: level 1m in the fallback ladder, forecast profiles for future days, the modeled label, the depth chart and sample-point tabs, model checks against buoys, and forecast waves. The tables for all of them exist.

## Phase 2b, part two: using the lake model

- **Where the model sits.** Today: a buoy temperature profile within range wins (level 1); with none, a model run under `model_max_age_h` (12) old is used (level "1m"), ahead of a buoy's surface reading. Tomorrow through the forecast horizon: the model's forecast for the trip's time. Beyond the horizon and in the past: month defaults. A break depth the angler types still beats the model, as any answer of theirs does.
- **The engine learned two things.** The source level "1m", and `profile_resolution_ft`: with a modeled profile the depth range starts half a model layer above where the profile enters the temperature band and ends half a layer below, plus the usual 20 ft. So a modeled break is never stated more finely than the model resolves it (golden scenario G24: break 35 to 45 ft gives 35 to 65 ft).
- **Break as a range.** One layer is the water depth at the point divided by 20: about 3 ft over 60 ft of water and 10 ft over 200 ft. The break is shown as that range, clipped to the surface and the bottom.
- **Upwelling from the model.** When the near-shore point has a profile for the trip time and for 24 hours earlier, an upwelling is read from them: the surface at least `model_upwelling_drop_f` (2 °F, owner estimate) colder and the cold layer at least one model layer shallower. That replaces the wind rule's verdict for that trip. With nothing to compare, the wind rule decides as before. Either way a modeled profile is not shifted again by R08, since it already shows the cold water.
- **Water fished.** The near, mid and offshore sample points are the choices, mid by default, each named with its real water depth. In August the choice settles offshore or staging (staging at `staging_water_max_ft`, 70 ft, or less), so "Where are you fishing" is asked only when there is no model.
- **Labels.** A modeled depth reads "modeled" in the confidence reason, the depth and water chips, the data-age chip ("Model run 3 h old", or "Model forecast"), the Conditions in use screen and the chart. No buoy is named as the source of a modeled number.
- **The agent** is told when the depth is modeled or forecast, and its confidence reason is rejected if it says neither. The spec asks for this in the conditions summary; since the UI review the data source is said once, in the confidence reason, so the rule is applied there. Prompt version `2026-11-28.3`. **The evals have not been run on it.**
- **Confidence** from the model alone is medium, and capped at medium for any forecast day. Raising it to high needs a probe reading that agrees (Phase 5); a buoy profile that exists is simply used instead.
- **Model checks** are written by the conditions refresh, not by requests: wherever a buoy profile from the last three hours sits within `model_check_max_miles` (5) of a sample point, the measured and modeled break depths are stored, once per point and reading. The admin view of the running error is Phase 6.
- **The stored source level is text** (`recommendations.temp_source_level`), so it can hold "1m".
- **The chart** is one line of temperature against depth, depth running down, with the break as a shaded band and its range written on it. The same numbers are available as a table. It is drawn for the model only; a buoy's profile still shows as a table on its station row.

### Not built here
- **Forecast waves.** NWS grid data has them offshore (see the forecast panel notes); wiring that to the sample points is the next piece.
- **Today's break beside the forecast break** is shown as text, not as a second line on the chart.

## Phase 2b, part three: forecast waves

- **Source.** The spec says to check the simpler path first: NWS gridpoint data. Checked live on 2026-11-28 at six sample points (Muskegon near, mid and off; Manistee near and off; a point off Leland), on the GRR, MKX and APX grids: every one has `waveHeight`, `wavePeriod` and `waveDirection` for about a week ahead. So forecast waves come from the NWS grid cell under each sample point, stored with source `nws_grid`, and the GRIB2 wave model is not processed. A port's own cell holds only a single zero, which is why the port's position is not used.
- **The grid cell under each sample point is looked up once** and kept in `model_points.nws`. Each refresh then fetches only grid data, one request per distinct cell. Muskegon's offshore point falls on the Milwaukee office's grid.
- **Which point is shown.** The water the angler fishes (mid by default); when that point has no waves, the mid point, then any point that has them. The panel names the point and its water depth.
- **On the panel** forecast waves are a column in the hourly table, with a line under it naming the source and saying it is a forecast, not a measurement. Observed waves stay a separate card, today only. Hours with no wave height from the source show nothing.
- **"Sky" in the hourly table is now headed "Cloud"** and shows the bare percentage, to make room for the Waves column at phone width.
- **Never estimated.** With no forecast row and no buoy reading there is no wave value anywhere (G32).

## Phase 4, part one: reading the DNR fishing report

### What the spec asked to be checked (2026-11-28)

- **Where the reports are.** The DNR's page on michigan.gov lists them through a GovDelivery widget. The list is a public JSON feed at `content.govdelivery.com/accounts/MIDNR/widgets/MIDNR_WIDGET_2/0.json` (about the last 50 reports), and each report is a bulletin at `content.govdelivery.com/bulletins/gd/MIDNR-<id>`. The July 15 and Aug. 19, 2026 bulletins the spec names are both there, and their text matches the rows the spec expects.
- **Robots rules.** michigan.gov's robots.txt does not disallow the DNR pages. content.govdelivery.com has no robots.txt.
- **Terms of use.** michigan.gov's Terms of Use Policy says visitors agree not to access the website "through any automated means (including, but not limited to, use of scripts, web crawlers or screen scrapers)", and not to use data from it for commercial purposes without a written agreement with the State. So a script reading michigan.gov is against its stated terms. Whether those terms reach the bulletins on GovDelivery, a separate service the DNR publishes through, is not settled by the text.
- **The owner's decision.** Told of the terms and offered a paste-in flow, the owner chose to automate. This is recorded as the owner's call, not a finding that it is permitted. Asking the DNR for written permission would settle it and is still recommended.
- **The report is seasonal.** The DNR's page says the report is suspended after Nov. 4, 2026 and resumes when reports come in again. Nothing is ingested over winter, since no report is under 28 days old.

### How the job keeps its footprint small
- It reads only content.govdelivery.com, never michigan.gov: one list request and one request per new bulletin.
- It runs twice a week (Thursday and Monday, 13:10 UTC), reads at most two bulletins a run, and never one it has already stored.
- It sends an identifying User-Agent.
- Michigan DNR is credited, with the report date, wherever report data is shown.

### Choices
- **One row per species** the paragraph reports from boats, as the spec's "one row per port and species". "salmon" is a species value for paragraphs that do not name the kind (Grand Haven, Aug. 19).
- **Ports are matched by name**: the paragraph whose heading, up to any "/", is the port's name. "Frankfort/Lake Michigan" is Frankfort; "Muskegon River" is not Muskegon. Five of the ten seeded ports have their own paragraph in the two fixture reports; the others will draw on neighbors in part two.
- **Checks on every row**, beyond the spec's three (depths 0 to 400 ft, lures not deeper than the water, temperature 32 to 85 °F): a range may not run backwards or have one end missing, and **every number in a row must appear in the paragraph**. A number that is not there was invented.
- **A row that fails is stored** with `passed_validation = false` and the reason in its notes, for the review queue. The existing `usable_report_rows` view keeps it out of recommendations.
- **No model, no ingest.** Without an API key nothing is stored, since a report stored with no rows would never be read again.
- **Expected rows** from the spec are in `fixtures/reports/expected-rows.json`, marked as awaiting the owner's confirmation. Tests check the pipeline against them with a stub model. The real model's reading of the two bulletins is checked on the live site after deploy.
- **The review queue screen** is admin work and waits for Phase 6. Until then failed rows can be seen in the database.

## Phase 4, part two: reports in the recommendation

### The real model on the two bulletins (run on the live site, 2026-11-28, prompt 2026-11-28.1)
- Four of the spec's five expected rows came out exactly: Muskegon and Grand Haven for Aug. 19, Muskegon and Ludington for July 15.
- **Leland, Aug. 19, came out incomplete**: water depth right, but the lure depth (60 to 90 ft) and the break (70 ft) were left empty, and no Chinook row.
- **Ludington, Aug. 19, copied the numbers from the prompt's own example.** The check that every number must appear in the paragraph caught it, so the row was stored as failed and never used.
- In response the prompt (now 2026-11-28.2) spells out the wordings that tripped it, uses a made-up example whose numbers cannot be mistaken for data, and the extraction call lets the model think instead of running at low effort. **Not yet re-run**: that needs a deploy.

### Choices
- **Agreement is worked out in code** (`src/server/reports/use.ts`), never by the agent. A report conflicts when it gives a lure depth range that does not touch the engine's depth range. It agrees when the ranges overlap and, if the report names lures, the first-ranked setup's lure type is among them. Otherwise it counts for nothing either way. The agent is handed the verdict and writes the note; its own "agrees" flag is overwritten with the verdict, and a note on a report with no verdict is dropped.
- **Which rows count.** Rows the ingest marked usable, for Chinook or unnamed "salmon", dated within `report_max_age_days` (21) of today. One row per report: the port's own before a neighbor's.
- **Neighbors.** A port within `report_neighbor_miles` (30, owner estimate) stands in when a port has no report of its own. Five of the ten seeded ports have their own paragraph in the DNR report.
- **Confidence.** The newest report with a verdict moves confidence one step, up for agreement and down for a conflict. The confidence reason names the report's date and port.
- **Level 3.** A temperature break stated in a recent report sets the depth when there is no buoy profile, no lake model and no answer from the angler. That is medium confidence, and the reason says it is not a measurement taken today. The spec's ladder puts a buoy's surface reading (level 2) above a report, but a surface reading gives no depth, so the report's break is used alongside it.
- **Reports apply to today and the forecast days only.** For a date beyond the forecast horizon or in the past they are not read.
- **A new source label, "Report"**, joins Measured, Forecast, Modeled and Default on the Conditions in use screen.
- **Empty state.** With no usable report in 21 days the result says so under Good to know.
- **Credit.** Each note ends "Michigan DNR, [date]", and the confidence reason names the Michigan DNR report.
- **Agent prompt 2026-11-28.4**: one note per report with a verdict, matching it. The evals have not been run on it.

## Phase 4: making report extraction more reliable

- **Second real run (prompt 2026-11-28.2, live, 2026-11-28).** The two rows the first run got wrong came out right: Leland, Aug. 19 now has 60 to 90 ft down and the 70 ft break, and Ludington, Aug. 19 holds the paragraph's own numbers. But the same model on the same text now returned nothing for Muskegon, July 15, reading "caught from the pier heads in 100 feet of water" as pier fishing, and dropped the lure from Grand Haven, Aug. 19. So the fast model's reading varies from run to run.
- **Report reading gets its own model**, `ANTHROPIC_EXTRACT_MODEL`, defaulting to `claude-opus-5-5`. The spec says extraction uses the same model as the agent. It is separated because the agent's model is set for speed (`ANTHROPIC_MODEL=claude-haiku-5-5` on the live site), and a misread depth feeds recommendations for three weeks, while extraction runs a handful of times a week with nobody waiting.
- **Prompt 2026-11-28.3** says a pier head named as a place is not pier fishing, and that a lure sentence in a salmon paragraph belongs on the salmon rows.
- **Third real run (the stronger model, prompt 2026-11-28.3, live, 2026-11-28).** All five of the spec's expected rows came out exactly, on three runs in a row. One report takes about 7 seconds, well inside the host's request limit.

## Phase 5, part one: sign-in and the log API

Phase 5 is split into parts, one pull request each: sign-in and the log API (this part), the Active trip screen, the offline queue, probe readings and notes, then history, stats and My data.

### Differs from the spec or the first schema
- **`passes.outcome` gains `lost`.** The spec lists four outcomes; the first schema had three. A lost fish counts as a hit in `personal_results`.
- **A pass is stored when it ends**, as the first schema already required (`ended_at` is not null). A line that is still down lives on the phone until it comes up or gets hit.

### Choices
- **Sign-in is Supabase's emailed link**, sent to `/log`. The link signs the angler in on whichever browser opens it, so it works when the email app opens a different browser from the one that asked.
- **The server checks the sign-in token itself** (`src/server/auth.ts`): signature against the project's published keys, issuer, audience, expiry, and that it is a signed-in, non-anonymous user. The angler's id is read from the token and from nowhere else. A project that still signs with a shared secret publishes no keys; for those tokens the server asks the project who the token belongs to and remembers the answer for five minutes. **Which of the two this project uses could not be checked from the build machine**, so both paths exist.
- **The log API writes with the server's database connection**, which row-level security does not hold back, so every statement names the angler's id. The row-level security policies stay as a second wall for anything that reads the tables with the angler's own token.
- **One endpoint takes the phone's queue**: `POST /api/log/sync` with up to 200 entries, applied in order. An entry is a trip, a pass, or the removal of a pass (an undone Fish on). Each carries an id the phone made, and saving is insert-or-replace, so an entry sent twice leaves one copy.
- **Each entry is judged on its own.** A bad entry is refused with a reason (`invalid`, `unknown_port`, `unknown_trip`, `taken`) and the rest are still saved. Another angler's trip answers exactly as a trip that does not exist.
- **A lure or a recommendation the server does not know is dropped from the pass rather than the pass being refused.** The pass, with its depth, speed and outcome, is the data worth keeping.
- **The trip names its port by name**, as the phone's cached port list has it.
- **Conditions snapshot.** If the phone sends one it is stored as sent. Otherwise, when the pass started within 3 hours of the sync, the server copies wind, sky, surface temperature, the temperature source level and their sources from the cache. An older pass gets none: the cache no longer holds that morning. Once stored, a snapshot is never rewritten.
- **A phone's clock can be wrong**: an entry dated more than a day ahead is refused.
- **Not handled yet:** two phones editing the same trip. The queue is ordered on one phone, and the last entry to arrive wins.
- **Tests.** The e2e run builds the app against a made-up Supabase project (`npm run build:e2e`) and makes a throwaway signing key pair at the start of each run. The public half is written as the fixture the server reads in replay mode; the private half signs the tests' tokens. No key is committed.

### Needs the owner
- In Supabase, under Authentication, URL Configuration: set **Site URL** to `https://waypointtrolling.com` and add `https://waypointtrolling.com/**` to **Redirect URLs** (the log returns to `/log`, first-time setup to `/?setup=…`). Until then the emailed link points at `localhost`. The site moved from evanstism.netlify.app to waypointtrolling.com in December 2026.
- Supabase's built-in email sender allows only a few sign-in emails an hour. Fine for the owner's own testing; real anglers need a custom SMTP sender set in Supabase.

## Phase 5, part two: the Active trip screen

### Choices
- **The trip lives on the phone first.** Every tap is stored in IndexedDB (one record per angler; localStorage if the browser refuses IndexedDB), then the queue is sent whenever there is a signal. Reloading or closing the page mid-trip loses nothing. So the offline queue the spec asks for is already here; what part three adds is opening the app itself with no signal (a service worker) and loading a recommendation's setups into a trip.
- **Every step is a pure function** (`src/lib/trip.ts`): state in, state and queued entries out. The screens only call them.
- **A line that is down is only on the phone.** Its pass is sent when it comes up or is hit. A phone lost overboard mid-pass loses that one pass.
- **Fish on ends the pass** at that moment with outcome `hit`. The second tap sends the same pass again as `landed` (with the species) or `lost`. "Skip" leaves it as `hit`.
- **Undo** is offered for 30 seconds. It puts the line back down with its original start time and queues the removal of the hit behind it.
- **Changing anything on a line** (lure, depth, speed) ends the pass as a miss and starts a new one, as the spec says.
- **Line names are picked from eight common ones**, so starting a trip needs no typing. The last choice is remembered. Custom names are not offered yet.
- **Defaults.** A line's form opens with its own last setup, else the last on any line, else a spoon at 50 ft and 2.4 mph. With GPS speed chosen, a fresh line starts at the boat's current speed when it is between 1 and 4.5 mph. Leader starts at 24 in for a fly and 48 in for a meat rig. All of these are placeholders for the owner to correct.
- **Steps.** Depth 5 ft, speed 0.1 mph, leader 2 in, water depth 10 ft, break depth 5 ft.
- **Species list:** Chinook, coho, steelhead, lake trout, brown trout, other.
- **Position** is read from the phone while a trip is active and stamped on a pass at the tap, rounded to five decimal places (about a meter). If location is refused, passes are stored without it.
- **Sync state** is a badge: Synced, or Saved on this phone with the number waiting. An entry the server refuses is set aside and announced on every log screen, so Synced never hides it. The usual cause is a phone clock more than a day ahead.
- **The summary's counts are kept on the trip itself**, because synced entries leave the queue.
- **`GET /api/catalog`** serves ports, lures and finishes for the pickers and is kept on the phone.

### Not in this part
- Loading a recommendation's setups as the first passes, and Add to trip on a setup card.
- Opening the app with no signal at all. Once the Log page is open, a trip can be logged without one.
- Probe readings, notes, the hit map and stats.
## Build spec, third version (2026-11-28)

The owner replaced the spec. `docs/BUILD-SPEC.md` now holds the third version. What it adds, and how it meets what is already built:

- **Station discovery, wind direction and current.** Stations are found from Seagull's live list by the age of their data, not from a seeded list. The app today reads a seeded list through Seagull's v1 API, which is why Muskegon showed nothing once its summer buoy came out. The spec calls this a fix to Phase 1 that goes in first. The three calls it names are the ones the Seagull map makes; the spec says to confirm with GLOS that outside apps may use them. Not yet checked from the build machine.
- **Time of day from the device** for today, with five named windows and three new thresholds.
- **Lure catalog database.** Nine tables (makers, models, sizes, pattern families, patterns, aliases, colorways, skus, photos) replace `lures` and `lure_finishes`. `lure_id` comes to mean a size of a model and `finish_id` a colorway. The engine's catalog, the seed, the recommend step and the log's lure picker all read the two old tables and will move. Three more finish types: pearl, holographic, hammered.
- **Spread builder** (Phase 3b), **shared catch reports** (Phase 6b) and the **lake map** (Phase 2c).

### Blocked on the owner
- **The approved seed file** for catalog steps A and B (makers, models, sizes, colorways, one photo link each). The spec says these are entered from a file the owner approves, not collected by a script. The schema and the name parser can be built without it.
- **The dive tables.** The spec says a first set is in the seed folder. There is none in the repository.
- **Photos of other makers' lures.** The spec records the owner's choice to show them before permission is on file.
- **A basemap for the lake map**: the tile source, its terms and cost, to be proposed and confirmed before use.

## Station discovery and wind direction (build spec, third version)

### What was found (checked 2026-11-28)
- **The app was already reading the buoy covering Muskegon.** The station list was generated from Seagull's live list on 2026-11-27 and held that buoy (dataset 274) and its NDBC twin. On the live site Muskegon showed its wind, waves and 42.6 °F water, 55 minutes old.
- **Why the owner saw no buoys:** November is out of season, and the out-of-season card had no way to the Conditions screen. It now has one.
- **The three Seagull calls the spec names answer as described**, with these differences: the parameter list carries no unit (values follow the standard names' own units: kelvin, meters, meters per second, degrees), and a reading's depth is on its parameter, not on the reading.
- **Whether GLOS permits outside apps to use these calls is still unconfirmed.** They are the web map's own. The owner should ask GLOS before launch. The app sends a user agent that names it and makes one call per cycle.

### Choices
- **Discovery runs once a day inside the conditions refresh.** It stores every Lake Michigan dataset that measures wind, waves, air or water temperature, with which of its parameters is which measurement worked out from the parameter names, and links each to the ports within `station_max_miles`. The seeded stations stay, so a failed discovery costs nothing.
- **Lake Michigan is a box on the map** (41.5 to 46.2 north, 84.7 to 88.3 west). The list's own lake field is empty. A station only matters within range of a port, so the box can be loose.
- **Readings still come from Seagull's history call**, which gives the 72 hours the wind rule needs. The latest-readings call is used for two things: its quality flags (a failed or missing reading is left out, the rest of that moment stands) and to ask history only of stations that reported inside the window.
- **`station_fresh_minutes`, seeded at 90.** A station is read only while its newest reading is younger than this, whatever the station list says of it. This replaces the 24-hour limit. A quiet buoy now gets its own message, apart from the winter one. **For the owner:** NDBC posts hourly and about half an hour late, so at 90 minutes an NDBC station can drop out for a few minutes each hour. 120 would be steadier.
- **Each measurement comes from the nearest station reporting it**: wind from one, water from another. That was already so.
- **Wind direction** shows as a sixteen-point compass point with degrees, "SW (222°)", the direction the wind blows from. In the hourly forecast each hour has an arrow pointing the way the wind is going and the compass point it comes from.
- **Not in this part:** water current (it joins the lake model job), and time of day from the phone.

## Time of day from the device (build spec, third version)

### Choices
- **The phone sends its clock with each request**, and the server names the window from the port's sunrise and sunset. If the phone's time is within `clock_max_skew_minutes` (10) of the server's, the value is labeled Your phone. Otherwise, or when no time is sent, the server's time is used and labeled Default.
- **The setup is worked out from the server's clock in both cases.** The two agree within ten minutes whenever the phone is believed, so the exact minute the spec asks for is kept, and the ages of buoy readings are not thrown off by a phone that is a few minutes out.
- **Three new thresholds**, all the owner's estimates: `first_light_end_h` 1.5, `midday_start_h` 4, `evening_start_h` 2.5. First light starts and evening ends `low_light_minutes` either side of sunrise and sunset.
- **In the dark before sunrise** the setup is for today's first light, and the screen says so.
- **After the evening window ends** today's result stays and a button offers tomorrow at first light.
- **A window picked for today** is sent as the angler's answer and wins. The row then shows what the clock says beside it. "Reset to the data" returns to the clock.
- **When the clock crosses into the next window** with the screen open, the setup is asked for again and a one-line notice says so. The screen checks each minute against the time of the next change, which the server sends with the result.
- **Another time zone.** The time is always shown in the port's zone. A line says so when the phone's own zone would show a different time.
- **Offline.** Naming the window is done by the server along with the setup, so with no signal the last result and its window stay on screen. The spec says this needs no network; the setup itself does, so nothing more is lost. To be revisited with the offline work in the trolling log.

### Tested and not
- The spec's cases for 10:17 AM, 5:00 AM, an hour after evening and a wrong phone clock are unit tests on the clock and on a recommendation. The Conditions in use row, a picked window, Reset, another time zone and a wrong phone clock are browser tests.
- **Not covered by a browser test:** the clock crossing into the next window with the screen open. The test server's clock is pinned, so it cannot be made to cross.

## Lure catalog, part one: the name parser and the tables (build spec, third version)

Split in two. This part adds the parser and the nine tables beside the old ones. Part two moves the seed, the engine's catalog, the recommend step and the log's lure picker onto them, and loads the real names once the owner's approved seed file exists.

### The name parser (`packages/engine/src/color-name.ts`)
- **All fifteen of the spec's fixture names parse as the spec shows.** The word lists are plain data in `color-words.ts`.
- **"Hot" sets fluorescent and stays in the pattern's name**, because the spec's own fixture reads "Super Glow Hot Dolphin-Blue" as the pattern "Hot Dolphin".
- **A color in front of a family word stays in the name and is the stated color**: "Blue Dolphin" is the pattern Blue Dolphin with base color blue. The spec lists Blue, Green, Caramel and Raspberry Dolphin as patterns in one family. A color anywhere else in the name is taken out of the pattern name.
- **A metal in front of "Hammered" is the back**: "Silver Hammered Kevorkian" has a silver back, as the fixture shows.
- **"Black Ladder" and "Spatter Back" are markings**, so neither sets a base color or a back.
- **On an attractor, chrome describes the blade and is left out of the tape's name**: "NBK-Mountain Dew Chrome" has the tape Mountain Dew.
- **"VQ" and "RV" prefixes are left in the pattern name** until someone confirms what they stand for.
- A name is `parsed` when a plain color word was in it and `needs_review` when not.

### The tables
- **Nine tables as the spec lists them.** Additions the spec's rules need: `makers.photos_allowed` and a place to record a permission; `models.is_generic` for the one stand-in entry per lure type; `colorways.submitted_by` and `approved` for an angler's submission.
- **`colorway_colors` view** answers "can this be recommended on color": the base color is the colorway's own override, or its pattern's color once that pattern is reviewed. Unreviewed and disputed patterns give none. A discontinued or unapproved colorway is never eligible.
- **Read rules.** The catalog is public to read and the owner's to write. A submitted colorway is visible only to its submitter until approved. An angler's photo is theirs alone; catalog photos are public unless hidden.
- **A photo's source link is unique**, so running the seed job twice cannot add a second copy.
- **`show_unverified_photos` is seeded on (1)**, by the owner's choice in the spec.
- **Not yet:** the `lure-photos` storage bucket, the three image sizes, the seed job, the review queue and merge tool. Passes and the engine still point at the old two tables.

## Lure catalog, part two: the app on the new tables

### Choices
- **The placeholder lures were carried over with their ids kept.** A size of a model took the id of the old lure, and a colorway the id of the old finish. Every stored recommendation and logged pass still points at the same thing, and no setup changed: the golden scenarios and every browser test pass unchanged.
- **`lure_id` now means a `model_sizes` row and `finish_id` a `colorways` row**, in the engine's catalog, in recommendations and in passes. The foreign keys on `passes` point at the new tables.
- **The engine's own shapes did not change.** The server reads the nine tables and hands the engine the same lure and finish records as before. A finish's color family is the colorway's base color from the `colorway_colors` view, and only eligible colorways are handed over, so a colorway with no confirmed base color cannot be recommended on color.
- **The pattern word the color rules match on** is worked out from what the catalog records: a ladder marking reads as "ladderback", a secondary color as "green back", and otherwise the pattern's own name in lower case, so "firetiger" still matches.
- **A lure's name** is maker, model and size. A generic stand-in is named by its model alone, and the size is said only when the model comes in more than one. The placeholder house plugs sit under a maker called "House", so their names read as before.
- **Placeholder patterns count as reviewed**, because their colors were set by hand. One pattern per finish name, shared by every lure that carries it.
- **The two old tables are kept as the placeholder's source.** The seed still writes them, and `sync_placeholder_catalog()` carries them into the catalog. Nothing else reads them. Both go when the owner's approved seed file replaces the placeholder.
- **The log's lure picker** still shows one list of lures and one of colors. Every colorway can be logged, known color or not, including discontinued ones. The four-step picker (maker, model, size, color), recent picks first, and search by alias wait for real names: with one maker and one size each, four steps would only add taps.
- **Not yet:** photos, the review queue, the merge tool, angler submissions on screen, grouping personal results by pattern.

## Phase 5, part three: opening with no signal, and a trip that starts from the recommendation

### Choices
- **A service worker (`public/sw.js`) keeps a copy of each screen and its code as it is loaded**, and serves the copy when the network does not answer within 4 seconds. It never touches the app's data: requests under `/api` go straight to the network, and the log keeps its own queue. A screen has to have been opened once with a signal before it can open without one.
- **It is registered only in production builds**, and it is switched off in every browser test but the airplane-mode ones, because it answers from its own copies and would hide what the other tests check.
- **A sign-in that runs out with no signal does not lock the angler out.** The phone cannot renew it there, so the log opens under the angler the phone was last signed in as, keeps the trip under their id, and sends it once the sign-in is renewed. The server still checks the token on every entry.
- **The last recommendation is kept on the phone.** With no signal, Home shows it for the same port and day and says when it is from. A different port or day shows the usual error.
- **Starting a trip offers today's setups** when the phone has today's recommendation for that port, less than 18 hours old. Each setup waits on a line as its one-tap starting point: the middle of its depth range to the nearest 5 ft, at the spread's shared speed. Nothing is put in the water for the angler, because the lines are not down yet. A pass that starts from one carries the recommendation's id, which is how the spec says advice gets measured.
- **Setups go to lines in rank order**, the first-ranked to the first line. Placing lures by rod is the spread builder's job, later.
- **Not in this part:** Add to trip on a single setup card, an install prompt and app icon (the product has no name or icon yet), probe readings, notes, history and My data.

## Phase 5, part four: probe readings (level 0)

### Choices
- **A probe reading is a log entry like any other**: made on the phone with its own id, queued, sent in order, stored once. It can stand alone or belong to a trip, and only to the angler's own trip.
- **Level 0.** For a signed-in angler, on today only, the newest reading sets the depth while it is under `probe_max_age_h` (3) old and within `probe_max_miles` (5) of the boat. G17, G18 and G28 pass.
- **"Of the boat."** The request may carry the phone's position, which is used for this check and never stored. When either the request or the reading has no position, the reading's age alone decides. Home does not ask for location, so today that is the usual case.
- **A break depth typed for the request wins over a stored reading**, because it is the newer statement. So does a typed lure depth.
- **The break** is the depth the angler entered, or failing that the steepest drop in their profile, halfway between the two readings either side of it. A profile of three or more depths is also handed to the engine as a temperature profile.
- **A reading that was not used is said on the result**, in a line above the setup: expired, too far away, or no break in it.
- **Confidence is high at level 0**, as the spec says, and the reason reads "Depth comes from your own probe reading, taken N minutes ago."
- **Never shared.** A result that used a reading is stored under its angler with a key no one else's request can match, and the explanation is asked for with the same sign-in so its words are written for the same depth.
- **The explanation must say the reading is the angler's own.** A server-side check refuses one that does not, and the templated reason stands in. Agent prompt 2026-11-29.1 adds one sentence for this. **The evals have not been run on it.**
- **Model check.** When a reading is stored near one of the lake model's sample points (`model_check_max_miles`), the measured and modeled breaks are kept in `model_checks`.
- **On a pass.** Each line that goes down after a reading copies it into the pass's conditions snapshot. The server keeps what the phone sent and fills in wind, sky and water from its cache. This changes one earlier choice: a snapshot from the phone used to be stored as sent with nothing added.
- **The Probe screen** takes the break depth, up to six depth and temperature pairs, speed at the ball and ball depth, all with plus and minus buttons. Surface speed and position come from the phone. Probe is 56px and not accent-filled.
- **A bug this turned up:** the plus and minus buttons could produce 2.4000000000000004 for 2.4. The stepper now trims the result.
- **Not in this part:** notes (G22), history and stats, My data with edit, delete and export, and showing the probe's profile on the Conditions screen's depth chart.

## Phase 5, part five: notes

### Choices
- **A note is a log entry**: made on the phone with its own id, queued, sent in order, stored once, editable and removable by sending it again.
- **What a note can be about.** A port (by name), a lure (a size of a model), one of the angler's own trips, or nothing: a pattern on its own. On the trip screen the choices are this trip, its port, any lure in the water, and a pattern. On the Log page, any port or a pattern.
- **Pinned notes show on the recommendation** for that port, or when that lure or attractor is in the spread, under the heading "Your notes" with the label "Your own words". Only port and lure notes can be pinned, since those are what a recommendation can match. At most twenty are shown, the port's first.
- **A note changes nothing (G22).** Notes are read after the setup is worked out and are returned beside it. They are not given to the engine. They are also **not given to the agent at all**: the spec allows the agent to repeat a relevant note, but showing the note itself, word for word, does the same job with no way for its text to steer the explanation. A note is rendered as plain text, so markup in it is shown, not run.
- **Writing a note never interrupts logging.** The form opens in place on the trip screen. No line is touched and every Fish on stays on screen.
- **Typed or dictated.** A plain text box; dictation is the phone keyboard's own microphone.
- **Private (G23).** Another angler, or a signed-out visitor, gets an empty list.
- **Not in this part:** listing, editing and deleting notes on screen. The server already takes edits and removals; the screens for them come with My data.
## Lure pictures and measured depth charts (build spec, third version)

The owner asked for the on-screen items the third spec adds. This part covers lure pictures and the depth chart's sources.

### Choices
- **Every lure shows a picture, in the spec's order:** the colorway's primary photo, another photo of that colorway, the model's photo, then a drawn swatch. The catalog holds no photos yet, so today every picture is a swatch.
- **When a photo may be shown.** Never a hidden one, never an angler's private one, never one from a maker whose `photos_allowed` is off. The owner's own and those with permission on file always; the rest only while `show_unverified_photos` is on. Both switches take effect on the next request.
- **Credit.** A photo that is not the owner's own carries "Photo: <credit or maker>" under the expanded card.
- **Where a photo's files live.** A photo's `storage_path` is a folder in the `lure-photos` bucket holding `96.webp`, `320.webp` and `1024.webp`. The bucket and the job that fills it do not exist yet; this is the convention they will follow.
- **The swatch** is drawn from the colorway record: body in the base color, one long edge in the secondary color for a back, the marking over it (ladder, lightning, stripe, dots and so on), and a ring for glow or UV. It is labeled "Drawn swatch: ..." for screen readers and captioned "A drawn swatch, not a photo" when opened up, so it is never taken for a photo. A colorway with no confirmed base color is drawn gray with a question mark, not guessed.
- **Swatch colors are not Meridian tokens.** They depict physical lures (red, chartreuse, chrome), so they are data about the catalog. They live in `src/lib/swatch.ts` as hsl values and are used nowhere else. The design lint still forbids hex and palette classes everywhere.
- **Where pictures appear now:** each setup row on a card (48px), the top pick and its attractor when the card is opened (96 and 64px), and beside the lure in the water on each trip line. The lure picker stays a plain list for now, so it has no thumbnails; the catalog list and lure detail screens do not exist yet.
- **Depth chart sources.** The Conditions screen now charts temperature at depth from each source that has it, best first, each named with its age: your probe, a buoy's measured profile, then NOAA's model. A probe reading with only a break depth states the break in words, since there is no line to draw. For a measured profile the break marked is the steepest drop.

### Not built here, and why
- **Photos themselves:** they need the owner's approved seed file, the storage bucket and the seed job.
- **Add to trip on a setup card, water current, the lake map, the spread builder's boat diagram and the shared reports card:** each is a feature with its own data, not a change to an existing screen. They stay in the build order.

## Why buoy data was not showing (2026-11-29)

The owner asked why buoy data was not showing. The server had it: on the live site the Muskegon buoy had reported 42.1 °F water, wind and waves 80 minutes earlier. Four things kept it off the screen.

- **Fixed: the model's surface temperature was shown in place of the buoy's.** When the lake model set the depth, the result also showed the model's surface temperature (48.7 °F against a measured 42.1 °F) and no buoy was marked as used. The spec says surface temperature is the buoy's today and the model's otherwise. Now a buoy in range that is reporting supplies the surface temperature whenever one exists, the model still sets the depth, and the chip says which it is ("buoy" or "modeled"). `surface_source` and `surface_station` carry this.
- **Fixed: `station_fresh_minutes` goes from 90 to 120.** NOAA's buoy files post hourly and about half an hour late, so at 90 a buoy dropped out for part of every hour. The migration changes only the seeded value; one the owner has set by hand is left alone.
- **Fixed: the out-of-season card now lists what stations in range are measuring**, each value with its station and age, for today only. In November the card was all Home showed.
- **Not a fault:** Ludington, St. Joseph and Leland have no water buoy in range in winter. Only shore wind stations report there until the summer buoys return.
- Agent prompt 2026-11-29.2: the facts now say whether the surface temperature is measured or modeled, and by which station. **The evals have not been run on it.**

## Waterline, part A: foundation (2026-11-29)

The owner replaced Meridian with Waterline on every angler screen (`docs/WATERLINE.md`). Meridian stays for the admin screens, none of which exists yet. This part swaps the foundation and renames every class; it changes no layout.

### Where the files came from
- `design-system/waterline/` was not in the repository. It was copied from the owner's Waterline design system artifact (version of 2026-11-29, after `zone-warm` became magenta): `README.md`, `tokens.json`, `design-system.json` and `components/`. Nothing in it was edited.
- Meridian moved to `design-system/meridian/` unchanged.

### Choices the doc left open
- **Old names to new, one for one.** Surfaces keep their numbers (Meridian's `surface-0` is `bg`, `surface-4` is `surface-3`). Meridian's subtle border is Waterline's `border` and its control border is `border-strong`, which is how Waterline defines the two. Text is `ink`, `ink-2`, `ink-3`. Accent is `lume`. Info is `sonar`, warning is `warn`, danger is `alert`.
- **Success has no token in Waterline.** High confidence and "Synced" were Meridian's success green; they are now lume chips. Waterline says lume marks the one thing to act on, so Part C should give these their final look.
- **Type sizes.** `micro` became `label-sm`, `small` `small`, `body` `body`, `t3` `ui`, `t2` `title-2`, `t1` `title-1`. Text grew a step everywhere, as Waterline intends.
- **Radius.** Badges 4px became `sm` (6px), controls 6px became `md` (12px), cards 8px became `lg` (20px).
- **Top bar height is 56px**, so it can hold 48px controls. The doc's height list has only the three touch sizes; this one is kept beside them in the Tailwind config.
- **Tailwind reads the type styles straight from `tokens.json`**, so a change to the design system's sizes needs no second edit.
- **z-index.** The app used no z-index before. The theme menu needs one, so `--z-menu` is in `globals.css` with a comment.
- **Fonts offline.** The four font files (Barlow 500, 600, 700 and Barlow Condensed 600, Latin only) are imported in the layout and built into the app with hashed names. The service worker cannot list hashed names ahead of time, so the page reads every font file its styles declare and hands the list to the service worker, which keeps them all. That covers a weight the first screen did not use. Like the rest of the offline support, it needs one visit with a signal first.
- **The `.on-water` class is left in place, setting nothing.** Part B removes it.
- **Button sizes.** Meridian's 24, 28 and 32px sizes are gone; nothing used them. The default is now `touch` (48px).
- **The contrast check now covers control edges too** (3:1), and runs in CI. Waterline's tokens pass AA for text in all three themes.
- **Swatch colours** in `src/lib/swatch.ts` are unchanged: they depict lures, not the interface.

### Still says Meridian
- Later sections of `docs/BUILD-SPEC.md` (the trolling log's design constraints, the Recommendation screen rules, the open questions) still name Meridian. The doc asked for the Design system section and the stack table only, so those were left; Part C can sweep them if the owner wants.

## Waterline, part B: components (2026-11-29)

### Choices the doc left open
- **Waterline's own classes, not a Tailwind rebuild.** The doc said to pick one. The components use the `.wl-*` classes from `design-system/waterline/components/bundle.css`, so no measurement is retyped. The bundle is not imported directly: it loads its fonts from Google for its previews, and the app ships its own. `npm run tokens` writes `src/styles/waterline.css` from the bundle with that one line left out, and `tokens:check` fails if the copy is out of date. Tailwind utilities are still used around the components for layout (flex, gap, width), never to restyle one.
- **Three small additions** live in `globals.css` under a comment: field grids stacking under 360px (the README asks for it; the bundle has the class but no breakpoint), a list row that is a button taking the row's hairline, and the check's stroke inside a choice tile's mark.
- **`body` carries the `wl` class**, which gives Waterline's base text, box sizing and focus ring to every screen.
- **Status light: which state is most serious.** Sync failed, then Offline, then Stale, then Live data. A failed sync is first because it is the one state where the angler may have to act to keep their log. Screens report states by name to a small store and the light shows the top one. This part wires Offline, which the old badge showed; Part C wires the rest.
- **Button kinds.** Primary, secondary and quiet are Waterline's. "Danger" (End trip) is kept as a secondary button with its words in the alert colour; Waterline has no fourth kind and the words say what it does. `ghost` was renamed `quiet`.
- **Chip tones** are Waterline's names: neutral, lume, sonar, warn, alert. Meridian's success and accent both became lume.
- **Icons** are 20px at a 2.5 stroke in buttons and controls, 14px in chips.
- **The `.on-water` class is gone.**
- **A DOM test environment** (`jsdom` and Testing Library) was added for the DayStrip test, the first test of a rendered component. Files that need it say so on their first line.
- **The component test page** is `/dev/components`. It answers 404 in a production build, which a browser test checks. Its screenshots are in `docs/waterline/part-b/`.
- **Applied now or in Part C.** Panel, Chip, Button, ChoiceTile and StatusLight replaced what the screens already used, so every screen changed with this part. DataField, Gauge, ZoneBar, DayStrip and ListRow are new and are placed on the screens in Part C.

## Waterline, part C: screens (2026-11-29)

### Where the doc and the app pulled apart
- **One primary button per screen, on the Active trip.** The doc says exactly one, and also that Fish on is the primary button. There is one Fish on per line in the water, so with four lines down there are four lume buttons. Kept: every line's Fish on is primary at 72px, because it is the one tap that cannot be missed. Everything else on that screen is not lume: Probe is secondary at 72px, and a form that opens in place (set a line, write a note) saves with a secondary button.
- **Home with a setup showing has no primary button.** Nothing on that screen is "the step forward": the setup is already there. The primary button appears where there is a next step: Get setup before a port is picked, Show April 1 out of season, Done on Conditions in use.
- **The ZoneBar needs bands the engine does not return.** The engine works out one depth range, not warm, target and cold water. The server now reads the bands off the same measured profile the depth came from (the angler's probe or a buoy's string) against the `temp_band_f` threshold, with the same straight-line reading the engine uses for the band's top, and sends them as `temp_bands`. Nothing is drawn from NOAA's model, a report, an answer or a month default, so most days show no bar. The marker is the middle of the lure's depth range.

### Choices the doc left open
- **Question groups.** "Your trip" holds where the fish are (August) ; "On the water" holds clarity, sky and wind; "Depth" holds the depth question. A group shows only when one of its questions is asked. The time window for a day other than today is its own panel, "When", always Done, because it is a choice with a default and never holds the setup back.
- **The page's `h1`** on Home is the port and date, visible, at the top. The Result no longer carries its own. The log page's `h1` is "Your log", for screen readers only, since the top bar shows the same words.
- **Day strip names.** Each day prints weekday over date ("Thu" over "15"); the first prints "Today". To a screen reader the first two are "Today" and "Tomorrow", and "Other" is "Another day".
- **Plan panel.** The data-age chip sits under the confidence chip beside the gauge. The gauge's scale is 1 to 4 mph, set in Part B.
- **Station rows.** The trailing value is the water temperature where the station has one, then wind speed, then wave height. The rest of its readings are the sub-line. A buoy's temperatures at depth are one line of text in the row; the chart above already draws the profile in use.
- **Conditions panels.** Water, Wind and Forecast stay as headed groups, each made of panels with a header strip. The data credit is the screen's `footer`.
- **Status light.** Home reports Live data while today's newest reading is inside the stale limit and Stale after it; a day other than today reports nothing. The log reports Sync failed when the phone cannot store the log or the server turned an entry away.
- **Log.** A line in the water shows depth and speed as two DataFields. The probe in use is a panel with break and speed at the ball. The ended trip's numbers are DataFields. Trips are ListRows with hits as the trailing value. Checkboxes (lines, pin a note) are the choice tile with a square mark.

## Conditions screen: folding sections and a visual forecast (2026-11-29)

Built from `docs/CONDITIONS-VIEW.md`, which replaces WATERLINE C4. No server code or API changed.

### Three additions to Waterline, for the owner to add to the design system
- **Collapsible** (`src/components/ui/collapsible.tsx`, class `.wl-collapse-head`): a panel whose header is a button, 56px or taller, with the title in `title-2` and a summary line in `small` `ink-2` that wraps. A 20px chevron turns 90° when open. The button sits inside the section's heading, so the heading's name is the title and its summary.
- **Forecast chart** (`forecast-chart.tsx`): wind bars in `ink-3`, night hours on `surface-1`, day hours on `surface-2`, a `lume-soft` band for the angler's hours, a 4px `lume` tick for now.
- **Hour strip** (`hour-strip.tsx`, classes `.wl-hours`, `.wl-hour`): 72px hour cards in the DayStrip's row, the focus card with a `lume-text` edge.

### Where the doc and the app pulled apart
- **The advisory is now in the alert colour, with a triangle.** The build spec's earlier rule, and a browser test, said an alert carries no warning colour. This doc asks for `alert-soft` and the icon, so the owner's newer instruction is followed. It is still the only thing on the screen styled as an alert, its words are the Weather Service's, and the app adds none of its own. Its text is `ink`, not the alert colour, so it passes AA in all three themes. The same panel is used above the heading on Home.
- **"Issued by NWS Grand Rapids"** is not stored on its own. It is read off the end of the Weather Service's headline ("... by NWS Grand Rapids MI"), without the state. A headline that does not end that way shows "Issued by the National Weather Service".
- **The chart is an SVG for the bars only.** Arrows, the peak value, wave heights and hour labels are text laid on the same 24-column grid. Inside one stretched SVG they would shrink to about 7px on a phone. The whole chart is one `role="img"` with the summary as its name.
- **The marine fixture has no "MONDAY NIGHT".** The recorded product (Nov 28) has "SUNDAY NIGHT". The test reads two-word names from the recording and checks "MONDAY NIGHT" on a line written for the test.
- **Zone name in the marine section.** The doc says to parse only the period markers, and also shows the zone's name on the first line. The name is taken from the product's own first line, up to its hyphen; nothing else is read from it.
- **The heading's notes.** The doc keeps "the note about where depth comes from" at the top of Temperature at depth. All the screen's notes (what the app does not know) now sit there, since they could not be told apart reliably and the top of the screen is the advisory and forecast.

### Choices the doc left open
- **Sky icon thresholds** (`src/lib/forecast-view.ts`): `RAIN_PCT` 50, `CLOUD_PCT` 70, `PARTLY_PCT` 30. An hour is daylight when its middle falls between sunrise and sunset. Labels: Clear, day; Clear, night; Partly cloudy; Cloudy; Rain likely.
- **Wind scale floor:** `SCALE_FLOOR_MPH` 25.
- **The angler's hours:** `WINDOW_HOURS` 3, starting at the top of the hour the chosen time falls in. The time is placed the way the server places it (first light half an hour before sunrise, morning two hours after, midday halfway, evening half an hour before sunset). Shown on days other than today; today the tick marks now instead.
- **"Wind now"** is the forecast for the current hour, and says so. On another day the field is "Wind, your time"; with neither, "Wind" for the first hour.
- **Peak wind and highest rain chance:** the earliest hour wins a tie.
- **Closed summary for the forecast:** "by 10 PM" when the peak is still to come, "peak … at 3 AM" when it has passed, and nothing when now is the peak.
- **Observed waves** moved under the Waves field with the buoy's name, age and period, and the word "measured". With no forecast waves the measured height is the field's value.
- **One set of rows.** `hourRows` rounds each hour once; the chart, the strip and the table all draw from it, and a browser test compares the three.
- **Station summaries:** the station the engine read, else the nearest, marked "nearest, not used".
- **Section memory:** one `sessionStorage` entry, `conditions-sections`. "Close all" shows while any section is open.
- **Temperature at depth** holds every profile there is (probe, buoy, model), best first, each under a small heading with its source chip.
- **Farther stations** is a Collapsible like the rest, not a `details` row.
- **`marineParagraphs` moved** to `src/lib/marine.ts`, beside `marinePeriods` and `alertOffice`.

## Phase 5, part six: trip history, stats and My data (2026-11-29)

This finishes the trolling log. No migration: the tables were already there.

### Where the spec and the app pulled apart
- **"Trip history with a map of hits" is a plot, not a map.** The lake map is a later piece of the spec, and a tiled map would mean a map service on every phone. The hits are drawn by position on a plain square: north up, a one-mile scale bar, no shoreline or depth. The same hits are listed under it in words. It says "Not for navigation" because the app gives none. When the lake map is built, the hits can move onto it.
- **Personal results are shown, not used.** My data counts what has worked by port and month and says how many more passes each needs. The stage that lets those counts change a setup is Phase 5b and is not built, so the screen says plainly that setups do not change yet.
- **Undo instead of a confirmation.** The spec says nothing destructive without an undo. Removing a pass, reading or note hides it at once and shows "Undo" for 30 seconds (`UNDO_SECONDS`, the same as Fish on). The removal joins the queue only when the time is up or the angler leaves the screen. One removal waits at a time: starting another settles the first.

### Choices the spec left open
- **Bands** are the database's: 10 ft of depth, 0.2 mph of speed (`private.personal_results`). The "best" band is the one with the most hits; among equals, the one that took fewer passes, then the lower one. With no hits there is no best band.
- **A hit** is a fish on, landed or not (outcome hit, landed or lost), as in the trip list.
- **Hours fished** in the stats are line-hours: the time each pass was down, added up. A trip's own "Hours" is start to end.
- **Stats order:** most hits, then most passes, then by name. A pass with no lure recorded is counted under "[type], lure not recorded".
- **"What has worked at this port"** waits for `min_personal_passes` (20) at the port, all months together, as the spec's "after 20 passes" says. My data groups by port and month, which is what the personal results stage will read, and counts toward 20 in each.
- **Months** are taken on the ports' clock (America/Detroit), as the database view does.
- **Editing** sends the whole entry again under its own id, so the server replaces it; nothing else about it changes (position, time, the stored conditions). A pass can change depth, speed, how it ended and species. A reading can change break depth and speed at the ball. A note can change its words and its pin. Edits go through the same offline queue as everything else.
- **History needs a signal.** Trips, stats and My data read the server's copy (`GET /api/log/data`). The trip under way never does. An edit made with no signal waits in the queue and shows at once on the phone.
- **Export** is one CSV (`GET /api/log/export`) with a `kind` column: trip, pass, probe or note. It carries a byte-order mark so spreadsheets read it as UTF-8, and any text cell that starts like a formula is opened with an apostrophe so a spreadsheet does not run a note.
- **One Save per screen:** only one row's editor is open at a time, and its Save is the primary button.
- **Not in this part:** editing or removing a whole trip, changing a pass's lure or times, and a temperature profile's individual readings.

## Data visualization, part A: chart foundation (2026-11-29)

Built from `docs/DATA-VIZ.md`. No screen changed in this part: the pieces are on `/dev/components` only.

### Additions to Waterline, for the owner to add to the design system
- **`viz-1` to `viz-5`**, the sequential ramp, with the values in the doc. They live in `scripts/viz-tokens.json`, not in `design-system/waterline/`, because that folder is a copy and is never edited. `npm run tokens` writes them into `src/styles/tokens.css` beside Waterline's own, and Tailwind has them as `viz-1` … `viz-5`.
- **The hatch for a small sample:** a 6px stripe at 45° of the mark's own colour and `surface-2`. `.viz-hatch` (with `--hatch`) on an HTML cell, `HatchDefs` as an SVG pattern. Waterline had no hatch of its own to reuse. A small sample is also drawn one ramp step lighter.
- **Chart classes** in `globals.css`: `.viz-frame`, `.viz-plot`, `.viz-tap`, `.viz-pill`, `.viz-cell`, `.viz-row`, `.viz-track`.

### Choices the doc left open
- **Charts are drawn at their real width.** Each chart measures itself and draws its SVG in real pixels, so axis text is 12px on any phone and is never scaled down with the drawing.
- **Tap to read takes the whole plot.** On Bars and Line one transparent surface covers the plot and reads the mark nearest the tap, so the target is the plot itself and bars can stay thin with 2px gaps. RangeBars take a 48px row each; HeatGrid cells and RankedBars rows are buttons at least 48px tall. Arrow keys step through the marks and Escape closes, so nothing needs a pointer. The label is announced to a screen reader.
- **One label at a time, per chart.** A second tap on the same mark, a tap outside the chart, or Escape closes it.
- **RankedBars is its own piece.** The doc's `Bars` covers vertical and horizontal. Horizontal ranked bars print a sentence over each bar, so they are HTML rows, not SVG. Tapping a row shows its exact figure under it.
- **Meter is not tappable.** It is one ratio and prints its figure beside its name, so there is nothing more for a tap to show.
- **Emphasis marks carry a `lume-edge` outline.** In Day, `lume` is pale against the panel (1.3:1); the edge is what is seen. The contrast script checks the edge, not the fill.
- **Contrast bars for marks** in `scripts/contrast.mjs`: `viz-1` at least 2:1 on `surface-2` (the doc's figure), `viz-3` to `viz-5` and `ink-3` at least 3:1, neighbouring steps at least 1.15:1 apart, and the words inside a bar (`lume-ink` on `viz-3`, on `viz-4` in Red light) at AA.
- **Ticks:** steps of 1, 2, 2.5 or 5 times a power of ten, never more than five; a fixed step where an axis has a stated one. The unit sits above the top tick.
- **Line:** a lone reading between two gaps is a dot. The latest value is an `ink` dot with its figure; the one marked point is `lume`. The draw-in is 200ms and off under reduced motion.
- **The component test page in the browser tests.** The page answers 404 in a production build unless the server is started with `DEV_GALLERY=1`, which only the Playwright run does, so tap targets can be measured in a real browser. The rule is `galleryAllowed` in `src/lib/dev-gallery.ts`, with a unit test in place of the old browser test. Netlify never sets the variable.
- **Not in this part:** the sparkline (Part C) and tapping a column to open a trip (Part D).

## Data visualization, part B: the result (2026-11-29)

### Where the doc and the app pulled apart
- **The ZoneBar left the setup cards**, as the doc says, and the water column replaces it. The server still sends `temp_bands`; nothing draws it now. The component stays for the log.
- **"Depth's source is said once" is now twice.** An earlier rule and test had the depth's source in one place, beside the confidence chip. The doc asks for a source line under the water column ("Depth from month defaults."), so it is said there as well.
- **Two lure types at the same depth cannot stack.** The doc's stacked column works when ranges only meet. The two-type golden scenario (G11) has both types at 50 to 90 ft, so they sit in two lanes, as the doc's overlap rule says. A long name in a narrow lane takes a line per word.
- **"▲ TOP PICK" under the bar** is drawn under it when nothing sits there. When another bar starts right below in the same lane, it goes inside the bar's foot in `lume-ink`.
- **Variation B (sonar style) is not built.** The two-zone version is, as the doc says to unless the owner asks for B.

### Choices the doc left open
- **Which profile is drawn:** the one the depth came from. The angler's probe when it set the depth, a buoy's string at level 1, the lake model's sample point at level 1m. Otherwise none, and the source line says where depth did come from (month defaults, a recent fishing report, the break depth you gave, the lure depth you gave).
- **The break:** the model's range; the probe's break depth; for a buoy, the steepest drop in its readings (the same figure the Conditions chart shows). A single depth is drawn as one thin band and one dashed line.
- **One bar per lure type** runs from the shallowest to the deepest of that type's setups, so it matches the card.
- **Depth ticks** every 30 ft (`DEPTH_TICK_FT`), doubling when that would pass five ticks. The chart ends at the first tick past the deepest setup or break; a profile that runs deeper is cut there, read off between its two readings.
- **Temperature axis** runs between round tens that hold the profile.
- **The zones' widths:** the lure zone is 116px, or 52px a lane when that is more, so every lane can be tapped; the temperature zone takes the rest.
- **Bar labels avoid the break lines:** where a dashed line would run through a bar's words, the words start under it.
- **Tapping a lure** shows its depth range and line count and scrolls to its card.
- **Speed by lure type** shares the panel with the water column. Its band is the engine's whole-spread speed, not worked out again on the phone.
- **The evidence meter** counts a reason under every tag it carries, so a reason tagged Science and Lore counts for both. Its title is "What these reasons rest on".
- **RangeBars never prints two equal ticks:** a step finer than the digits shown is widened.
- **Screenshots** are taken by the browser tests themselves when `SHOT_DIR` is set, so they show the same pages the tests check.

## Data visualization, part C: Conditions (2026-11-29)

### The cache check the doc asked for
- **The cache keeps enough history for every source.** Each refresh stores the last 72 hours from NDBC, Seagull and NWS stations (`KEEP_HOURS`), rows are pruned after 7 days, and the request already read 72 hours for the wind rule. So 48 hours per station needed no new fetching. The request path still reads only the cache.

### Where the doc and the app pulled apart
- **The wind strip is two rows of 24 on a phone.** Forty-eight cells in one row are under 7px each at 390px, too narrow for an arrow. It is one row of 48 from 720px up. Oldest is still first.
- **The strip's fill follows the rule, not the sentence's "used" flag.** Filled hours are the ones from the north or east, whether or not the trip is near enough for the wind rule to use them. The strip shows for a trip days away too; the summary still says when it was not used.
- **A station row is now a button** that opens the station's card, so its chips and readings are inside one large tap target.

### Choices the doc left open
- **New fields on the conditions response:** `readings[].trend` (the last 48 hours by the hour, oldest first: water temperature, wind speed and direction, wave height, in display units) and `wind_strip` (the station the 48-hour line names, with each hour's direction and mean speed). An hour with no reading is left out, and each field keeps its own gaps.
- **An hour's value** is the newest reading in that hour, field by field, across every feed merged into the row.
- **Sparkline:** 96 × 28px, the main reading only, drawn when there are at least two readings. A line is not joined across a missing hour. A flat line sits mid-height.
- **Station card:** wind speed, wave height and water temperature, each its own chart, drawn only when the station reported that reading at least twice. The card replaces the Conditions sections until "All conditions" is tapped; folded and open sections are as they were left.
- **Break trend:** one break a day from today to `forecast_horizon_days`, each read within three hours of the trip's time of day so the days compare like with like, at the sample point in use. A day with no profile near that hour is left out. A day whose water does not cool with depth is a gap in the line. The band is the model's own range, one layer thick. Shown with two or more days.
- **`break_trend` on the model view** comes from one extra cache query that reads break depths only, not profiles.
- **The wind sentence** stays as the section's summary and is not repeated under the strip. The count under the strip adds the hours missing.
- **Axis labels** at either end of a chart are kept inside it.
- **Not built:** the station card for stations with nothing charted shows one plain line.

## Data visualization, part D: your log (2026-11-29)

### Where the doc and the app pulled apart
- **Nothing kept the `personal_results` view up to date.** It is a stored summary (a materialized view), and only a test ever refreshed it, so reading it as the doc asks would have shown old counts. The sync now refreshes it whenever a pass is saved or removed. That rebuilds every angler's summary on each sync, which is fine at this size and would need another approach (a per-angler refresh, or a plain view) with many anglers. Flagged for the owner.
- **"The stage's own selection" does not exist in code yet.** The personal results stage is Phase 5b. D1 counts as the build spec says the stage will select: passes at the port and its neighbours, within one month either side of today. The stage also narrows by depth band once it has a setup; a progress meter has no setup, so it counts before that step.
- **No threshold says how far a neighbour is for personal results.** `report_neighbor_miles` (30) is used, the only neighbour distance the thresholds table has. The owner may want one of its own.
- **Tapping a column cannot both read it and open its trip.** The charting rules say a tap shows a label and a second tap closes it. So the first tap on a season column reads it, and a button under the chart, "Open the trip on Oct 14, 2026", opens it.
- **"Your own results count here" is said before anything uses them.** The doc's words are kept on the meter. A line under the meters says plainly that setups do not change yet.
- **"Best" and "works" below the threshold.** The Stats screen's port panel was titled "What has worked at …" before 20 passes, and a line said "no best depth or speed". Below the threshold the title is now "At …" and the line "no depth or speed to name". The D3 sentence always says "Most hits", never "best".

### Choices the doc left open
- **Where the charts are:** D1, D2 and D3 on My data; D4 on the log's home screen, over the trip list (the app's trip history); D5 on a trip's screen, above the hit plot.
- **D2 and D3 read the view's rows** for the signed-in angler (`loadPersonalResults`), and sum them on the phone by the chosen port and month. A database test and a browser test compare the charts with the view.
- **D2's order** is hits per hour, then hits, then name. A lure type with no time logged has a rate of 0.
- **D3's colour** is each cell's hits per hour as a share of the highest cell's, on five steps. A small sample is one step lighter as well as hatched. The sentence names the cell with the most hits; among equals, the one with fewer passes.
- **Passes with no depth or speed** are in D2 and left out of D3.
- **D4** shows trips that have passes, oldest first, in the phone's time zone.
- **D5:** rows in the order the lines first went down; a pass's lure name is printed inside its bar only when it fits; a hit is placed at its hit time. The probe band is 48px so it can be tapped; each row is 48px and reads the pass nearest the tap. The landed dot is `lume` with a `lume-edge` outline and the lost ring is `lume-text`, so both show in Day.
- **The old per-port-and-month "passes needed" lines** on My data are gone; the meters carry that now.
- **Screenshots** for the pull request use a sample log of six trips, seeded on this machine only.

## Phase 5b: personal results (2026-11-30)

The engine's last stage. It re-orders what the rules already allow, using the signed-in angler's own passes. G19, G20 and G21 are golden tests in `packages/engine/test/personal.test.ts`.

### Where the spec and the app pulled apart
- **"The conflict appears in admin" has no admin screen to appear in.** Admin is Phase 6. A conflict (hits on a finish a rule excludes) is kept in a new table, `rule_conflicts`: one row per rule, finish, angler and port, with the newest counts, readable by the owner only. The admin screen will list it. The angler sees a note with the counts on their result.
- **The stage does not read the `personal_results` view.** The view is grouped by calendar month, and the spec's step 1 is "within one month either side of the trip date", which a month-grained summary cannot answer. The stage reads the angler's passes directly and bands them the same way (10 ft, 0.2 mph). The log's charts still read the view.
- **The language model never sees the angler's log.** The spec says to attach a reason tagged Your log that states the counts. The engine writes that sentence, counts included, and the server attaches it to the explanation in code, after the model's words have been checked. So no prompt changed and no evals are owed for this phase.

### Choices the spec left open
- **"Within one month either side of the trip date"** is 31 days either side of the date's day of the year, in any year, since a season repeats. A trip next July reads this July's passes. The progress meters on My data now count the same way.
- **Neighbours** are ports within `report_neighbor_miles` (30). There is still no separate threshold for it.
- **"In the same depth band"** is the 10 ft bands the setup's depth range touches: a 50 to 70 ft setup reads passes from 50 up to, not including, 70. A pass with no depth logged is not counted.
- **An option** is a finish the rules ranked for a lure type in the spread. If no logged finish has enough passes, the stage works by lure type instead, among the types in the spread. A lure is not an option of its own: a colorway already belongs to one lure.
- **The best option** has the highest hits per hour among options with at least `min_option_passes`; ties go to more hits, then more passes. It must have at least one hit.
- **"Beats the rule-ranked first choice"** compares hits per hour. The first choice is counted with whatever passes it has, and when the angler has never logged it, the reason says so.
- **Moving to rank 1:** the option's lure type moves to the top of the list, and every lure type keeps its number of lines. Within the type, the chosen finish takes the first line; if it was not on a line, the others move down one and the last gives way.
- **A lure type that did not fit on the lines is not brought back**, however well the log did with it. Only types already in the spread are options.
- **Speed:** the angler's best 0.2 mph band, with at least `min_option_passes` and one hit, replaces the spread speed only when the whole band lies inside the rules' range. Each setup's own speed range is trimmed to it. A band that sticks out either side changes nothing.
- **When the stage runs and the rules' order stands**, the result says so, and when the log agrees with the rules' first choice it gives those counts.
- **Under `min_personal_passes`** the result says how many passes it has and how many more it wants, for an angler who has logged any. An angler with none, or not signed in, sees nothing about a log.
- **A result the log changed is the angler's alone:** its cache key carries their id, so its words are never shared. The passes themselves are not stored with the recommendation.
- **"Your log" is the engine's fourth tag** (`TAGS`), and a rule cannot carry it (`RULE_TAGS`).
- **Not built:** a note when the log contradicts a lure type the rules dropped, and the admin list of conflicts.

## Phase 6, part one: admin shell, rules, thresholds and rule conflicts (2026-11-30)

Phase 6 is split into parts, one pull request each, as Phase 5 was. This part meets the phase's acceptance ("Owner can disable a rule and see the change in the next recommendation without a deploy"). Still to come: the rule edit form with version history and the test panel; catalog, port and station editors; the report review queue; the model error view; photo permissions; shop links; the accessibility pass.

### Where the spec and the app pulled apart
- **The default number of lines was stored under two names.** `default_lines` is what the engine reads; `lines_default` only labelled the value on screen. Editing one in admin would have left the other behind. `default_lines` is kept, the server reads it for the label too, and a migration removes `lines_default` (carrying over the owner's value first, if only that one had been changed).
- **A rule has no name.** The list shows each rule in the words the angler reads when it fires (`REASONS`), and its source note in the detail panel. Rules with no such sentence show their source note.
- **Meridian and Waterline share token names** (`surface-1`, `border`, `radius-sm`, `space-4`). Meridian's tokens and classes are generated into `src/styles/meridian.css` scoped to a `.mr` wrapper that only the admin shell renders, so neither system can leak into the other. A browser test checks that Meridian's accent does not exist on an angler screen. Its theme is `data-mr-theme` on that wrapper, separate from the angler screens' `data-theme`.

### Choices the spec left open
- **Who the owner is:** a row in `app_admins`. There is no screen to add one: it is added in the database, once. Every admin API route checks the sign-in token and that table before doing anything; signed out answers 401, any other angler 403.
- **Where it lives:** `/admin`, linked from nowhere on the angler screens, and marked not to be indexed.
- **What can change in this part:** a rule's on or off, and a threshold's value. A change to a rule bumps its version. A threshold keeps its shape: a range stays a range, a number a number.
- **No deploy needed** because the ruleset is read from the table on every request; nothing caches it.
- **Undo, not confirm:** turning a rule off shows a toast with Undo, as Meridian asks. The row changes at once and is put back if the save fails.
- **Rule conflicts** are summed by rule, finish and port, with how many anglers, never which.
- **Keyboard:** ⌘K or Ctrl K opens the palette (go to a screen, open a rule by code, switch theme); J and K or the arrows move through rows; Enter opens; Esc closes; / filters; E turns the focused rule on or off. Single keys are off while typing.
- **Layout:** Meridian's shell: 240px sidebar, 44px top bar, 36px rows, 360px detail panel. Under 1024px the panel covers the content; under 768px the sidebar is a drawer.
- **Fonts:** Inter and JetBrains Mono from `@fontsource`, loaded by the admin layout only.
- **The admin browser tests run alone, after the rest,** in their own Playwright project at 1440px: they turn rules off and change thresholds that every other test's recommendations read.

## Phase 6, part two: the rule editor, version history and test panel (2026-11-30)

### Choices the spec left open
- **What can be edited:** a rule's priority, evidence tags, source note, its condition ("when") and what it recommends. Its code and stage are fixed: rule codes are cited in reasons, tests and stored recommendations, and a rule's stage decides how its "recommends" is read.
- **The condition and the recommendation are edited as JSON.** The spec says "edit form" and does not ask for a visual condition builder. JSON that does not parse is caught on the screen; a condition the engine cannot read is refused by the server against the engine's own schema, with the allowed operators named. "Recommends" is checked only to be an object, as the engine's schema does: its keys differ by stage.
- **A condition that reads a threshold that does not exist is refused.** The engine would skip such a rule without saying so.
- **Version history** is a new table, `rule_versions`: what the rule was after each change, the kind of change (edited, turned on, turned off, restored), who made it and when. History starts with the first change made in admin; that first change also keeps the rule as it stood before, so nothing from the seed is lost.
- **Restoring** makes the old contents a new version. Nothing in between is removed.
- **Saving something identical** is not a new version.
- **The test panel** runs a sample the owner types (date, sky, clarity, wind, where, break depth, lines) through the engine with the saved rules. It reads no live data and saves nothing. It says whether the rule being looked at fired, and when it did not, the engine's own reason. With unsaved edits it runs the draft beside the saved rules and says whether the spread changes. A break depth stands in for a measured profile (level 4); with none, month defaults (level 5).
- **The sample is always the east shore**, as the app has only Michigan-side ports.
- **Not in this part:** creating or deleting a rule, editing a threshold's note or unit, and a side-by-side diff of two versions.

## Catalog seed job and photo storage (2026-11-30)

Built so the real catalog and its pictures can go in the moment the owner supplies an approved file. No real catalog data was written here: `seed/catalog/example.catalog.json` is a made-up maker.

| Choice | What was chosen | Why |
|---|---|---|
| The file | One JSON file, `seed/catalog/catalog.json`: patterns, then makers with their models, sizes, colors, part numbers and photos | The spec says steps A and B come from a file the owner approves and names no format. One file is one thing to approve |
| Approval | The file carries `approved: { by, on }`. Without it the job only checks and prints | The spec's rule that nothing is collected or loaded without the owner's say |
| Fetching | Only the photo links written in the file, one request each, no retry, no following of pages | "Fetches only URLs in the owner-approved seed file, no crawling" |
| Running twice | Makers, models, sizes, patterns, colors and part numbers already in are left alone. For a color already in, only the page link, the date checked and "discontinued" are updated. A photo already on file, by where it is stored or by its link, is not fetched again | The spec's "re-running creates no duplicates", and so the owner's corrections in the admin are never overwritten by a re-run |
| Color names | Each is read with `parseColorName` against the file's own patterns. `pattern` and `base_color` in the file override what the name gives, and mark the color as parsed | The maker's name stays untouched; the owner can correct a reading without an admin screen |
| Pattern review | A pattern given a `base_color` in an approved file is stored as reviewed | The owner looked at it when approving the file |
| Photo rights | `own` is owned. A maker's photo is "permission granted" when the maker has `photo_permission` in the file, otherwise unverified. A retailer's is unverified and must name the retailer | The four statuses in the spec. "Permission requested" is set by hand later, in the admin |
| Sizes | 96, 320 and 1024 px on the long edge, WebP at quality 82, never enlarged. All three files are always written | The sizes the photo reader already asks for |
| What is accepted | JPEG, PNG, WebP, AVIF or GIF up to 20 MB. Anything else is reported and skipped; the rest still load | A link that returns a web page or an SVG must not be stored as a photo |
| Where photos live | `lure-photos/catalog/<maker>/<model>/<color or _model>/<size>.webp`, in a public bucket limited to WebP and 2 MB a file | Readable names; the reader builds the same address |
| Angler photos | Not stored in this bucket. They will need a private bucket of their own | A public bucket can be read by anyone with the address |
| The storage key | `SUPABASE_SERVICE_ROLE_KEY`, read only by the seed command, never by the app | The app has no need to write photos |
| Running it | `npm run db:seed:catalog` (check only), `-- --apply` (write), and a "Seed catalog" GitHub workflow run by hand on `main` | The owner can load a file without a computer set up for it |
| Placeholder lures | Left as they are. The file adds beside them | Rules and logged passes point at them. Retiring them is a separate step, once the real catalog is in |

| Unverified sizes | `verified: false` on a size and `colors_in_every_size_verified: false` on a model are kept in the file and printed by the check. The database has no column for them | The owner gathered sizes from product pages and asked for them to be marked. The engine already offers every color of a model in each of its sizes, so there is no pairing row to flag |
| Larger photos | A photo may carry `larger_url`. The job tries it once and falls back to `url` on any failure. `source_url` on record stays `url` | The owner asked to try bigger copies and keep them only if they load. This session's network cannot reach the photo sites, so the try happens when the job runs |

Not tested against the live storage service: the upload call follows Supabase's documented address and headers, and the first real run is its test.

Left out: the admin review queue for color names, shop links, UPCs, and the angler's private photo bucket.

## Waterline 2, part A: ember, sky colours and glass variables (2026-11-30)

Variables only. Nothing on any screen uses them yet.

| Choice | What was chosen | Why |
|---|---|---|
| Ember | Read from `design-system/waterline/tokens.json`, like every Waterline colour, and exposed in Tailwind as `ember`, `ember-ink`, `ember-text`, `ember-edge`, `ember-soft` | The doc says ember is Waterline's own. It reached the repo by copying the owner's artifact again, never by editing the copy |
| Where sky and glass live | `src/styles/waterline-additions.css`, written by hand, loaded after `tokens.css` | The doc's choice. `scripts/viz-tokens.json` stays as it is for the chart ramp |
| Sky colours pointing at tokens | `sky-cloud`, `sky-cloud-fill` and `sky-rain` are `var(--ink-2)`, `var(--surface-3)` and `var(--sonar)` in every theme | They follow the theme and add no new colour |
| Sky contrast | `sky-sun`, `sky-moon`, `sky-cloud` and `sky-rain` are checked at 3:1 on `surface-2` in all three themes. `sky-cloud-fill` is not checked | The cloud's body sits inside its own outline; the outline is the mark |
| Turning glass off | Three override rules after the themes set Night's glass variables to the flat values. Glass is not made conditional on the media queries | A browser that doesn't know `prefers-reduced-transparency` (Safari and Firefox today) ignores an override and keeps the glass. A condition it didn't understand would have turned glass off on every iPhone |
| Flat Night | The same expressions Day and Red light use: `surface-2` panels, `surface-1` inner cards, `border` edges, no blur, `bg` for the scene | The doc's list. So the override rules change nothing in Day or Red light |
| Design lint | `waterline-additions.css` is allowed raw hexes, and a test names the twelve it may hold. Waterline's `sky-sun`, `sky-moon`, `sky-cloud` and `sky-rain` are let through the rule that bans Tailwind's default `sky` palette | Without the second, `fill-sky-sun` would be refused in Part B |

For the owner's Waterline artifact: the five sky colours, the twelve glass variables and the Night scene are additions to add there. Once they are, the entries here come out of `waterline-additions.css`.

## Waterline 2, part B: glass classes, the top bar, ember marks and sky icons (2026-11-30)

| Choice | What was chosen | Why |
|---|---|---|
| Where glass rules apply | The three glass classes are written for Night only. In Day and Red light a glass class does nothing and the element keeps the look its own Waterline class gives it | A neutral chip is `surface-3` today and a secondary button has a 2px `border-strong` edge. A glass class that painted `surface-2` and a 1px `border` in Day would have changed them, and the doc says Day and Red light look exactly as they do today |
| Night with glass off | The same rules, with every variable flat: `surface-2` panels, `surface-1` inner cards, `border` edges, no blur, no sheen. The glass radii (28, 20, full) stay | The doc lists the flat surfaces and says nothing about radius |
| The sheen | A `::before` at `z-index: -1` inside the surface's own stacking context | Over the fill and under the words, so it never films the text |
| Extra variables | `--glass-sheen`, and seven `--topbar-*` variables that make one `.wl-topbar` rule a full-width bar in Day and Red light and a floating pill at Night | Glass turns off through variables alone, so the top bar's shape has to be variables too |
| Top bar height | At Night the pill's edge is an inset shadow, so the bar is 56px tall with its edge. Day and Red light keep their 1px hairline under the bar | The doc says 56px tall |
| "It stays sticky" | The bar is not sticky today. It is sticky at Night only | A floating pill that scrolled away would lose its point. Day and Red light keep today's bar, as the doc says |
| Small labels on inner glass | `.wl-label` and `.wl-unit` inside `.wl-glass-inner` are `ink-2` at Night | The doc's rule, applied in one place so no screen can forget it |
| The contrast check | Hides the words, photographs each line's own box on inner glass over the scene, and takes the brightest pixel | The card's top highlight and edge are brighter than anything text sits on |
| Thunderstorms | `skyIcon()` reads an optional `short_forecast` on the hour. The forecast panel does not carry it, so the storm icon never shows yet | The doc: skip the rule, add no API call |
| Showers | Daylight only, 30 to 49% rain, under 70% cloud. At night the same hour is `night-partly`, or `moon` under 30% cloud | The doc's rule 3 says "in daylight" |
| Sky labels | "Clear, day" became "Clear" and "Clear, night" became "Night, clear" | The doc's table. These are the only words that changed |
| Sky key icons | Decoration (`aria-hidden`) beside their words. In the hour strip each icon is an image with its label | A label on both the icon and the words would be read twice |
| Where the sky key sits | Straight under the hour strip. The chart's legend arrives in part C and will sit above it | The doc places it under the legend |
| Your log chip | Waterline's own `.wl-chip-ember`, on the result's evidence tags and personal results line | It was a lume chip. Ember is "yours" |
| Ember marks | `.wl-ember-dot`, `.wl-ember-bar` and `.wl-ember-underline` in CSS. `tests/ember-usage.test.ts` also refuses ember as any other background, border, outline or shadow in a stylesheet, and as an SVG stroke | The doc's test greps class names; this covers the other ways ember could become a fill |

## Waterline 2, part C: the screens (2026-11-30)

**Where the app differs from the doc's Forecast board.** C1 describes a Forecast panel the app does not have: a "During your time" card with three fields, a wind chart drawn as a line over a gradient area with direction dials and dashed grid lines, and a "Forecast · NWS" source pill under the title. The app's Forecast, built from `docs/CONDITIONS-VIEW.md`, has four summary fields, a bar chart with direction arrows and no grid lines, and no source pill. The doc also says nothing moves and no number or word changes. So glass, ember and the legend were applied to the Forecast as it is, and the pieces that would mean redrawing it were left for the owner to decide.

| Choice | What was chosen | Why |
|---|---|---|
| Not built from C1 | The "During your time" card, the line-and-area wind chart, direction dials, dashed grid lines, and the "Forecast · NWS" pill | Each would replace or add content, which this doc rules out. See above |
| "Your time" pill | Under the Conditions title, a glass pill with an ember dot and the hours ("Your time 12–3 PM"), shown when the day is not today | Today the screen follows the clock and has no chosen hours. The hours are the three the chart already marks |
| "Your time" on the chart | A 3px ember bar along the top of those hours with "YOUR TIME" in `ember-text` under it, in every theme. Behind them, white at 5% at Night and nothing in Day and Red light | The doc replaces the `lume-soft` band. A white wash would not show on a white panel |
| Legend | Under the chart, listing only the marks on it: Your time, Now, Night | Today there is no "your time", and a summer day may have no night hours |
| The NOW card | At Night it alone has the lume edge (85%), a 3px soft ring and a lume time label. A card that is the start of the angler's time has no lume edge at Night; its hours carry the ember underline | The doc: only NOW is lume. Day and Red light keep today's lume-text edge on the focus card |
| How panels became glass | `Panel`, `Collapsible` and `MutedPanel` carry the glass classes themselves, so every angler screen is covered at once, the log's screens included | The doc says every other angler screen |
| Swaps inside glass | One set of Night-only rules: header strips and `bg-surface-1` bands to `--glass-strip`, hairlines and `border-border` to `--glass-hair`, the gauge and meter tracks to `--glass-track`. Chart grid lines read `--glass-hair` directly | In Day and Red light those variables are the tokens they replaced, so nothing changes there |
| Chart grounds | `--glass-night` for night hours and a new `--glass-day` for daylight: transparent on glass, `surface-2` flat. `--glass-yours` is the lift behind the angler's hours | The doc: daylight hours get no fill at Night |
| Glass controls | Secondary and danger buttons, neutral and source chips, the selects, the collapse chevron's circle and "Show as a table". Chips with a status colour keep their own fill | The doc's list. "Used for water" keeps `lume-soft` |
| Not made glass | Choice tiles, day buttons and text inputs | The doc names selects and secondary buttons. These keep Waterline's solid controls |
| Small text on glass | Everything Waterline sets in `ink-3` (labels, units, ranks, quiet lines) is `ink-2` on glass at Night, on panels as well as inner glass | The doc expected `ink-3` to pass on a panel. Measured over the scene where the sheen is brightest it was 4.45:1, under AA |
| Ember marks in Day | The owner's `ember` is 2.9:1 on a white panel and 2.6:1 on `surface-1`. The contrast check allows 2.5 for the marks | No mark carries meaning alone: each sits beside its words, which are `ember-text` and pass as text. **For the owner:** a darker Day ember for marks would clear 3:1 |
| The scene | On `body.wl` | Waterline's own `.wl` class paints the page `bg`, and would have covered a rule on `body` |
| Screenshots | `docs/waterline-2/`: five screens at 390px and 1440px in three themes | The doc's acceptance list |

## The Forecast board (2026-11-30)

The owner asked for the Forecast panel on the canvas board "Forecast · liquid glass, less orange" to be built, after part C left it out. The board was read from the canvas. This replaces the bar chart from `docs/CONDITIONS-VIEW.md`.

| Choice | What was chosen | Why |
|---|---|---|
| Wind chart | One smooth line in `viz-5`, 2.5px, over an area that fades from `viz-5` at 45% to `viz-1` at 5%. In every theme | The board. One colour still: the chart shows the numbers and rates nothing |
| The curve | Each stretch is held between the two readings it joins, so the line never rises above a forecast value or dips below one | A looser curve would draw winds nobody forecast |
| Direction | Every third hour, a 22px dial with the arrow in it and the compass point under it | The board. They replace the bare arrows |
| Grid lines | Dashed, at round numbers under the top of the scale, each with its number. White at 12% at Night; `border` in Day and Red light | The board gives the Night value |
| Dials off glass | `surface-3` with a `border-strong` edge in Day and Red light | The flat equivalents of white at 8% and 18% |
| Chart title | "Wind by hour · mph" on the left and "Peak 14 at 11 PM" on the right. The peak comes from the same summary as the Peak wind field | The chart rounds each hour, so three hours can tie; the field knows which is highest |
| "During your time" card | Shown when the angler chose hours (a day that is not today). Wind, Waves and Rain as the range across those hours | Today the app reads the clock and has no chosen hours, and "Wind now" already answers it |
| The card's sub-lines | Wind: the compass point, or "SW turning W" when it changes across the hours. Waves and Rain: "Steady" when the rounded number does not change, otherwise "Highest at 9 AM" | The board's "Rises after 8" could not be worked out from its own numbers by any one rule. These say only what the numbers say |
| Section summary | With chosen hours, the Forecast header reads "Your time: 10–14 mph SW, waves 2 ft". Today it is unchanged | The board |
| The four summary fields | Kept as "Wind now", "Peak wind", "Waves" and "Rain". The board says "Waves today" and "Rain peak" | Their sub-lines already say "for the day" and "highest chance" |
| Source pill | "Forecast · NWS", an outline chip with a sonar dot, under the title beside "Your time" | The board |
| The NOW card | Its label reads "NOW" in place of the hour; a screen reader hears "Now, 10 AM, the current hour" | The board |
| Text sizes | The chart's words are HTML at 12px and 13px over the SVG, not SVG text at 10 and 11px as drawn on the board | Waterline's floor for text is 12px for labels and 13px otherwise |
| Not built | The board shows "Your time" and "Now" on the same day. The app has chosen hours only on days that are not today | That is how the questions work today, and changing it is not a styling change |

## Waterline 3, part A: glass in Day and Red light (2026-11-30)

| Choice | What was chosen | Why |
|---|---|---|
| Red light's sheen | The bright corner is `rgb(255 122 107 / .08)`. The doc gives `.14` | **Differs from the doc.** A card on a panel stacks two sheens in its top-left corner. Drawn at `.14`, small `ink-2` text there measured 4.23:1, under AA; at `.08` it measures 4.62:1. The doc's own rule is AA in all three themes |
| How the rules reach every theme | The Night-only guard became `:root`, so each glass rule is still stronger than the app's utility classes and the styles in `globals.css` | With no prefix, an hour card's own class or a select's `bg-surface-2` would have painted over the glass |
| Day's rim | The inner part is an `::after` under the words; the outer 1px line is added to each surface's box-shadow. Both are written for Day alone | The doc asks for an outline, which would have replaced the keyboard focus ring on a glass button. And an empty rim layer at Night still moved a few pixels of gradient by one level, which the doc's "pixel-for-pixel" rules out |
| Content above the sheen | The sheen and the rim sit at `z-index: -1` inside each surface's own stacking context | The same result as lifting every child, with no rule on the children |
| Accent text on Day glass | Rules on the text classes (`text-lume-text`, `text-sonar`, `text-ember-text`, the quiet button, "Show as a table", the NOW card's label) read `--on-glass-*`. The tokens are not redefined inside glass | Redefining `--sonar` inside a panel would also have changed fills that use it, and the doc says fills keep their Day colours |
| The on-glass variables at Night and in Red light | They are the tokens themselves | So one set of rules serves all three themes |
| The NOW card | Its edge and ring read `--now-edge`: `lume` at Night and in Red light, `lume-edge` in Day | The doc |
| Glass off | One block of flat values serves all three themes, because each value is an expression over that theme's own tokens. The glass radii stay | "Falling back to that theme's flat surfaces" |
| The flat top bar | With glass off it is the full-width bar on `surface-1` again, with its hairline | That is what those themes had before |
| A pressed glass control | `--glass-track` | It was a white wash, which does nothing on Day's white glass |
| Contrast check, on paper | `scripts/contrast.mjs` blends the panel at its lower stop over the scene's darkest glow in Day and brightest at Night and in Red light, then inner glass and a control over that. It leaves out the sheen and the blur | The doc's method. Its Day figures match the doc's table: 4.80, 5.14, 4.78 and 6.20 |
| Contrast check, as drawn | The browser check photographs what is behind each line of text, only where the letters are, and takes the worst pixel: brightest behind light text, darkest behind dark | The paper check cannot see the sheen. This is the one that caught Red light |
| "Night is pixel-for-pixel unchanged" | Checked by photographing the code on `main` and this branch the same way and comparing every pixel: all ten Night screenshots are identical | The WATERLINE-2 screenshots could not be the reference: they caught icons mid-fade and the hour strip at another scroll position, and full-page captures sometimes left a frosted surface unpainted |
| Screenshots | The window is made as tall as the page and photographed whole, with fades off and strips at their start | The steadier capture this needed |

## Waterline 3, part B: the desktop dashboard (2026-11-30)

| Choice | What was chosen | Why |
|---|---|---|
| Where it applies | The Home step, once it holds a result with a setup, on a window at least 1024px wide. The doc calls it the Quiz's `questions` step | The result lives on Home; `questions` is the screen for changing answers. Out of season, the questions screen, Conditions and the log keep the phone column |
| How the switch is made | A media query read in the browser picks one layout to draw. The phone's top bar is hidden by a rule that applies only while the dashboard is up | Drawing both and hiding one would have put two `h1`s and two of every control on the page |
| What goes under the rows | The day strip, the date field and Refresh in one 12-column card; each question panel as a 4-column card; then the rest of the phone result (the summary, notes, speed by lure type, the setup cards at 4 columns each, Left out, reports, tips, Good to know) on the same columns | "Don't hide anything that's on the phone result. If something doesn't fit the rows above, add it under them" |
| Advisories | In the card beside the forecast, as the doc says, and not also above the header | Each thing appears once |
| The plan row's columns | The plan is 4. Lure tiles are 2 each, or 4 for a single lure type. Break is 2. Water fished is 2 when two columns are left. With four lure types there is no room for Break either | The doc's cases, as one rule that always sums to twelve |
| Water fished with no model | The tile is left out and Break takes its two columns | **Left out when the data is missing:** the water's depth at the chosen point comes from NOAA's lake model. With no model run there is no such number, and the doc says to leave a tile out, not invent one |
| Break with no profile | The tile shows a dash and "No temperature profile to read a break from." | A break the angler typed is theirs, not a reading; the phone shows it only as a source chip, and so does the plan card |
| Depth bars | From 0 to the water's depth, or to the deepest lure or break when that is deeper or the water's depth is not known. The end is labelled with that number | A bar must hold what is drawn on it |
| Tile numbers on narrow tiles | The number never wraps. At 1024px a tile is about 100px inside, so the unit drops to the line under the number, whole | Rule 7: numbers use `nowrap`. "60–80 FT DOWN" at 36px does not fit on one line there |
| "Next 4 hours" | The four hours from the top of the current hour, when the day is today. Wind, waves, rain and air as the range across them, with the same sub-lines as "During your time" | The doc names the card; these are ranges of numbers the hour strip already shows |
| Air | A range and "Highest at 1 PM", like rain | The doc adds Air to the card |
| Why the app thinks so | Every reason once, across lure types, in the order the phone gives them. The counts by kind are of those reasons. "All 8 reasons" opens the rest in place | The phone gives the counts per lure type; the dashboard has one card |
| Station · 48 hours | The station the result took the water from, else the one it took the wind from. Rows only for readings that station has | "The station the result used". A wind-only station has one row |
| The station's trend | A new chart piece, `TrendSpark`: 56px tall, tap or arrow keys to read an hour, "NO DATA" in a gap of more than six hours | The phone's sparkline cannot be read by tap, and the doc says every chart can |
| Forecast rows | Sky, Rain %, Waves ft and Wind mph, one value an hour. The rain row prints the number without its sign, since the row's label carries it. Waves has a row only when a source gave waves | At 1024px an hour is about 20px wide |
| Start a trip | A link to `/log?start=1`. The log remembers the wish on the device for 30 minutes, opens Start trip once the angler is signed in, and tidies the address | The doc. A sign-in can come back in another tab, so the address alone would lose it |
| The rail's foot | The theme button, then the status light, then the time the data was updated | The status light shows only when something is wrong, as in the phone's top bar. The time is always there |
| The rail on a long page | Its glass runs the content's full height, as the doc says. What is in it stays in view as the page scrolls | Otherwise the theme control would be a long scroll away |
| App mark | A small drawn mark: a ring with two waves | The app had no mark. **For the owner:** replace it when there is a real one |
| Evidence tags | 48px wide as well as tall, on the phone too | "Lore" was 42px wide. Every target is 48px |
| Small grey text on Day's bare page | It reads `--on-scene-ink-3`, which is `ink-2` in Day and `ink-3` elsewhere | **Found while checking the dashboard, and it affected the phone screens merged in part A:** over Day's tinted scene `ink-3` measured 4.47:1 and 4.05:1 on the phone and 3.44:1 on the dashboard's date label. Nothing on glass was affected. A browser check now measures all text outside glass in every theme |
| Not on the dashboard | The "Use my location" button. It is on Home, one step back | The header has room for the port select the doc names |

## Year-round recommendations, part 1 (docs/YEAR-ROUND.md)

Part 1 is the engine, the season decision, the cold-water rules and the screens. Part 2, reports through the year, is not built yet.

- **Two rule sets, told apart by species.** C01 to C09 are filed under the species `cold_water` and run only in the cold season. In it, the Chinook location, depth, presentation and tip rules stand down; the color, light and speed rules run all year, as the spec says. No existing rule row was edited.
- **A day of the year is a number.** `cold_season_start` is 1101 and `cold_season_end` is 415 (month times 100 plus day), so they fit the thresholds table as it is.
- **A station's average needs four of the seven days** (`cold_season_min_days`, owner's estimate, not in the spec). With fewer, the lake model decides. The model gives one figure, its surface temperature for the trip time, not a seven-day average, and the screen says it is modeled. Past dates and dates beyond the forecast use the calendar.
- **Winter has no depth rule in the spec.** C02 covers March to mid-April and C03 late October and November. For any other cold day (December to February, a cold May) C01 gives the top `cold_lure_depth_max_ft`, so every date returns a setup. Owner to confirm.
- **"About halfway down" is 40 to 60 percent of the water fished** (C03). It needs the depth of the water, which comes from the lake model's near point. Without it, C01's fallback is used and the result says C03 was skipped.
- **Warm water outside April to October borrows the nearest Chinook month.** A 54 °F week in early November uses October's rules and the result says so.
- **Flasher and fly "only as a single line" is said, not placed.** C04 ranks body baits and spoons, so a flasher and fly never enters the cold spread; the rule's note states the one-line limit.
- **Body baits.** A plug whose `body_style` is `stickbait` or `crankbait`. Summer spreads never pick one; the cold spread picks nothing else for its plug lines, one of each shape. Two placeholders are seeded with no tested speed. The screens call them "Body bait".
- **Cold-water speed.** No number is set, so a body bait takes the whole of the two summer plug ranges (R17 and R18) and the reasons say so. C08 shows as a tip.
- **C09 carries a weight of 0.05**, which puts it under every other color rule. "Gold" is matched as a base color; the placeholder catalog has none.
- **Targets and where-to-fish come from the spec's table** and live in the engine (`season.ts`), not in a table the owner can edit yet.
- **The cold-water notice is removed (2026-11-30).** The owner asked for it to go. The app again gives no cold-water safety guidance; the ice note and the regulations note stay, inside the season details. The entry below is kept for history.
- **The cold-water notice replaces an earlier rule.** Until now the app gave no safety guidance. The spec asks for one standing notice below 50 °F, so it is shown, word for word from the spec, whenever the cold-water rules apply or the surface reads below the line (including a summer upwelling). The app still never rates a day or says a launch is open.
- **Alerts were already at the top of the phone screen.** On the desktop dashboard they move from the forecast card to the top in the cold season.
- **The regulations link** is the Michigan DNR's own short link, `michigan.gov/dnrdigests`, which lands on its regulation summaries. It was checked on 2026-11-30.
- **The explaining agent is off in the cold season.** Its prompt and evals are written for Chinook. Cold results use the templated reasons until the prompt is updated and the evals rerun, which needs the API key.
- **Reports are not used in the cold season yet.** The stored report lines are about Chinook. Part 2 stores the species on every line and filters by the period's targets.
- **The Out of season card, "Show April 1" and the Home line about the season are removed.**

## Real lures ahead of placeholders

- **A real catalog lure is chosen ahead of a placeholder of the same type**, as long as the color rules leave it a finish to run. Before, the first lure by size won, which was always a placeholder, so no photo showed. A placeholder is a generic model or one named "(placeholder)".
- **This also outranks "smaller".** In cold water and in clear bright water the rules prefer the smallest spoon; that preference now picks among real spoons first.
- A real lure whose colors are all excluded, or have no base color yet, gives way to a placeholder that has a finish to run.

## Year-round recommendations, part 2: reports through the year

- **The species was already stored on every report row.** What was missing was where the fish were caught. `report_rows.fished_from` is `boat`, `pier` or `harbor`. A river or inland ice-fishing line has no value, so it cannot be stored in any season.
- **The extraction prompt changed** (version 2026-11-30.1): it now keeps pier and harbor lines, adds unnamed "trout", and says where each row was caught. It has not been run against the real model here, because that needs the API key. Reports already stored are not read again; their rows count as `boat`, which is what they were.
- **Which lines count** is decided when a recommendation is made. Chinook season: Chinook and unnamed salmon, from boats, as before. Cold season: brown trout, steelhead, lake trout, coho, and unnamed trout or salmon, from the lake, a pier or the harbor.
- **A cold-season note** names the species, the lures and the place, and is shown for every report used, with an Agrees or Conflicts chip only when the report gave a lure depth to compare. Summer notes now name the species too ("had Chinook 50 to 100 ft down").
- **In cold water a report never sets the depth.** A break depth in a report is not used there. A report can still raise or lower confidence when its lure depth agrees or conflicts.
- **The paused notice.** When the newest report stored is older than `report_max_age_days`, the result says so and shows what that report held for the port, marked as too old to use. In the cold season it uses the spec's sentence. In the Chinook season it says only "The app has no Michigan DNR report newer than July 20", because the app cannot tell a seasonal pause from a report it failed to read.
- **Left for later:** giving shared catch reports and the angler's own log more weight in cold months. Neither changed here.

## Home layout: the setup first, the forecast in a toggle (docs/HOME-LAYOUT.md)

- **Change port opens an inline panel**, not a sheet: the same port field as before, under the header. Picking a port closes it and puts focus on the `h1`. "Use my location" leaves it open so its note ("Nearest port: Grand Haven.") can be read.
- **The data status keeps today's words** ("Today, now. Data updated 10:00 AM."), which the spec allows. It sits on its own line under the Your time pill and Refresh, because the three do not fit one row at 390px.
- **Tapping Your time opens the edit step** with the time row open. There is no separate picker.
- **You said lists only what the angler answered**, in the order the conditions are kept (time, sky, wind, clarity, where, lines, depth). A value the data supplied is not listed. When the angler said nothing the row is left out; "Change conditions" in the plan panel still leads to the edit step.
- **Words in the row** are the app's existing value names. Clarity reads "Clear water"; a break or lure depth reads "60 ft".
- **A late question** shows as its own group panel above the row. If it arrives while earlier questions are still open, all the panels show as before.
- **The When panel** for a day that is not today shows only with the other question panels. Once everything is answered, the time is changed from the Your time pill.
- **The rain range** ("rain to 23%") is added to the Forecast summary on both Home and Conditions, since they share one line, and only when the forecast has rain above zero.
- **The lure tiles reuse the dashboard's arithmetic** (`lureTiles`, `depthScale`). The depth bar runs to the water depth when the lake model gives one, otherwise to the deepest lure.
- **The open state is kept for the browser session**, the same as Conditions' sections, under `home-forecast-open`.
- **Spacing:** 14px between Home's blocks. The gaps between the result's own zones further down were left as they are.
- **Not compared against the canvas boards**, which need the owner's sign-in. Built from this doc alone.

## A sturdier lake model

- **What happened.** On 2026-11-29 one lake model run failed (the app could not save it while the database password was being reset). Runs were landing about 10 hours apart, the limit on a run's age was 12 hours, and the app lost its model, and with it the break, until a run was started by hand.
- **The job tries again.** A NOAA file that reads as damaged, and an upload the app or the network fails, are each tried three times, a little longer apart. A refusal (a bad token or a bad request) is not retried. Uploads are upserts, so sending one twice changes nothing.
- **`model_max_age_h` is 24, up from 12**, by the owner's go-ahead. This changes build-spec scenario G26, which had a 15-hour-old run skipped: that run is now used, with its age said, and a run older than a day is skipped. The migration raises only the seeded value, so a value the owner has set in admin is left alone.

## No break in mixed water

- **The problem.** The spec defines the break as the steepest temperature drop, with no minimum. In late fall the near-shore water is mixed: on 2026-11-30 the Muskegon near point ran 47.1 to 46.6 °F from the surface to the bottom, yet the app showed a break at 39–42 ft, drawn from a step of a fraction of a degree. The cold-water rules made it more visible, since they fish the near point.
- **The rule.** A column has a break only when it cools at least `break_min_drop_f` (2 °F, owner's estimate, editable in admin) from its warmest to its coldest layer. Otherwise the screens say "No break: the water is mixed, 46.6 to 47.1 °F from top to bottom." It applies to the lake model's points, today's break beside a forecast, the break trend, and a buoy's string. A break the angler enters from a probe is always shown.
- **The engine is unchanged.** It finds its own break from a profile for rule R05 in the Chinook season, where a mixed column is rare and the temperature band usually sets the depth first. The cold-water rules do not read the break.
- **The phone Home has no break card.** The Home layout spec gives tiles only for lure types; the break shows in the water column below them. The desktop dashboard has a Break tile.

## Home: the answer at the top (docs/HOME-TOP.md)

- **The h1 is always there.** While a question is open, or the setup is loading, the "Run this today" card shows its header with "Answer the question above to see the setup." (or "Loading…") in place of the numbers, so the page always has its one heading and focus has somewhere to go after a port change.
- **The data status line.** On today it is kept for screen readers only; the freshness chip shows the time. On another day it stays visible under the Your time pill, because it says what kind of day it is ("Forecasts do not reach…", "Shown for review, not as advice.").
- **Where the plan panel's other parts went.** Confidence is on the answer card. The data-age chip, the confidence reason, the Your log box, "Writing reasons…", the chips that say what the setup is based on and Change conditions are in Why the app thinks so, with the location sentence ("In cold water, salmon have moved deep…") at its top. View conditions is the Full conditions link beside On the water now.
- **Lure details** also holds Left out and Recent reports, which the doc's list did not name; nothing is dropped. Their headings are h3 inside the panel's h2.
- **The freshness chip's two parts share one clock** (the owner's choice, 2026-11-30). It shows the time of the last refresh, and says "Stale" only when that refresh is older than `obs_stale_hours`. As first built, "Stale" followed the age of the water reading instead, so on the live site it read "Stale · 3:31 AM" 23 minutes after a refresh, because Muskegon's buoy had not sent a water reading for nine hours. The water reading's age is said in Why the app thinks so.
- **The probe notice** ("Your probe reading was not used") sits above the answer card, since it changes the answer.
- **Big numbers are 40px**, as the doc says, not Waterline's `data-xl` (72px). The tiles' numbers are 28px so three fit across a 390px phone.
- **The water column summary.** "just above the break at" when the spread ends 15 ft or less above the break; "above the break at" when further; ", break at" when the spread reaches the break. With today's mixed-water rule (see "No break in mixed water"), Muskegon's near-shore water has no break, so the board's "Break 39–42 ft" does not appear; the summary reads "Spread at 25–37 ft".
- **The wind sub-line** compares the wind now with the forecast for the rest of the trip day: the larger of the drop and the rise, if 3 mph or more, at the first hour it is reached. The forecast panel carries only the trip day's hours, so the sparkline covers at most the rest of that day, not a full 24 hours.
- **The waves tile** uses the same range as the dashboard's Next 4 hours card (or During your time on another day). With no forecast waves but a buoy reading, the buoy's height is the value.
- **The rules line** on the card's footer is the season row's own words, shared code.
- **Lure tiles and the plan panel left the phone.** `lure-tiles.tsx` is removed. The gauge stays on the desktop dashboard.
- **The desktop dashboard is unchanged**, including its own port select.

## Different colours before a repeat

- **The problem.** All of a lure type's lines came from one lure, and when it ran out of colours the rules allowed, its best ones were repeated. With the owner's catalog that was common: only 30 of 89 spoon colours have a base colour, and at 60 ft in clear water the Michigan Stinger's UV colours are left out, so a six-line spread ran Chartreuse Alewife three times.
- **The rule.** A type's lines take different colours first. When the first lure runs out, the next real lure of the type adds its own, in the same order lures are chosen (real before stand-ins, smaller first where a rule prefers it), passing over a colour already in the spread by name. A colour repeats only when every real lure of the type is out. Stand-ins never fill in beside a real lure.
- **What it does not fix.** Where only one lure has the colours a rule requires (glow at first light: the Dreamweaver Magnum's two glow colours are the only ones in the catalog), they still repeat. More base colours and finish types in the catalog file would widen every spread.
- **Body baits** keep one of each shape across their lines, as before.

## The AI in cold water

- **Turned back on in the cold season.** It was off because its instructions spoke only of Chinook. The prompt (version 2026-11-30.1) now covers trout and salmon: the facts carry `season` (cold or not, the period, its targets, where the fish are and the rules line), body baits are named as such, and a third example shows a January cold-water answer.
- **A new server-side check: fish.** A sentence may name only the period's targets, salmon or trout in general when the targets include them, a fish named in the sentence of a rule it cites, or a report's own species. Cold-water words about Chinook or kings, or summer words about steelhead, are rejected and the app falls back to its standard reasons, as for any failed check.
- **Body bait words are tackle words.** "Body bait", "stickbait" and "crankbait" may be used only where the setup carries them, like any lure or colour word.
- **In cold water the summer plug-speed rules are not offered to the AI.** They lend body baits their speed range, but their sentences are about staging and offshore Chinook. The fixed line "No cold-water speed is set yet…" is attached to the body-bait reasons, as in the standard reasons.
- **In cold water a lake-model day is not "modeled" to the AI** (prompt 2026-11-30.2). The depth is the cold-water rules' own, so the facts no longer say the water is modeled there, and the check that a modeled depth be called modeled does not apply. Before this, live answers for Muskegon were rejected once and then said both that the depth was modeled and that it came from the cold-water rules.
- **Eight cold-water cases join the eval suite**, including a July upwelling that must stay Chinook and a cold-season pier report. The evals were not run for this change: they need `ANTHROPIC_API_KEY` as a GitHub secret, which is not set, or a key in this environment, which there is none of.

## Desktop Plan: the answer first

- **Built from the owner's canvas board "Desktop · Plan (12-column)"**, read from the canvas on 2026-11-30. No written doc came with it, so the board is the reference and the phone's HOME-TOP rules (no new number, nothing removed) carry over.
- **Order:** header (date, port as the h1, target species and the rules line; on the right the port select, the freshness chip and Start a trip), the day strip, each advisory as one row, then Run this today (8 columns) beside On the water now (4), the forecast (8) beside Next 4 hours (4), and Water column, Why the app thinks so and Lure details (4 each). The setup cards in full, Left out, reports, tips and Good to know follow under the rows, as before.
- **Run this today** has speed and lure depth as two inner-glass numbers with chips for lines, break and water depth; one row per lure type; and "Where it runs in the water", one bar per lure type from the surface to the bottom with the break as a band. The temperatures either side of the break and at the surface and bottom are read off the same profile the water column draws. Where the water is mixed, it says so.
- **On the water now** shares its arithmetic with the phone's tiles, so the two always agree.
- **Why the app thinks so** also carries what the plan card used to: the data-age chip, the confidence reason, the chips that say what the setup is based on, the Your log box, "Writing reasons…" and Change conditions. "Why this setup" on the answer card opens every reason there.
- **Left the desktop:** the speed gauge, the per-type lure tiles, the Break and Water fished tiles (their numbers are on Run this today), and the station's 48-hour card. The station trends stay one click away on the Conditions screen's station cards. The Refresh button is replaced by the freshness chip, as on the phone.
- **Small text on inner glass inside a glass card is ink, not ink-2**: over two layers of glass the grey measured 3.6:1 in Night. The card links ("Why this setup", "Full conditions") use the darker on-glass green, on the phone too.

## Base colors: proposed until the owner approves (docs/BASE-COLORS.md)

- **Proposed and approved.** A pattern in the catalog file now has `review`: `needs_review` (the default) or `approved`. Both load their base color; only an approved one sets `review_status = 'reviewed'`, and the `colorway_colors` view already recommends on a pattern's color only when it is reviewed. Before this, any `base_color` in the file counted as reviewed; the file had none, so nothing changes for what is live.
- **The CSV is the review sheet.** `seed/catalog/base_colors_proposed.csv` is kept as the owner gave it. `npm run catalog:base-colors -- --write` writes it into `catalog.json`. An optional `approved` column marks rows seen; a pattern is approved when every row for it says yes. Confidence and notes stay in the CSV; the database has no place for them.
- **One base, one secondary per pattern.** The secondary is stored on the pattern, so where makers' versions differ (14 patterns, from 42nd to Mountain Dew) the most common one is kept, ties going to the first listed. The check script lists each.
- **Own patterns are named for the maker and color**, for example "Dreamweaver Kevin's Girlfriend", so they cannot match a placeholder pattern or another maker's color of the same name. 48 colors get one.
- **Black Ladder becomes a marking.** Its three colors each get their own pattern with `marking = ladder`, and Black Ladder leaves the file's pattern list. The old Black Ladder pattern row stays in the database, unused and with no color.
- **MOONGOOSE takes green.** The spec lists Luhr Jensen MOONGOOSE as blank, but the approved catalog file already files it under the shared Mongoose pattern, and the spec's own rule says every version of a shared pattern takes the same base. So it takes green, as proposed, when Mongoose is approved. Five colors stay blank.
- **Name color words still win.** The loader has always stored a plain color word in the name as the color's `base_color_override`, and those 48 colors are recommended today. That is left alone, matching the spec's rule that the name leads. Four names disagree with the proposed base (Blue Leopard Double UV, Chrome-Green Dots, Black Fin Tuna, RED DOT GLO WHITE); the check lists them for the owner, and the name's word is what is used.
- **Loading again updates.** A rerun now writes a pattern's base color, secondary, marking and review when the file gives a base color and they differ, and moves a color already in to the pattern the file names. Everything else is still left as it is. A pattern the file gives no base color is never wiped.
- **Approved 2026-11-30.** The owner approved the proposal as it stands, including MOONGOOSE taking green and the four names whose color word wins. Every row of the CSV says `approved = yes`, so all 79 patterns load as reviewed and 123 of the 128 colors can be recommended on color.
- **No screen shows proposed colors.** The check script prints them; an admin screen for reviewing them is not built.

## Accounts and privacy, part one (docs/ACCOUNTS-PRIVACY.md)

- **Two pull requests.** This one is what must be in before anyone is invited: the privacy page, the improve-the-app question, and Delete my log / Delete my account. Learning from angler data (the catalog review queue, `catalog_stats`, `rule_audit`, the nightly rebuild, the tie-breaker and probe-measured dive tables) is the next one. Until it exists, a Yes is recorded and used for nothing, which the page already allows.
- **The draft's "We do not keep your GPS position" was not true** and is not published. Passes and probe readings store where they were logged; the log's "Where the hits were" map uses it. The page says so under What we keep, and What we do not keep names what is true: the position sent with a setup request is used for that answer and stripped before the recommendation is saved. The owner should confirm the wording, or ask for positions to stop being stored.
- **The words live in `src/lib/privacy.ts`**, with `PRIVACY_VERSION` (2026-11-30.1) and the date. The version is stored with the answer, in `angler_choices.privacy_version_seen`; My data shows the version seen and the current one when they differ. The contact line reads `NEXT_PUBLIC_CONTACT_EMAIL`; until it is set the page says a contact email will be added.
- **The question, as written: plain Yes or No**, two ordinary buttons, neither the primary one, so nothing is suggested. The log does not open until it is answered. With no signal the log opens anyway and the question waits for the next visit, so a trip on the water is never held up; once answered, the phone remembers it.
- **Shared catch reports** are asked on the catch reports screen and in My data, never at sign-in (docs/PORT-MAP-REPORTS.md, 5.3). Off by default.
- **Delete my log** removes trips with their passes, probe readings, notes, the recommendations given and the rule conflicts they raised. The account and its answers stay.
- **Delete my account** removes all of that, the angler's unapproved color submissions and photos, their answers and the sign-in (`auth.users`), whose foreign keys take anything else. Approved submissions stay in the catalog with no name on them. Rod setup, favorites and shared catches are not built yet; the test checks every column in the database that points at a user, so a new table cannot be missed. Each deletion is one SQL statement, so it happens whole or not at all, and the personal results view is refreshed after. The live database role can delete from `auth.users` (checked).
- **The email check is done twice:** on the phone, and on the server against the sign-in record. A wrong email deletes nothing.
- **The phone:** Delete my log clears this angler's saved log, its queue and the start-a-trip wish. Delete my account clears everything the app saved except the theme, and signs the phone out.
- **The footer** is one Privacy link at the foot of every page.
- **Not done here, for the owner before inviting anyone:** a lawyer's read of the page, age limits, state privacy laws, and a real email service for sign-in links.

## Accounts and privacy, part two: combined figures (docs/ACCOUNTS-PRIVACY.md)

- **What this piece builds:** `catalog_stats` and `rule_audit`, rebuilt from scratch each night at 3:20 AM Eastern (`netlify/functions/rebuild-combined.mts` calls `/api/jobs/combined` with `CRON_SECRET`), the tie-breaker in the Color stage, the App anglers line under the Reports tag, and a Rule audit screen for the owner.
- **Not built here, and why:**
  - **The catalog review queue** (`catalog_submissions`). The log has no way to type a lure that is not in the catalog: a pass records a catalog lure and color, or none. The queue needs that entry on the phone first, so it is its own piece.
  - **Probe depths into `dive_tables`.** There is no `dive_tables` table; the spec assumes one. Stopped and reported rather than guessed.
  - **The Presentation stage.** Its lure types come in the order rules give, with no score to break a tie on, and the figures are kept by pattern. Only the Color stage uses them.
  - **Cold-water speeds and when each species shows at each port.** Not in this piece.
- **Who counts:** only anglers whose `angler_choices.improve_app` is yes. No answer counts as no.
- **What is read:** lure type, the color's pattern, lure depth, clarity, sky, temperature at the lure, the month and whether the pass had a hit. Not read: email, note text, time of day, position or port. The angler id is held in memory to count anglers and test the share rule, and never stored. Neither table has a column for an angler (tested).
- **How a figure is split:** month (the spec's "period"; the engine's season period needs a surface temperature most passes do not carry), a 20 ft band of lure depth (wider than the 10 ft personal band, so five anglers can share one), light from the pass's sky, clarity, and a 5 °F band at the lure. Eight figures per pattern and lure type: the broad one, each condition alone, the month with its depth band, and everything together. A dimension not split reads `any`. A pass whose value is unknown sits out the figures split by it.
- **Guardrails:** `min_anglers_stat` (5) and `max_angler_share` (0.4, kept at exactly 40%), both owner estimates in the thresholds table. A request also refuses a stored figure under the current minimum. A hit is `hit` or `landed`; passes with no fish count, so a figure is a hit rate.
- **Which figure a request reads:** for each pattern and lure type, the narrowest figure whose every split matches the trip's month, the setup's depth, and the sky, clarity and lure temperature it knows. The depth is the rules' own, so the engine runs once without figures, then again with them. The figures cannot move depth (tested).
- **How much a figure weighs:** at most 0.004 on a finish's score, less than the score's rounding, in proportion to its hit rate. It only orders finishes the rules score the same, and never lifts one over a finish a rule ranks higher, never brings back an excluded one, never touches depth, speed or lure (engine tests, and a test through the database). A finish a figure put on a line is listed in `engine.app_anglers`, and a line is attached in code under Reports: "App anglers: N hits in M passes on X, from K anglers, in conditions like these. The rules rank it the same as the colors it was chosen over."
- **The rule audit:** for each lure type, month and depth band with figures, the engine is run as the rules alone would run there. Listed: a pattern a rule excludes that app anglers hit at least as often as the best pattern the rules allow, and a pattern a rule ranks first that app anglers hit at under half the rate of one ranked lower. Owner only, in the admin's Rule audit screen. No rule changes itself.
- **Each table is replaced whole** by a database function (`replace_catalog_stats`, `replace_rule_audit`), so a reader sees the old figures or the new, never a mix. A failed rebuild leaves yesterday's.

## DNR reports: catching up missed weeks

- **What went wrong:** the reader looked back only 28 days, two reports a run. Its first scheduled run, on Nov. 30, found only Nov. 4 in reach, so the ten weekly reports from Aug. 26 to Oct. 28 were never read.
- **The fix:** a run now looks back `report_catchup_days` (120, in the thresholds table) for any report it has not stored, newest first, still two a run. A new report is never held up behind old ones, and a failed run catches up at the next.
- **On demand:** the "Read DNR reports" workflow (Actions tab, Run workflow) reads named reports, or catches up whatever is unread, two at a time. It signs in with GitHub's token for that workflow on main, the same way the lake model job does, so no secret is stored in GitHub. The sign-in check is now shared, in `src/server/job-auth.ts`.
- **What it changes on screen:** nothing today. Setups use only reports from the last 21 days (`report_max_age_days`), and the DNR stopped for the winter after Nov. 4. The weeks are filled in so the app's report history has no hole.

## Desktop: each lure once

- The desktop listed the spread three times: Run this today's spread rows, the Lure details card, and the phone's full setup cards under the rows. The setup cards and their second How to run it are gone from the desktop.
- What only the setup cards had moved up: Lure details now names a line's flasher and leader, marks Glow, UV and House brand, says "deepest lines", and warns when a line is only the closest match. Each type's "Why this setup" reasons are in Why the app thinks so: "All reasons" (and the new "Why these lures" link on Lure details) lists every reason under its lure type, in the spread's order.
- A spread row in Run this today now goes to that type's first line in Lure details. The phone is unchanged: its setup cards sit inside the closed Lure details panel and repeat nothing.

## Lure pictures open large

- A lure's picture in Lure details (desktop) and in the phone's lure cards opens a dialog: the photo at its largest stored size (1024 px), or the drawn swatch at 240 px, with the colour's name, the lure, its colours in words ("White, with pink. Glow. Dots marking."), the Glow / UV / House brand marks, and the photo credit. A swatch says it is drawn and shows the colours, not the exact pattern.
- The pictures in Run this today's spread rows (phone and desktop) stay as they are: each row is already a button that goes to Lure details, and a button cannot sit inside a button.
- A native dialog: Escape, Close, or a tap outside closes it, and focus returns to the picture. Its contents are built only while it is open, so nothing hidden in it is read by a screen reader or found on the page. The picture's tap target is 48 px whatever its size.

## No Left out section

- The owner asked for the Left out section to go, on the phone and the desktop. It listed lure types and lures the engine dropped and the engine's notes. The engine still records all of it (`dropped_types`, `dropped_lures`, `notes`), and the owner's admin and the explaining agent still see it; only the angler's screen stops listing it.
- The notes it carried included "Your log has N hits on X. Rule R.. keeps it out", which no longer shows on the setup. The same disagreements are still kept for the owner in Rule conflicts.
- This replaces proutejp90/trolling-app#69 from another session, which was written against older screens.

## Trout body baits and the dodger (docs/TROUT-CATALOG.md)

- **The owner's answers, 2026-11-30.** Brown is now a base colour: the nine brown, goby and perch colours filed as gold or copper are brown (Bay Rat Brown Trout, Glow Goby and Goby; Mag Lip Bleeding Frog, Goby, Perch Scale and Rusty Crawdad; Wally Diver Special Perch; Rapala Brown Trout). No rule names brown, so they are allowed wherever a rule does not limit the colours, and left out where one does (R11 below 45 ft). C09's weak March nudge toward gold no longer reaches the two Brown Trout colours. Brown is not added to the explainer's list of colour words, because "brown trout" is a fish the cold-water advice names. The six FishUSA-only Mag Lip colours are kept. The Jensen Dodger photos show size 0, added and marked confirmed; 2/0 and 3/0 stay, unconfirmed.

- **Approved 2026-11-30.** The owner approved all 171 rows as proposed. On a body bait or a dodger the approved base, the colour of the side, decides over a colour word in the name (Wally Diver "Chrome Blue" is silver, a chrome body), as the proposal's body-bait rules say; the four salmon names the owner approved as "name wins" are unchanged. 294 catalog colours can now be recommended.

- **Loaded into the catalog file, waiting for review:** Bay Rat Short Shallow Diver, Yakima Mag Lip, Cotton Cordell Wally Diver and Rapala Jointed as plugs (stickbait or crankbait), and the Luhr Jensen Jensen Dodger as an attractor (dodger). 171 colours, 160 with a FishUSA photo, each with its own pattern and the proposed base colour, `needs_review`. Nothing is recommended on their colour until the owner approves a row (`approved = yes` in `seed/catalog/trout/trout_base_colors_proposed.csv`).
- **Left out:** Spin-N-Glo. Its lure type, `spin_body`, is not one the catalog holds, and the file gives it no colours. `trout_lures.csv` was not supplied and is not needed to load the catalog.
- **Not built, and reported:** the brown trout rules B01 to B09 and lake trout rules L01 to L08 the proposal leans on do not exist, and the app has no way to choose brown or lake trout as a target. Until they do, these body baits are offered only in the cold season, by the cold-water rules C01 to C09 (as the stand-in stickbaits and crankbaits were), and the dodger is never offered.
- **A dodger is never the flasher.** The flasher for a flasher-and-fly or meat-rig line was taken from any attractor; a dodger is now passed over, so the Jensen Dodger cannot lead a salmon fly.
- **Colour words wait too.** A plain colour word in a name (Rapala "Blue") used to stand as the colour's base at once. It no longer does while the colour's pattern waits for the owner, so a proposed colour is never recommended early. The salmon catalog's patterns are all approved, so nothing there changes.
- **Exclusives:** "Exclusive Color - " is FishUSA's label, not the maker's, so it comes off the six Mag Lip names, which are stored as `edition = exclusive`, `exclusive_to = FishUSA`. (The earlier Dreamweaver "Exclusive Color - UV Alewife" keeps its name, which is already in the live catalog; base colours now match a name with or without the label.)
- **Sizes** are all marked unconfirmed, since the retailers disagree on several. The Rapala J-9's colours were not collected, so the model is marked as not every colour confirmed in every size. Rapala part numbers go on the J-11.
- **Photos** could not be checked from the build machine (its network does not reach the photo host). The Seed catalog workflow fetches each one when it loads the file and reports any that fail.

## The catalog review queue (docs/ACCOUNTS-PRIVACY.md, "Grow the catalog")

- **On the phone:** the Lure list on Set line ends with "Not in the list: type it", which opens Lure name (needed), Size and Colour (optional) in the angler's own words. They go with the pass as `lure_name_text`, `lure_size_text` and `lure_color_text`, and the line's row, history and export show them. Changing the lure type clears them. Picking a catalog lure clears them.
- **The queue** (`catalog_submissions`) is rebuilt each night with the combined figures, from the passes of anglers who said yes only. Two anglers' words meet when they match ignoring case and spacing, with the lure type; the name shown is the spelling most anglers used, each angler counting once. It counts passes and anglers and names no angler. No minimum number of anglers: the spec names none, and the queue is the owner's alone.
- **The owner's decision** (approve, merge into a catalog model, reject, reopen) is kept across rebuilds while the lure is still logged. A lure nobody who said yes logs any more leaves the queue, decision and all, so a No or a deleted account carries through.
- **Approve adds nothing to the catalog.** The catalog still comes only from the owner's approved file; approving marks a lure for it. Merge records which catalog model it is.
- **The words are untrusted text:** shown as text, never acted on, and kept out of the combined figures and the explainer.

## Brown and lake trout rules (docs/TROUT-RULES.md)

- **Approved as drafted, 2026-12-01.** The owner approved the trout rules draft with no change. The three numbers no source gives went in as the draft's guesses: lake trout 2 to 8 ft off bottom, brown trout in the top 10 ft near shore, and no fixed summer depth for browns (they follow the 50 to 65 °F layer).
- **The target is the angler's choice, pre-picked by month.** "Fishing for" on Home and the desktop offers Chinook, Brown trout and Lake trout. Until the angler picks, it follows the date shown: brown trout November to April, lake trout in May, Chinook June to October. A pick stays while the angler changes day or port in the same visit; it is not stored.
- **Chinook keeps everything as it was.** With Chinook, the Chinook rules apply in warm water and C01 to C09 in cold water, as before. In the cold months the app now opens on brown trout, so C01 to C09 show only when the angler picks Chinook.
- **With a trout target, only that species' rules and the science color rules run.** R09 to R13 and R20 (what still shows at a depth, glow deep or dark, UV only shallow in clear water) hold for any fish, so they stay. Every other Chinook and cold-water rule is skipped and says why ("not for brown trout").
- **Draft rows were split by stage, with helper codes.** The engine decides one stage at a time, so a row that sets place, depth, lures, colour and speed became several rules. B10 to B18 and L10 to L11 carry the parts the draft gave no code of their own; the mapping is in docs/TROUT-RULES.md.
- **L04 is a tip, not a depth rule.** As a depth rule it would start at the first 40 to 55 °F water, mid-water in summer, against the draft's "near bottom".
- **B02's "in or beside a harbor" is not known to the app,** so B02 is a March and April color rule for every brown trout setup.
- **A known water depth wins over the rule's range for lake trout.** The angler's or the cold-season model's water depth sets "off bottom" exactly; otherwise the rule's range of water (40 to 60 ft, or 100 to 150 ft) is used and said. The lake model's mid or offshore point is not used in summer: its 200 ft and more is deeper than the draft's water.
- **The dodger.** Lake trout ask for a dodger ahead of the fly, with a 21 in leader (the middle of the draft's 18 to 24 in). With no dodger in the catalog a flasher stands in. The Jensen Dodger in the catalog is now offered for lake trout; for every other line a dodger is still never the flasher.
- **Spoons for brown trout depend on the catalog.** Body baits lead and small spoons follow, but only spoons that hold their action at the brown trout speed are used. With the starter placeholder spoons none do at 1.5 to 2.0 mph, so a brown trout spread there is all body baits and says why.
- **The explanation follows the target.** The season row says "Brown trout rules" or "Lake trout rules", the targets chip names the one fish, and the depth source line says the depth comes from that fish's rules. The AI is told a trout target's rules built the spread (prompt 2026-12-01.1). Reports for a trout target are that fish's lines and unnamed trout, from shore as well for browns.

## Conditions brief and reports digest (docs/AI-SUMMARIES.md)

- **Built in this phase:** the brief on Home and at the top of the setup, the brief and the digest on the desktop Plan, with storage, the hourly cache, checks, templates, thumbs and the Show AI summaries switch. The port page, lake map and reports screen are later phases, as the spec says.
- **No `port_daily` and no current.** The spec lists both as sources; neither exists. The 24-hour and 7-day surface change comes from the nearest station's readings (the cache keeps 7 days). The brief has no current fact until a source for one is added. Reported to the owner.
- **The model writes words only.** Every species, depth, lure type, count, date and source in the digest is worked out in code; the rule chips' evidence tags come from the engine.
- **Depths may be rounded to the nearest 5 or 10 ft in a summary**, so "near 40 ft" for a 39 to 42 ft break passes; temperatures may not be rounded that way.
- **Caching:** a stored brief is reused within the hour, and after it while its facts are the same. A brief from an angler's probe reading or clarity answer is theirs alone: by their account, or for a signed-out angler by a random id their phone keeps. A failed model call's template is retried after 10 minutes. Templates are stored with their rejections, for tracing, and take no vote.
- **Shared catch reports** in the digest are read from `shared_catches` (shown 24 hours after the catch, coarse bands, hidden rows left out), grouped, behind the same floor as the catch reports screen: `min_reporters` (5) anglers in `report_window_days` (7). The owner moved it from three on 2026-12-01.
- **The Show AI summaries switch is in the theme menu,** kept on the phone, because the app has no settings screen.
- **One summary, not two.** The agent's `conditions_summary` was removed (agent prompt 2026-12-01.2); the brief says where the fish are. Evals were not rerun (they need the key and cost money).
- **The owner's four open questions** were built as the design shows: the fallback is badged "From the readings"; the map label waits for the map; Home shows the "before a setup" layout only while questions are open.

## Home, refined (docs/HOME-REFINE.md)

- **Built as the board draws it,** on a 6-column grid with 12px margins and gutters, three corner sizes (16, 12, 8) and colour only where it means something. Checked at 390 and 360px in all three themes.
- **The owner's three open questions were built as proposed:** Fishing for first, redrawn quietly, with the season's Targets line under it; the five species colours; and Today plus four days, then Other, on the phone (the desktop keeps seven).
- **The app bar has 12px corners on Home wherever it floats as glass**, in every theme, because today it floats in every theme; with glass off it stays the flat full-width bar.
- **The depth line reads "Above", "Below" or "Across the {break} ft break",** from the same numbers, because the spread is often below the break in summer. The break is the one the water column draws; a typed break is not, so with only that the line falls back to the water depth or is left out.
- **Rule chips on the brief keep their lume code, and a pressed thumb its lume edge,** as the AI summaries spec drew them, though section 3 lists lume for other things only. Owner to confirm.
- **Motion on everything that opens or closes** (owner, 2026-12-01): panels, the port picker, the date field, the theme menu, log edit rows, `<details>` and dialogs grow and fade in 220 ms and reverse on close. Closed content is still off the page, out of the tab order and out of what a screen reader reads. Reduced motion turns it off. Building it found that a closed panel's content was only zero-height, not hidden; it is now hidden.

- **Speed and depth as coloured halves (2026-12-01):** the dial and the water column are gone; each half has a tint, its range in its colour and a 6px scale bar. In Day the depth tint is 10% (fading to 3%) instead of 20%, because Day's dark sonar on a 20% sonar tint is 4.0:1, under AA; 10% gives 4.6:1. Owner to confirm, or approve a darker Day on-glass sonar to keep 20%.

## Lake map, port page and reports screen (docs/PORT-MAP-REPORTS.md)

- **Built at the owner's "build the lake screens",** from the other session's spec and the owner's boards, before its open questions were answered. Catch reports wait for their own phase, as the spec proposes.
- **MapLibre with a local style, SVG when there's no WebGL:** the owner asked for MapLibre. No basemap or glyph host is approved and endpoints are never guessed, so the style is built in the app from the Natural Earth outline as GeoJSON and fetches nothing. Port labels are an SVG layer over the map, since MapLibre's own text needs a glyph host. Phones without WebGL get the SVG map. A basemap with land and place names waits for an approved tile host.
- **No temperature fill:** the lake model is stored at each port's three sample points only. Each label carries the port's surface temperature instead.
- **Report text is shown as the DNR wrote it,** as plain text, and never reaches a model. Building this found that the digest's facts carried whole report rows, notes included; they now carry only the fields the digest uses.
- **The shared-catch question waits** for section 5.3's design (a switch, and deleting past shares). Until then no angler's catch is counted, here or in the digest.
- **The home port** lives on the phone and, signed in, on the account (`angler_choices.home_port`). Home opens on it.
- **Lake currents were not built.** No feed the app reads gives current speed or direction.

## Catch reports (docs/PORT-MAP-REPORTS.md, 5)

- **No client reads shared rows at all.** `shared_catches` has row-level security with no policy and no client grant; the server totals it behind the floors. No `port_report_daily` view: a daily view can't count distinct anglers across the week the floor needs.
- **A row names no one:** it carries a hash of a random key held only in the angler's own `angler_choices` row. The key counts anglers and finds an angler's own shares to delete.
- **Only fish caught after sharing was turned on are shared**; the log already kept never is. Off stops new shares; past ones stay until the angler deletes them. Delete my log and Delete my account remove them too.
- **A share follows its pass**: edited to no hit or deleted, the share goes. A fish is a hit or a fish landed.
- **Turn on sharing opens the explainer** first; nobody shares without seeing the table.
- **With nearby** adds neighbors within 30 miles that meet the 5-angler floor on their own.
- **Zones:** near up to 60 ft of water, mid to 150, offshore deeper. **Time windows:** before 8 AM, 8–11, 11–3, 3–7, after 7, at the port's clock.
- **Left for later:** the owner's hide screen (the `hidden` column is respected everywhere), the Conditions screen card, and the engine tie-breaker from shared reports.

## Voice logging (docs/VOICE-AND-RECAP.md, part 1)

- **Hands-free only where speech is recognised on the phone** (Chrome 139+ with its speech pack). Elsewhere a browser streams everything the microphone hears to Google or Apple, which would break "words without the wake phrase are not kept". Owner to confirm.
- **Talk is one 56 px bar at the top of the trip**, above Probe, serving every line.
- **The phone parses the short commands; setting a line goes to the model.** With no signal, a sentence waits and is read later at the time it was said.
- **Passes gain `rig_setting` and `weight_lb`; a speed at the ball alone is a probe reading.** A rig setting is not a depth.
- **Lure words** match the trip's lures first, then the catalog, only on every word of a finish's name; never a guess between two. Unmatched words are kept as a typed lure and the entry is marked to fix.
- **Undo and correction** act on the last thing said only while nothing else has changed the trip. Undo keeps the text with status `undone`.
- **The model** is `ANTHROPIC_MODEL` at low effort; its lines, lure ids and species are checked; past `voice_model_calls_per_trip` (60), or with no key, the words become a note.
- **No audio**: speech recognition returns text; the app never uses MediaRecorder or getUserMedia.
- **The wake phrase is "Hey Tern"** since the rename (owner, 2026-12-01); "Hey turn" wakes it too, as speech engines often spell it so. "Hey Fathom" no longer does. Phones keep their saved voice settings (the stored keys keep their old names).

## Trip recap (docs/VOICE-AND-RECAP.md, part 2)

- **Facts in code, words from the model, one call a trip and no retry.** A recap failing a check is stored for tracing and not shown; the plain totals stand.
- **No season calendar figure** (the app has none); **no wind or sky** in the facts, and weather, safety and navigation words are refused.
- **"Next time" names only rules the trip's recommendation fired**; with no recommendation, "next time" and "against the plan" stay empty.
- **Notes are shown as written under "Your notes"**, never as a source of numbers.
- **Delete keeps an empty row** so the recap is not written again.
- **Share image**: headline, totals, port and day; lure names and times only when switched on; no Fathom name or link until the owner decides.
- **Recaps off** is an account choice in My data.

## Lake map surface fill (docs/PORT-MAP-REPORTS.md, 3.1)

- **The job reads the model's top layer at every Lake Michigan node** for the run's own hour, averaged into 0.05° cells (Lake Huron left out), posted with the profiles. The app keeps four grids and shows the newest under a day old.
- **Five steps of the viz ramp across each grid's own range**, so the day's spread is always visible; the key states the range. Owner may prefer a fixed scale (say 32 to 75 °F) so colours mean the same temperature every day.
- **Squares may overrun the shore by half a cell in MapLibre** (no land layer to clip with); the SVG map clips them.
- **Break depth layer**: each node's break by the port-profile rule (steepest cooling step), averaged per cell; a cell cooling under `break_min_drop_f` (2 °F) top to bottom is mixed and grey. Its colours run across that grid's own shallowest to deepest break. The lake's own depth (bathymetry) is not drawn: contours are out of v1.

## A readable lake map (docs/PORT-MAP-REPORTS.md, 3.3, 2026-12-01)

- **Scale per grid, not fixed**, but fitted to the 5th–95th percentile in whole-degree steps with numbers at every boundary, so a colour can be read as a temperature. A fixed season-long scale would paint a December lake one colour.
- **A seven-step cool-to-warm temperature ramp**, added in `waterline-additions.css` because the viz ramp's five blues were too close to tell apart. Built from the water column's cold-zone blue and warm-zone magenta, so it means what Waterline already means by cold and warm, and it avoids ember. The owner asked for the map to "look better" and said "please do" to this proposal; the ramp is in their hands to change.
- **The break layer stops at `break_max_ft`, 150 ft (owner's estimate)**, in fixed 30 ft steps. On 2026-12-01 half the lake's breaks were deeper than 145 ft and the deepest 510 ft: the bottom of a mixed column, not a break anyone fishes.
- **Smoothing is drawn on the phone** from the same grid; nothing new is stored. The SVG fallback keeps squares.
- **The grid's °F keeps tenths**; readings and the key say whole degrees.

## Home details (docs/HOME-DETAILS.md, 2026-12-01)

- **Your log tile for a signed-in angler only.** The spec says the tile always shows, even before the first pass ("0 passes here yet"). An existing test, from the accounts spec, says an angler who is not signed in hears nothing about a log. Both hold: the phone shows the tile to anyone signed in on it (from the stored sign-in), and leaves it out when no one is.
- **The report-gap tile's lead is "No recent DNR report"**, as the mockup has it. Section 6 does not list it; the owner may change it.
- **The desktop dashboard's Good to know is unchanged** (a list in a muted panel). The spec is about Home; the dashboard's lower rows can take the same panel in a later pass.
- **Tips' tags come from their rules** (`EngineResult.tips[].tags`). The engine already carried each rule's tags; only the tip type and the push changed.
- **Matching shared reasons**: same rule codes in any order; with no rule codes, the same text.
- **Why this setup** opens on the first card as before; the per-card evidence meter is gone, its numbers in the shared counts line and Why the app thinks so.

## Motion (docs/MOTION-SPEC.md, 2026-12-01)

The owner's answers to the spec's four open questions are its recommendations: Framer Motion yes (limited), both exceptions to the 250ms cap yes, a Reduce motion switch yes, haptics for two moments only.

- **Tokens live in `scripts/motion-tokens.json`**, generated into `src/styles/tokens.css` by `npm run tokens`. The spec said `design-system/tokens.json`, but `design-system/` is a copy of the owner's design system and is never edited; the chart ramp (`scripts/viz-tokens.json`) set the precedent. Added to the spec's table: `--motion-height` and `--motion-height-close` (a disclosure's height, instant under reduced motion), `--motion-delay-content` (50ms), `--motion-delay-hover` (300ms), `--motion-quiet` (300ms before a skeleton) and `--motion-loop` (1.2s), so that no duration is written anywhere else.
- **Reduced motion is done in the tokens.** Each token carries its reduced value; under the phone's setting or `data-motion="reduce"` every shift becomes 0px, every scale 1, heights instant, and slow and max fades 150ms. Loops stop and the listening ring is fixed (`motion.css`). The data-changed tint stays.
- **Two exceptions to Meridian's 250ms cap**: the 600ms data-changed tint (`--motion-attn`) and the looping skeleton and listening ring (`--motion-loop`). The 300ms hover and loading delays are waits, not motion.
- **Framer Motion 14.14.0**, used only by `Presence`. The sheet is the native `<dialog>` with CSS transitions and pointer dragging, which needed no library.
- **Reduce motion switch: in the theme menu in the top bar**, beside Show AI summaries. The spec says My boat; the app has no My boat screen. The theme menu holds the app's other device settings and every angler can reach it, signed in or not. Kept on the phone (`tern.motion`), applied before the first paint like the theme.
- **Haptics**: a 20ms vibration when a catch is logged (the Landed button, or a landed fish by voice) and 12ms when Talk starts. Nowhere else.
- **Press feedback is global**: every `button`, choice row, `summary` and link-styled button presses with the CSS `scale` property (so it never fights a control's own transform) and a veil one surface step darker. SVG controls (the map's ports) are left out.
- **Waterline, not Meridian.** The spec cites Meridian's motion rules; the angler screens use Waterline, whose rules agree (100 to 200ms, no bounce). `accent-soft` is Waterline's `lume-soft`.
- **The listening ring does not follow the voice's volume.** The phone's speech recognition gives no level, and measuring it would need a second microphone stream. The ring is fixed, as it is under reduced motion.
- **Chart lines fade in** instead of drawing on: drawing animates the stroke, which is neither opacity nor transform.
- **Destructive confirms stay inline and crossfade.** The spec says they use the modal pattern; the screens' own specs put the confirms for sharing, end trip, the recap and account deletion inline, so this pass gives them a crossfade and leaves turning them into dialogs to the owner.
- **Selected-tab indicators crossfade** instead of sliding: every tab bar marks the chosen tab with the tab's own fill, with no separate indicator to slide. `m-indicator` is ready for one.
- **Saved labels.** The app says "Saved." as a status line under the control, not on the button; those lines fade in. The button-label check (hold 1.2s) has no button to live on yet.
- **Screen changes are CSS only**: the new screen slides or fades in, and the old one leaves at once instead of fading out over --motion-fast. Keeping the leaving screen on the page (Framer Motion's `popLayout`) let it be read twice, focused and, once, stuck. Framer Motion is used by `Presence` only.

## Your log screens (docs/LOG-SCREENS.md, 2026-12-02)

Built to the owner's picks of 1 and 2 December. Section 8's open questions are settled by the owner (2026-12-02) as the placeholders, with one change: a 45-minute swap time (`SWAP_MINUTES` in `src/lib/log-screens.ts`) that does alert, today's range from today's recommendation for the port and hidden without one, the sheet's mic putting the cursor in the text box, ember at strength O2.

- **The swap alert.** Past 45 minutes a rod's Down tile takes a warn edge and a warn ring and says "Consider changing baits" with an alarm-clock icon, and one alert line under the info bar names the rods due ("Port rigger is past 45 min. Consider changing baits."). Its words change only when the rods due change, so a screen reader hears each alert once. Changing or pulling the rod clears it. No sound and no vibration: haptics stay to the two moments the owner chose. The owner chose "Consider changing baits" over "Time to swap" (2026-12-02).
- **One boat speed (section 10).** The set-line form asks for no speed. A pass takes the boat's speed when it goes down: the phone's GPS, or the probe's speed at the ball when the trip takes speed from the probe, each falling back to the other (`boatSpeed`). With neither, the form keeps the speed it opened with (the rod's last setup, today's recommended setup, or 2.4 mph), so `Setup.speed_mph` is always set.
- **"Speed from the probe at the ball."** The spec words the no-range line for GPS only. With the trip on probe speed, the line names the probe. A new sentence for the owner to approve.
- **Fast, on pace and slow** are read at the tenth of a mph the bar shows: above today's top is a little fast, below its bottom a little slow, inside or on an end is on pace.
- **The colour name sits beside a dot in the finish's colour**, in ink. The spec puts the name in the finish's own colour; a dark finish on a dark card would fail AA, and section 1 keeps text in text tokens.
- **Each rod's name in the Rods up card opens the form for that rod**; Set a rod opens it for the first. With only Set a rod there was no way to set the second rod before the first.
- **Rods waiting on "landed or lost" stay in the water** (their card, with `HitPrompt`) until answered, and have no pad.
- **The pinned bottom is fixed to the viewport**, with a spacer of its height at the end of the page and the same scroll padding, so the last card and anything scrolled to by keyboard clear it.
- **Talk's left word, "Hey Tern: Off/On", turns hands-free on and off.** Turning it on runs the same check as the question it asked before; where the phone cannot listen on its own, the question comes back with its reason.
- **Your log reads the whole log** (`/api/log/data`) instead of the trip list, so the last trip, the season and the squares come from the same rows as Stats and TripView. `/api/log/trips` stays for its tests and callers. Without a signal the page shows Start a trip and the offline line, as before.
- **"Last trip" is the newest ended trip**, or the newest trip when none has ended. "All N trips" shows when there are more than six trips (the last one and five earlier).
- **Where they were**: the break is the trip's latest probe reading with a break, else the latest break logged on a pass. A hit with no depth is left off the column.
- **Stats counts from the log's passes**, in the personal results' bands (10 ft, 0.2 mph), for one port at a time. The same sums as `depthSpeedGrid` reads from the view; reading passes lets the card's lead count trips too. Hours on the season bar are time on the water (each ended trip, start to end), not the sum of every line's pass time.
- **The box gradient is four theme colours** (`--rate-0`, `--rate-20`, `--rate-33`, `--rate-50`, in `waterline-additions.css`) mixed in OKLab between the stops, so a box's colour comes from its rate alone. They are darker than the mockup's so white words keep AA; Red light runs dark to bright red.
- **Below the 20-pass floor**, the card is titled "At Port" and shows today's waiting sentence; the podium and the type bar still show, since each is counts with what it counts out of. Nothing says "best" below the floor.
- **My data's switches**: Improve the app for everyone is a switch (yes and no), with its line and the privacy version seen under it. Sharing keeps its own card's words and confirms. The Privacy page row has no version on it; the version line moved under the Improve switch.
- **The Delete card** keeps "Delete my account" (today's words) where the mockup says "Delete account", and adds "Export first if you want a copy. Neither can be undone." after today's sentence.
- **Notes**: a lure note's picture is the lure's first drawn colour. Add a note hides while a note is open, so the screen keeps one lume button (Save changes).
- **Passes**: "Earlier trips" shows five more trips each time.
- **Ember marks added to the ember test**: the Pin switch's edge when on, and the 1px ring on a pinned note's icon (O2). The switch's track stays glass, so ember is never a fill bigger than its knob.

## First-time setup and My boat (docs/SETUP-FLOW-SPEC.md, 2026-12-02)

Built new: the spec's rod picker, spread builder and `profiles` table did not exist in the code.

- **`profiles` is a new table.** The home port already lived on `angler_choices.home_port`, which Home and the summaries read. The migration copies it into `profiles.default_port_id`, and from now on the server writes both together (setup, My boat, a port page's Make home port).
- **The spread from the angler's rods is engine code** (`packages/engine/src/rods.ts`, `buildSpread`), run after the rules. One setup per rod; there are as many lines as rods, up to 12. Rods whose length sets their depth go first, each to the setup whose depth is nearest where it runs. These are lead core, copper and a flat line. Then the adjustable rods (downriggers, divers, slide divers, secret weapon rigs, torpedoes) take the remaining setups, deepest first, the deepest-reaching rod first. Each is set to the middle of its setup's depth, within its reach. A fixed rod outside its setup's depth says so ("Runs above the setup's depth.").
- **How deep a length of line runs is threshold data, marked as owner estimates for the owner to confirm** (`leadcore_ft_per_color` 5, `copper_ft_per_100ft` 20, `flat_line_depth_ft` 5, `downrigger_max_ft` 150, `diver_max_ft` 80, `diver_magnum_extra_ft` 20, `torpedo_max_ft` 50). These are common rules of thumb at trolling speed, not measurements; speed and line weight are not modelled.
- **Torpedo or weighted braid has no defaults** (owner to supply). Its weight and line out start unset, and an unset torpedo is set to the depth it needs, down to `torpedo_max_ft`.
- **The default boat** is what the app did before: the rules' default line count (4) and the Lines question, with no rods named. Home's Boat card calls it "Default".
- **The rod limit beside people fishing is 3 per angler**: Michigan's Great Lakes waters, and every port in the list is in Michigan. It is a threshold (`rod_limit_per_angler`), for the owner to confirm.
- **Preferred targets choose the fish only when the angler has not picked one.** The server takes the first of the season's fish (in the season's order) that is switched on and has rules: salmon runs the Chinook and cold-water rules, and brown and lake trout run their own. Steelhead is kept as a preference but has no rules of its own yet, so it never changes the fish. With none of the season's fish switched on, the month's default is used, as before. The picker shows the fish the server used.
- **A skipped step 1 opens Home on Grand Haven** without saving it as the home port.
- **The setup travels in the sign-in link** (`/?setup=…`, the setup as base64url JSON), so opening the link on another device brings it along. Signed in, a device's setup is written only to an account that has none. An account that has one keeps it, and the angler is told in one line.
- **"An existing account" is any sign-in.** A signed-in angler never sees the flow. The account's port and setup are put on the device, and Home opens on the account's home port.
- **My boat is at `/boat`.** It is reached from the top bar's menu (any angler, signed in or not), from Your log's More menu, and from Home's Boat card ("reached from the menu and from the rod picker"). Setup names are typed in My boat; setup itself types nothing but the email.
- **Starting a trip offers the saved setups.** The chosen setup's rods become the trip's lines ("Port rigger", "Starboard rigger", "Copper 300"). The trip stores the setup's id once the setup is on the account; a setup made before sign-in has no id to store.
- **Left out for now:**
  - Walleye rows: there are no walleye ports yet.
  - "What gets measured": the app keeps no usage counts yet.
- **e2e:** every existing test opens the app as an angler who was offered setup and passed it by (`e2e/seen-setup.ts`, Playwright's storage state). The setup tests start from a fresh device.

## Ask Tern (docs/ASK-TERN.md, 2026-12-02)

- **Shared catches floor.** The spec names `min_anglers_stat` for the footer line. Ask uses the catches screen's own floor, `min_reporters` (also 5), through `catchReport`, so Ask and the catches screen can never disagree about whether a port shows shared catches. Both are 5 today; if the owner changes one, Ask follows `min_reporters`.
- **Without a model key, a keyword router plans and a template words the answer.** The same lookups, cards and check apply. The model's plan is still checked against each lookup's schema and capped at `ask_max_lookups`. The eval set runs through the keyword router in the tests (42 of 42 right on lookups, port, date and length) and through the model with `npm run evals:ask`. The spec sets no pass bars; mine are 90% lookups, 95% port, 95% date, 95% answers passing the check, 100% under 60 words.
- **Cards are built on the server from the lookups, never by the model.** The model writes the answer, emphasis, missing notes and follow-ups only, and the answer is checked: any number, lure word, port, weekday or month the lookups did not return, go-or-stay advice, more than 60 words, or emphasis not in the answer sends it back once, then the template is shown.
- **The Speed number on What's working comes from shared catches only.** DNR reports give no speed. Below the floor it shows a dash.
- **`ask_queries` adds a few columns to the spec's list:** the normalized question (for the cache and the admin tab's no-data list), the kind, emphasis, follow-ups, source line, footer, `results_summary`, `check_problems` and `fast_path`. Each row's `created_at` is the request's clock, so the tests and evals run on a fixed day.
- **The setup card can be missing where Home shows a setup.** On a day where the rules need a break depth or other answers before they give a setup (Ludington and Muskegon on the autumn fixture day), Home asks the angler, but Ask is not sent those answers. Ask then leaves out the setup card and says "No setup for Muskegon yet: the result screen needs the break depth first." Sending Home's answers with the question would close the gap; I left it for the owner.
- **The Home card shows only under Run this today,** so it is absent while Home is still asking questions. It is the plain N3 card; K1, K2 or K3 replace it when the owner picks.
- **The list icon left the top bar.** The map already has Map and List tabs, so nothing was added inside it.
- **Delete my log keeps Ask questions; Delete my account removes them.** The spec says "delete with the account". A question about the angler's own log stores a summary of what the log lookup found, so the owner may want those gone with the log too.
- **The 6-second rule.** Each model call has an 8-second limit and falls back to the template, so the sheet never waits on the model past that. Cards are not streamed in as they arrive: the answer comes back in one piece.
- **Why the model's plan was not used is kept on each row** (`plan.route`): ok, an error (with its message), a timeout, no calls, no plan (refused or cut off), or every call failing a lookup's schema (with each call and the schema's complaint). Errors are also logged. The admin Ask tab counts them. Added after the first live question was planned by the keyword router with no trace of why (2026-12-02).
- **The route's arguments are structured fields, not a JSON string** (prompt `ask-2`). The first version asked the model for each lookup's arguments as JSON written in a string; on the live site the model (Haiku 5.5) picked the right lookup but left that string empty every time, so every plan failed the lookup's schema and the keyword router stood in. Now the model fills one set of named fields (port, date, part of day, species, days, year, month, from, to, depths, lure type, text, colors), null when unused, and code keeps the ones each lookup takes before its strict schema checks them.
- **The model is told today's date, and a day the question names is decided in code.** Live, "tomorrow morning" was looked up for the day after tomorrow: the route was given the question's resolved day labelled as today, and added a day. Now it gets today in the angler's time zone, and when the words name a day ("tomorrow", "Saturday"), that day replaces the model's date in every dated lookup; any change is kept in `plan.route.corrected` (2026-12-02).
- **Recent questions** are kept on the phone only (`tern.ask.recent`, last five).

## The lake model job is started from Netlify (Dec 2026)
- GitHub's schedule for `.github/workflows/lake-model.yml` ran about once a day instead of four times, and not at all from Dec 2 07:12 UTC until a manual run on Dec 3. The map uses a grid at most 24 hours old, so it lost its temperature and break layer.
- A Netlify scheduled function (`netlify/functions/lake-model.mts`) now starts the job at the same four times. A run started that way begins at once.
- The job stays on GitHub. It takes about 11 minutes, reading parts of NOAA's 188 MB files with Python, and a Netlify scheduled function may run for 30 seconds. Porting it to JavaScript background functions was the other choice; it was far more work for the same result.
- GitHub's own schedule stays as a backup. When both fire, the second run waits for the first (the workflow's concurrency group) and posts the same grid again.
- Needs GITHUB_DISPATCH_TOKEN in Netlify: a fine-grained token for this repository with "Actions: Read and write" only.

## Mobile polish (docs/MOBILE-POLISH.md, Dec 2026)
- **"Checked" is the cache refresh** (the forecast's fetch time), and **"Readings from" is the newest buoy or station reading** (`observations_at`). Both are on `rec.day` (`checked_at`, `readings_at`). Stale goes by the check, as before. The brief's chip says "Readings from 1:00 AM" in place of "Readings 7 h old"; the station card says "reading from 20 minutes ago".
- **The rules are named on the Run this today card.** The season row above You said keeps its details (regulations, ice, how the rules were chosen) under "Season notes".
- **The Targets line is gone from Home only.** The port page and the reports screen have no Fishing for buttons, so they keep theirs.
- **Speed in Lure details:** one line when every lure type has the same range, the chart only when they differ. The chart's axis now fits the whole-spread band as well as the rows, and the band's label stays inside the chart.
- **Chips are in sentence case everywhere**, not only at 640px and under, because Home is the same layout at every width. Section labels stay uppercase. No text on Home is under 12px; a test checks this.
- **Low confidence is amber, the same as Medium.** They differ by their word and icon. Red is left to advisories.
- **The Ask Tern button tucks away while scrolling down**, comes back on scrolling up, near the top, and 1.2 seconds after scrolling stops. Focusing it from the keyboard brings it back.
- **Only the settings menu closes on scroll, and only on a real scroll** (more than 24px from where it was opened, so focus or a late layout shift does not close it). The log's More menu, which shares the same code, stays open so its last items can be scrolled to. Both close on an outside tap, now touch as well as pointer.
- **Boat card:** one row. With rods named it also lists them, as before. The My boat link is gone; it is in the settings menu.
- **"Colors" in Lure details** (its summary, the lure picture sheet, the swatch words). The log's form field, the catch-sharing card and the privacy page still say "colour"; changing the privacy page needs a version bump.
- **Large text:** checked at 150% zoom on a 375px phone (250 CSS px). Below 340px the Lake list icon leaves the top bar (the map has its own List tab). Below 300px the logo steps down a size, and the port and Checked chip may stack. At 200% zoom (188 px) the top bar's logo and three 48px buttons cannot fit in one row; that needs the buttons folded into a menu, which is the owner's call.
- **The contrast test helper centres the text before reading the pixels under it**, and waits for transitions to finish. Scrolled only "if needed", a line could stop under the floating top bar and be measured against the bar's glass; that is what a Red light forecast check was doing once Home got shorter.

## The desktop Home dashboard is removed (Dec 2026)
- The owner asked for the desktop homepage styling to be removed. From 1024px wide, Home is now the phone Home, centred in its column, instead of the 12-column dashboard from docs/WATERLINE-3.md part B.
- Gone with it: `dashboard.tsx`, `desk-plan.tsx`, `dashboard.css`, `use-desk.ts`, the seven-day strip on wide screens, the reports digest card (it showed only on the dashboard), and the dashboard's "Start a trip" button. The log still opens at Start trip from `/log?start=1`, but nothing on Home links there now.
- `src/lib/dashboard.ts` stays: the phone Home uses its `windowCard`, `topReasons` and `barPct`. Its other helpers (`planRow`, `lureTiles`, `stationRows` and others) are now used only by their own tests.
- Other screens keep their wide-screen layouts (the log's, the lake map's, admin).

## Home: three sections hidden for now (Dec 2026)
- The owner asked to hide, for now, "Why the app thinks so", "Speed by lure type" and "Good to know" on Home. They are hidden, not deleted: one flag each in `src/components/quiz/home-hidden.ts`. Set a flag to `false` and the section comes back, with the links into it and its e2e checks.
- **Why the app thinks so:** the panel is gone, and so are the two ways into it: the "Why this setup" link on the Run this today card and the brief's rule chips. With nothing to open, the brief shows no rule chips; its For the spread sentence stays. Its two buttons, Change conditions and Fishing reports, stay on Home where the panel was. Each setup card's own "Why this setup" fold, inside Lure details, stays.
- **What leaves Home with it:** the data-age chip ("Buoy 20 min old"), the Your log tile ("Your own results moved … to the top"; the setup card's own Why this setup fold still gives the counts), the sentence saying where the depth came from, the What the setup is based on tiles, the evidence bar and the grouped reasons. Confidence stays on the answer card and freshness on the top bar. The past-date notice ("Past date · Shown for review, not as advice") stays at the top. The depth source is still in the water column's source line and on Full conditions.
- **Speed by lure type:** both the one-line speed and the chart at the top of Lure details are hidden. Each setup card still gives its own speed at the lure, and the answer card gives the spread's speed.
- **Good to know:** hidden from the foot of Lure details, including the "no DNR report in 21 days" line, the four standing lines and the "A starting setup…" footer.
- **Ask about today (added the same day):** the card under the answer is hidden too, flag `askToday`. The Ask Tern button at the foot of the screen stays, so Ask is still one tap away; only the card's three ready questions go.
- **Why this setup (added Dec 4):** each setup card's own "Why this setup" fold, inside Lure details, is hidden too, flag `setupWhy`. With it goes the "The counts are under Why this setup." clause after "Your own results moved … to the top."; the rest of that sentence stays. So no part of Home now lists the rules' reasons; the setup itself and its confidence are unchanged.
- e2e: checks of the hidden content skip behind the same flags (`e2e/hidden.ts`). The Reduce motion test now waits for the theme menu to finish opening before it taps: a tap mid-animation could miss, and Playwright's retry scrolled the page, which closes that menu.

## Home H1·C: answer first, then Start a trip (Dec 2026)
Built from docs/HOME-H1C.md. The choices that doc left open, and the ones made while building it:
- **The trip card opens a sheet** (the doc's placeholder), not a panel in place. The sheet holds the port choice, Use my location, the Port page link, the day strip and date field, and on another day the Your time pill and that day's status line. It also holds **Refresh**: the top bar's "Checked 10:02 AM" chip is gone, so Refresh moved into the sheet, and the result still refreshes itself every five minutes and when the app comes back.
- **The date line shows the last update time** ("Today, Wed Oct 14 · 10:02 AM"), and nothing after the day when there is no update yet. When today's readings are stale it reads "Today, Wed Oct 14 · Stale · 10:02 AM", so the warning the old chip gave is kept.
- **The home port** is the boat's `default_port`, or the home port kept on the phone when the boat has none.
- **The confidence reason** is the explanation's confidence reason cut to its first clause (at a comma, semicolon, colon, full stop or dash), lower-cased unless it starts with an acronym. When that is empty or longer than 48 characters, a short reason per level is used: "live readings back it", "some readings are missing", "no live readings yet". A long clause may wrap to a second line at 360px rather than be cut.
- **Ember in Day:** the pin and tag use `--on-glass-ember-text`, which in Day is the darker #963200, on `ember-soft` (#ffe9dc). The contrast check passes.
- **The selected fish's light fill** is `rgba(255,255,255,.14)` with a `.22` inset edge in Night and Red light, and `rgba(5,7,10,.08)` with a `.18` edge in Day, where a white fill would not show on light glass.
- **The brief's More is always offered.** The rest of the brief always holds at least the AI label ("Summary written by AI from the readings below"), See the readings and, for an AI summary, the thumbs, so there is always something more to show. More also shows What changed and For the spread. Less folds it back; the choice isn't remembered.
- **The From row shows whenever the questions are answered**, also when the angler gave no answers of their own: then it reads "From the readings". Edit opens Conditions in use, as You said's Edit and Change conditions did; the Change conditions button is gone.
- **The answer card drops the meta chips** ("4 lines · Break 40 ft · 120 ft water"), the depth's sub-line and the rules line in its footer. The line count is on each spread row; the break, the water depth and the depth's relation to the break are in Water column (its summary line now sits at the top of the open chart); the rules line is Season notes' summary and the first line inside it.
- **The boat row folds into Start a trip's line.** "Your default spread · 4 lines" counts the chosen setup's rods; a setup that isn't the default is named instead ("Kids' trip · 2 lines"). With no rods: "No rods set up yet" and Set up my rods. The setup picker and the On your rods list moved into the rods sheet, above the rods list.
- **Start a trip links to `/log?start=1`**, which keeps the wish through a sign-in (`src/lib/start-intent.ts`).
- **The water card's readings note:** with no reading on any tile, "No buoy readings yet · checked 10:02 AM" replaces the tiles and the note says "Muskegon's buoy hasn't reported for this time. Checked 10:02 AM." With readings, "Readings from 9:40 AM.", or "Checked 10:02 AM." when there is no reading time. On another day the note is that day's status ("A forecast day.", "Shown for review, not as advice.", "Forecasts do not reach this date.").
- **Go deeper:** Water column, Lure details, Fishing reports and Season notes, in that order. Why the app thinks so, while hidden, has no row; when its flag is turned off it comes back as a row between Water column and Lure details. Season notes keeps its own open state (`home-season-open`), like the others.
- **Questions still open sit above the answer card**, as before; the brief is inside the card's top, so while questions are open the brief sits below them. Alerts stay above the answer card.
- The logo link (section 8) was already built in #139.
- The old Home styles for the halves, scale bars, meta chips, spread rows, You said, the port button and the fresh chip are removed from `home.css`.
- **Follow-up (the e2e pass):** that cleanup also removed the corner rule for `.home-top` (cards 16, controls 8), which the port, reports, catches and lake screens share; it is back. The Fishing for buttons are 48px tall (they were 44). The port select is named "Port" by `aria-label`, so its name no longer includes every option. With no setups, the line under Start a trip reads "No rods set up yet" as the spec says, where the old boat row read "Default · 4 lines"; the default spread still runs. The top bar shows icons alone below 520px (was 420px): with the status word, Log and the logo link, the words need about 500px and spilled 14px at 430.

## My boat in Go deeper (Dec 2026)

- The owner found no way to edit the boat or add rods on Home after H1·C: the Edit rods line under Start a trip shows only for today and only once every question is answered, and My boat sat in the sun-icon menu. Go deeper gets a **My boat** row (right chevron, to `/boat`) after Season notes, with the chosen setup's line as its summary ("Your default spread · 4 lines" or "No rods set up yet").
- Before the questions are answered, and on any day, Go deeper shows the My boat row alone, so it is always one tap away. The Edit rods line under Start a trip and the menu item stay.

## Edit rods mid-trip (Dec 2026)

Built from `docs/TRIP-EDIT-RODS.md`. Its open questions, and what the spec left to the build:
- **A rod-length field**: not added. Set a rod has the same fields as before, so the board's ember "your rod" mark has nothing to sit on. This needs its own spec and a schema change.
- **A rod turned off and on again**: it comes back on its own line, starting from today's setup and labelled "from today's setup"; its last setup fills in only when today has nothing for it. Settled by the owner on 3 Dec 2026 (it was last setup first).
- **Sort order**: rods added mid-trip sit at the top of the rod list for the rest of the trip, newest first, with the rods the trip started with under them in their own order. Settled by the owner on 3 Dec 2026 (it was "first until the next tap"). Left to the build: a rod turned off and on again counts as added and goes to the top; the Fish on pads follow the same order; "Just down" shows for a minute after an added rod goes in.
- **Rods not on the boat**: names on the trip that aren't in My boat (a trip started with "Pick lines one by one") are listed after the boat's rods.
- **Which boat**: the sheet lists the rods of the setup the trip started with, else the default setup. With no rods set up, it lists the trip's names, then the app's default names.
- **Today's setup for a rod**: read from the spread stored with today's recommendation on the phone. The spread lists one line per rod in the boat's order and fills a row's rods first to last, so each spread line goes to the next rod with its label. The rod's depth is the spread's depth. A spare rod gets no setup from today and falls back to the other lines' setup, as before.
- **New words the spec didn't cover**: a rod turned off while up reads "Off this trip at Done" in the sheet, and the quiet line after Done says "Port copper 300 is off this trip." With two rods coming up it reads "… came up, no hit. Their passes are saved."
- **The quiet line** leaves at the next tap anywhere on the page.
- **"4 of 6 rods"** beside In the water counts rods on the trip out of rods on the boat. With no boat set up there's nothing to count against, so it keeps its old meaning: rods down out of rods on.
- **Not now** leaves the rod on the trip and in Rods up. Its starting setup stays on it, so Set a rod from Rods up opens with it.
- **Line down** keeps the form's own button style, as Set a rod has today. Done is the sheet's one lume button.
- **The rod drawings** (`RodIcon`, `rodIconFor`) are new, in `src/components/log/edit-rods.tsx`: a rigger, a diver, a board, a weighted line (lead core and copper) and a flat line, picked from words in the rod's name.

## The app bar is a pill everywhere (Dec 2026)

- The owner asked for Home's top bar to match the rest. Home, the lake map, the list and the port pages (all built on Home's `.home-top`) had 12px corners from docs/HOME-REFINE.md 4.1. The log, My boat and Privacy had Waterline's pill. Home also showed the pill while it loaded, then squared off.
- The 12px rule is removed, so the bar is the floating glass pill on every screen in every theme. With glass turned off it's still the flat full-width bar. Its contents don't change: the logo links back to Home on Home, the map and the port pages, and the other screens show their title.

## The logo on every screen (Dec 2026)
- The owner asked for the logo on the top bar of every screen, taking you Home. Home, the map, the list and the port pages had it; Your log, My boat and Privacy showed the page's name there instead.
- The bar now always starts with the Waypoint logo, a link to Home named "Waypoint, Home" with a 48px target (docs/HOME-H1C.md, 8). The page's name moves out of the bar: My boat and Privacy keep their own headings; Your log keeps its screen-reader heading and its tab title. At very narrow widths (under 300px) the mark stays and the word drops, as before.

## My boat, D2 (Dec 2026)

Built from `docs/MY-BOAT.md`. Its placeholders, and what the spec left to the build:
- **Diver setting, model, Mono, line weight; an on-today flag**: not built (section 9, 1 and 2). Tiles mean "in this setup".
- **Quick sheet scope**: it changes the row in every setup that has it (section 9, 3).
- **Tiles and counts**: a setup stores how many of a row it runs, not which rods, so a row's first N tiles show on. Tapping an on tile takes one out; tapping an off tile puts one in. With one setup, taking a rod out makes the row smaller, because the boat keeps no list of rods apart from its setups; off tiles show when another setup runs more of that row.
- **Tile words**: inside a card that already names the type, a tile says "Port", "Starboard" or "#3"; one rod keeps its short name ("Copper 300"). Screen readers hear the full line name ("Port high braid diver").
- **Card words**: names are plural with more than one rod ("Downriggers", "Low divers", "Copper"), and the line under says the details ("Wire · standard · low", "300 ft · on a board", "Ball depth set on each pass", "Not on a board").
- **Setups**: the name field, New setup, Make default and Remove sit under the setups control, so they show only with more than one setup. With one, New setup sits under the rod cards as the spec says.
- **More settings and Add a rod** are views inside `/boat`, not routes; each opens at its top with focus on its title, and its back arrow returns to My boat. Downriggers, torpedoes and flat lines open More settings from the card head.
- **Remove rod** asks "Take downriggers out of My rods?" with Remove and Keep.
- **First visit**: People shows as one full-width tile under Add your rods.
- **Signed in**: the line under the heading is left off (it was "Kept with your account.").
- **Home port**: the row is the existing port list, a native select laid over it.
- **Privacy**: the site footer's link serves; the page doesn't add a second.
- **Ember**: the home port pin uses `ember-soft` like Home's pin tile, and the Yours dot is Waterline's `.wl-ember-dot`. `tests/ember-usage.test.ts` lists the pin.

### The lake model's freshness (Dec 2026)
- **What was wrong:** the top bar's light judged every water source by the buoys' 6 hours. With the deep-water buoys out for winter, the water comes from NOAA's lake model, whose run is about 3.5 hours old when it lands and is replaced 6 hours later. A model on time is up to about 9.5 hours old, so the light read Stale most of every day even with every reading in the cache fresh.
- **Decided, then simplified the same day (owner: "it's just designed poorly"):** the top bar's light answers one question, is today's data up to date. **Live data** while the nearest readings, the depth source and the forecast are all current; **Stale** once any of them stopped updating. Where depth came from is not the light's business: the water card says "Modeled, not measured" next to the number. A short-lived "Lake model" state with its own ring was removed. The lake model is still judged by its own limit, `model_stale_hours` (12 h), because a run on time is up to about 9.5 h old; buoy and shore readings keep `obs_stale_hours` (6), and the forecast its own `forecast_stale_hours`. Logic in `conditionsLight` (`src/lib/status.ts`).
- **Not changed:** the trip card's "Stale ·" still follows when the forecast was last checked. The model also runs less often than four times a day until `GITHUB_DISPATCH_TOKEN` is set in Netlify; that is the owner's to add, and with it unset a missed run will rightly show Stale.

## Sign in with Google (Dec 2026)
- **Why.** The owner asked for a second way in besides the emailed link (5 December 2026). Google was picked over Apple because Apple needs a paid developer account. Email stays for anyone without a Google account.
- **What it does.** Both sign-in screens (the log's and step 4 of first-time setup) show Continue with Google, with Google's G, above an "or" rule and the email form (docs/ACCOUNTS-PRIVACY.md, Sign-in). Email keeps the one lume button. Google returns to `/log`, or from setup to `/?setup=…`, so a setup made on the phone reaches the account as the emailed link does. Someone who used both with the same address gets one account, because Supabase links them by email.
- **Its own Google project.** The OAuth client is in a new Google Cloud project, "Waypoint", not the one ABC Tracker uses, because a project has one consent-screen name. Published to production with email and profile only, redirect URI `https://eyegnwclepsypoejhrmj.supabase.co/auth/v1/callback`. Supabase holds the client secret.
- **Name and picture are not kept (owner, 5 December 2026).** Google also sends them; triggers on `auth.users` and `auth.identities` strip them before each row is written (migration `20261228000000_strip_google_profile.sql`). Chosen over keeping them because Waypoint uses neither. The privacy page says they are thrown away (version 2026-12-05.2).
- Built twice in parallel the same day (#158 and #159); #159's button and trigger were kept and #158's plain button removed.

## Flashers, flies and meat rigs in the catalog (Dec 2026)
- **What.** The owner's files of 2 December add 350 colours: 102 more Spin Doctors, the Pro-Troll ProChip flasher, four trolling flies (A-TOM-MIK Tournament and Live Tournament, Howie Fly, Dreamweaver Action) and three meat rigs (A-TOM-MIK King and Terminator, Dreamweaver Cut Bait Meat Head). 340 have a photo link. Makers Pro-Troll, Howie Tackle and A-TOM-MIK are new. Files and notes in `seed/catalog/flies/`.
- **The importer** (`npm run catalog:add-csv`) now files a `flasher` body style as a flasher, adds a model whose row has no size with no size (six of these list none), and gives each FishUSA 400px swatch the 1280px link from the same address, as the first spoons already had.
- **Not from models.csv.** The owner's `models.csv` did not reach the session; each model's type is the collector's table of types. Nothing in it disagreed with `makers.csv` or `model_sizes.csv`.
- **Approval.** These rows were not in what the owner approved on 29 November; the owner approved the whole file again on 5 December by merging (#160). Loading is the Seed catalog workflow, run by hand.
- **Base colours later.** None of the new patterns has one. 166 colours can be recommended on a plain colour word in their name, as the loader already allows; 184 cannot be recommended on colour until a proposal is approved. Two new Spin Doctors have a name colour that differs from their shared pattern's (Gold 42nd, White XUV Green Jeans) and are listed for review.
- **Dive tables** (`dive_tables.csv`) are a separate change: the app has no table for them yet.

## Lake Michigan cameras (Dec 2026)
- **What.** The owner's spec of 5 December (`docs/PORT-CAMERAS.md`): a "Look at the lake" card on each port's Today view, under the water card, with at most three cameras: NOAA stills, then YouTube, then links. Steps 1 and 2 are built: the `port_webcams` table, the seed, the admin Cameras tab and the card with link entries. A port with no camera shows no card.
- **Seven rows loaded, all links.** From `port_webcams.csv`, only rows already confirmed as an operator page or NOAA (`seed/webcams.ts`): St. Joseph, South Haven (2), Holland, Grand Haven, Muskegon (2). Rows marked "check" (South Haven 360 lighthouse, Grand Haven Steelheaders and WGHN, Frankfort, Leland's Cove) wait until someone opens the camera's page and records how it is delivered. Pentwater, Ludington and Manistee have none.
- **`embed_ref` for a NOAA still is the full address of NOAA's latest image, not a station and camera number.** Building a NOAA address from a number would be guessing at an endpoint. The owner pastes the address from NOAA's page; the admin form refuses one not on noaa.gov. Until then the two NOAA rows are links to NOAA's camera list, so the image, its time and the "Camera offline since" line come in a later change. This session could not reach NOAA's site to look.
- **Embedding needs written permission.** The admin form refuses a YouTube camera without a permission note, and the note names where the permission is recorded here. NOAA's images are public domain and need none. No camera is embedded yet.
- **Retired cameras** stay in the table and in admin; `failed_checks` is ready for the weekly check (step 4), and bringing a camera back resets it.
- **Closed card keeps its entries in the page, hidden**, as every Collapsible does; links load nothing, so nothing is fetched until the angler taps Open camera, which opens the operator's page in a new tab.
- **Cached by the phone only.** `/api/webcams?port=` first sent `public, max-age=300`; on the live site Pentwater showed Muskegon's cameras, because Netlify's CDN leaves `?port` out of its cache key and served the first port's answer to every port. It now sends `private, max-age=300`. Any later public route that answers by a query parameter needs a path parameter or the same.

## Weather screen, step 1 (Dec 2026)
- **What.** Step 1 of `docs/WEATHER-RADAR.md`: Weather replaces Lake list in the top bar, and `/weather?port=<slug>` shows the port's weather with no questions answered: title, port and time, any marine warning, the water now, then the Forecast side (Home's forecast shown open, then the nearshore marine forecast, wind over 48 hours, temperature at depth, water stations, wind stations and farther stations). Full conditions on Home and the port page, and Ask's Conditions link, open it on Forecast. The old Conditions step is gone; an old `/?port=…&step=conditions` address opens Weather.
- **No switch yet.** The Radar | Forecast switch is built but hidden until the Radar side exists (step 3, `RADAR_READY` in `src/lib/weather-view.ts`), so the screen never shows an empty Radar tab.
- **Home's day and hours come along.** Full conditions on another day adds `date` and `window` to the address, so Weather shows that day's forecast and "During your time" as the Conditions step did.
- **Home keeps its answers on the way back.** Weather is its own page, so Back starts Home again. Home saves the day's answers in session storage when Full conditions is tapped and takes them back for the same port within the hour (`src/lib/home-return.ts`). Without this, Back lost the sky, wind and depth answers. A page change doesn't move focus to Home's heading; Next's route announcer reads the new page.
- **Port it opens on.** The address's port, then the port looked at last (Home's own `last-port`, which the port page and Weather now also write), then the home port, then the first port. Writing it from the port page means Home, when no home port is set, opens on the port page last visited.
- **Signed in, the probe still shows.** Weather sends the sign-in token, so the angler's own probe reading is in Temperature at depth as before. Temperature at depth is open the first time, as it was; Open all and Close all are gone, since Forecast no longer folds.
- **Narrow screens.** Below 340px wide the bar drops the Weather icon to keep its 48px buttons, as it dropped Lake list; Full conditions still opens Weather. The screen you are on gets a soft ring on its icon (Lake map and Weather), never lime.
- **Day lime on glass, one shade darker.** On Weather the NOW hour's time sat over a lighter part of the Day scene and measured 4.45:1. The Day `--on-glass-lume-text` goes from `#3f5c00` to `#3a5500` (`src/styles/waterline-additions.css`); the `--lume-text` token is unchanged.

## Radar card, step 2 (Dec 2026)
- **What.** Step 2 of `docs/WEATHER-RADAR.md`: the closed radar card right after the water card on Home (today only) and the port page, the summary line and its four thresholds, and a radar step in the conditions job.
- **How the line is read from the tiles.** The Mesonet's tiles are coloured pictures, so a pixel's strength is read back from its colour. Live radar uses the Mesonet's own 256-colour palette (copied from `USCOMP/n0q_0.png`), where index i is (i − 1) / 2 − 32 dBZ. The forecast (REFP) gives each precipitation type its own ramp of 22 colours in 2.5 dBZ steps, as the Mesonet's `hrrr_ref2raster.py` and pyIEM's `radar_ptype()` draw them. Every colour in the tiles checked on 2026-12-05 was an exact palette entry. The job samples zoom-7 tiles (about 0.9 km a pixel), three tiles a frame for today's ten ports.
- **Which line wins.** Storms near now (heavy returns on live radar within 25 miles) first. Then, from the forecast frames still ahead: storms at the first frame at or above 45 dBZ, even when light rain comes earlier; else rain or snow at the first frame at or above 20 dBZ; else dry for the hours the run still covers, at most 18. The spec names rain and snow only: freezing rain counts as rain and ice pellets as snow.
- **One run is sampled once.** The job reads `refd_1080.json` every 30 minutes and samples the 24 slider frames only when the run is new, storing them with the line (`radar_lines.frames`). Between runs the line moves on with the clock from the stored frames. Live radar is read every time: its newest frame's time from `USCOMP/n0q_0.json`, then that exact frame by its time stamp (`ridge::USCOMP-N0Q-YYYYMMDDHHMM`), so a frame and its time always match.
- **A separate step, after the conditions.** `refreshRadar` runs after `refreshConditions` in the same scheduled route, failing on its own. The older fixture sets have no radar files, so their tests run the conditions alone; the radar recording is `fixtures/radar`, linked into the autumn set for the end-to-end run.
- **First remote tiles, and the phone reads one small file.** The still is the first map drawn from remote tiles, loaded by the phone from the Mesonet as section 5 says, never proxied. To label the still truthfully the phone also reads the Mesonet's live-time file (it allows any origin), then loads that frame's few zoom-9 tiles over the app's own lake outline. Nothing loads until the card scrolls into view. If the file can't be read, the job's last frame is used; if a tile fails, the still gives way and the line stays (the full unavailable states are step 5).
- **The end-to-end build's radar host.** `build:e2e` points the phone at `https://radar.e2e.test`, as it points Supabase at a made-up project, and `e2e/radar.spec.ts` answers it. No test reaches the Mesonet.
- **Tapping the card** opens `/weather?port=…&side=radar`. Until the Radar side exists (step 3) Weather shows Forecast, as it does for any side it can't show.
- **Network.** The cloud environment's allowed hosts gained `mesonet.agron.iastate.edu` to record the fixtures.

## Radar side, step 3 (Dec 2026)
- **What.** Step 3 of `docs/WEATHER-RADAR.md`: the Radar side of Weather with the past hour of live radar. The Radar | Forecast switch is on (`RADAR_READY`), Weather opens on Radar the first time, and the radar card's tap lands on it with the slider at Now. The arithmetic is in `src/lib/radar-loop.ts`, the side in `src/components/weather/radar-side.tsx`.
- **Past frames by time, not by age.** The spec names the Mesonet's `nexrad-n0q-m05m` to `-m55m` layers. Those mean "N minutes ago", so a cached tile shows a different time from the label after five minutes. The side uses the timestamped `ridge::USCOMP-N0Q-YYYYMMDDHHMM` layer the card already uses, at the newest frame's time and every 10 minutes back to an hour: six past frames plus now, as the spec asks. Checked on 2026-12-06: the Mesonet keeps a frame every 5 minutes and serves each by its stamp.
- **The map.** SVG with the Mesonet's tiles, like the card's still, not MapLibre: radar is the only layer, and the lake map's offline style stays as it is. The view is kept in zoom-9 world pixels, opens 60 miles across centred on the port, and pinches, drags or wheels no closer than 15 miles and no wider than Lake Michigan, with its centre inside the lake's box. Tiles come at zoom 9, 8 or 7 to match the view, so a frame is at most about a dozen tiles. The dashed ring is the `radar_near_miles` threshold, which now rides along with the radar facts.
- **The slider.** A custom `role="slider"` rather than a range input, because observed frames take the left 30% of the track once forecast frames follow (step 4), which a range input can't draw. Until then the observed hour spans the whole track, labelled "−1 hr" and "Now". Each step's `aria-valuetext` is "9:45 AM, observed"; arrows, Home and End step through it.
- **Play.** Starts by itself once the shown frame is in, unless motion is reduced (the phone's setting or the app's switch). A frame shows for 0.7 s and Now holds for 1.4 s before the loop starts again. It waits on a frame still loading rather than show an empty map. Dragging or a key stops it. Frames cross-fade at `--motion-fast`.
- **Loading.** Nothing until the side is shown; then the shown frame, then outward from it around the loop, one frame at a time. Once shown, the side stays on the page, hidden while Forecast is picked, and loads nothing more while hidden, so Radar, Forecast, Radar fetches no tile twice.
- **The card waits a moment.** The closed card now loads its still only after it has been in view for 300 ms, not the instant it touches the viewport. A fast scroll past it, or a frame where Home's answer is still laying out, loads nothing. Its end-to-end test now opens Home in a fresh tab with the answers already given (as Full conditions keeps them), because answering the questions scrolls the page and often brings the card on screen, where loading is right.
- **The legend.** Live radar isn't split into rain and snow, so step 3's legend is one strip in the live mosaic's own colours at 20 to 50 dBZ (`--radar-rain-1` to `--radar-rain-7`), with Light, Moderate and Heavy. The rain and snow strips come with the forecast frames in step 4. The colours sit in their own `:root` block in `waterline-additions.css`, outside the theme blocks, because Red light's block holds only reds while the map keeps its data colours in every theme (the spec's placeholder).

## Radar drawing (Dec 2026)
- **What.** Six changes to how the radar card's still and the Radar side's map draw, in the owner's order, each in its own commit with before and after pictures: smoothing and a slight blur, 70% opacity, a plain dark base, the cross-fade, a zoom limit, and recolouring from the tokens. Written up in `docs/WEATHER-RADAR.md`, Drawing the radar.
- **Blur sized to the data.** An SVG Gaussian blur on the whole radar layer, 0.8 tile pixels (about a third of a radar cell at zoom 9), scaled with coarser tiles. It is in the map's units, so it grows a little as the map zooms in, which is where the squares would show.
- **Dark base in Day too.** Radar colours are made for a dark ground, so the map is dark in every theme. Night's own colours sit beside the radar's in the additions' `:root` block as `--radar-map-*`, checked against Night's tokens; Red light maps them to its own reds in `weather.css`, so its block stays all red. The port's dot and name are the map's light ink, not the theme's ink (which is near black in Day).
- **Cross-fade was already there, eased.** Step 3 already faded frames over `--motion-fast`, but with `--ease-standard`, which puts the frames at 0.2 and 0.8 halfway. A new motion token, `--ease-crossfade: linear`, puts them at half each. It is used only by the radar's frames.
- **Zoom limit from the data.** Measured on the live tiles: a cell is 1.8 by 2.5 pixels at zoom 9 and doubles at each zoom after, so zoom 9 is the finest real detail. The Radar side stops where one cell is 4 screen pixels tall, about 30 miles across at Muskegon (half the opening width). The fixed 15-mile limit is gone.
- **Recolouring needs no proxy.** Checked first, as asked: the Mesonet's tiles and time file send `Access-Control-Allow-Origin: *`, and Chromium reads a tile's pixels from a canvas without error. The phone fetches each tile once, reads each pixel back to dBZ through the palette the conditions job already used (moved to `src/lib/radar-palette.ts` so both share it), drops returns below `radar_light_dbz` (20), and paints the rest with `viz-1` to `viz-5` from light to `radar_heavy_dbz` (45), `warn` from heavy and `alert` from 55. Both thresholds now ride along with the radar facts. A theme change repaints from the tiles already fetched. If the Mesonet ever stopped sending the header, the map would say the picture is unavailable rather than show uncoloured radar.
- **The ramp.** Night's `viz` ramp in Night and Day, because Day's own runs dark on light and the map is dark. The old `--radar-rain-*` values (the Mesonet's own colours) now hold that ramp; the legend shows it. In Red light the radar is red like everything else, which it wasn't before. The `viz` ramp is all blue, so light and moderate rain are close in colour: an open point for the owner.

## Rods are not capped (Dec 2026)

- **What.** The owner, 6 December 2026: rods don't need to be capped. A setup was held to 12 rods while My boat showed 15 and 18 rods allowed for five and six people, so a full boat could not enter what the law lets it run.
- **Now.** A setup holds as many rods as the angler enters, and the recommendation plans one line a rod. "Rods allowed" (people × lines per angler) stays as information, with "Over by N" past it; nothing stops the angler there either.
- **A guard, not a limit.** `MAX_RODS` is 99. It only refuses a mistyped or made-up count before it is stored or planned: the same number checks a setup, the rods sent to `/api/recommend`, a trip's lines in the log sync, and `boat_rods.count` (migration `20270101000000_rod_count.sql`). At 99 the list still says "99 rods at most in one spread."
- **Left alone.** The Lines stepper for an angler with no rods saved still runs 1 to 12, as does the admin sample's lines: those are the default boat's lines, not the angler's rods.

## More than one lake: the data model (Dec 2026)
`docs/LAKES-WALLEYE-SPEC.md`, build step 1. Tables and columns only; no screen, rule or number on Lake Michigan changes.
- The spec says Tern. The app is Waypoint and stays Waypoint; the spec's own Open list says not to rename.
- `lakes` holds each lake's bounds and model source. Only Michigan is active. The map and the lake model job are to share these bounds; in this step the job reads them (`modelSetup` returns `lakes`, `lake_bounds` in the Python job) and falls back to its built-in Lake Michigan box if a setup carries none. The map still uses its own outline until step 10.
- The job still runs once, for Lake Michigan: `modelSetup` returns only active lakes whose source is `lmhofs`. One run per lake and `lake_id` on its output come with step 10.
- Home port: the spec asks for `profiles.home_port_id`. `profiles.default_port_id` already is the home port, so no second column was added. `last_port_by_lake` is new.
- `ports.jurisdiction` allows MI, WI, IL, IN, OH, PA, NY and ON (the spec lists five; the existing ports are in Wisconsin, Illinois and Indiana too). It is filled from `state` for every existing port.
- `ports.target_species` defaults to chinook, brown trout and lake trout, which is what every existing port offers. Walleye ports will say walleye when they are seeded (step 4).
- Thresholds gained `species`, `lake` and `basin` columns here; step 2 moved scoped values to their own table (see Threshold scopes, below).
- New thresholds `border_notice_miles` 2, `clarity_port_miles` 5 and `clarity_max_age_days` 5 are the spec's starting values. Nothing reads them yet.
- Recommendations get no new columns: a recommendation's delivery record will sit inside its stored engine output. `passes` has the columns.
- The walleye spoon tier is a size label on `model_sizes`, not a new column.
- `dive_observations`: an angler's row needs their id; a maker's figure has no angler and must carry `source_url`. No Precision Trolling figure may ever be stored.
- Left for their own steps: walleye rod types (5), the engine and sync reading the new lure types and delivery fields (6), Ticked bottom (7), regulation links and notices content (12).
## Sign-in timed out, the old domain and in-app browsers (Dec 2026)

- **What was reported.** Anglers landing on `https://waypointtrolling.com/?error=invalid_request&error_code=bad_oauth_state&error_description=OAuth+state+has+expired`, on the raw Home screen with nothing said.
- **The cause.** Supabase keeps a Google sign-in attempt for five minutes (measured on 6 December: still good at 4:50, expired at 5:15). An angler who finishes at Google after that (a slow password or two-step check, a Google tab left open and picked up later, or a hand-off out of an in-app browser) is sent back to the Site URL with that error. Reproduced on 6 December by calling Supabase's callback with the state of an attempt from the day before: it answered with exactly that address; a fresh state did not.
- **Not the domain move.** Read from Supabase the same day: the Site URL is `https://waypointtrolling.com`, and both `waypointtrolling.com` and `terntrolling.com` are on the redirect list (a sign-in asked to return to either is sent there; one asked to return to the netlify.app address falls back to the Site URL). Every `redirectTo` in the code is built from `window.location.origin`.
- **The old domain served the app.** `terntrolling.com` and `www.terntrolling.com` answered 200 with the app, a second origin with its own saved setup, log and sign-in. `netlify.toml` now sends every address on them to the same address on `waypointtrolling.com` with a 301, before any page loads.
- **What an angler sees now.** The error is taken out of the address and said in the app's words with Try again and Close (docs/ACCOUNTS-PRIVACY.md, Sign-in). The provider's description is never shown, being text from the address bar.
- **In-app browsers.** Google refuses to sign in inside an embedded browser, and a hand-off part-way loses the attempt. There the Google button is replaced by a line pointing to the email link. Chosen over an "Open in your browser" button because no link opens Safari from Facebook's browser on an iPhone; the line says where the menu is.

## Threshold scopes (Dec 2026)
`docs/LAKES-WALLEYE-SPEC.md`, build step 2, the first half.
- **Scoped values sit in their own table, `threshold_scopes`.** Step 1 put `species`, `lake` and `basin` columns on `thresholds`. About twenty places read a threshold by its name alone; a second row with the same name would have changed what they read. So `thresholds` keeps one default row per name, read exactly as before, and the three columns are dropped again. A scoped row must name a threshold that exists and at least one of species, lake or basin.
- **Lookup order:** basin, then lake, then the default. At the same level a row for the asked species beats a row for every species. A species row with no lake applies on every lake, below any lake or basin row.
- **Who reads the scoped value:** the recommendation (`rulesetForPort` in `src/server/ruleset.ts`). The other readers (jobs, summaries, Ask, the log) still read the defaults; each moves over when a scoped value it reads is first seeded.
- **No scoped row is seeded**, so every port reads the defaults and nothing changes.
- **The per-lake fishable cutoffs are not built.** The spec gives walleye-lake cutoffs for "caution" and "not fishable" and calls the Lake Michigan ones "existing". There are none: the build spec says "Give no go or no-go advice, no comfort rating, and no color that implies safe or unsafe conditions", and Ask Waypoint reports the forecast only. Stopped and asked the owner.
- The admin screen does not edit scoped values yet; there are none to edit.

## Steep waves are described, not rated (Dec 2026)
`docs/LAKES-WALLEYE-SPEC.md`, build step 2, the second half. The owner chose "Describe, don't judge" (2026-12-06).
- The spec's "caution" and "not fishable" cutoffs are not built, on any lake. The build spec's rule stands: no go or no-go advice, no comfort rating.
- What is built: a wave is steep when its height in feet is more than half its period in seconds. The forecast names it in the spec's words, "2 ft at 3 seconds: short, steep chop", for the buoy's reading now ("Measured ...") and for the tallest steep hour of the forecast ("Forecast for 2 PM, ..."). No colour, no icon, no verdict.
- It is said from `steep_wave_min_ft` up: 2 ft by default, which is the spec's figure for Erie's Central and Eastern Basins and is used for Lake Michigan and Lake Huron's main lake too, since the spec gives those no number. 1.5 ft on Erie's Western Basin, Lake St. Clair and Saginaw Bay (scoped rows). All owner estimates, for the captains to confirm.
- This is on every lake, Lake Michigan included: a new line appears there when a wave of 2 ft or more is steep.
- The spec's 3 ft and 4 ft "not fishable" heights are not stored anywhere.
- The acceptance check "the same wave height reads fishable at a Lake Michigan port and caution at a Western Basin port" becomes: the same steep wave is described at a shallow-water port and not at a Lake Michigan port (`e2e/wave-chop.spec.ts`).

## The port picker with lake tabs (Dec 2026)
`docs/LAKES-WALLEYE-SPEC.md`, section 2, build step 3.
- **One lake, nothing changes.** While only one lake has a port an angler is offered, Home keeps its Port list, Weather its port buttons and setup its Home port list, and no lake is named anywhere. The picker with tabs (`src/components/ports/port-picker.tsx`) replaces all three once a second lake has a port.
- **A lake in testing** (`lakes.active` and `admin_only`) is listed for a signed-in admin only. The page arrives with the public list; an admin's phone then asks `/api/ports` for the rest. A test port's own pages open by address for anyone who has the address: it is unlisted, not secret.
- **Near me** appears only when the phone already allows location; the picker never asks. Home's Use my location button is not in the tabbed picker.
- **Set as home port** is a home button on each port row, not a row menu: one tap, 48px, pressed on the home port. It is on Home's picker only.
- **Remembered:** the home port is unchanged (`fathom.home-port`, `profiles.default_port_id`). The port last used on each lake is kept on the phone and, signed in, in `profiles.last_port_by_lake`; a lake's tab marks it "Last used".
- **"Now showing Lake Erie, walleye."** is said once a visit, the first time a port on another lake is picked, on Home and on Weather.
- **Not in this step:** the lake in the headings of reports, catches, summaries and season; the history lake filter; the lake map's chip. A walleye port still gets the salmon and trout questions and rules until steps 5 to 8; that is seen by admins only.
- The spec's "top bar" is Home's trip row and Weather's heading, where the port is named today.

## W1 ports and stations (Dec 2026)
`docs/LAKES-WALLEYE-SPEC.md`, sections 1 and 3, build step 4. The list for the owner to confirm is `docs/W1-PORTS.md`.
- **Coordinates** are the launch ramp from Michigan DNR's boat launch listing, never from memory. `ports.coords_source` names the listing's site and `ports.coords_confirmed_at` stays empty until the owner checks a port. No port, Lake Michigan's included, is confirmed today.
- **Twelve ports, not thirteen.** Linwood is not in the state listing and was left out rather than guessed. Standish is the Pine River Mouth launch, Tawas the East Tawas launch; both for the owner to confirm, with the inner and outer Saginaw Bay split, which the spec does not draw.
- **A lake that is off costs nothing and shows nowhere.** A port is listed when its lake is on and out of testing (`portListed`), and worked by the jobs when its lake is on, in testing or not (`portWorked`, `stationWorked`, all in `src/server/lakes.ts`). The map, the boat page and the catalog's port list use the first; the conditions refresh, alerts, radar, the DNR reports job, station discovery and the catches screen use the second.
- **No recommendation for a port on a lake that is off.** The ruleset's port list is the worked ports too, so `/api/recommend` asked for such a port by name answers that it does not know it. Found on the live site after the merge.
- **A station belongs to one lake** and is linked only to ports on that lake, in the seed, the migration and discovery. Discovery places a Seagull station by the lakes' bounds, smallest box first (Lake St. Clair's box is inside Lake Erie's); Lake Michigan keeps the box it has always used. An NWS observation station takes its port's lake.
- **Stations seeded:** NDBC only, from the owner's file, within 40 miles of a W1 port, with NDBC's own names and positions. Seagull's are left to discovery.
- **No admin screen for the lake switches** in this step. They are set by SQL on the owner's word.
- **Not changed:** the log's port list (`/api/catalog`) is the listed ports, so an admin cannot yet log a trip at a test port; that comes with the walleye log steps.

## The database connection limit (Dec 2026)
Seven deploys in an hour on 7 December left old and new copies of the server running together, and Supabase's session pooler, which takes 15 clients, refused connections for a few seconds at a time ("max clients reached in session mode"). The catalog, the recommendation and three signed-in reads answered with errors.
- **Two connections a server copy, not three,** given back after five idle seconds (`POOL_OPTIONS` in `src/server/db.ts`). A request's parallel reads queue on the two.
- **A full pooler is waited out:** the pool tries again after 150, 400 and 1000 ms. The refusal comes at connect, before any statement runs, so nothing is repeated. Any other error is passed on at once.
- **Not done:** moving `DATABASE_URL` to Supabase's transaction pooler, which is the larger fix and the owner's setting to change. It needs a check that nothing relies on a session (the boat save takes a transaction-scoped advisory lock, which is fine there).
## Walleye rod types and the setup target (Dec 2026)
`docs/LAKES-WALLEYE-SPEC.md`, section 6, build step 5.
- **Three new rod types:** inline board rod, mast or big board line, bottom bouncer rod. A walleye setup offers inline board, diver and downrigger first, with mast line, bottom bouncer and flat line under More; a salmon and trout setup keeps the list it had. The server refuses a walleye-only rod in a salmon and trout setup.
- **Behind the board:** flat line, snap weight, diving weight, Jet Diver or lead core segment, and a side (port, starboard, either). Size is asked where a column fits it: snap weight in ounces (`weight_oz`) and lead core segment in colors (`leadcore_colors`). A diving weight's and a Jet Diver's size are not asked yet: their sizes are model numbers, not ounces, and the spec names no column for them. For the owner to decide with the catalog (step 6).
- **A bottom bouncer's weight has no starting value.** It shows "Weight not set" until the angler sets it; nothing is guessed.
- **One default a target.** `boat_setups.target` is salmon_trout or walleye, and an angler keeps one default setup for each (`defaultSetupOf(boat, target)`, `makeDefault`, `removeSetup` in `src/lib/boat.ts`; the unique index is on user and target).
- **Who sees the choice.** My boat shows "Fishing for: Salmon and trout / Walleye" only when a walleye port is offered to the visitor, or the boat already keeps a walleye setup. With the walleye lakes off or in testing, that is admins only; every other angler's My boat is unchanged.
- **Home and the trip.** Home uses the setups for what the chosen port is fished for (`setupTargetFor`), so a walleye port never borrows the salmon rods. Start a trip and the four setup steps stay salmon and trout until the walleye log and rules are built.
- **Walleye rods take no line in a spread yet.** The engine gives the three new types no depth reach, so `buildSpread` leaves them out until the rules and dive depths (steps 7 and 8) say where they run.
- **"Use a typical walleye boat"** fills two inline board rods with a 2 oz snap weight, two flat, and two diver rods: the spec's starting value.
- **The rod limit line** under the rods still names Michigan's limit. Ohio's and Ontario's come with the regulation links (section 13), not here.

## The walleye catalog and the delivery record (Dec 2026)
`docs/LAKES-WALLEYE-SPEC.md`, sections 5 and 7, build step 6.
- **Loaded into the catalog file:** the owner's `seed/walleye` files, through the same importer as the trout files (`npm run catalog:add-csv -- seed/walleye --target walleye`). Six models, eight sizes, 395 colours, three new makers (Bandit Lures, Reef Runner, Wolverine Tackle). The five models with no colours in the file are left out, as the importer has always done. No photos, no base colours: nothing walleye can be recommended on colour yet. What was read and what was left out is in `seed/walleye/README-WALLEYE-SEED.md`.
- **The "walleye size tier" is `model_sizes.target`** (salmon_trout or walleye). A size, not a model, carries it, so one spoon can have a salmon size and a walleye size. Crankbaits and crawler harnesses are always walleye; the loader refuses one marked otherwise. Every size already in the catalog is a salmon and trout size.
- **A walleye lure is on no screen yet.** The one query every lure list reads (`catalogLuresSql` in `src/server/ruleset.ts`) takes a target, and the recommendation, the log's pickers and voice all read salmon and trout. Without this the small walleye spoons would have been recommended for salmon. The walleye list is read when the walleye rules (step 8) and log (step 13) are built.
- **A crankbait's deepest dive** (`models.max_dive_ft`) is the deepest figure the owner's file states in a row's note ("Trolls to 27 ft", "Runs 7 to 16 ft"), read by pattern; a note that states none gives none. `lip` is not in the files and is left empty. These are shop and maker figures, not Precision Trolling's.
- **Crawler harnesses are generic:** four models under the maker "Generic", one a blade style, each with the four colours `walleye_lures.csv` names for Lake Erie. The files do not tie a colour to a blade, so every blade has all four. No maker's harness is seeded until the owner names one.
- **Wolverine Tackle and "Silver Streak" are two maker rows.** The owner's walleye file names the maker Wolverine Tackle; the salmon Silver Streak spoons were loaded under "Silver Streak". Joining them renames a maker in the live catalog, so it waits for the owner's word.
- **The file's approval is the owner's merge,** as with the flashers and flies: the walleye rows were not in what was approved on 5 December. Loading is the Seed catalog workflow, run by hand, after the migration.
- **The delivery record** (`packages/engine/src/delivery.ts`): the spec's seven methods and the lead, weight, colours, diver and board that go with one. A pass keeps it in its own columns and gives it back; a recommended line has a place for it (`Setup.delivery`), empty until a walleye rule fills it. No screen asks for it yet (step 13).
- **Which rod supplies which method:** a board rod by what is behind it (flat line, snap weight, diving weight as inline weight, Jet Diver as mini diver, lead core segment as lead core); a diver rod as mini diver; downrigger, flat line and bottom bouncer as themselves. All seven methods are supplied and the walleye rods supply nothing else. Treating a Jet Diver and a diver rod both as "mini diver" is a reading of the spec for the owner to confirm.
- **A rule that names a method no rod supplies is refused** by the rule's own schema, and `undeliverableRules` lists any in a rule set; a test runs it over the seeded rules. No Lake Michigan rule names a method.

## Dive depths (Dec 2026)

Step 7 of `docs/LAKES-WALLEYE-SPEC.md`. Waypoint copies no dive chart, so a depth comes from the angler, from other anglers, or from a maker's own published figure, and says which.

- **My depths** is a card on the walleye side of My boat (`src/components/boat/my-depths.tsx`, `/api/account/depths`). It needs a sign-in, because the depths live on the account (`dive_observations`), not on the phone. Signed out it says "Sign in to keep your depths." and asks the server for nothing. The salmon and trout side does not show it.
- **Added by hand** is method `typed`: a lure from the walleye catalog or a device in the angler's words ("2 oz snap weight"), line type and test, feet out, speed, and the depth it ran.
- **Ticked bottom** is a field on a pass (`passes.ticked_bottom`). When a pass arrives with it on, and has a lure or a delivery, feet out and the water depth, the server writes one `ticked_bottom` depth tied to that pass (`depthFromPass` in `src/server/depths.ts`). Editing the pass rewrites it; turning the switch off, or deleting the pass or the log, removes it. A typed depth is not tied to a pass and stays until the angler removes it.
- **The switch in the log comes with step 13**, with the other delivery fields. This step builds the server side and the list only.
- **Which answer wins** (`depthFor` in `src/lib/dive-depth.ts`): the angler's own latest matching depth ("from your depths"), else the shared figure at five or more anglers ("from N Waypoint anglers"), else a maker's figure ("maker's figure"), else the plain line "Start 60 to 80 ft back. Depth unknown; tick bottom once and Waypoint will remember it."
- **Same lure, line class and feet out** means: same lure or device, same line type and pound test, and feet out within the same 10 ft step. Speed is kept on the row but is not part of the match.
- **Shared** counts ticked-bottom depths only, from anglers who said yes to "improve the app" (`angler_choices.improve_app`). It is the median of each angler's own median, so one angler with fifty ticks counts once. The floor is `min_anglers_stat`.
- **No maker figures are loaded.** The owner's lure notes give a maximum dive depth and no feet out, so there is nothing honest to seed. `dive_tables.csv` is not in the repo yet; it is untouched here.
- **Not yet in the My data export.** Depths are deleted with the account (cascade) but are not in the CSV download. That is noted for a later step.

## Walleye rules, behind the flag (Dec 2026)

Step 8 of `docs/LAKES-WALLEYE-SPEC.md` (section 10). Walleye is a target the engine can run, with its own rules W01 to W21. Nobody can ask for it yet: the recommendation request does not take it, and the walleye lakes are off. The screens that will ask come in step 13.

- **Same engine, new target.** `context.target = "walleye"` runs the rules filed under the species walleye, the way a trout target runs its own. Of the Lake Michigan rules only the color rules that rest on science still apply. A Lake Michigan result is unchanged; the tests compare it before and after.
- **Rules name their lakes.** When the caller says which lake a port is on (`context.lake`), a rule runs only on the lakes it names. The walleye rules name Huron and Erie. Lake Michigan callers send no lake today, so nothing is held back.
- **Lure types.** A walleye spread runs crankbaits, crawler harnesses and spoons. A location rule for walleye names no mode: offshore, staging and near shore are Lake Michigan salmon water.
- **Depth comes from the angler's sonar marks** (`context.marks_depth_ft`): lures run from 5 ft above the marks down to the marks, never below (`walleye_above_marks_ft`, an estimate). A lure depth the angler states outright still wins.
- **No season depths are invented.** The spec says the season calendar comes after reports and marks, but gives no numbers. The three season rules (W04 to W06) read thresholds that are blank, so they are skipped and the engine asks "How deep are the fish marking on your sonar?" A captain sets the ranges in admin and the rules start working with no deploy. Depth from fishing reports comes with step 9.
- **The year by month** is a starting value: spring March to June, summer July and August, fall and winter September to February. The spec names the seasons and not the months.
- **Speed** is the spec's numbers: 1.0 to 1.5 mph below 48 F, harnesses 1.0 to 1.8, spoons and crankbaits 2.0 to 3.0. Harnesses and the faster lures share no speed, so one spread runs one or the other and the result says which was dropped and why. In summer harnesses lead, so a boat with harnesses gets a harness spread.
- **With no surface temperature** the cold-water rules are skipped as unknown, not applied.
- **Clarity** uses the engine's words: clear, stained, murky (the screens will say "Muddy"). Stained or murky ranks chartreuse, orange, black and purple first and puts crankbaits first; clear ranks silver and white first and adds the longer-leads tip. Unknown fires neither and the result says "Water clarity unknown, so the colors are the pick for all conditions."
- **The late fall night tip** shows only on Erie, October to December, and only when the angler picked a night trip (`context.night_trip`).
- **Off until a captain reviews them:** W20 (Central Basin summer depth cap, reading a blank threshold) and W21 (Lake St. Clair). With W21 off, St. Clair gets no recommendation at all.
- **Board lines are staggered** in `buildSpread`: after the fixed and adjustable rods take their setups, board rods take the rest, spread evenly across the setup's depth, shallowest outside and deepest inside. One board line runs at the marks. A bottom bouncer still takes no line: the rules do not place the bottom yet.
- **No rule names a delivery method.** The spec lists the methods but not which lure goes on which, so the method comes from the rod (`deliveryMethodOf`), not a rule.
- **The live catalog has no walleye lure the engine can recommend yet:** the walleye colors have no base color confirmed. Until the owner reviews them, a walleye run on the live catalog reports that the catalog has nothing to run.

## Walleye reports and the new-port fallback (Dec 2026)

Step 9 of `docs/LAKES-WALLEYE-SPEC.md` (section 11). The walleye lakes are still off, so nothing here changes what the live site reads or shows.

- **Which DNR paragraph a walleye port reads is data** (`ports.report_places`, seeded from `seed/walleye/ports.ts`). A port reads its own paragraph first, including a shared one such as "Tawas/Au Gres", then the places listed for it. The mapping came from reading 52 weekly bulletins (Sept 2025 to Nov 2026) and is written out in `docs/W1-PORTS.md`: Standish reads Tawas/Au Gres; Bay City reads Lower Saginaw Bay; Quanicassee, Sebewaing and Caseville read Eastern Saginaw Bay; the Michigan Lake Erie ports read Lake Erie.
- **Not mapped:** "Western Saginaw Bay" (2 bulletins), the "Lake Huron" paragraph, the Monroe County and Wayne County paragraphs, and Port Austin, which has its own paragraph only now and then. The owner can add a place to a port's list with no deploy.
- **An area paragraph is read once** and its rows are written for every port that reads it. The model is told the DNR's place name, not the port's.
- **Walleye has its own extraction prompt and row shape** (`EXTRACT_WALLEYE_PROMPT_VERSION`): species walleye, yellow perch, smallmouth bass or other; presentation, lead and weight beside depth, speed and lure. The salmon prompt is unchanged. A lead the paragraph does not state is rejected like any other invented number. There are no walleye extraction evals yet.
- **Ohio has no source.** The Ohio ports get no report rows and start at the next level down.
- **Report depth does not reach the walleye engine yet.** The recommendation request cannot ask for walleye until step 13, so wiring it now could not be tested end to end.
- **The fallback order** (`fallbackFor` in `src/lib/port-fallback.ts`), only for a port with a basin: the port's own shared catches at `min_anglers_port`; else the basin's, labeled "Across the Western Basin", counting only ports in the basin and needing the same number of anglers across it; else the DNR's report, labeled "Michigan DNR report" with its date; else "Starting pattern. No catches logged here yet." Every level below the port's own adds "Log a trip to start this port's numbers." Lake Michigan ports have no basin and are unchanged.
- **The label and the prompt are on the catches screen only** for now. The pattern level names the level; it does not link to a recommendation, because no walleye recommendation can be asked for yet.
- **With a basin's totals showing, "With nearby" adds nothing:** the basin already covers the neighbors.
## Lake models and the lake map, one lake at a time (Dec 2026)

Step 10 of `docs/LAKES-WALLEYE-SPEC.md` (sections 2 and 4). Only Lake Michigan is on, so the job reads what it read before and the map is Lake Michigan's with no chip.

- **Checked on NOAA's bucket, 2026-12-07.** Lake Erie's model (LEOFS) is under `leofs/netcdf/` with the same file names, runs, hours and variables as the Lake Michigan and Huron model: 6,106 nodes, 20 layers, about 13 MB a file, on the bucket about 2 h 35 min after the run. There is nothing under `hecwfs`, so Lake St. Clair has no model and ships with ports, stations and weather only, as the spec allows.
- **The job runs once per model, not once per lake.** Lake Michigan and Lake Huron are the same NOAA files, so they are read once and split by each lake's box. One model failing costs its own lakes that run and no other's.
- **The job is told every lake that is on**, in testing or not, as the other jobs are. A lake that is off costs no reads.
- **A port with no shore gets one sample point, "near": the deepest model node within 5 miles.** The Lake Michigan rule walks east or west to 60, 120 and 200 ft of water; the walleye ports name no shore, and western Lake Erie and Saginaw Bay never reach those depths. 5 miles is the distance the spec uses to sample near a port. This is a starting rule for the captains: at Bay City the deepest node is 0.9 miles out at 42 ft, which is the shipping channel.
- **The recommendation does not read that point yet.** Conditions ask for the "mid" point. Wiring a walleye port's one point in belongs with the walleye recommendation (step 13).
- **A grid is stored for the lake it names** (`lake_surface.lake_id`) and held to that lake's box; one that names no lake is Lake Michigan's. Each lake keeps its last four.
- **Two migrations.** The first adds the lake to a grid and goes on before the deploy. The second drops the old rule that a grid is unique by time alone and goes on after, because the code live before this deploy writes by time alone.
- **The map shows one lake** (`/api/lake?lake=`): its ports, its grid, its shoreline from Natural Earth, framed to its bounds in `lakes`. It opens on the lake of the port used last. Lake Michigan keeps its board's frame and outline.
- **The lake chip** shows only when the visitor may see more than one lake. It changes the lake on the map and not the current port. While the map is on another lake a bar reads "Viewing Lake Erie. Tap a port to switch."; a tap on a pin there makes it the port used last. Home still opens on a home port first when one is set.
- **Layers follow the data.** A lake with no grid has no legend. On a lake other than Lake Michigan the break layer is offered only when some water has a break; Lake Michigan offers it as before.
- **Ports that sit close together** (western Lake Erie, Saginaw Bay) each take their own label row as the tap area, so no port's area lies over another's. Lake Michigan's tap areas are unchanged.
- **A walleye port has no headline on the map.** The brief is written for salmon and trout; the port's sheet shows its readings only until the walleye brief exists (step 13).
- **Not built here:** station pins and the hollow "Out for the season" pin, the Ontario line (step 12), and Lake St. Clair's map layers (no model).

## Water clarity entry (Dec 2026)

Step 11 of `docs/LAKES-WALLEYE-SPEC.md` (section 8). Most of it was already built: Home, trip start and the trip have asked for clarity since the first phases, and the walleye rules have read it since step 8 (W08, W15 to W17, and "Water clarity unknown, so the colors are the pick for all conditions" when there is none).

- **A walleye port says Clear, Stained, Muddy.** The value kept, sent and stored is still `murky`, the rules' word, on every lake. A salmon and trout port keeps "Murky", so no Lake Michigan screen changes.
- **One place for the words and the kept answer** (`src/lib/clarity.ts`): the choices by what the port is fished for, an answer's name, and reading and writing the port's last answer on the phone. Home uses it; the answer is shown back in the same words in You said and the basis tiles.
- **Trip start and the trip still say "Murky".** A trip is a salmon and trout trip until walleye trips are built (step 13); the trip screens read the same list and will pass "walleye" then.
- **Home's answer and the trip's answer stay separate**, as they are today. Making them one answer would change Lake Michigan's Home, which the spec's checks forbid; it is the owner's call.
- **Satellite clarity is not built**, and its thresholds (`clarity_port_miles`, `clarity_max_age_days`) are not seeded: nothing reads them yet. The spec says to confirm which CoastWatch dataset is maintained first.
## The Ontario line, limits links and lake notices (Dec 2026)

Lakes and walleye, build step 12 (`docs/LAKES-WALLEYE-SPEC.md`, 8 and 9). The tables were already there from step 2; this fills them and puts them on screen.

- **The line is Natural Earth's.** The Ontario line and the three state lines that reach into Lake Erie (Michigan and Ohio, Ohio and Pennsylvania, Pennsylvania and New York) come from Natural Earth's 1:10m boundary files, public domain, rounded to four places (`src/lib/border-lines.ts`). It is a map line for a reminder, not a survey. Nothing was placed from memory.
- **Which side.** `against` in `src/lib/border.ts` finds the nearest stretch of a line and says which side the point is on. The reminder is named for the far side: a boat in Michigan water near the Ohio line reads "Near the Ohio line. Ohio licence and limits apply across it." The spec gives only Ontario's sentence; a state's is the same sentence with its name. When the Ontario line and a state line are both near, Ontario's is the one shown.
- **One reminder per trip** is kept on the phone by the trip's id. After it has shown, the trip gets no second one, for that line or another. It needs location and the port's lake to have a line, and it is asked for every ten seconds while the trip is open. `Got it` puts it away.
- **A catch across the line** is tagged `passes.jurisdiction = 'ON'` when it is saved, from the position the phone sent. A pass on this side, or with no position, is left empty: its port says whose water it is. Passes across a state line are not tagged; the spec asks for Ontario only.
- **Links seeded.** Ontario: Zone 19 for Lake Erie and Lake St. Clair, as the spec gives it. Lake Huron links to the summary's front page, because its zone pages could not be confirmed: this session's network would not fetch ontario.ca even after the host was allowed. Michigan: the page the app already links to from its season notes (`michigan.gov/dnrdigests`), for Lake Huron, Lake St. Clair and Lake Erie. Lake Michigan gets no row, so its screens are unchanged. Ohio, Pennsylvania and New York have no row yet; their ports will show no "Check current limits" until one is added. The licence page for non-residents is in each Ontario row's notes.
- **Where they show.** "Check current limits" and a lake notice are rows in Home's Go deeper list, after Fishing reports, once the setup is on screen. Each opens the agency's page in a new tab. A notice shows only in its season, by the port's own date.
- **Rod limits** stay in notes. Nothing caps the spread builder.
- **Not built here.** The trip form does not offer walleye ports yet (step 13), so nobody reaches the reminder until it does. Ask Waypoint's Ontario and algae answers are step 13's.

## A walleye port gets a walleye recommendation (Dec 2026)

Lakes and walleye, build step 13, first part (`docs/LAKES-WALLEYE-SPEC.md`, 12 and 16). Step 13 is split into parts, one pull request each: this one, then the spread's board view with delivery, the log and voice, the brief and Home's words, Ask Waypoint, and the evals.

- **The port decides the fish.** A port whose `target_species` has walleye runs the walleye rules, whatever target the request names. A request for walleye at any other port is treated as if it named no target. So Lake Michigan cannot be asked for walleye and a walleye port cannot be asked for salmon.
- **Lures.** `loadRuleset` reads the walleye lures beside the salmon and trout ones, in `walleye_catalog`. `rulesetForPort` hands a walleye port that catalog and every other port the one it always had. The two are never mixed.
- **What the rules are told.** The port's lake and basin (so a rule held to Lake Erie no longer runs on Lake Huron), the sonar marks, and `night_trip` when the trip's time is after sunset. Before sunrise is not a night trip: the app treats that as planning the morning.
- **One depth question.** With no marks the engine asks for them, and the server passes that on as the question `marks`. Home shows one number field, "Depth of marks on sonar", in feet, up to 200. A walleye port is not asked for a break or a lure depth, and it has no fish picker.
- **The depth's label.** A depth read from the marks is the angler's own answer: "Your answer" on the conditions row, "Depth · your sonar marks" in the basis, "Depth comes from the marks on your sonar." as the reason, and level 4 for confidence, the same as a break depth the angler gives.
- **Season words.** Home says "Walleye rules", and the season line reads "Walleye rules apply, because this is a walleye port." The season notes' Michigan regulations link is not shown at a walleye port: its agency's page is the Check current limits row.
- **Reports.** A walleye port's recommendation reads walleye report lines only.
- **Not in this part.** A line's delivery method, lead and weight; the board layout view; the trip form and log for walleye; the walleye brief; Ask Waypoint. The explaining model has not been taught walleye, so until its part is built a walleye explanation that fails the checks falls back to the template, as any other does.

## A walleye spread says how each line gets down, with a board view (Dec 2026)

Lakes and walleye, build step 13, second part (`docs/LAKES-WALLEYE-SPEC.md`, 7 and 12).

- **The delivery record comes from the rod.** No walleye rule names a delivery method, so a line's record is its rod's: the method (`deliveryMethodOf`), the weight, lead core or Jet Diver the rod's own row names, the board, and the board's place. `rodDelivery` in the engine builds it; `buildSpread` adds it only when told the spread is a walleye one.
- **Sides.** A board rod keeps the side it was given. A rod set to "either" goes out on the side with fewer lines, port first. The place (outside, middle, inside) is now the line's place on its own side: shallowest outside, deepest inside. One line on a side has no place. The depths are staggered across all the board lines as before, so the lines and their depths did not change.
- **The lead comes only from the angler's own depths.** A line's feet out is filled from My depths when the angler has a depth for the same lure behind the same weight or diver (a flat line matches a depth with no device) that ran inside the setup's depth range. Of those, the one nearest the line's depth, the newest on a tie. It is shown with the depth it ran and "from your depths". The app works no lead out, and reads no dive chart. The setup's own depth range is the only tolerance, so no new number was made up.
- **Not looked up yet.** The shared figure and a maker's figure answer "how deep at this many feet out", not "how many feet out for this depth", and there are none in the data. They are left for when there are.
- **Nothing known.** A line with no lead says "Feet out not known yet", and the spec's sentence ("Start 60 to 80 ft back. Depth unknown; tick bottom once and Waypoint will remember it.") shows once under the list. A downrigger's depth is set at the ball, so it gets neither.
- **A visitor** has no depths, so every lead is unknown.
- **The views.** In the rods sheet on Home, a walleye spread has two buttons, Rods and Boards, each 48px tall; the one in use is filled, underlined and `aria-pressed`. Rods is the list as before with a line for delivery, side and lead. Boards lists the port side and the starboard side from the outside board in, then the lines off the boat itself. The buttons show only when the spread has a board line.
- **Lake Michigan.** A salmon spread's lines carry no delivery, side or lead, and its rods sheet is the list it was. A test holds the line's fields to the six it had.
- **Not in this part.** Rule-named delivery (no rule names one), the bottom bouncer's line (the rules do not place the bottom yet), and writing a recommended line's record onto a logged pass, which comes with the log's part.
## A walleye trip in the log (Dec 2026)

Lakes and walleye, build step 13, third part (`docs/LAKES-WALLEYE-SPEC.md`, 7 and 12). Voice terms are their own part, after this one.

- **The port decides what a trip is for.** The log's catalog (`src/server/log-catalog.ts`, `/api/catalog`) now lists the ports this person is offered: an admin also gets the ports of a lake in testing. When any of them is a walleye port, the catalog carries a `walleye` part with those ports' names and the walleye lures. A trip at one of those ports is a walleye trip (`tripTarget`), and its pickers read the walleye lures in place of the salmon and trout ones (`catalogFor`). Nothing is stored on the trip: its port says it.
- **Who is asking.** The phone sends its sign-in with the catalog request. An admin's answer is `private, no-store`; everyone else's is cached as before, and the answer varies by `Authorization`.
- **Trip start.** A walleye port asks clarity as Clear, Stained, Muddy (kept as `murky`), and offers the walleye rod setups, not the salmon ones. Rods set up from this form at a walleye port are saved as a walleye setup named "Walleye rods".
- **Setting a line.** Lure types are Crankbait, Crawler harness and Spoon, drawn from the walleye lures. The form asks how the line gets down (the spec's seven methods), the weight, lead core colors or diver that go with the method, feet out, the board and its place. No attractor, leader or break depth is asked. Changing the method clears the fields that went with the last one.
- **Depth is typed.** A walleye line's depth and feet out are number fields, not steppers, and the depth must be typed before the line goes down. The app has no depth to start a walleye line from, and none was made up. Until the phone gives the boat's speed, a walleye pass starts at 2.0 mph, the middle of the spec's 1.0 to 3.0 mph (section "What is different about walleye"). **Owner to confirm.**
- **Ticked bottom.** A line that is down on a walleye trip has a Ticked bottom button. It asks the water depth right now and the feet out, and marks the pass. On the server that pass, with a lure or a device, is a measured dive depth in My depths (built in step 7). It is asked on the line that is down, not in the set-line form, because it happens after the line is set.
- **Fish.** A catch on a walleye trip is Walleye or Other. No other Lake Erie fish is named until the owner lists them. History's pass editor offers the same two for a walleye pass.
- **Server.** A pass may now be a crankbait or a crawler harness (the table already allowed both).
- **Combined figures stay Lake Michigan's.** The nightly rebuild and the lure review queue leave out any pass at a walleye port and any pass on a walleye lure type. Without this a walleye spoon pass would have counted in the salmon figures, and a crankbait figure would have failed the table's check. Walleye shared figures are step 11's port, basin and lake levels.
- **The border reminder** from step 12 can now be reached: it shows on a trip at a port near the line.
- **Not in this part.** Voice terms ("40 back", "two ounce snap weight", "three colors", "harness", the new makers) and the voice model's walleye fish and lures. Filling a line's delivery from its rod, or from the recommended line. Line names for a walleye trip started without a rod setup are still the salmon names ("Port rigger"). A trip started from today's setups rounds a walleye depth to the nearest 5 ft, as it does for salmon. History's lake filter.

## Voice on a walleye trip (Dec 2026)

`docs/LAKES-WALLEYE-SPEC.md`, section 12: "Voice parser learns '40 back', 'two ounce snap weight', 'three colors', 'harness' and the new maker names." Step 13, part 3 (voice half).

- **Which trip.** A trip at a walleye port is a walleye trip, as in the log. The phone works it out from the catalog (`tripTarget`); the server from the trip's own port, never from what the phone sends. A salmon and trout trip keeps its parser, prompt, wire shape and checks exactly as they were; tests hold that.
- **On the phone, with no signal.** Only two things are new: "<line> 40 back" (also "let the <line> out to 60 back") changes that line's lead, and "landed, walleye" names the fish. Anything longer goes whole to the model, as before.
- **The model on a walleye trip** gets its own rules (`SYSTEM_WALLEYE`), the walleye lures that share a word with the sentence, and the walleye makers' names so a misheard one can be placed. Its setting also carries `weight_oz` and `method` (`voiceWireWalleye`). Checks: a lure id must be a walleye lure, the only species is walleye, a method outside the list fails the whole reading and the words are kept as a note.
- **Where it lands.** What was said about the rig goes on the pass's delivery fields (`withSaid`): "40 back" is `lead_ft`, "two ounce snap weight" the method and `weight_oz`, "three colors" lead core. The salmon `rig_setting` is never written on a walleye pass. A weight said with no method is kept only if the line's method takes a weight. A line set for the first time by voice takes no rig details from another line.
- **Words.** "Harness" and "crawler" are a crawler harness; "crankbait", "crank", "stickbait", "body bait" and "plug" are a crankbait.
- **Depth still has to be said** the first time a line is set, as it has to be typed when tapping. With none, nothing is set and the words are kept as a note. Open: whether a walleye line may go down with no depth.
- **Limits.** A weight over 64 oz, a lead over 1,000 ft or more than 10 colors is asked for again, because a pass cannot hold it.
- **Left out.** Other fish on a walleye trip (the owner has not listed them), a board or its place by voice, a diver's model by voice, and walleye voice evals (they come with the walleye evals).

## A walleye port's conditions brief (Dec 2026)

`docs/LAKES-WALLEYE-SPEC.md`, section 12: "Home: the brief names the lake and basin and uses clarity and wave wording for walleye ports" and "Conditions brief: a walleye variant of `brief_facts`." Step 13, part 4.

- **Facts.** A walleye port's brief facts gain a `walleye` part: the lake's name, the basin's name, the clarity word and measured chop. Its fish is walleye alone, and it carries no upwelling (those rules are Lake Michigan's east shore's). A salmon and trout port's facts are unchanged, so its stored briefs and their cache are too.
- **Instructions.** A walleye port is written from `BRIEF_SYSTEM_WALLEYE`; every other port from the instructions it had. `SUMMARY_PROMPT_VERSION` is bumped because a prompt was added.
- **Checks.** The words must name the lake, and the basin when the port has one; may name no other Great Lake; may not say "murky", salmon or trout; may say clear, stained or muddy only when the facts hold that word; may say "chop" or "steep" only when the facts hold chop. The template line starts "Lake Erie, Western Basin."
- **Clarity is the angler's own.** It is said only in a brief that is theirs alone (the setup screen, with their answer), as Clear, Stained or Muddy. Home's brief is shared by everyone at the port for the hour, so it never states a clarity, and the rules' default is never said as if someone saw it.
- **Wave wording.** A measured wave is called "short, steep chop" under the same test as the forecast line (height in feet over half the period in seconds, from the port's `steep_wave_min_ft`), from the nearest station in range that measured a wave in the last 6 hours. Today only. It names the wave and rates nothing.
- **Map headline.** A walleye port on the lake map now shows its brief's headline, the same stored brief Home shows. Before this it showed none.
- **Season calendar: not built.** The spec shows it "per port once `calendar_raw` has rows". There is no such table, no rows and no calendar screen on any lake yet, and the figures come from Ohio's and Michigan's yearly reports, which have not been extracted. Nothing is shown until that data exists.
- **Left out.** Walleye wording in the reports digest (its sentence template says "Fish in reports" where it has no name), and evals for the walleye brief (they come with the walleye evals).

## Ask Waypoint on the other lakes (Dec 2026)
- **Lake and basin names** (docs/LAKES-WALLEYE-SPEC.md, 12). A question that names a lake or a basin and no port is answered for one port on that water: the port on screen if it is there, else the port the angler last used on that lake, else the lake's busiest, else its first. The source line says which ("For Luna Pier, Lake Erie. From ..."). Nothing tells the screen to change port.
- **"Busiest" was left open by the spec.** It is the port with the most trips logged, by all anglers, over all time. Only the order is used; no count is shown.
- **A lake answers to its short name except Lake Michigan**, because "Michigan" alone is far more often the state. "Saginaw Bay" alone means either half of it.
- **Who may ask about a lake.** The same people who are offered it in the port picker: a lake in testing is an admin's only, a lake that is off is nobody's. Anyone else naming one of its ports is asked which port, as for any unknown place.
- **The port decides the fish.** At a walleye port the reports read are the walleye lines, catalog searches read the walleye lures (also for the words crankbait, harness and walleye anywhere), and the setup is the walleye rules'. A salmon or trout question asked there is answered for walleye and says so first; that answer is the server's own words, not the model's.
- **A depth with its label.** At a walleye port an answer that states a depth must also say where it came from, in the lookup's own words ("your sonar marks", "DNR reports", "your log"); the check turns away one that does not. Lake Michigan's answers are checked as before.
- **No temperature break at a walleye port.** Its conditions answer, card, missing notes and follow-up questions do not speak of one.
- **Limits and notices are a ninth lookup, `get_port_links`**, and two kinds of question, read only for a port off Lake Michigan (Lake Michigan has no link rows, and its questions are read as they always were). A limits, season or licence question gets one sentence saying the app does not state them, and the agency's own page as a card: the jurisdiction the question names (Ontario, Ohio and so on), else the port's own. A state with no confirmed page yet is said to have none. An algae or low oxygen question gets the spec's status line and the forecast's link while the notice is in season, and "No ... notice is showing" outside it. The season's dates are never handed to the answer. Both are worded by the server alone: no model plans or writes them.
- **Chosen over** teaching the model to write regulation answers: a fixed sentence and a link cannot state a rule by mistake.
- **Prompts** changed (`ask-3`): the route knows walleye, the two walleye lure types and the links lookup; the answer rule adds the depth label. The 20 walleye eval questions are the next part.
- **Left out:** a what's-working answer summed across a whole basin (the answer is one port's, with the basin fallback label the port already carries); more than one lake in one question.

## Walleye evals (Dec 2026)
- **What the spec asks** (docs/LAKES-WALLEYE-SPEC.md, 12): 20 walleye questions for Ask Waypoint, at least 20 rule cases, and a replay fixture for one Lake Erie date. All three are tests; none calls a live API.
- **The 20 questions** are `evals/ask-questions-walleye.ts`, across the spec's eight subjects. `tests/ask-evals-walleye.db.test.ts` runs them through the keyword router (the floor with no model) with Lake Erie and Lake Huron on for the length of the test; `npm run evals:ask` runs them through the real model after the Lake Michigan 42, and puts the lakes back as it found them. Each question can also say what the answer must say, must never say, which card shows, and which arguments a lookup must carry. A limits answer may hold no digit at all.
- **The rule cases** are `evals/walleye-cases.ts`: 23 days on Saginaw Bay in spring and the Western Basin in spring, summer and fall, each a full engine run on the seeded rules, checked by `packages/engine/test/walleye-cases.test.ts` (who leads, speed, depth, which rules fired and which stayed quiet, never a salmon lure, nothing below the marks). The rules are still starting values for the captains: when one changes, the case that names it changes with it.
- **The Erie date** is `fixtures/erie`, recorded live on 2026-12-08 at 19:06 UTC with only Lake Erie on. It is a December day: the buoys are out, the lights, the crib and the airports report, and the forecast is there. NDBC files are cut to their newest 800 rows and the airport observations to 120 to keep the set small (2.4 MB); the Seagull lists are the empty ones the older sets carry. The walleye questions run on it, so their clock is the recording's.
- **Line out for a named crankbait needed something to answer from.** Precision Trolling data is off limits and no dive chart may be copied in, so the answer is the angler's own depths (My depths) through a tenth lookup, `get_my_depths`, private like the log: signed out it asks for a sign-in and runs nothing. With none of their own for that lure the answer is the app's one starting line ("Start 60 to 80 ft back. Depth unknown..."). The server words it; the model is not asked. Read only at a walleye port; the same words on Lake Michigan are read as they always were.
- **Sonar marks said in a question** ("marks at 24 feet") now go to the setup and to its reasons as `marks_depth_ft`. Before this a walleye setup asked through Ask Waypoint had no way to be given the marks and came back empty. Prompts are `ask-4`.
- **A lure is matched by its maker's name only** ("Bandit", "Reef Runner"). A depth saved against a device in the angler's own words, with no catalog lure, is not searched.
- **Found while recording, not fixed here:** with Lake Erie on, station discovery took 346 Seagull datasets named "GLAMR sample" on Lake Erie for stations. They were removed from the local database and are not in the fixture. This needs its own fix before Lake Erie is turned on.
- **Left out:** evals for the explaining agent and the brief on walleye days through the real model (`npm run evals` still runs Lake Michigan contexts only; the agent's prompt speaks of Lake Michigan trout and salmon). The paid evals were not run for `ask-4`.

## The lake switch in admin (Dec 2026)
- **What** (docs/LAKES-WALLEYE-SPEC.md, 1 and build step 14: "Each lake turns on with its own flag in admin; a lake in testing shows to admin accounts only"). The admin screens have a Lakes tab: each lake with its port count and three settings. Off: nobody sees it and the jobs fetch nothing for it. Testing: admin accounts only. On: everyone. Until now the flags were set by SQL.
- **On for everyone asks once more** ("Every angler will see Lake Erie."), because it is the one setting every angler notices. Off and Testing do not ask.
- **Lake Michigan stays on.** The server refuses to turn it off or put it in testing, so a slip cannot take the app away from everyone.
- **A lake with no ports cannot be shown.** That is the only readiness check. Whether a lake's report source works and its rules are reviewed is the owner's call, as the spec puts it; the switch does not guess.
- **Off also clears the testing flag**, so the two columns never sit in a half-set state.
- **When it takes effect.** The port picker and Ask Waypoint read the flags on each request. The data jobs read them at their next run, so a lake just turned on has no conditions until the refresh has run once (within half an hour).
- **Left out:** a record of who flipped a switch and when (there is one owner); turning single ports on and off; launching W1 itself, which is the owner pressing the switch.
- **Before Lake Erie is turned on:** station discovery there took Seagull's "GLAMR sample" datasets for stations (see "Walleye evals"). Fixed in "Sample sites are not stations".

## Sample sites are not stations (Dec 2026)
- **What was wrong.** Seagull's dataset list holds one dataset for every water sample a research programme once took ("GLAMR sample ... collected 2019-08-27 ..."). Its platform type is `sampling_location`. The samples share a platform that has a water temperature parameter, so discovery's test ("measures something the app reads") let them through. Recorded live on 2026-12-08: 231 of them on Lake Erie, 24 on Lake Michigan, none on Lake Huron.
- **On Lake Michigan today:** production holds 25 of them as stations, one linked to Holland and South Haven. None has ever held a reading, so no screen or number has used one. They cost a little work each cycle and nothing else.
- **The fix.** Discovery skips a dataset whose platform type is `sampling_location`, and removes any such station an earlier discovery stored, with its port links. That is one delete of rows that never held a reading; it runs at the next daily discovery after deploy.
- **Chosen over** matching the name "GLAMR": the type is Seagull's own field and covers a programme with another name. Chosen over a migration to remove the old rows: the job cleans up after itself on every database, local ones too.
- **Unchanged:** every buoy, tower, fixed station and pier. The existing discovery fixture already held the 25 Lake Michigan sample sites, so no new recording was needed.
- **Not checked:** the lists were not recorded with Lake Huron or Lake Erie on in production. After a lake is put in testing, the station count for it is worth a look.

## A port on land takes the nearest marine zone (2026-12-09)

Found the day Lake Huron and Lake Erie were turned on: the National Weather Service answers a point lookup with a marine zone only when the pin is on the water. A pin on a ramp or a river mouth gets the county's land zone (MIZ083 for Monroe County), so 11 of the 12 new ports had no nearshore marine forecast and watched the county's alerts, not the lake's. Lake Michigan's ports never showed it because their pins sit on the water.

- When the point lookup gives a zone that is not a Great Lakes marine zone (`isMarineZone`), the refresh job reads the lake's marine zones and their outlines from the Weather Service (`/zones?type=marine&area=LE` and one outline each) and takes the zone whose outline comes nearest the pin, within 10 miles (`nearestMarineZone`, `MARINE_ZONE_MAX_MILES`). Nearshore zones hug the shore, so they win over the open-lake zones. Nothing is typed from memory: the zone ids come from the Weather Service's own list.
- A port already stored with a land zone is looked up again at the next run, its zone is corrected, and its old forecast text is removed. A port stored with a marine zone is left alone, so the outlines are read only when a port needs them and at most once per lake per run.
- The marine zone's forecast office can differ from the land grid's (Au Gres: Gaylord on land, Detroit on the water). The office is kept as `nws.marine_office` and the nearshore text is read from that office.
- A port with no marine zone within 10 miles gets no marine text or lake alerts, and the run's summary says so. It is not given a guess.
- Port Austin sits where two zones meet (LHZ421 outer Saginaw Bay, LHZ441 Port Austin to Harbor Beach). Either is right; the nearer by the Weather Service's outline is taken.
- Tests: `tests/marine-zone.test.ts` (recorded zone lists and outlines for LE and LH in `fixtures/erie`, outlines thinned to every fourth point) and two more cases in `tests/erie-replay.db.test.ts`.

## The refresh job asks its sources a few at a time, not one by one (2026-12-09)

With three lakes on, the conditions refresh no longer fit in the host's 30 second limit: two of three attempts each half hour were cut off and the third got through only because the first two had warmed the fetcher's short cache. Every request waited for the one before it.

- `fetchAhead` (`src/server/fetch-ahead.ts`) asks for a list of things at once, at most 6 out at a time (`FETCH_AT_ONCE`), and asks for a repeated key once. The job uses it for the NDBC files, the forecast grids, the nearshore products, the zone alerts, the airport observations, and the wave grids and new sample points.
- Nothing else changes: what is stored, the order of the summary, and the error text for a station that fails are the same. A failure still costs that one station: its error is kept and raised where its answer is used.
- Six at a time was chosen as a polite number toward the Weather Service and NDBC, not from a published limit. Owner or a later phase can lower it if either source pushes back (HTTP 429 is already retried by the fetcher).
- Seagull was already two requests for everything and is unchanged. The first-time lookup of a new port stays one at a time: it happens once per port.
- Not measured before merge: production timing can only be seen in production. The after-merge check is that the scheduled refresh stops returning 504.
## A port's one sample point stays on its own side of the Ontario line (2026-12-09)

Lake Erie Metropark had no wave forecast. A port with no shore gets one lake-model sample point, the deepest node within 5 miles, and at the mouth of the Detroit River the deepest water is the shipping channel on the Ontario side. The National Weather Service answers "Data Unavailable For Requested Point" there, so no forecast cell and no waves.

- The app now sends the job the Ontario line it already holds (`ONTARIO_LINE`, Natural Earth, as `ontario_line` in the job's setup), and `near_point` counts only nodes on the port's own side of it (`side_of` in `jobs/lake_model/lake_model.py`). The rule is otherwise the same: the deepest node within 5 miles.
- When every node within reach is across the line the port gets no point, never one from the other side.
- Ports that walk offshore to 60, 120 and 200 ft (Lake Michigan) are unchanged: none is near the line.
- When a point moves to another node the app drops the forecast cell and wave hours kept for the old place (`storeModel`), so the new one is looked up at the next refresh.
- The line is Natural Earth's and coarse. It is good enough to keep a point out of the far channel; it is not a survey. Not checked before merge: that the Weather Service covers the node the job now picks for the Metropark. The after-merge check is a wave forecast there.

## Walleye evals for the explaining agent, and a button for the Ask evals (2026-12-09)

Walleye explanations went live with the lakes and nothing held the model to them.

- `evals/contexts-walleye.ts` holds 18 contexts: 12 days taken from the walleye rule cases (Saginaw Bay in spring; the Western Basin in spring, summer, fall and at night), two reports that agree, two that conflict, two that try to give orders. `npm run evals` runs them after the salmon and trout set, on the walleye rules and the small tackle box in `evals/walleye-catalog.ts` (moved there from the rule-case test, which now shares it).
- One more bar, at 100%: a walleye explanation names no other fish and never Lake Michigan (`NOT_WALLEYE`). The other bars count both sets together.
- `tests/agent-evals-walleye.test.ts` checks the set without the model: every context is a real walleye spread on its port's own lake, the facts name Walleye alone, and the fallback wording clears the same bars.
- Found while building it, not changed here: the agent's system prompt opens "a Lake Michigan trout and salmon trolling recommendation" and has no line about walleye. The facts it is given say Walleye, and the server's checks hold its words to them; the eval run says whether that is enough. A prompt change is its own piece of work (bump `PROMPT_VERSION`, rerun the evals).
- Also found: for a cold-season or single-fish spread the fallback wording shows a report's lure words as the report gave them. A report's lure words come from the report reader, 60 characters at most. They are shown as data in a sentence about the report and nothing acts on them, but an order written into a report would be visible there. Left as it is, and reported to the owner.
- The Ask Waypoint evals need a database and a model key, and no machine but GitHub's holds the key. `.github/workflows/ask-evals.yml` runs `npm run evals:ask` when started by hand and keeps the results file with the run. It never runs on its own: it costs money.

## Walleye rules get their sentences, and the model may answer for them (2026-12-09)

The first paid run of the walleye evals: 0 of 18 walleye explanations came from the model. Every one was rejected twice and the fixed wording served, with no reason under any walleye lure group. Three causes, all fixed here.

- The walleye rules W01 to W21 had no sentence in `src/lib/reasons.ts`. Each now has one. A sentence says what its rule does and no more, carries no number, and names no lure or color its rule does not (`tests/walleye-reasons.test.ts`). They are as unreviewed as the rules: when a captain changes a rule, its sentence changes with it.
- The model's answer could only name spoon, flasher and fly, meat rig or plug. Crankbait and crawler harness are added (`agentOutput`, `agentWire`).
- The model's instructions said Lake Michigan trout and salmon and nothing of walleye. They now open with both, and one line says what a walleye port is: walleye only, its three lure types, depth from the angler's own sonar marks and never below them. `PROMPT_VERSION` is 2026-12-09.1.
- The server's checks now hold a walleye explanation to walleye: "salmon", any trout and "Lake Michigan" are rejected there, and "walleye" is rejected in a salmon or trout explanation.
- Not changed: "harness" is not yet a guarded tackle word the way "crankbait" is, so the model could name a harness under another lure's reason. The fixed wording still shows a report's lure words as the report gave them.

## Ask Waypoint's route fits the provider's limit again (2026-12-09)

The first paid run of the Ask evals for `ask-4` showed two things.

- **Every route call was refused.** The route's arguments were 17 fields that may each be a value or null, and the model provider refuses a schema with more than 16 such fields. The seventeenth, `marks_depth_ft`, came in with `ask-4`. The keyword router answered alone, which is why the lookup bars still read 100% and nothing looked broken. `text` is now an empty string and `colors` an empty list when unused, leaving 15; `argsFor` reads both as none. `tests/ask-route-args.test.ts` counts the fields so an eighteenth cannot do it again. `ASK_PROMPT_VERSION` is `ask-5`.
- **Six walleye answers were graded as the model failing twice when no model was asked.** Limits, notice and depths questions, and a salmon question at a walleye port, are worded by the server alone. `modelWrites` (`evals/ask-grade.ts`) now leaves those out of the check bar.
- The eval log now prints why the check turned an answer down, because the results file cannot be fetched from every machine.
- With the route working, the model plans the lookups. On the `ask-5` run it chose conditions where a "why that color" question needed the setup's reasons (wy3). One of 20, inside the bar, and left as it is.

## Every lake's map is as tall as Lake Michigan's (Dec 2026)

- The owner asked for the maps to all be the same height as Lake Michigan's. Lake Erie's card was 300 tall and Lake Huron's about 346, against Lake Michigan's 470 (in the 366-wide frame).
- **Every lake's card is now 366 by 470.** The lake is drawn as large as fits both ways and sits in the middle. Lake Erie and Lake Huron are still limited by the card's width, so they are the same size on screen as before with open card above and below. A lake taller than the card's shape would be fitted to its height.
- The lake is not stretched or zoomed past the card's width to fill the height: that would cut off ports at the east and west ends.
- **The pan limit follows the card, not the lake.** MapLibre zooms in to keep the view inside its pan limit. With the limit cut from Lake Erie's own box, the taller card showed only the western basin. The limit is now the box the card shows with the lake fitted, plus 35% each way.
- The per-lake card shape (`cardShape`) and the least height (`MIN_CARD_HEIGHT`) are gone. `.lake-gl`'s one shape in `lake.css` serves every lake.

## A rule's body style the catalog lacks does not empty the plan (Dec 2026)

- The owner reported that walleye lures were not showing. Below 48 F rule W07 allows only crankbaits and asks for stickbaits. Production's five crankbaits are recorded as `deep_diver` and `banana`, none as `stickbait`, so every Lake Erie and Lake Huron plan in cold water came back with no lures and "The catalog has no active crankbaits to run."
- **When a rule asks a lure type for a body style and the catalog has that type but not that style, the type's other lures run**, and a note says so: "The catalog has no stickbait crankbaits, so its other crankbaits are shown." The rule's slow speed still applies. With a stickbait in the catalog nothing changes: only stickbaits run.
- This covers `body_styles` (walleye). `plug_body_styles` on the salmon and trout side is unchanged.
- **Left to the owner:** whether a catalog crankbait should be recorded as a stickbait (the Rapala Down Deep Husky Jerk is the likely one), or a true stickbait added. Body styles are catalog facts and were not changed here.

## The lake map's data: fewer queries and a short CDN copy (Dec 2026)

- The owner asked why the app is slow. Netlify's timings over two days put the lake map's data (`/api/lake`) at 3.4 s typical and 6.5 s for one load in ten, the slowest thing a visitor waits on.
- **Cause.** The map builds a full plan for each of the lake's ports: 201 queries for Lake Michigan's ten ports, through a pool of two connections (the pooler's limit, see `POOL_OPTIONS`).
- **The rules and the catalog are read once for the lake** and passed to each port's plan (`recommend`'s `ruleset`). 201 queries become 138. The answers are the same.
- **A CDN copy was tried and taken out the same day.** Netlify's CDN kept a visitor's answer for two minutes. On the live site a request for `?lake=erie` or `?lake=huron` was then answered with Lake Michigan's copy: the Next.js runtime's own `Netlify-Vary` keys a copy on the path and two of its own query names, and ours only added the sign-in header. The answer is `no-store` again. A copy keyed on `lake` and `port` may work, but it can only be proven on the live site, so it waits for a way to try it off production.
- **Not done here:** the 13 queries each port still runs; the pool of two; Home's own waits (the plan is built twice, once for the plan and once for the explanation).

## The lake map reads a stored copy (Dec 2026)

- After the CDN copy was taken out, Lake Michigan's map data still took about 2.6 s: ten plans, 138 queries. The owner chose a ready-made copy in the database over a second try at the CDN.
- **`lake_overviews` holds one row a lake:** the map's ports as the live build gives them, and when they were built. A new scheduled function (`lake-overviews`, minutes 5 and 35) calls `/api/jobs/overview`, which builds and stores every lake visitors can see. It is its own function, not part of the refresh, because the refresh already runs close to its 30 seconds.
- **A visitor's map reads the row** (one query) when it is at most 40 minutes old. With no row, an older row, or a store that cannot be read, the map is built live as before, so nothing breaks before the first job run or if the job stops.
- **An admin's map is always built live:** it holds the ports of a lake in testing, which are never stored.
- **What a visitor may now see:** readings up to 35 minutes behind a live build in the worst case (a job run just before the next refresh lands). The map already shows the readings' own time. A lake switched off in Admin leaves the list at once, because the list of lakes is still read live.
- The lake's surface grid and the list of lakes are still read live: they are a few queries.

## The trip screen: three follow-ups to #208 (Dec 2026)

- **A rod that has run on this trip offers its last setup before today's** (`ran` on the line, `linesInSetup`). The spec lists today's setup first, which is right before a rod goes in. After that, the rod's last setup is what the angler chose, and Down should put it back, not swap in the recommendation's lure.
- **Today's setup on a walleye rod carries the spread's delivery record** (`todaysSetupFor`), with a lead only from the angler's own depths. The row then says how the rod gets down, as section 9 asks, and Down logs it.
- **The top bar's Log link and the footer's Privacy link are 48px wide.** At 360px they were 44px and 42px wide on every screen.

## The port in the address beats the home port (Dec 2026)
- **The bug.** `/?port=<name>` sometimes opened the signed-in angler's home port. It took three things at once: an admin whose asked port, home port and last port were all on a lake in testing, so none was in the list the page arrives with. Home then opened no port and waited. When the admin's full list arrived, two effects in `quiz.tsx` ran in the same pass: the first opened the port in the address, and the second ("an account's home port, once read, opens Home on it") still saw no port open and opened the home port over it. The first effect had already recorded the asked port as opened, so it never tried again.
- **The fix.** The home-port effect stands back when the address names a port that is in the list. The order is unchanged: the port in the address, then the return from Weather, then the home port, then the last port used.
- **Lake Michigan is unchanged.** Its ports are in the list the page arrives with, so the first effect opens the asked port at once and the second never ran in that case. No address port, or one that is not offered, opens the home port as before.
- **Test.** `e2e/port-picker.spec.ts`: the owner, with a home port at Test Toledo, visits `/?port=Test%20Monroe` three times and gets Test Monroe each time, then `/` and gets Test Toledo.

## Sheets pull down from anywhere (Dec 2026)
- **The problem.** The owner: "the drawers dont pull down". A sheet moved only when the finger started on its grab bar, a strip 20px tall at the very top. A pull from the heading or the body did nothing, so on a phone the drawers from #213 seemed not to pull down at all.
- **The fix.** A finger can pull a sheet down from anywhere on it (`Sheet` in `src/components/ui/motion/dialog.tsx`, rules in `src/lib/sheet-pull.ts`). After 8px of movement the sheet decides: a downward move on content at its top is a pull; a move up, a swipe across, or content scrolled down is left to the content. Text fields are left alone. Closing is unchanged: past 30% of the height, or a quick flick of at least 64px; a nudge settles back.
- **Touch events, not pointer events, for the body.** Only a cancelled `touchmove` stops the browser from taking the move as a scroll; pointer events give up with `pointercancel`. The grab bar keeps its pointer drag, so a mouse can still drag it. From 1024px a sheet is a centred card with no pulling, as before.
- **Tests.** `tests/sheet-pull.test.ts` for the rules; `e2e/motion.spec.ts` "pulling a sheet down with a finger" drags the Settings drawer with touch events from the heading (all three themes), the body and the grab bar, and checks that a nudge, a swipe across and scrolled content leave it open.

## Home and Weather ready in advance (Dec 2026)
- **The problem.** The owner asked to make the app faster. Netlify's timings over 7 days: Home's page took 0.66 s typical and 3.5 s for one visit in ten, Weather 1.0 s for one in ten. Both were rebuilt by the server on every visit (`force-dynamic`) only to read the port list, and the slow ones were the server waking up. The map, log and privacy pages were already built ahead and served from the cache.
- **The fix.** Home and Weather are built ahead and kept for five minutes (`revalidate = 300`), so a visitor gets them from the cache. Nothing on either page differs between visitors: the port in the address was already read on the phone by Home, and Weather now reads its port, side, date and window there too (`readAsked` in `src/components/weather/weather-view.tsx`), picking nothing until it has. An admin's lakes in testing still come through `/api/ports` on the phone.
- **A lake switch shows at once.** Turning a lake on, to testing or off in the admin Lakes tab refreshes both pages (`revalidatePath` in `/api/admin/lakes`). A port added or changed in the database directly shows within five minutes.
- **Tests.** `e2e/page-cache.spec.ts`: Home and Weather answer with a cache header, whatever port the address names, and Weather still opens the port and side the address names. The admin Lakes test checks a visitor's Home lists Lake Erie right after it is turned on, and not after it is turned off.

## Charter months (Dec 2026)

The DNR's charter program sent Lake Michigan charter catch and effort for 2000 to 2025 with a grid-to-port list (`docs/CHARTER-MONTHS.md`). The catches page's Usually, by month card and Ask's `get_season` now read it.

- **Only the sums are kept.** The DNR's files stay with the owner; `seed/charter/charter-months.json` holds the port, year and month sums made from them, and the seed replaces `charter_months` from it.
- **The last 10 years, not 26.** The lake's salmon fishing changed over the period, so a 26-year average would describe a lake that is gone. `charter_years` sets the window.
- **Kept and released together, per 100 angler hours.** A rate, not a count, so a busy port doesn't look better for being busy. Angler hours are what the DNR records; a boat of six fishing five hours is 30.
- **Floors of 500 hours and 3 years.** Without them a month with one trip shows a wild rate (Muskegon's November: 32 hours in one year). Both are thresholds with no research behind them, marked as owner estimates.
- **Fixed colour breaks** (2, 5, 10, 20 fish per 100 hours) so the same colour means the same rate at every port. The number is always printed.
- **The DNR's wording is used exactly:** the credit line on the card and the Sources page, their statement on the Sources page, and every rate labelled as Waypoint's calculation, as their 16 Dec email asks. Sources joins Privacy in every page's footer.
- **The engine doesn't read it yet.** Charter logs say what was caught and when, not at what depth or on which lure, so they can't change a depth, speed or lure the rules pick. Where they could help later: the target fish's default by port and month (today `defaultTarget` goes by month alone, but Leland's top August fish is lake trout while Ludington's is Chinook), and the trip recap's season line.
- `ASK_PROMPT_VERSION` is ask-6 because the lookup's description changed; the Ask evals were not rerun here (they need the API key).

## Charter target fish (Dec 2026)

The charter logs now pre-pick the fish in the shoulder months (`docs/CHARTER-MONTHS.md`, Pre-picking the fish).

- **Shoulder months only, the owner's choice.** Picked by the most fish caught, Holland, South Haven, St. Joseph and Leland would open on lake trout all summer, at 2 to 5 times Chinook's rate. The logs count fish, not what the boats were after, so June to September keep Chinook. March to May and October, where the month rule is a guess, use the logs.
- **The most caught, ties to the month.** Among the three target fish, per 100 angler hours, in a month that clears the charter floors. Coho and steelhead aren't targets.
- **The server picks.** Home, the port page, Weather and Reports send `target: "auto"` in place of the month's fish, so the pick and its line come from one place. A request naming no target still means Chinook, so the lake map's loop over ports reads no charter rows.
- **A line under the picker, with the DNR's credit.** It says why, or names a fish the boats caught more of in summer. The credit line and "The rates are Waypoint's calculation" sit under it, as the DNR's terms ask.
- **An opened lure panel is brought into view.** The line under the picker made the trip card taller, so a tap on the last spread row near the bottom of the screen could open its panel out of sight. The row now scrolls it up just enough (`block: "nearest"`), after it has opened.
- **The phone shows the month's fish until the answer comes**, then the server's pick. In the shoulder months at the ports in the table that is a visible change on first load.

## Still open for later phases

- Whether the DNR site's terms and robots rules permit a weekly automated fetch; otherwise a paste-in flow for the owner (Phase 4).
- Rule version history for the admin screen: `rules.version` exists; a history table arrives with the editor in Phase 6.


## The season section (2026-11-30)

The owner asked for the species part of the result to be more visual and less in the way.

| Choice | What was chosen | Why |
|---|---|---|
| Targets | One row: "Targets" and a chip per species, each with a fish icon and its name, first target first in `sonar`, the rest neutral. A screen reader hears the same sentence as before ("Brown trout, steelhead and coho") | A row of chips takes one line where a title and paragraphs took four. Order carries the ranking, so colour never does it alone |
| Rules and notes | One closed row under the chips, "Cold-water rules" or "Chinook rules" with a snowflake or fish icon and, when a station or the model decided, "· surface 46 °F". It opens to where to fish, the season line, the ice note and the regulations note with its link | They're worth reading once, not every time. The row is a native `details`, 48px tall, so it opens by tap and keyboard |
| Summer | With the Chinook rules and nothing to explain, only the chips show | Nothing else needs saying |

## Product name and logo (Nov 2026)
- The app is named **Fathom**, replacing the placeholder "Conditions recommender" in the page title, the Home top bar, the desktop rail and the admin screens. The repo, package name and internal docs keep the old name for now.
- Logo: the depth bar wordmark with lume under the O, and an F mark for icons (docs/BRAND.md). Chosen by the owner on the logo canvas.
- Added a web manifest and home-screen icons, so "Add to Home Screen" shows Fathom with its icon.


## Renamed to Tern, new logo (Dec 2026)
- The app is now **Tern**, replacing Fathom in the page title, the top bar, the desktop rail, the admin screens, the web manifest and the icons.
- Logo: the stacked lockup, a lume star over TERN over a water line with a lume end. The icon mark is the star over the water line (docs/BRAND.md). Chosen by the owner on the logo canvas after rounds of bird, abstract, star and compass marks.
- Storage keys and window events keep their `fathom.` and `fathom:` names, so nobody loses a saved home port or setting. They are never shown.

## The Ask Tern button (Dec 2026)
- The owner asked for the Ask Tern button at the foot of the phone screens (N4, "Ask Tern · four ways in"). It is glass, not lume, so each screen keeps its one lume button.
- On the phone it replaces the top bar's search icon, and the Lake list icon returns to the bar. From 1024px the bar's search icon stays and there is no button.
- Hidden on the trip (Talk sits there), Start a trip, first-time setup and while the Ask sheet is open. Rendered on the page body so a page transition can't move it.

## Edit rods on Start a trip (Dec 2026)
- The owner asked to change the rod spread from Start a trip. Beside "Lines" there is now an **Edit rods** button ("Set up my rods" when the chosen setup has none). It opens the same rods list, in the same sheet, as the boat card on Home, and saves to My boat the same way: into the chosen setup, or as a first "My rods" setup. The lines then start over from the new rods.
- Chosen over drawing the whole spread on Start a trip (board "Start a trip · edit your spread · three ways"): one rods editor in one place keeps Home, setup and the log in step.

## The bird logo (Dec 2026)
- The star logo is replaced by a tern drawn from the owner's own bird: TERN with a small lume tern leaving the top of the N (lockup P5b), and the tern alone as the icon mark (docs/BRAND.md). Chosen by the owner on the logo canvas after rounds of traced, smoothed and repositioned birds.
- The water line under the word is gone; the owner asked for it removed.
- The top bar's logo goes from 17px to 20px, because the new lockup is shorter than the stacked one and the tern needs the size to read.
- All the icons were regenerated together.

## Logo: M9 tile and the Outfit wordmark (Dec 2026)
- The owner swapped the Y6 logo for mark M9 (a lume rounded square with a dark four-point star) and wordmark J1 ("Waypoint" in Outfit ExtraBold, sentence case, tracked −30), after rounds of typefaces and marks on the logo canvas (docs/BRAND.md).
- On light backgrounds the tile stays lime (option D1); the owner turned down a dark green tile.

## Renamed to Waypoint, logo Y6 (Dec 2026)
- The app is now **Waypoint**, replacing Tern in the page title, the top bar, the admin screens, the web manifest, the icons, Ask Waypoint and the hands-free wake phrase ("Hey Waypoint"). The owner chose a full rename.
- Logo: mark Y6, a lume ring and ticks around an ink star, beside WAYPOINT set as kerned outlines (docs/BRAND.md). Chosen by the owner on the logo canvas after rounds of names (Njord, Lodestar, Loon) and marks.
- Storage keys and window events keep their `tern.` and `tern:` names, so nobody loses a saved boat or setting.

## "Lore" becomes "Experience" (Nov 2026)
- The owner doesn't like the word "lore". The evidence tag for captain and angler experience now shows as **Experience** everywhere an angler or the owner reads it: reason chips, the reason counts, the water column's evidence rows, the dashboard and admin. The stored key stays `lore`, so the rules, the engine and the agent prompt are unchanged and no migration is needed.

## Start a trip before the questions are answered (Dec 2026)
- **The problem.** Home showed Start a trip only once the day's questions were answered. Each new day asks some again (water clarity, wind), so the owner opened the app and found no way to start a trip from Home.
- **The change (owner, 4 December 2026).** Once a port is on screen, Start a trip shows today whether or not the questions are answered. Before an answer it sits under the answer card, above Go deeper. The log then starts the trip without today's setups, because there are none yet; once the questions are answered it offers them as before. On another day the slot still holds Back to today. docs/HOME-H1C.md, section 4, says the same.

## Airplane mode in the e2e tests (Dec 2026)
- **The flake.** "A full trip logged with no signal" failed about half the time in CI after #141: a trip row was in the database before the test went back in range. It was not the app. With the service worker in charge, Chromium's offline switch (`context.setOffline`) now and then fires `online`, reads `navigator.onLine` as true and lets requests through for a few milliseconds before going offline again. The log answers `online` by sending its queue, as it should, and that one request went out with neither the offline switch nor a `page.route` on the log API stopping it. Traced by logging the page's `online` and `offline` events and every send with what `navigator.onLine` said at the time: each failure was a send 1 to 3 ms after a stray `online`.
- **The fix, in the test only.** While the test says there is no signal, the page is told so throughout: `navigator.onLine` reads false and a stray `online` is stopped before the app hears it, as a phone in airplane mode behaves. The test also counts sends made while the phone said there was no signal and expects none, so an app that synced offline would still fail it. The app is unchanged: on a real phone an `online` event means there is a network.
- **Two smaller fixes in the same describe.** Each worker's angler has its own address, because with `--repeat-each` the copies' `beforeAll` deleted each other's angler. The answers loop in its setup stops once the setup is saved, and each step has a 1 second timeout, because a question folding away left a step waiting on the departed control until the 15 second budget ran out.

## The trip screen: lines first (Dec 2026)

| Decision | Why |
|---|---|
| The trip screen leads with the lines (`docs/TRIP-LINES-FIRST.md`, direction A of the rework board), replacing items 2 to 5 of `docs/LOG-SCREENS.md` section 2 | The owner picked it on 10 Dec 2026. Getting the lines in is the first job of every trip, and the live screen hid it behind a grey "Set a rod" button. |
| Down logs a rod at once with today's setup (`todaysSetupFor`, then `line.last`); **All N down now** logs them all at the same time | It's one tap per rod, or one for the whole spread. A change goes through the same form as today. |
| A trip with nothing logged for `trip_stale_hours` asks "Still out?", and End it uses the last logged time | A trip left open was counting past 139 hours. The owner set 4 hours. |
| `/log` gets the standard top bar with Log marked | The "← Setups" link sent people away from the screen they were on. |
| Lines in and In the water list riggers first, then divers, then the other rods, then flat lines | The owner's call: it's the order crews set lines. |

## The lake drawer (Dec 2026)

| Decision | Why |
|---|---|
| Home's trip card gets a lake chip that opens a bottom drawer of lakes, each going to the port last used there (`docs/LAKE-DRAWER.md`, design D3) | The owner picked it on 10 Dec 2026 from five alternatives to the tabs-only picker. It takes two taps to get back to your port on another lake, and it matches the app's other sheets. |
| The port picker with lake tabs stays for picking any port | The drawer is a shortcut to remembered ports. A lake with none, and "All N ports", open the picker on that lake. |
| Home only for now | The map's chip views a lake without switching, and Weather keeps its picker. **Owner to confirm.** |
| The lake drawer is replaced by lake rows at the top of Port and day, and Home names the lake in words on the date line (`docs/LAKE-DRAWER.md`, revised) | The owner, 10 Dec 2026: the chip looked like a lot and read wrong above the port. Lake, port and day now change in the one sheet people already use, and it's two taps to the port last used on another lake. |

## Home fixes (Dec 2026)

| Decision | Why |
|---|---|
| Under an alert, the brief may not reassure: the facts carry `alert_in_force` and the check refuses calm words. It still never names the alert | The owner's mock led the brief with the advisory. The AI-summaries spec keeps alerts out of AI words, so the alert row stays the place it's said, and the words stop contradicting it. |
| The confidence line uses the agent's reason, then the template's, and shows the level alone when neither fits a line. It adds "readings 3:01 PM" today | The old fallback said "no live readings yet" whenever a reason ran long, over a card of live readings. |
| Home's radar card doesn't repeat the advisory; the port screen's still does | Home's red row already says it, and the amber copy read as a second warning. |
| Lure photos are fitted whole on a light tile (`--lure-photo-bg`, dim in Red) | A maker's photo with two views was cropped into halves. |

## Lures open in place (Dec 2026)

| Decision | Why |
|---|---|
| A lure row in Run this today opens its colors in place, one at a time (`docs/LURE-IN-PLACE.md`) | The owner: tapping a lure jumped down to Lure details. The panel under the row keeps the colors next to the lure, and the drawer still opens from a picture. |
| The panel repeats speed and depth only when the lure type's differ from the card's | The owner: "it says it up top". |
| Lure details becomes **Tips and notes**, holding notes, tips, reports and Good to know | What was left wasn't about one lure. "How to run it" was taken by the cold-season tip deck. |
| The hidden speed-by-lure chart is dropped | A lure's own speed now shows in its panel when it differs, and the chart was already hidden. |

## Spacing rhythm (Dec 2026)

| Decision | Why |
|---|---|
| Three named steps: 8 inside a block, 16 between cards in a group, 40 between sections (`docs/SPACING.md`) | The owner: Home needed better vertical spacing. Every gap was 12, so nothing grouped. |
| Shared names first, Home first, other screens one PR each | The owner picked "the latter": apply it everywhere, Home first. |
| Section labels outside the card, 8 above it; Radar's label moves out too | Labels sat at 0, 10 or inside the card. |
| `--space-10: 40px` added | 48 spread the phone page too far; 32 didn't separate the sections enough. |

## Fish on sheet and End trip (Dec 2026)

| Decision | Why |
|---|---|
| FISH ON opens a sheet at the bottom: species as choices, Lost and Landed, then Back down (`docs/FISH-ON-SHEET.md`) | The owner wanted Fish on easier to use. The old question opened inside the rod's row, off the thumb and often off screen. |
| A closed sheet leaves a solid FIGHTING pad with a clock | A hit can't be forgotten off screen. |
| End trip is a red-outlined button under the rods, with a nudge after 20 min of every rod up | The owner needed a clearer way to end the trip; it was only in ⋯. |
| The end sheet offers Now or Last log | So a trip forgotten for an hour doesn't count that hour. |

## Port and day, calmer on phones (Dec 2026)

| Decision | Why |
|---|---|
| Done at the top and focused, the day first, lakes as segments, one plain list nearest first (`docs/PORT-PICKER-CALM.md`) | The owner: the port picker was "a bit much on mobile". The keyboard opened with the sheet, Near me repeated ports, and every row had a glass card and a home button. |
| One "Make X my home port" line replaces a home button per row | The home port changes rarely; a button on every row was noise. |
| Species shown only where a lake's ports differ | Every Lake Michigan row said the same thing. |

## Catches without anglers (Dec 2026)

| Decision | Why |
|---|---|
| The catches page draws on DNR report rows, the lake model and (later) charter logs, with shared catches added at 5 anglers (`docs/CATCHES-DNR.md`) | The owner: "without anglers using it, how would we get it". |
| A plain depth reader fills depths the model left blank, never over what it gave, and only when the paragraph is unambiguous | The model missed the depths in 4 of Grand Haven's last 6 reports. |

## Run this today: speed and depth on their scales (14 Dec 2026)

The owner picked E4 from the design boards: speed and depth in two matching tiles, each with today's range lit on its whole scale, and the break marked and named on the depth bar. It replaces "no bars" in HOME-H1C 3.4. The owner turned down the illustrated versions (a drawn water scene, drawn lures, sonar). The break comes from the water column first, then from the break the rules read, now carried on the recommendation as `break_ft`. See `docs/RUN-CARD-E4.md`.

## Run this today: more air in the speed and depth tiles (15 Dec 2026)

The owner picked option A from the tile-spacing board: tiles 132px (12 padding, 4 under the number, 8 before the bar), up from 112. To keep Start a trip on the first screen at 390 × 844, the confidence line on Home no longer ends with "readings 3:01 PM" (the same time is on the trip card and in the water card's note), and the break-depth reason is shorter: "Depth comes from your break depth." This replaces the "It adds readings 3:01 PM today" part of the confidence-line decision above. See `docs/RUN-CARD-E4.md`.

## Store probe for the price work (15 Dec 2026)

Step 1 of the owner's price work is `scripts/probe-stores.ts`: it asks each store in `data/candidate-stores.csv` whether it shows a public Shopify catalog and writes `data/store-probe-results.csv`. The owner's spec set the robot's name, one request a second per store, a 10-second timeout, one retry 30 seconds after a 429 or 430, and no working around a 401, 403 or 404. Choices the spec left open:

- A 401 or 403 is `blocked` and a 404 is `not_shopify`. A 200 that is not a product list is `not_shopify` too.
- robots.txt is read for the group for all agents, or the group naming WaypointPriceBot when a store has one. The longest matching rule decides, so Shopify's own rules about sorted collection pages do not count as closing `/collections`.
- A store's bare name and its `www` name are one domain (four of the eight acceptance stores redirect to `www`). Any other redirect is not followed and is an `error` with the target in notes.
- A SKU that is an empty string counts as missing. "Most products" is more than half.
- The script stands alone and does not go through `src/server/fetcher.ts`, which retries and follows redirects in ways this spec forbids. Its tests use a made-up site and never touch the network.

## The price robot's page and the stores with no domain (15 Dec 2026)

`/bot` is the page WaypointPriceBot's User-Agent points to; it returned 404 while the probe was already naming it. It says what the robot is, what it reads, how it behaves and the two robots.txt lines that keep it out. The words are in `src/lib/bot-page.ts`, and a test holds the name and the robots.txt rule to `scripts/probe-stores.ts`, so the page cannot promise what the script does not do. The purpose sentence (pointing anglers to shops that sell a lure, with its price) is Claude's reading of the price work and is the owner's to correct. The contact line uses `NEXT_PUBLIC_CONTACT_EMAIL`, as the privacy page does. Nothing in the app links to the page.

The 12 candidate stores with no domain were looked up by web search. Ten got a domain, marked `domain_unverified` with where it came from; Moonshine and A-Tom-Mik stayed empty because search gave nothing that could be confirmed. None of the ten is a usable Shopify catalog: seven are not Shopify, Angler's Avenue closes its whole site in robots.txt, and three did not answer (two sites would not connect, one has an expired certificate). The Phase 1 list is still the eight stores that passed.

## Prices, phase A: ingest (15 Dec 2026)

The price layer spec's first phase: the stores, the tables, the Shopify parser and the sync job. Nothing is shown to an angler yet. `docs/PRICES.md` describes what is built. The choices the spec left open, and the places it did not fit the repo:

- **A listing points at `colorways` and `model_sizes`, not `lure_finishes`.** The spec named `lure_finish_id`, but the app stopped reading `lures` and `lure_finishes` when the catalog became nine tables: a finish is a `colorways` row and a lure a `model_sizes` row. `price_listings` has `colorway_id` and `model_size_id`; `store_aliases` is on `colorways`; `brand_aliases` points at `makers`. The owner agreed before the work began.
- **`price_stores.sync_started_at` is added.** "Not seen in this pass" needs to know when the pass began, and a pass spans several runs.
- **Products that are not trolling tackle are skipped, not stored as `ignored`.** Discount Tackle alone lists tens of thousands of products; storing each to ignore it would be most of the table. `ignored` stays in the check for the admin to use in phase B.
- **Terminal tackle is ingested and left unmatched.** The catalog has no terminal tackle to match it to. No lure type was added. Still open: whether it is ever shown.
- **Fly-fishing flies are kept out** by words (dry fly, nymph, streamer, tying) so "flies" means trolling flies.
- **The probe moved into `src/server/prices/probe.ts` and goes through the fetcher**, replacing the stand-alone script of the store probe entry above. The fetcher gained three options for it: `redirect: "manual"`, `anyStatus` (hand back a 429 or 5xx instead of retrying) and `keepHeaders`. Existing callers are unchanged. The runner is `scripts/probe-stores.mts`, `npm run probe:stores`.
- **The results file lost `is_shopify`** (it repeated `result`). A store the list calls `bigcommerce` or `custom` is written `not_shopify` with the note "not fetched", and no request is made.
- **The job reads robots.txt at the start of every pass.** The spec did not ask for it. `/bot` tells a shop owner that two lines in robots.txt keep the robot out; without this that would only be true until the next hand-run probe. A store that closes its list is set `blocked`.
- **A busy store is asked once, not retried.** The spec said the fetcher retries a 429. The fetcher's retries come half a second and a second later, which breaks the spec's own one-request-a-second rule, so the job asks once and the next run, ten minutes on, tries again with the place kept.
- **A run is 15 seconds of new pages.** Netlify gives a scheduled function 30 seconds (its documentation; not yet seen on the deployed site). The function waits for the route, so 15 seconds plus the page in flight (10 second timeout) stays under it.
- **No lock against two runs at once.** Runs are ten minutes apart and under 30 seconds long. Two overlapping runs would read the same page twice and write the same rows; nothing would be lost.
- **Canadian stores are seeded `paused`** with `ships_to_us` false until the owner confirms they ship to the US and sets an FX rate (owner task 2). A store is shown under the name without its bracket ("Captain Chuck's II", not "Captain Chuck's II (Ludington MI)").
- **A compare-at price of zero is no compare-at price.** Shopify sends "0.00" for none on some stores.
- **The User-Agent is not configurable**, so `.env.example` is unchanged.
- **"No angler-facing route imports the fetcher" is tested as "reaches a store caller".** The fetcher also holds the test clock (`currentTime`), which many routes import. The test names the Shopify source, the sync job and the probe, and fails if anything under `src/app`, `src/components` or `src/lib` but the job's own route reaches them.
- **The trimmed fixtures were recorded twice.** The first trim cut robots.txt and meta.json short along with the web pages; the script now cuts only web pages, and the set was recorded again the same day.

## Prices, phase B: matching (16 Dec 2026)

The price layer spec's second phase: the normalizer, the matcher, the review queue and the Stores screen. Still nothing is shown to an angler. `docs/PRICES.md` describes what is built. The choices the spec left open, and the places it did not fit:

- **A match is a colour and a size (`colorway_id`, `model_size_id`), as in phase A.** The spec's `finish_id` is the candidate's key here. The model is given the keys `c1` to `c20`, not database ids: a short key cannot be confused with an id from somewhere else, and "an id outside the list" is then anything that is not one of the keys it was shown.
- **Lures with no size row match to a colour only.** The catalog has no `model_sizes` row for Howie flies, the A-TOM-MIK rigs and the Dreamweaver flies and meat rigs. Those listings are matched with `model_size_id` null. Phase C will have to decide how such a lure is shown, since a `lure_id` is a size row.
- **The exact rule is stricter than the spec's sentence.** "Finish equal, brand and size agree" matched other product lines on the real listings: Moonchip and Half Moon against Moonmaster, Walleye Copper Spoon against Walleye Spoon, Spin-N-Fish against Mag Lip, Crush City against the Jointed Rapala. So the model must also be named, the size must be shown to agree (only a named model with one unnamed size may leave it unsaid), and the product title may hold nothing but maker, model, size and kind words. On the labelled set the rule alone confirms 18 listings, all right, and leaves the rest to the model.
- **The model step is its own scheduled job.** The spec has the matcher "run by the sync job after each store completes". A scheduled function has 30 seconds and a store has thousands of listings, so the sync job runs only the exact rule when a pass ends, and `POST /api/jobs/prices/match` runs the model for about 18 seconds every 10 minutes, four requests at a time. It also runs the exact rule over anything not yet looked at, which is how the listings already in production get matched without waiting for each store's next pass.
- **The matching model is its own setting, `ANTHROPIC_MATCH_MODEL`, Opus 5.5 by default.** Like report reading, it runs with nobody waiting and a wrong answer is costly, so it does not follow `ANTHROPIC_MODEL`, which may be set to a faster model. It costs money without anyone asking (one short request for each listing that has candidates, once per prompt version), so the scheduled job asks the model only when the server has `PRICE_MATCH_MODEL=on`. Until then the job runs the exact rule alone.
- **`match_tried_version` on a listing.** Without it every run would ask the model about the same listings again. Null is not looked at, `none` is nothing like it in the catalog, `exact` is waiting for the model, otherwise the prompt version that answered. A listing with `none` is not looked at again when the catalog grows; that needs a reset, which is not built.
- **Reject and Not in catalog.** The spec gives Reject two meanings. Here R (Reject) sends the listing back to `unmatched` and adds the candidate to `rejected_pairs`, so it is never offered again; N (Not in catalog) sets `rejected` with the note `not_in_catalog`, which is what the Catalog gaps tab lists. N is a key the spec did not name.
- **Undo is the last action, from a log.** `price_match_log` keeps the listing's match columns before each action and the alias it taught. Z takes back the owner's latest action that is not already undone, so pressing it again goes one further back. A bulk Ignore is one action.
- **An alias is learned only when it says something new,** and from Pick other as well as Confirm. A wording equal to the colour's name or to an alias it already has is not added. The alias is the listing's finish with that lure's maker, model and kind words taken out.
- **Sync now is the second caller of the sync job.** The boundary test allowed one route to reach the store callers; it now allows two, the scheduled job and the admin Stores route. It is the same job with the same robot name, robots.txt check and pace, and only for an active store.
- **Pause and Resume; a blocked store can be resumed.** `blocked` means the store refused the robot. Only the owner, on this screen, can set it back to active, and the next pass reads its robots.txt first.
- **Tabs and tables are the admin's own classes.** Meridian has no Tabs or Table component. The queue's tabs reuse the rule panel's `.adm-tab`; the tables are `.adm-table` in `src/styles/admin.css`, on Meridian's row height and tokens. Nothing in `design-system/` changed.
- **The labelled set is 100 of 121 sampled listings.** Two were duplicates, seven were left out because the right label could not be settled from the listing alone (a size code, "Rigged", a series name the store does not state), and twelve more negatives of kinds already well covered were dropped to reach 100. 40 are in the catalog and 60 are not. The labels were written before the model was run on them, and are not to be changed to make a run pass.
- **Not verified here: the model's precision and recall.** This container has no API key. The Price evals workflow runs the set with the real model; the 95% bar is checked there, and `PRICE_MATCH_MODEL` stays unset until it has been.
- **Brand aliases are seeded by the migration, the local seed and the catalog seed,** for whichever makers exist at the time.

## Prices, phase C: what the angler sees (16 Dec 2026)

The price layer spec's third phase: offers, the Where to buy panel, the outbound link, the offer chip, the all-offers sheet and the price history sheet. `docs/PRICES.md`, section C, describes what is built. The choices the spec left open, and the places it did not fit:

- **No shipping rates (owner, 16 Dec 2026).** The spec ranked by landed cost and gave Best only to a known landed cost. The owner removed shipping: offers rank by the price of one lure, Best is the lowest in-stock price, and the footer reads "Prices don't include shipping. Confirm at the store." The all-offers sort is Lowest price or Recently updated; "Lowest total" is gone. The chip is always "From $8.99 · Store". The Stores screen lost its shipping fields, its "Shipping not set" badge and filter; `flat_shipping_usd` and `free_shipping_min_usd` stay in `price_stores`, unused, so no migration was needed and shipping can come back.
- **The panel is in the lure drawer.** The spec puts it "on the lure detail screen, under the lure's name and photo". There is no such screen: a lure opens in place on Home, and its picture opens the lure drawer, which holds its name, picture and facts. The panel sits there, under the fact rows.
- **The chip is one line under the lure's row** in its panel in Run this today, since a recommended lure is a row, not a card with a footer. It is a 48px button that opens the drawer at the panel.
- **The offer row is the app's own component.** Waterline's ListRow is a button or plain row with a lead tile; it cannot be a link and has no badge column, so it cannot give the spec's four-column grid. `OfferRow` (`src/components/prices/where-to-buy.tsx`) is built on Waterline's Chip, list hairlines and tokens. Waterline has no Badge; the badges are Chips with a word (Best, Maker, Sale). Nothing in `design-system/` changed.
- **Rows are 64px and targets 48px,** not the spec's 44px `h-touch`: this app's rule is 48px, and two lines of text need the height. Three themes (Night, Day, Red light), not dark and light.
- **A pack's price.** The spec has "$14.99 / 2-pack" on line one and "$7.50 each" on line two. At 360px that pushes a long store name onto a second line, so line one has the pack's price alone and line two says "2-pack · $7.50 each" on the right. A pack that is also on sale shows the pack words, not the struck price; the row's accessible name still says what it was.
- **One row a store.** A store with several confirmed listings of one lure shows its lowest in-stock one. The spec did not say.
- **Sale** is a price under the store's own compare-at price. The Best row keeps Best and still shows the struck price.
- **"See all" counts in-stock offers,** and shows when there are more than three. Sold-out rows are reached in the sheet by turning "In stock only" off.
- **Last seen** uses the time of the listing's latest change in `price_history` (the record that it sold out), not `last_seen_at`, which is when the store's list last held it and is usually today.
- **History is built from changes.** `price_history` has a row only when a price or stock changes, so a day's low is worked out by carrying each listing's price forward. A year is read at most. The 90-day average is the mean of the daily lows on days something was in stock. Days are UTC.
- **Verdicts.** Good is at or under 105% of the 90-day low; Typical is at or under the 90-day average; otherwise Above average. Out of stock today has its own line. The spec gave the three sentences and not the lines between them.
- **Prices are asked for once per spread,** by the phone, after the recommendation arrives. They are not part of the recommendation, so nothing that builds or explains a recommendation can see one. The answer is cached five minutes.
- **The agent's prompt did not change.** The agent is given no price and no store, so there was nothing to tell it. Its checks now reject a price, buying words and any tracked store's name; the store names are read from the database for the check alone. `PROMPT_VERSION` is unchanged and the agent evals were not rerun.
- **`/go` records no person:** the listing, its place in the list and the time. It sends the default referrer, so a store can see the visit came from Waypoint. The privacy page says so (version 2026-12-16.1) and says Waypoint is not paid for the links; that sentence has to change before an affiliate parameter is ever added.
- **`rel="noopener sponsored"`** as the spec says, though nothing is paid for today.
- **Escape in a sheet inside a sheet.** React lets a dialog's `cancel` bubble; the shared Sheet now ignores a cancel that came from a dialog inside it, so Escape in All offers closes that sheet and leaves the drawer.
- **House-brand lures.** Matching leaves house-brand makers out (phase B), so the Maker pin is built and tested but nothing reaches it until the owner decides whether house-brand lures get offers.
- **The Where to buy tests run alone,** as the `prices` Playwright project: they tie made-up listings to the lures Home recommends, which would put a chip on rows other tests measure.
- **A flaky admin test.** `e2e/prices-admin.spec.ts` pressed J while the command menu could still be closing; its `open` helper now waits for the menu to be gone. The cause was not confirmed, only the likeliest one.



## Prices, phase C: Shop this setup (16 Dec 2026)

**This replaces the angler side of the entry above** (#235), on the owner's word the same day: the Where to buy panel in the lure drawer, its all-offers sheet, the offer chip on Home, `/api/prices/offers` and `/api/prices/history` are removed, and Shop this setup takes their place. Kept from #235: the agent's checks against prices, buying words and store names (`storeNames` moved to `src/server/prices/shop.ts`), `/go` recording no person, the privacy page's sentence about store links (now naming Shop this setup, version 2026-12-16.2), the Stores screen without shipping, the Escape fix for a sheet inside a sheet, and the admin test's wait for the command menu.

The price layer spec's third phase: what an angler sees. `docs/PRICES.md` (C1 to C6) describes what is built. The places it differs from the spec, each the owner's choice or one the spec left open:

- **A page, not a panel on a lure detail screen.** The spec put Where to buy on "the lure detail screen". Waypoint has none; its nearest is the lure drawer. The owner chose the flow from the mockups (board "Shop this setup, without a setup total"): a Shop this setup page opened from a planned day on Home and from the end of a trip, so prices are shown while planning and after a trip, not on the water.
- **No offer chip on recommendation cards (C4).** The owner's choice: Run this today stays about fishing. Nothing was given to the engine or the agent, so the agent's checks did not need a new rule about prices; that acceptance item is not applicable.
- **Shipping is removed (the owner, 16 Dec 2026).** Rows rank by price alone; the label is "Lowest price", not BEST or "Lowest known total"; the fine print says prices don't include shipping, and each row's accessible name says "before shipping". The admin Stores screen lost its shipping column, its "Shipping not set" filter and its two fields. The columns `flat_shipping_usd` and `free_shipping_min_usd` stay in `price_stores`, unused: no migration drops them (additive only), so turning shipping back on is a code change. The spec's shipping states, its "unknown shipping never gets Best" rule and owner task 1 (enter each store's shipping) no longer apply. A house-brand lure's house store row says "From the maker".
- **A row is the price of the lures needed, not of one item.** The mockups priced "for 2", the number of lines that run the lure. A row is that many lures in whole packs. There is no total across lures or stores, because each store is its own order and nobody pays a sum of two stores' prices.
- **Shop this setup prices each kind's top colour.** That is the colour the spread runs on Home's row. The other colours of a kind are not priced. Attractors (flashers, dodgers) are not priced yet, though matching can match them: the mockups showed lures only. Still open.
- **More stores open in place, with no sort control and no In stock only switch (C5).** The mockups had "N more stores" opening under the lead row. Rows are in ranking order, and out-of-stock rows are left out because they can't be bought; when all are out of stock the card says where it was last seen.
- **The verdict tag sits beside "N more stores", not beside the name.** Beside the name it took the title's width, the title wrapped, and a loaded card no longer matched the skeleton's height (an acceptance item).
- **No verdict under 7 days of history.** The spec said no chart under 7 days; with that little data a "Good price" would mean little, so the tag says "History" instead.
- **The touch sizes are Waterline's, not the spec's 44px.** CLAUDE.md says every tappable thing is at least 48px; a row is 64 to 72px.
- **The trip row is under the recap, at the end of a trip.** It lists what was on the lines, one per line. A lure typed in by hand has no catalog entry and can't be priced, so it is left out.
- **No new dependency.** The history chart is the app's own `Line` in `ChartFrame`.
- **Not verified here:** real listings. The local database has no confirmed matches, because the model step is off until the owner turns on `PRICE_MATCH_MODEL`. Every screen was checked against made-up stores and listings (`e2e/shop.spec.ts`).

## Home's season card (16 Dec 2026)

The owner's "Home season card" spec, built in the design the owner chose from the mockups that day: option C with stronger visuals, in a new mix of fish colours. `docs/SEASON-CARD.md` describes it. Where it differs from the spec:

- **Option C, not the spec's three-column bar card.** The owner asked for something more visual, then chose C. The lead fish leads with its season as a curve; the others get five-step meters instead of bars. The spec's rules for which fish, Peak, the sentence and the states are unchanged.
- **The curve shows the fish's other months.** The spec showed this month only. There are still no numbers on the face; the curve's meaning is in words for a screen reader, and See full season has every number and a table.
- **Waterline, not Meridian.** The spec named Meridian; CLAUDE.md puts angler screens on Waterline. Home's card, corners (16), glass and 48px targets.
- **The header sits above the card,** as every Home section's label does (CLAUDE.md, spacing), not inside it.
- **12px text at the smallest,** not 11: the app allows nothing under 12px.
- **Three themes** (Night, Day, Red light), not dark and light. In Red light every fish colour is the theme's ink, as before.
- **The fade is 150ms** (`--motion-base`), not 160: the design lint takes motion tokens only.
- **See full season ships.** The spec said to hold the link until a season screen exists; it does: the catches page's Usually, by month card.
- **The figures are stored per port and month in a new table, `charter_season`,** rebuilt from `charter_months` whenever they are loaded. #237's table is reused, not loaded again. Changing `season_min_hours` or `season_min_years` in admin takes effect at the next load.
- **Kept fish only,** as the spec says, where the catches page's card counts kept and released. Both say which.
- **About 22% of charter angler hours are in grids the DNR's site list gives no port**; they are left out of every port's figure, as #237 already does. The Sources page says so.
- **The month is the day Home shows,** so a planned day next month speaks for next month.
- **The fish colours changed app-wide.** The owner chose a mix of the three checked sets mocked up (Deep lake, Natural, Tackle glow). The old pastels failed the validator (Chinook and coho ΔE 6 with normal vision). Night and Day each have their own checked steps; see `docs/SEASON-CARD.md`, Colours. `docs/HOME-REFINE.md` section 6 is updated.
- **Owner decisions still open from the spec:** "Peak" is the word for now (or Prime, or Best month); perch is left off, including at St. Joseph and South Haven; the site operator in the DNR statement is Waypoint, as #237 set.



## Home polish (17 Dec 2026)

The owner's home screen UI polish spec, 12 items. `docs/HOME-POLISH.md` says what is built. The choices the spec left open, and where the build differs:

- **The AI summary is back above the answer card (the owner, 17 Dec 2026, the day it moved).** It was built below Start a trip, as the next line says; the owner asked for it back on top. It keeps the fixed height, so nothing moves when it lands. The cost is item 6's acceptance line: Start a trip's bottom edge is at 882px on a 375 × 812 phone, off the first screen.
- **Superseded: the AI summary is below Start a trip (item 6's open question).** Above it, the button's bottom edge was at about 975px on a 375 × 812 phone. Below, it is at 724px. The summary is a compact card there: two lines and More.
- **"Live data" needs a reading under 60 minutes old (item 1; the spec marked this "assumed").** A port whose only source is the lake model therefore never says Live: a model run is hours old when it lands. It says "Updated 4h ago". This replaces the Dec 2026 decision that an on-time model run counts as Live. Stale, Sync failed and Offline are as they were.
- **A tile's source line names the kind of station, not the station.** "Buoy 45029 · 8 hr old" does not fit a third of a phone's width beside a number, and most of the app's stations have names, not numbers. The tile says "Buoy · 8 hr old"; the line under the tiles names the stations in full.
- **"NWS forecast · 5 AM run" is not built as written.** The app does not store a forecast's run time, only when it fetched it and the hour each value is for. A forecast value says its hour: "NWS forecast · 9 AM".
- **The Water tile is whole degrees.** The summary says whole degrees; the tile said 61.3. One of them had to change, and a tenth of a degree is not something a troller acts on.
- **Season notes' temperature is labelled, not changed.** It is a station's average over several days, which decides the season; it can differ from today's reading by a degree. It now says "surface averaged".
- **Home draws no answer card until the server's first answer.** This is what makes item 2's "Start a trip doesn't move" true when questions are open on arrival. The cost: the "Run this today" heading is not on the page for the first moments of a load.
- **The summary card's closed height is fixed at two lines.** A one-line summary leaves a blank line. That is the price of nothing moving when it arrives.
- **The top bar change is on every angler screen (items 10 to 12),** because they share one bar: column width, centred, icons only. The words Live data and Log are gone from the wide bar; they are still each control's name and title.
- **Touch targets stay 48px,** Waterline's rule, over the spec's 44.
- **The species dots are left alone (item 3).** The open season-card pull request (#238) gives them Day colours at 3:1; changing them here would conflict with it.
- **Radar's "last successful time"** is the last frame this card showed in this visit, or else the last frame the conditions job read.
- **The wide Settings menu's accessible name is still "Theme".** Only the button was renamed, which is what the spec asked.
- **Not done:** the trip card's date line still ends with a bare time ("Today, Wed Oct 14 · 9:40 AM"), which is when the app last checked. It is not a reading and was not in the spec's list.

## The catches page in Waterline colours, with the full season (17 Dec 2026)

The owner approved the board "Port page · Leland catches, Waterline colours" ("i like this", then "yes" to building it).

- **Charter season replaces Usually, by month.** The new section counts kept fish only, on the season card's rules, so Home's card and its "See full season" agree; the old grid counted kept and released fish on lower floors (500 hours, 3 years). Ask's `get_season` still reads the kept-and-released sums. One effect: Ludington's October (and other months over 500 hours but under 1000) no longer gets a rate on the catches page.
- **Corners stay the catches page's** (16, 12, 8, 2) rather than the board's 20: the page's own grid test holds them, and Home uses the same three.
- **Lume** only on things you tap or have picked; picked is lume-soft with a lume edge, as Waterline says. Peak on this page is "Peak now" in lume text with a star, not a boxed tag, to keep the corner sizes.
- **Measured water is sonar** (surface, break, water, how far down); the water column's warm and cold bands are the zone tokens and labelled in feet. The break is the lake model's, so the bar says modeled.
- **Section gaps** are `--gap-section` between the DNR and charter sections (docs/SPACING.md), labels 8 above their cards.
- **Home's link** carries the month (`?month=5#charter-season`), so the page opens on the card's month.

## Home with the nav on the bottom (17 Dec 2026)

The owner approved the board "Home · final (answer first, twin dials in wells)" ("d2", then "yes" to building it). `docs/HOME-NAV.md` says what is built.

- **The AI summary moves below the answer again, reversing #243 the same day.** #243 put it above the answer card at the owner's request in another session; the board approved here puts it first in Why this, today. The board is the later choice and makes the answer the page's focus. If the owner wants it on top, it is one move in `result.tsx` and `quiz.tsx`.
- **Start a trip is in the action bar above the tabs**, so it is always on screen and the floating Ask never covers it. HOME-POLISH's 882px acceptance line no longer applies.
- **The trip bar shows on every angler screen but the log** during a trip; on the log it would point at itself.
- **Ask is hidden from 1024px wide;** the top bar's search icon is Ask there, as it was.
- **The port button replaces the logo on Home only.** Screens without a port button keep the logo.
- **The fish picker moved into Run this today**, from the trip card, because the port button in the top bar has no room for it and the fish changes the answer.
- **The trip and log dots reuse `.wl-ember-dot`,** so ember stays the three small marks.
- **The dial's numbers stay at 24px,** under the board's 28, so a range like 2.2–2.6 fits inside the ring on a 375px phone.

## Lake map List view (18 Dec 2026)

The owner approved the board "Lake map · List view, redesigned" ("i like this", then "yes" to building it). `docs/LAKE-LIST.md` says what is built.

- **Near me is left out.** It needs the phone's location, which the list does not ask for; the other three sorts are built.
- **The strip uses the map's temperature scale** when the lake grid is in, so a colour means the same on the map and in the list; without the grid it is fitted to the ports' own readings.
- **The one line over the strip is built in code** from the numbers (warmest water, lightest wind), never by the model.
- **The sort is not kept** between visits: the list always opens north to south.

## Port board, part A: sending fish and the review queue (18 Dec 2026)

The owner's port board spec (three phases, one branch each) and the boards "Port board" and "Port board · adding a fish, full screen on the grid". `docs/PORT-BOARD.md` says what is built.

- **Board entries have their own table.** `shared_catches` is anonymous (a hashed reporter, no user id), and the board needs a named, deletable entry tied to one angler and one logged fish. Reusing it would have changed what that table means, which the spec says to stop and ask about, so nothing in it changed.
- **Every write goes through the server.** The access rules let an angler read their own entries and nothing else; they can't insert, update or delete rows from the phone at all. That is stricter than the spec's "insert and delete their own", because the server has to clean the photos and check the weight before a row exists, and must remove the files when a row goes.
- **No client access to the photo bucket.** The bucket `board-photos` is private with no storage policies. The phone uploads to a one-time signed address for a path under its own `incoming/` folder; the server re-encodes the photo with sharp (already a dependency, so no new one), writes the clean copy under `entries/`, and deletes the upload. Reads are signed addresses that expire (10 minutes for the angler, 15 for review).
- **The photo is cleaned twice.** The phone redraws it through a canvas (which drops every tag) and the server re-encodes it and refuses to store it if any Exif, XMP or IPTC is left. A test uploads a photo with GPS and checks the stored file.
- **The capture time is read on the phone** before the redraw, and sent as its own field; the server only compares it with the catch time (more than 24 hours → `date_mismatch`).
- **The limits are thresholds** (`board_record_lb_*`, `board_closer_lb_*`, `board_min_lb`, `board_max_age_days`, `board_photo_hours`), so the owner can change the closer-look weights after confirming them without a deploy. The code falls back to the spec's numbers if a row is missing.
- **Add your fish is a full screen in two steps**, not a drawer (the owner said yes to that board). It opens from a landed fish of a board species in a trip's pass list; the recap link waits for Phase C.
- **A fish that hasn't synced can't be sent yet.** The server checks the pass in the database, so the screen says to let the log sync first.
- **Review is one entry at a time** like the price queue: A, W, R then 1–7, J/K, Z. 20 reviews in the e2e run take a few seconds.
