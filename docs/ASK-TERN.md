# Waypoint: Ask Waypoint (AI-assisted search)

For Claude Code. Written 2026-12-02, design added the same day. Decisions from the owner: the feature leads with conditions and what is working; lure lookup is secondary. The name in the app is "Ask Waypoint".

Design source: the Design artifact "Conditions Recommender: Data Viz Designs", artboards titled "Ask Waypoint". Section 4 describes them. Where this spec and an artboard disagree on layout, the artboard wins; on data and behavior, this spec wins. All numbers in the artboards are made up.

## Goal

An angler types or speaks a plain question and gets a short answer built only from data Waypoint already holds, with the evidence shown under it.

Examples the first version must handle:

- "What's working out of Ludington right now?"
- "How's the water off Grand Haven tomorrow morning?"
- "Where's the temperature break today?"
- "What worked for me in August around 80 feet?"
- "Is it fishable Saturday out of Muskegon?"
- "Why spoons over flies today?"
- "Green glow flashers" (lure lookup, secondary)

## Principles

1. **The model routes and words; it does not know.** It turns the question into calls to a fixed set of lookups, then writes the answer from what they return. It never answers from its own knowledge of fishing.
2. **Numbers come from the app.** Every depth, speed, temperature and lure in an answer must appear in a lookup result. A server check enforces this, the same way the conditions brief is checked.
3. **Say what is missing.** With no data, the answer says so and names what would help ("No reports from Ludington in the last 21 days").
4. **Show the evidence.** Each answer lists the cards it was built from, and each card opens the full screen it came from.
5. **Fast paths skip the model.** A port name, lure name or color goes straight to results.

## 1. Lookups (the only things the model may call)

Each is a server function with a typed input and output. Reuse the existing services behind `/api/recommend`, `/api/reports`, `/api/summaries`, `/api/catches`, `/api/lake`, `/api/log/data` and `/api/catalog`; do not add new data sources.

| Lookup | Input | Returns |
|---|---|---|
| `get_conditions` | port, date, part of day | Surface temperature, temperature profile or break depth, wind, waves, sky, marine forecast text, alerts, with source and age for each (the card shows them as "Buoy 45024 · 40 min old") |
| `get_whats_working` | port (and neighbors), species, date range (default last 21 days) | Report rows and shared catches: depths, lures, colors, speeds, counts, dates. Shared catches keep the existing `min_anglers_stat` floor (5 today). Also returns: the water depth range, the speed range, a count of reports per 10 ft lure-depth band, and for each lure and color how many of the reports named it |
| `get_recommendation` | port, date, part of day, species | The engine's setups with reasons and confidence, unchanged |
| `explain_recommendation` | recommendation id or the same inputs | The rule reasons already produced for that recommendation |
| `get_my_log` | filters: port, month or date range, depth band, lure type, species | The signed-in angler's passes summarized: what was run, hits, hours. Signed-in only |
| `get_season` | port, species, month | Season calendar rating and note, once that data exists; otherwise "no calendar data yet" |
| `search_catalog` | text, lure type, color words | Matching lures and colors with photos |
| `resolve_place_time` | free text | Port id, date and part of day. "Tomorrow morning" and "Saturday" resolve against the angler's time zone; a missing port falls back to their home port, then to asking |

The model may call up to four lookups per question. It cannot write data, call the web, or call anything else.

## 2. Flow

1. **Client** sends `POST /api/ask` with the question text, the current port if one is selected, and the angler's time zone.
2. **Fast path.** If the text matches a port name, a maker, model or color in the catalog, or is two words or fewer with a catalog hit, return results with no model call.
3. **Route.** Otherwise the model receives the question, today's date, the home or current port, and the lookup definitions. It returns a plan of lookup calls.
4. **Run.** The server validates each call against its schema, runs them in parallel, and drops any the angler is not allowed to make.
5. **Answer.** The model receives the results and returns JSON:

```json
{
  "answer": "Two or three sentences, plain language.",
  "emphasis": ["50 to 70 ft", "50 ft break"],
  "source_line": "From 4 DNR reports and buoy 45024.",
  "cards": [{ "lookup": "get_whats_working", "title": "Ludington, last 14 days", "ref": "..." }],
  "missing": ["No buoy temperature profile within 25 miles today"],
  "followups": ["What about Manistee?", "Show my log for this"]
}
```

