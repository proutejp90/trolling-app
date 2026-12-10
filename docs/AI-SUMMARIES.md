# Conditions brief and reports digest

Written 2026-11-30. Approved by the owner as a proposal on 2026-11-30, and designed the same day on the design canvas "Conditions Recommender: Data Viz Designs" (boards whose titles start "AI summaries"). Pictures of each board are in `docs/ai-summaries/`.

This adds two short AI-written summaries: one of today's conditions at a port, and one of recent fishing reports. Part 1 is what they are and the rules they follow. Part 2 is how they look and where they go. Part 3, at the end, says how this phase built it and where it differs.

---

## Part 1: What they are

### 1.1 The two summaries

- **Conditions brief.** Three sentences at most that tell an angler what the lake is doing at their port today and what that means for the spread.
- **Reports digest.** Three sentences at most that sum up what recent reports say for the port.
- Both are written by the same model the agent uses, from facts the app has already stored. Neither one fetches anything new.
- The agent's existing `conditions_summary` field (`src/server/agent/schema.ts`) becomes the conditions brief. There is one summary, not two.

### 1.2 Where they show

| Place | Shows | Board |
| --- | --- | --- |
| Home screen | Conditions brief for the angler's default port, before any recommendation is asked for | "Brief · Home, before a setup" |
| Top of the recommendation screen | Conditions brief, above the setups | "Brief · top of the setup" |
| Port page (new) | Conditions brief and reports digest | "Port page · brief and digest" |
| Lake map (new), on tapping a port | Headline of the conditions brief | "Lake map · tap a port" |
| Reports screen (new) | Reports digest above the list of reports | "Reports · digest above the list" |
| Desktop Plan | Brief (8 columns) and digest (4 columns), above Run this today | "Desktop Plan, brief and digest on top" |

The port page, the lake map and the reports screen don't exist in the app yet. This spec designs only their parts that hold a summary. Build each screen in its own phase, and keep the layouts shown here.

### 1.3 Conditions brief

**Input.** The route builds a `brief_facts` object in code and passes it in. The model sees nothing else.

| Fact | From |
| --- | --- |
| Surface temperature and its change over 24 hours and 7 days | Stations and `port_daily` |
| Break depth, temperature at the break, and the temperature source level | Engine context |
| Wind direction and speed now, and the run of wind over the last 72 hours | Stations |
| Current direction and speed | Stations or the lake model |
| Wave height | Stations |
| Sky and clarity | Engine context and the angler's answer |
| Upwelling or warm-water push, as a flag set in code | Wind history rule |
| Season mode and target species | Engine context |
| Fired rule codes for the first-ranked setup | Engine output |
| Age of the newest reading | Stations |

**Output.**

```json
{
  "headline": "string, 8 words max",
  "brief": "string, 3 sentences max",
  "what_changed": "string, 1 sentence, or null",
  "fishing_meaning": { "text": "string, 1 sentence", "rule_codes": ["R05"] },
  "facts_used": ["surface_temp_f", "break_depth_ft"],
  "readings_at": "ISO time",
  "prompt_version": "string"
}
```

**Example.** Headline: "North wind is cooling the shallows". Brief: "Three days of north wind have pushed cold water toward shore. Surface is 44 °F, down 6 degrees since Wednesday, and the modeled break sits near 40 ft." What changed: "Surface is 6 degrees colder than Wednesday." For the spread: "With colder water near shore, fish should sit higher and closer in than last week." (R05, R12)

### 1.4 Reports digest

**Input.** Validated `report_rows` for the port and its neighbors from the last 21 days, plus shared catch reports grouped in code.

**Output.**

```json
{
  "digest": "string, 3 sentences max",
  "species": ["chinook", "lake_trout"],
  "depth_ft": { "min": 60, "max": 110 },
  "lure_types": ["spoon", "flasher_fly"],
  "report_count": 7,
  "newest_report": "YYYY-MM-DD",
  "sources": ["Michigan DNR", "Anglers on this app"]
}
```

- The digest follows the season species filter that already applies to reports.
- Shared catch reports enter only as grouped counts, and only when the port meets the catch reports floor: 5 different anglers shared there in the last 7 days (`min_reporters`, `report_window_days`; three until 2026-12-01). No angler is named and no single trip is described.
- With no reports in the window, the app shows "No reports for this port in the last 21 days" and makes no AI call.

### 1.5 What the summaries may and may not do

| May | May not |
| --- | --- |
| State a reading that is in the facts passed in | State any number that is not in the facts |
| Say what changed since yesterday or last week | Reword, sum up or comment on a forecast or a weather alert |
| Tie one sentence to fired rule codes | Name a depth, speed, lure or color the engine did not return |
| Say when a temperature is modeled or the readings are old | Give boating, navigation or safety advice |
| Say that reports agree or disagree with the rules | Promise or imply a catch |

