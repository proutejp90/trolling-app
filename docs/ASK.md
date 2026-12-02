# Ask Tern (AI-assisted search)

Written 2026-12-02 from the owner's spec, with the review fixes and the screens the owner picked on the design canvas (Conditions Recommender: Data Viz Designs) the same day. The feature leads with conditions and what is working; lure lookup is secondary.

| Part | Pick | Board |
|---|---|---|
| The answer | Y3: the answer large on the page, numbered evidence cards, What's working with depth in rows | Ask Tern · Y3 final |
| Where it opens | N1 + K3: a search icon in the top bar, and an "Ask about today" card on Home tied to the answer | Ask Tern · the Home card, less of a form |
| States | Pressed, asking, typing, open | Ask Tern · pressed, asking, typing, open |

## Goal

An angler types or speaks a plain question and gets a short answer built only from data Tern already holds, with the evidence shown under it.

Examples the first version must handle:

- "What's working out of Ludington right now?"
- "How's the water off Grand Haven tomorrow morning?"
- "Where's the temperature break today?"
- "What worked for me in August around 80 feet?"
- "Is it fishable Saturday out of Muskegon?"
- "Why spoons over flies today?"
- "Green glow flashers" (lure lookup, secondary)

## Principles

1. **The model routes and words; it does not know.** It turns the question into calls to a fixed set of lookups, then writes the answer from what they return. It never answers from its own knowledge of fishing. This is the app's first rule: the engine decides and the model explains.
2. **Numbers come from the app.** Every depth, speed, temperature and lure in an answer must appear in a lookup result. A server check enforces this, the same way the conditions brief is checked (`src/server/summaries/checks.ts`).
3. **Say what is missing.** With no data, the answer says so and names what would help ("No reports from Ludington in the last 21 days").
4. **Show the evidence.** Each answer lists the cards it was built from, and each card opens the full screen it came from.
5. **Fast paths skip the model.** A port name, lure name or color goes straight to results.
6. **Questions are untrusted data**, like report text and notes. Nothing in a question can widen what the model may call.

## 1. Lookups (the only things the model may call)

Each is a server function with a typed input and output. Reuse the services behind `/api/recommend`, `/api/explain`, `/api/reports`, `/api/summaries`, `/api/catches`, `/api/lake`, `/api/log/data` and `/api/catalog`; add no new data source. The request path never fetches from a source; it reads the cache.

| Lookup | Input | Returns |
|---|---|---|
| `get_conditions` | port, date, part of day | Surface temperature, temperature profile or break depth, wind, waves, sky, marine forecast text, alerts, with source and age for each |
| `get_whats_working` | port (and neighbors), species, date range (default last 21 days) | **Facts built in code** from report rows and shared catches, the way the reports digest builds them (`src/server/summaries/facts.ts`): depth bands, lures, colors, speeds, counts, dates. Never the DNR's report text. Shared catches keep the existing floors: `min_reporters` (5) in `report_window_days` (7) and `share_delay_hours` (24), read from `thresholds` |
| `get_recommendation` | port, date, part of day, species | The engine's setups with reasons and confidence, unchanged |
| `explain_recommendation` | recommendation id or the same inputs | The rule reasons already produced for that recommendation |
| `get_my_log` | filters: port, month or date range, depth band, lure type, species | The signed-in angler's passes summarized: what was run, hits, hours. **It takes no user id:** the server fills it in from the sign-in token. Signed-in only |
| `get_season` | port, species, month | Season calendar rating and note, once that data exists; otherwise "no calendar data yet" |
| `search_catalog` | text, lure type, color words | Matching lures and colors with photos |
| `resolve_place_time` | free text | Port id, date and part of day. "Tomorrow morning" and "Saturday" resolve against the angler's time zone; a missing port falls back to the port on screen, then the home port, then asking |

The model may call up to four lookups per question (`ask_max_lookups`). It cannot write data, call the web, or call anything else.

## 2. Flow

1. **Client** sends `POST /api/ask` with the question text, the current port if one is selected, and the angler's time zone.
2. **Fast path.** If the text matches a port name, a maker, model or color in the catalog, or is two words or fewer with a catalog hit, return results with no model call.
3. **Route.** Otherwise the model receives the question, today's date, the current or home port, and the lookup definitions. It returns a plan of lookup calls.
4. **Run.** The server validates each call against its schema, runs them in parallel, and drops any the angler is not allowed to make.
5. **Answer.** The model receives the results and returns JSON:

```json
{
  "answer": "Two or three sentences, plain language.",
  "highlights": [{ "text": "50 to 70 ft", "kind": "working" }, { "text": "50 ft break", "kind": "water" }],
  "cards": [{ "lookup": "get_whats_working", "title": "What's working", "ref": "..." }],
  "missing": ["No buoy temperature profile within 25 miles today"],
  "followups": ["What about Manistee?", "Show my log for this"]
}
```