`emphasis` lists phrases from `answer` to show in the stronger text style; each must be an exact substring. `source_line` is built by the server from the lookups used, not written by the model.

6. **Check.** The server verifies that every number and lure name in `answer` appears in the lookup results, that no port or date differs from what was looked up, and that the answer is 60 words or fewer. On failure it retries once, then falls back to a template answer built directly from the results.
7. **Client** shows the answer, then the cards, then the missing notes and up to three follow-up chips.

Use the same model client, timeout handling and fallback pattern as `src/server/agent`. Stream the answer text if the client supports it; cards render when the JSON completes.

## 3. Answer rules for the model

- Lead with the direct answer to the question.
- For "what's working": give depth range, presentation and color, then how fresh the evidence is ("from 3 reports in the last 10 days").
- For conditions: give the two or three facts that matter for the trip, such as break depth, wind and waves, and flag any marine alert first.
- For "is it fishable": report wave height, wind and alerts for that time. Do not tell the angler to go or stay home; say what the forecast shows and link the marine forecast.
- For "why": use only the reasons from `explain_recommendation`.
- Never mix another angler's individual catches into an answer. Shared data only appears when it clears the `min_anglers_stat` floor.
- No advice beyond what the lookups support. No regulations, no navigation advice.

## 4. Screen and design

Build from the "Ask Waypoint" artboards. The ones that count, in the order they were made:

| Artboard | What it settles |
|---|---|
| "Ask Waypoint · Y3 final" | The answer layout |
| "Ask Waypoint · on Home, N1 + N3" | The two ways in |
| "Ask Waypoint · pressed, asking, typing, open" | Interaction states |
| "Ask Waypoint · the Home card, less of a form" | The Home card: K3, tied to the answer |

Earlier artboards ("Three concepts", "refined", "R2", "X1 without the graph", "four ways in") are history. Do not build from them.

### Ways in

- **Top bar (N1).** From 1024px, a search icon leads the top bar and the list icon lives inside the map. On the phone the Ask Waypoint button takes its place (below). The search icon takes the lume color while Ask is open.
- **Home card.** An "Ask about today" card under Run this today, drawn as K3 (see "Home card (K3)" below).
- Tapping a question opens the Ask sheet with the question filled in for the port on Home, and answers it.
- **Ask Waypoint button (N4).** A pill pinned to the foot of the phone screens. See "Ask Waypoint button (N4)" below.
- Not building: the field under the port name.

### The sheet

- Slides up over the dimmed page (bottom sheet pattern from the motion spec). Title "Ask Waypoint".
- A search box with the question, a mic, and a send arrow.
- Empty state heading: "Ask about the water or your log". Four example questions, using the angler's home port: "What's working out of Ludington?", "Where's the break today?", "Is it fishable Saturday?", "What worked for me in August?". Then their last five questions.

### The answer (Y3)

In this order:

1. **Answer block.** Labeled "Answer". The answer text is the largest text on the sheet, with the `emphasis` phrases in the stronger style. Under it, the `source_line`.
2. **Card 1, What's working.** Header line: port, source, window ("Ludington · DNR · last 10 days"). Three numbers: Depth, Water, Speed. Then "Depth in reports": one row per 10 ft band with its report count, as rows and not a chart. Then one line tying it to today ("Today's break is at 50 ft, the top of the band"), written by the server from the two lookups. Then each lure and color with its picture and "3 of 4 reports".
3. **Card 2, Conditions today.** Header line: source and age. Three numbers: Break, Surface, Waves.
4. **Card 3, Today's setup.** The top setup from the recommendation in one line ("Magnum spoon at 50–60 ft"), linking to the full result.
5. **Footer line** when shared catches are below the floor: "No shared catches here this week: fewer than 5 anglers have shared." The number comes from `min_anglers_stat`.

Cards are numbered 1, 2, 3 as drawn. Other question types reuse the same card styles: a log question leads with a "My log" card in the What's working layout; a "why" question leads with the reasons; a lure lookup shows lure rows only. Each card has a link to its full screen. Missing-data notes and up to three follow-up chips come after the cards.

### Layout rules from the artboards

- The page uses its six-column grid. Every card has its own six-column sub grid, and so does the search box.
- In a card: icons in column 1, titles from column 2, arrows and the send button in column 6. A lure picture sits in column 1 with its name from column 2.
- Card header, hairline and numbers sit 12px apart. Every gap is 12px.
- The three numbers in a card are spaced evenly: the first on the left edge, the last on the right.
- Question chips span three or six columns and are 48px tall.