Wind and waves that were measured are readings, and the brief may state them. Forecasts and alerts stay out of AI words and are shown straight from stored data, as the agent section of `BUILD-SPEC.md` already requires. On every screen the alert row sits above the brief, never inside it. While an alert is in force, the facts carry only the flag `alert_in_force`, never the alert's words. The words may not then call the water or wind calm, light, easy, gentle, quiet, settled or mild. The headline may not say steady or flat either. The check refuses any of these, and any brief that names an advisory, warning or gale (Dec 2026: a brief opened "Calm and steady near shore today" under a Small Craft Advisory).

### 1.6 Server-side checks

Reject and fall back to the template if any fails.

- Every number in the text matches a value in `brief_facts` or the grouped report data, after rounding.
- Every `rule_codes` entry is in the fired list.
- When the temperature source is level 1m, the text says the temperature is modeled, or forecast for a future date.
- When the newest reading is over 6 hours old, the text says so.
- No banned phrasing, as in the agent checks (`src/server/agent/checks.ts`).
- Length limits hold.

**Template fallback.** "Surface {temp} °F. Break near {depth} ft. Wind {dir} at {speed} mph." The reports fallback lists species, depth range and the newest report date. Part 2 says how the template is labeled.

### 1.7 Cost and caching

- One conditions brief per port per hour, shared by all anglers, made only when a reading has changed.
- One reports digest per port per day, remade when a new report is validated.
- A brief that uses a probe reading or the angler's clarity answer is made per angler and never shared.
- Ports nobody has opened in 7 days are made on request.
- Store each summary with its facts, prompt version and model in `ai_summaries`, so a wrong one can be traced.

### 1.8 Data model

`ai_summaries`: id, kind (`conditions` or `reports`), port_id, user_id (null when shared), text fields as JSON, facts as JSON, prompt_version, model, passed_checks, created_at, expires_at.

`ai_summary_votes`: summary_id, user_id (null for a signed-out angler, kept by device id), vote (`up` or `down`), created_at. One vote per angler per summary; a second tap changes it.

### 1.9 Angler controls

- A thumbs up or down on each summary, stored with the summary id.
- A setting to hide AI summaries. The readings and reports still show.

### 1.10 Decided by the owner, 2026-11-30

- The brief shows on the home screen for the angler's default port, before a recommendation is asked for. With no default port set, the home screen asks the angler to pick one.
- On the home screen the brief has no fired rules to cite, so `fishing_meaning` is left null there and the brief covers conditions only.
- Three anglers is the floor for using shared catch reports in the digest.

---

## Part 2: How they look

Waterline tokens and glass throughout (`docs/WATERLINE-2.md`, `docs/WATERLINE-3.md`). No hex values in components. Every board was drawn at Night; build and check all three themes.

### 2.1 Grid and spacing

| | Phone | Desktop |
| --- | --- | --- |
| Grid | 4 columns, 12px margins, 12px gutters | The dashboard's 12 columns, 16px gutters (`src/styles/dashboard.css`) |
| Between cards | 12px | 16px |
| Inside a card | 16px on every side | 16px on every side |
| Between items in a group (heading to text, chip to chip) | 8px | 8px |
| Rows inside a card | 12px top and bottom, 16px sides, a hairline (`--glass-hair`) between rows | Same |

Every card spans whole columns. The top bar, day strip, cards and tiles share the 12px phone margins. The boards "Brief · top of the setup · grid overlay" and "Desktop Plan, brief and digest on top · grid overlay" show the columns.

### 2.2 The brief card

From top to bottom. Picture: `ai-summaries/setup.png`.

1. **Header strip** (`.dash-head` style, 52px): "Today at {port}" as a label on the left; the **AI summary** badge on the right. The badge is a neutral glass pill with a three-line icon and the words "AI summary". It never uses lume, because lume means the one primary action.
2. **Body** (16px padding, 8px gap): the headline in the title size (22/28, bold), then the brief in body text.
3. **What changed** row, when `what_changed` is set: a 24px icon column (trend arrow in sonar), then the label "What changed" and the sentence. Rows have no box of their own; a hairline separates them.
4. **For the spread** row, only where fired rules exist (the recommendation screen and desktop Plan): a bar icon, the label "For the spread", the sentence, then each rule code as a tappable chip ("R05 Lore") that opens that reason in Why the app thinks so. The chip shows the code in lume text and the evidence tag in ink.
5. **Label row**: "Summary written by AI from the readings below · {time}" in small text. The time is the newest reading's time; on another day it is the model run, for example "· model run 7:00 AM".
6. **Footer**: "See the readings" (a 48px text link) on the left, which scrolls to or opens the readings the brief used; the thumbs on the right.