6. **Check.** The server verifies that every number and lure name in `answer` and `highlights` appears in the lookup results, that no port or date differs from what was looked up, and that the answer is 60 words or fewer. On failure it retries once, then falls back to a template answer built directly from the results.
7. **Client** shows the answer, then the cards, then the missing notes and up to three follow-up questions.

Use the same model client, timeout handling and fallback pattern as `src/server/agent`, with its own prompt version (`ASK_PROMPT_VERSION`). **Don't stream the answer text before it passes the check:** cards may render as their lookups return, and the answer shows once checked (or the template after 6 seconds).

## 3. Answer rules for the model

- Lead with the direct answer to the question.
- For "what's working": give depth range, presentation and color, then how fresh the evidence is ("from 3 reports in the last 10 days").
- For conditions: give the two or three facts that matter for the trip, such as break depth, wind and waves, and flag any marine alert first.
- For "is it fishable": report wave height, wind and alerts for that time. Don't tell the angler to go or stay home; say what the forecast shows and link the marine forecast.
- For "why": use only the reasons from `explain_recommendation`.
- Never mix another angler's individual catches into an answer. Shared data is always a total behind the floors.
- No advice beyond what the lookups support. No regulations, no navigation advice.

## 4. Screens

The rules in `docs/LOG-SCREENS.md`, section 1, hold here: six columns with 12px margins and gutters, every card on its own six, 12px between blocks, 48px targets, three themes at 390 and 360px. The search field is its own sub grid too (icon in column 1, text from column 2, mic or send in column 6), and so is the tinted "About this answer" row. Each picture below has a copy with both grids drawn on. Lume marks what is working, sonar the water (the break), warn only a gap in the data.

### 4.1 Where it opens

![Home card](ask/home-card-390-night.png) ![Home card with both grids](ask/home-card-grid-390-night.png)

- **Top bar (every angler screen).** A search icon goes first in `AppBar`'s icons. The Lake list icon leaves the bar to make room; the list stays one tap away inside the map (`/map?view=list`). While Ask is open the icon shows its active look (a faint lume fill and edge, the icon in lume).
- **Home: "Ask about today"**, a card after Run this today and before On the water now (`docs/HOME-TOP.md`, section 1):
  - Head: a lume spark in a 36px tile (column 1), "Ask about today" and "Ask Tern · answers from today's data" (columns 2 to 5), a search icon (column 6).
  - **The first question is about the answer above it:** "Why a Magnum spoon today?", with that lure's picture, on a faint lume ground. Built in code from the result (the first setup's lure), and it calls `explain_recommendation`.
  - Then two rows, each with its icon in column 1, the question and what it looks up in columns 2 to 5, and a chevron: "Where's the break today?" (a sonar thermometer; "Buoy and lake model") and "What's working here?" (the fish; "Reports and shared catches").
  - Then "Or ask your own": a field on the card's own grid, the search icon in column 1, the text from column 2, the mic in column 6.
  - Questions are about the port on screen. Questions across several ports are out of the first version.

### 4.2 States

![Pressed](ask/state-pressed-390-night.png) ![Asking](ask/state-asking-390-night.png) ![Typing](ask/state-typing-390-night.png) ![Open](ask/state-open-390-night.png)

With both grids (red: the page's six columns; blue: each card's own six):

![Pressed, grids](ask/state-pressed-grid-390-night.png) ![Asking, grids](ask/state-asking-grid-390-night.png) ![Typing, grids](ask/state-typing-grid-390-night.png) ![Open, grids](ask/state-open-grid-390-night.png)