### States

- **Pressed.** The question shrinks slightly and goes one step darker: the standard press from the motion spec.
- **Asking.** The tapped question takes a lume edge and a small spinner while the sheet opens. The other questions do not change.
- **Typing.** The page scrolls the field above the keyboard. The field takes a lume focus ring. The mic becomes a lume send arrow once there is text.
- **Loading the answer.** The skeleton pattern, in the Y3 layout. If the answer takes longer than 6 seconds, show the cards as they arrive with the template answer.
- A thumbs up and down on each answer, stored for review.

### Ask Waypoint button (N4)

The owner asked for the button at the bottom, from "Ask Waypoint · four ways in". It sits alongside the top bar icon and the Home card.

![Ask Waypoint button](ask-tern/pill-390-night.png) ![Ask Waypoint button with both grids](ask-tern/pill-grid-390-night.png)

(The pictures show the old star logo. The logo is now the tern, `docs/BRAND.md`.)

- **Look.** A pill 56px tall, spanning columns 2 to 5 of the page grid, 24px above the bottom edge plus the phone's safe area. It is glass (`--glass-*`) with the card edge and a soft shadow, and it shows the spark icon and "Ask Waypoint" in ink, 16px bold. It is not lume, so each screen keeps its one lume button.
- **Tap.** Opens the Ask sheet, the same as the top bar icon. The question is about the port on screen. While the sheet is open, the pill is hidden.
- **Where it shows.** On every phone angler screen except:
  - the trip on the water, where Talk takes that spot (`docs/LOG-SCREENS.md`)
  - first-time setup
  - any screen while a sheet or dialog is open
  - Start a trip, where Start trip owns the foot of the screen.
- **Not on desktop.** From 1024px wide, the top bar icon is the way in.
- **Top bar on the phone.** The owner settled it: on the phone the search icon leaves the top bar and the Lake list icon comes back (`/map?view=list`). From 1024px the search icon stays and the list icon goes.
- **Page room.** Each screen it shows on adds bottom padding (56 + 24 + 12px) so the last card can scroll clear of the pill.
- **Scrolling.** It stays put while the page scrolls. It does not hide on scroll, so it is always in the same place.
- **Motion.** It fades and rises in with the page (`docs/MOTION-SPEC.md`), and steps aside the same way when a sheet opens.
- **Access.** It is a button named "Ask Waypoint" with `aria-haspopup="dialog"`, is reached by keyboard after the page's content, and shows the focus ring.

### Home card (K3)

The owner picked K3 from "Ask Waypoint · the Home card, less of a form". It replaces the plain N3 card.

![Home card](ask-tern/home-card-390-night.png) ![Home card with both grids](ask-tern/home-card-grid-390-night.png)

The card sits after Run this today and before On the water now. It follows the rules in `docs/LOG-SCREENS.md`, section 1. The card has its own six-column sub grid, and so do the tinted "About this answer" row and the search field.

From top to bottom:

- **Head.** A lume spark in a 36px tile (column 1). "Ask about today" with "Ask Waypoint · answers from today's data" under it (columns 2 to 5). A search icon (column 6).
- **About this answer.** The first question is about the result above it, built in code from the first setup's lure: "Why a Magnum spoon today?". It shows that lure's picture in column 1, "About this answer" and the question in columns 2 to 5, and a chevron in column 6, all on a faint lume ground. It calls `explain_recommendation`. With no lure picture, use the lure's drawn swatch.
- **Two rows.** Each has its icon in column 1, the question and what it looks up in columns 2 to 5, and a chevron in column 6:
  - "Where's the break today?": a sonar thermometer icon, with "Buoy and lake model" under it.
  - "What's working here?": the fish icon, with "Reports and shared catches" under it.
- **Or ask your own.** A field on the card's own grid: the search icon in column 1, the text from column 2 and the mic in column 6.

Every question is about the port on screen. Tapping one opens the Ask sheet with that question filled in and answers it. Every row is at least 48px tall.

## 5. Privacy and limits