**Thumbs.** Two 48px round buttons, `aria-label` "This summary helped" and "This summary was wrong or unhelpful", with `aria-pressed`. A pressed button gets a lume edge and a lume icon. After a tap, a status line in the body reads "Thanks. Your answer was saved with this summary." (`role="status"`).

On the desktop Plan, What changed and For the spread sit side by side (4 + 4 of the brief's 8 columns), and the card stretches to the digest's height with its label row and footer at the bottom.

### 2.3 The digest card

Picture: `ai-summaries/reports.png`.

1. **Header strip**: "Reports, last 21 days" and the AI summary badge.
2. **Body**: the digest text.
3. **Species** row: one chip per species.
4. **Depth in reports** row: the range as a number ("60–110 ft"), then a 12px bar from the surface to 150 ft with the range drawn in the water colour, and "Surface" and "150 ft" under its ends. The bar has an `aria-label` that says the range in words.
5. **Lures named** row: one quiet chip per lure type.
6. **Sources row**: "{n} reports · newest {date} · {sources}", then "Summary written by AI from the reports below".
7. **Footer**: "See all {n} reports" (on the reports screen, "Jump to the list") and the thumbs.

### 2.4 Each place

**Home, before a setup** (`home.png`). Top bar with the port, the day strip, the brief (no For the spread), then the one lume button "Get today's setup", then "The readings": three tiles (surface, wind, break) with "Full conditions" on the right. These tiles are the readings "below" that the label means.

In today's app, Home with a known port loads the setup without a tap, unless a question is still open (`docs/HOME-TOP.md`). So this layout is for the moments before a setup exists: while questions are open, the brief sits above the question panels, and "Get today's setup" stands for the panels' own button. Once the setup loads, the brief moves to the top of the setup, as below.

**Top of the setup** (`setup.png`). Top bar, day strip, the alert row, then the brief with For the spread, then Run this today. The brief goes between the alerts and the answer, so that the answer stays the second card.

**Port page** (`port-page.png`). "Port · Michigan" over the port name (the `h1`), three tabs (Today, Reports, Stations, each 44px tall in a 48px row), then the brief and the digest.

**Lake map, tap a port** (`lake-map.png`). The map fills the screen. Tapping a port marker selects it (bigger marker, lume fill) and opens a sheet at the bottom: the port name and the AI summary badge, the headline only, three reading chips (surface, wind, break), the label "Headline written by AI from the readings · {time}", and "Open {port}" (48px, quiet). The sheet never covers the selected marker; scroll the map up if it would.

**Reports screen** (`reports.png`). "Reports for {port}" with the line "Last 21 days, this port and its neighbors." plus the season's species note, then the digest, then "All reports" with a count. Grouped app reports appear as one row, "Anglers on this app", with the date span, the count of anglers and the chip "Grouped · no names".

**Desktop Plan** (`desktop.png`). Under the header and the alert row: the brief (8) and the digest (4) in one row, then Run this today and On the water now, unchanged.

### 2.5 States

All on the board "Brief and digest · states" (`states.png`).

| State | What shows |
| --- | --- |
| AI call failed, or a check failed | The template line in the title size. The badge reads **From the readings**, not AI summary, with the line "The AI summary isn't available, so this line is filled in straight from the readings." No thumbs, since no AI wrote it. "See the readings" stays |
| Newest reading over 6 hours old | The text says so (a check enforces it), and a warn chip with a clock icon reads "Readings {n} h old". The label row gives the reading time |
| Another day | The text says the temperatures are forecast, not measured. The label row gives the model run time |
| After a vote | The pressed thumb and the status line |
| No reports in 21 days | The digest card shows "No reports for this port in the last 21 days" and "Reports from the DNR and anglers on this app will show here." No badge, no AI call |
| Home with no default port | "Today on the lake": "Pick your home port to see what the lake is doing there today." and a "Choose a port" button |
| Summaries turned off | The settings row "Show AI summaries" (a switch, on by default) with "Off hides the brief and the digest. Readings and reports still show." Off removes both cards everywhere; the readings tiles, reports list and alerts stay |
| Loading | The card's frame with a one-line "Writing the summary…" status. The template shows instead if the AI hasn't answered within the normal load time |

### 2.6 Accessibility

- Each card is a `section` with an `aria-label` ("Conditions brief", "Reports digest").
- The headline is an `h2` under the screen's one `h1`.
- The AI badge is text, never an icon alone. Status is never colour alone: old readings have a clock icon and words.
- Every tappable thing (rule chips, thumbs, links, tabs, the map's sheet button) is at least 48px tall.
- The depth bar and map have text labels; the map's ports are also reachable as a list.

---

## Tests

- A brief whose text holds a number missing from the facts is rejected and the template shows, with the "From the readings" badge and no thumbs.
- With a level 1m temperature, the brief says the temperature is modeled.
- With an active weather alert, the brief does not mention it, and the alert row still shows from stored data, above the brief.
- With two anglers' shared reports at a port, the digest does not use them. With three, it uses the grouped counts, and the reports list shows one grouped row.
- In the cold season, the reports digest covers the season species and leaves out salmon-only lines.
- With the AI call failing, both screens show the template text within the normal load time.
- Two anglers opening the same port in the same hour, with no probe reading, get the same stored brief and one AI call is made.
- On Home the brief has no For the spread row; on the recommendation screen it has one, and each rule chip opens that reason.
- A thumbs tap stores one vote; a second tap on the other thumb changes it.
- With summaries turned off, neither card renders and the readings and reports still do.
- At 390px and 1440px, every card edge sits on a column edge (the same check as the dashboard grid test), in Night, Day and Red light.

## Open for the owner

1. **Template badge.** The design labels the fallback "From the readings" instead of "AI summary", because no AI wrote it. Confirm.
2. **Map label.** On the lake map the readings aren't below the sheet, so the label reads "Headline written by AI from the readings". Every other place uses "Summary written by AI from the readings below" exactly. Confirm the change for the map.
3. **Home and the setup.** Home already shows the setup without a tap when no question is open, so the "before a setup" layout appears only while questions are open. Confirm that, or say whether Home should hold the setup back until the angler asks.
4. **New screens.** The port page, lake map and reports screen are designed here only around the summaries. Confirm their layouts before each is built.

---

## Part 3: How this phase built it

**Built:** the brief on Home (while questions are open, with the readings tiles under it) and at the top of the setup; the brief and the digest on the desktop Plan; storage, caching, checks, templates, thumbs and the Show AI summaries switch. **Not built here, each its own phase:** the port page, the lake map and the reports screen.

| Piece | Where |
| --- | --- |
| Facts, built in code | `src/server/summaries/facts.ts` |
| What the model may write, and what the screens get | `src/server/summaries/schema.ts` |
| Checks | `src/server/summaries/checks.ts` |
| Templates | `src/server/summaries/template.ts` |
| Prompts (`SUMMARY_PROMPT_VERSION`) | `src/server/summaries/prompt.ts` |
| Making, caching, storing, votes | `src/server/summaries/make.ts` |
| Routes | `POST /api/summaries`, `POST /api/summaries/vote` |
| Tables | `supabase/migrations/20261209000000_ai_summaries.sql` |
| Cards, switch, readings tiles | `src/components/quiz/summaries.tsx`, `src/styles/summaries.css` |

**Where the build differs from Part 1, and why.**

- **No `port_daily` table exists.** The surface temperature's change over 24 hours and over a week is read from the nearest station's own readings in `observations`, which the cache keeps for 7 days. A week's change is said only when a reading from 6 days back or more is there.
- **No current is stored.** No station or model feed the app reads gives current direction or speed, so the brief has no current fact. Adding one needs a new source.
- **The wind run** is the compass direction most of the last 72 hours of wind came from, and for how many of those hours.
- **The model writes words only.** In the digest, species, depth, lure types, counts, the newest date and the sources are worked out in code; the model writes the three sentences. In the brief, the evidence tag on each rule chip comes from the engine.
- **A depth may be rounded to the nearest 5 or 10 ft** (the example's "near 40 ft" for a 39 to 42 ft break). Temperatures may not.
- **"One per port per hour, only when a reading changed":** a stored brief is reused within the hour whatever changed, and after the hour as long as its facts are the same. A template stored because the model failed is tried again after 10 minutes. Everything is made on request; nothing is made ahead for ports nobody opens.
- **"Per angler" for a signed-out angler** uses a random id their phone keeps, the same one their thumbs vote by. `ai_summary_votes` has a `device_id` column for it.
- **A template is stored too**, with `passed_checks` false and the reasons it was rejected, so a failure can be traced. It takes no vote.
- **Shared catch reports** come from anglers whose `shared_reports` choice is yes. The app has no screen yet that asks for that choice, so until one is built no shared catch reaches a digest.
- **The setting** sits in the top bar's theme menu ("Show AI summaries", a checkbox item with the spec's line), since the app has no settings screen. It is kept on the phone, signed in or not.
- **"See all {n} reports"** waits for the reports screen; until then the digest card has no link in its footer.
- **The agent's `conditions_summary` is gone** (agent prompt 2026-12-01.2). Where the fish are this time of year is the brief's to say. The evals were not rerun: they cost money and need the key.