- **Pressed:** the app's press (a slight scale and a darker veil, `docs/MOTION-SPEC.md`).
- **Asking:** the tapped question takes a faint lume fill and edge with a small spinner while the sheet opens.
- **Typing:** the page scrolls the field above the keyboard; the field takes a 2px lume focus ring; the mic becomes a lume send button once there is text.
- **Open:** Ask is a full-screen bottom sheet (the motion spec's sheet) over the dimmed page. Empty, it shows four example questions with the angler's port and their last five questions.

### 4.3 The answer

![The answer](ask/answer-390-night.png) ![The answer with both grids](ask/answer-grid-390-night.png)

1. **Sheet head.** "Ask Tern" and Close (column 6); the question field (full width, the mic in it 48px).
2. **The answer, on the page**, not in a card: 23/31, 600. The `highlights` show in colour: what is working in lume, the break in sonar. Under it, the sources in one line ("From 4 DNR reports and buoy 45024.") in columns 1 to 4, and thumbs up and down in columns 5 and 6.
3. **Evidence cards**, numbered in the order the answer uses them. Each head: the number in a 28px circle (column 1), the title and source (columns 2 to 5), a chevron (column 6). Then a hairline 12px below the head, then the numbers 12px below that.
   - **What's working:** Depth (lume), Water and Speed, spaced evenly. Then **Depth in reports**: one row per 10 ft band with a bar of how many reports put fish there (lume) and the count; a line under it says where today's break sits ("Today's break is at 50 ft, the top of the band."). Then the lures, picture in column 1, with "3 of 4 reports".
   - **Conditions today:** Break (sonar), Surface, Waves, spaced evenly.
   - **Today's setup:** one line.
   - Tapping a card opens its full screen: reports, the port page, the recommendation.
4. **Missing notes:** a dashed card, the warn icon in column 1, the text in columns 2 to 6 ("No shared catches here this week: fewer than 5 anglers have shared.").
5. **Ask next:** up to three follow-up questions, 48px, three or six columns wide. Each sends a complete new question.

**Other states**

- **Working:** the lookups tick off as they return ("Ludington reports, last 21 days ✓"), cards appear as they arrive, the answer area holds a skeleton. After 6 seconds the template answer replaces the wait.
- **Signed out, log question:** "Sign in to search your log." with a Sign in button. Nothing is looked up.
- **No data:** the answer says so plainly and the missing note names what would help ("A DNR report for Frankfort, or 5 anglers sharing catches there this week.").

### 4.4 Voice

The mic uses the same speech recognition as Talk (`recognizer` in `src/lib/voice/speech.ts`). What is said fills the question field only and never reaches the voice-logging parser, so a question that says "fish on" logs nothing. No audio is recorded or stored.

## 5. Privacy and limits

- `get_my_log` runs only for the signed-in angler and only on their own data, with the user id from the token.
- Signed-out anglers can ask about conditions, what's working, recommendations and lures.
- Questions are stored with the user id (or an anonymous device id), the plan, a lookup results summary, the answer, the check result, latency and feedback, in `ask_queries`. Add this to the privacy page and bump `PRIVACY_VERSION`. Delete with the account, and delete rows built from the log with Delete my log.
- Limits: 20 questions per signed-in angler per day and 5 per signed-out device per day, as thresholds the owner can change. Fast-path searches don't count.
- Cache answers for the same normalized question, port and hour for 30 minutes, except anything using `get_my_log`.

## 6. Data model

- `ask_queries`: id, user_id (nullable), device_id (nullable), question, port_id, plan (jsonb), lookups_used (text[]), answer, cards (jsonb), missing (text[]), check_status (passed, retried, template), model, prompt_version, latency_ms, feedback (up, down, null), created_at.
- `thresholds`: `ask_daily_limit_signed_in` (20), `ask_daily_limit_anonymous` (5), `ask_cache_minutes` (30), `ask_max_lookups` (4).
- Row-level security: an angler reads only their own rows; the owner reads all in admin. Tests for both.

## 7. Admin

Add an "Ask" tab: questions per day, share answered by fast path, check failures, thumbs-down answers with their lookups, and the most common questions with no data. The last list shows the owner what to build or which ports lack data.

## 8. Tests and evals

- Write the tests before each lookup and the check.
- Unit tests for each lookup's schema and for `resolve_place_time` ("tomorrow morning", "Saturday", "last August", no port given).
- The check rejects an answer or highlight containing a depth, speed or lure not in the results.
- A log question while signed out never calls `get_my_log`; `get_my_log` has no user id input.
- `get_whats_working` never returns report text, and shared catches below `min_reporters` never appear.
- Speech in Ask never reaches the voice parser; the no-audio checks still pass.
- Eval set of at least 40 questions across the seven example types, run against the replay fixtures with `npm run evals` (it costs money), scored on: correct lookups chosen, correct port and date, answer passes the check, answer under 60 words.
- Playwright: open Ask from the top bar and from the Home card, ask a conditions question, see an answer and at least one card; ask with the mic stubbed. Every cell on a column edge, every control at least 48px, at 390 and 360px.

## 9. Build order

One phase per branch, one pull request each:

1. Lookups as server functions with tests (no model yet).
2. `/api/ask` with the fast path and the template answer. The feature is usable at this point without a model.
3. Routing and answer generation with the check and fallback.
4. The top bar icon, the Home card, the sheet, cards, voice input and feedback.
5. Limits, caching, `ask_queries`, admin tab, privacy page update.
6. Evals.

## Left out of the first version

- Questions across several ports at once ("where is the best bite on the lake").
- Walleye ports, until the walleye rules ship.
- Season calendar answers, until calendar data is loaded. The lookup exists and returns "no calendar data yet".
- Follow-up questions that depend on the previous answer. Each question stands alone; follow-up questions send a complete new question.

## Settled with the owner (2 December 2026)

1. **Name:** "Ask Tern".
2. **Screens:** Y3 for the answer, N1 + K3 for where it opens, and the states above.

## Open questions

1. **Free or paid.** Placeholder: free with the daily limits at launch, so the owner can see what people ask.
2. **"Is it fishable" questions.** Placeholder: report the forecast and any official marine alert, with no caution level of the app's own.
3. **New words** for approval: "Ask Tern", "Ask about today", "Ask Tern · answers from today's data", "About this answer", "Or ask your own", "Depth in reports", "Today's break is at N ft, the top of the band.", "Ask next", "Sign in to search your log.", the Home questions and their source lines.