- `get_my_log` runs only for the signed-in angler and only on their own data.
- Signed-out anglers can ask about conditions, what's working, recommendations and lures. A log question shows "Sign in to search your log".
- Questions are stored with the user id (or an anonymous device id), the plan, lookup results summary, answer, check result, latency and feedback, in `ask_queries`. Add this to the privacy page. Delete with the account.
- Limits: 20 questions per signed-in angler per day and 5 per signed-out device per day, as thresholds the owner can change. Fast-path searches do not count.
- Cache answers for the same normalized question, port and hour for 30 minutes, except anything using `get_my_log`.

## 6. Data model

- `ask_queries`: id, user_id (nullable), device_id (nullable), question, port_id, plan (jsonb), lookups_used (text[]), answer, cards (jsonb), missing (text[]), check_status (passed, retried, template), model, latency_ms, feedback (up, down, null), created_at.
- `thresholds`: `ask_daily_limit_signed_in`, `ask_daily_limit_anonymous`, `ask_cache_minutes`, `ask_max_lookups`.
- Row-level security: an angler reads only their own rows; the owner reads all in admin.

## 7. Admin

Add an "Ask" tab: questions per day, share answered by fast path, check failures, thumbs-down answers with their lookups, and the most common questions with no data. The last list is how the owner sees what to build or which ports lack data.

## 8. Tests and evals

- Unit tests for each lookup's schema and for `resolve_place_time` ("tomorrow morning", "Saturday", "last August", no port given).
- The check rejects an answer containing a depth, speed or lure not in the results.
- A log question while signed out never calls `get_my_log`.
- Shared catches below the `min_anglers_stat` floor never appear, and the footer line says so.
- Eval set of at least 40 questions across the seven example types, run against the replay fixtures, scored on: correct lookups chosen, correct port and date, answer passes the check, answer under 60 words.
- Playwright: open the sheet, ask a conditions question, see an answer and at least one card; ask with the mic stubbed.
- Playwright: the Ask Waypoint button shows on Home and the lake screens, is hidden on the trip, in setup and while the sheet is open, never covers the last card once scrolled to the end, and is at least 48px, at 390 and 360px.

## 9. Build order

1. Lookups as server functions with tests (no model yet).
2. `/api/ask` with the fast path and the template answer. The feature is usable at this point without a model.
3. Routing and answer generation with the check and fallback.
4. The sheet, cards, voice input and feedback.
5. Limits, caching, `ask_queries`, admin tab, privacy page update.
6. Evals.

## Left out of the first version

- Questions across several ports at once ("where is the best bite on the lake").
- More than one lake in one question.
- Season calendar answers, until calendar data is loaded. The lookup exists and returns "no calendar data yet".
- Follow-up questions that depend on the previous answer. Each question stands alone; follow-up chips send a complete new question.

## Open questions for Evan

1. **Free or paid.** Free with the daily limit for now, then part of the season pass? Recommendation: free at launch, so you can see what people ask.
2. **"Is it fishable" questions.** Report the forecast only, as written here, or also show a caution level? Recommendation: forecast only, plus any official marine alert.

## The other lakes (docs/LAKES-WALLEYE-SPEC.md, 12)

Added with the walleye lakes; Lake Michigan's answers are unchanged.

- `resolve_place_time` reads lake and basin names. A question about a lake or basin is answered for the port on screen if it is on that water, else the angler's last-used port there, else its busiest (most trips logged). The source line names the port. The port on screen does not change.
- The port decides the fish. A walleye port's lookups read walleye reports, walleye lures and the walleye rules; a salmon question there is answered for walleye and says so first.
- A depth at a walleye port is written only with the label of the lookup it came from. No answer there speaks of a temperature break.
- A ninth lookup, `get_port_links`, answers limits, season and licence questions with the agency's own page, and algae or low oxygen questions with the status line and the forecast's link when the notice is in season. The server words both; no rule, limit or season date is ever stated.
- A tenth lookup, `get_my_depths {text}`, answers how much line to let out for a named lure at a walleye port, from the angler's own depths only. It is private like `get_my_log`: signed out, the answer asks for a sign-in. With no depth of their own for that lure the answer is the app's one starting line. The server words it; there is no dive chart.
- Sonar marks said in the question ("marks at 24 feet") are passed to `get_recommendation` and `explain_recommendation` as `marks_depth_ft`.
- Evals: 20 walleye questions in `evals/ask-questions-walleye.ts`, run on the Lake Erie replay fixture by `tests/ask-evals-walleye.db.test.ts` (keyword router) and by `npm run evals:ask` (real model, after the first 42).

