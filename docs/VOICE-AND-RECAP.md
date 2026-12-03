# Voice logging and trip recap

Written 2026-12-01. This is a proposal for the owner to approve. It adds two AI features to the trolling log: logging by voice on the water, and a written recap after each trip.

## Why these two

- The log is the app's best data, and it only fills up if logging costs almost nothing while a fish is on.
- A recap gives the angler something back for logging, and something to share.

# Part 1: Voice logging

## What the angler does

1. On an active trip, hold the Talk button, or say the wake phrase if hands-free is on.
2. Say what happened in plain words.
3. The app shows what it understood as one line and saves it. An Undo stays for 30 seconds, the same as Fish on.

## What can be said

| Intent | Example | What it does |
| --- | --- | --- |
| Fish on | "Fish on, port rigger" | Marks that line's pass as hit, stamps time and position |
| Outcome | "Landed, king, about twelve pounds" or "Lost it" | Records landed or lost, species, and weight if given |
| Set a line | "Starboard diver, green dolphin spoon, 150 back" | Starts a pass on that line with that lure and setting |
| Change a line | "Raise the port rigger to 45" | Ends the pass and starts a new one at the new depth |
| Pull a line | "Pulled the high diver, nothing" | Ends the pass as no hit |
| Speed | "Speed at the ball is 2.4" | Records a probe speed |
| Temperature | "Fifty degrees at 60 feet" | Records a probe reading at that depth |
| Note | "Note: bait balls at 80 feet off the point" | Saves a trip note |
| Correct | "No, that was the starboard rigger" | Changes the last entry |

Several things in one breath are allowed: "Fish on port rigger, landed, coho."

## How it works

1. **Speech to text** on the phone where the browser supports it, so nothing waits on a signal. Claude Code confirms which browsers do this offline and reports back.
2. **Parse** the text into one or more log actions.
   - On the phone, a small rule-based parser handles the common short commands: fish on, landed, lost, pulled, raise, lower, speed, temperature. It needs no signal.
   - Anything it cannot place goes to the model on the server, with the trip's line names, the lures now in the water and the catalog names as context.
3. **Match** line names to the lines named for this trip, and lure words to the catalog. The trip's current lures are tried first, then the angler's past lures, then the whole catalog.
4. **Confirm** on screen in one line, for example "Port rigger: fish on, 9:42."
5. **Save** through the same queue as tapped entries, with the same client-made id.

## When it is not sure

- A line name that could be two lines: the app shows both as two large buttons. It never guesses.
- A lure it cannot match: the pass is saved with the words as spoken and marked for the angler to fix after the trip. The lure joins the catalog review queue, as typed lures already do.
- A number outside the validation ranges, such as a lure deeper than the water: it asks once, by voice and on screen.
- Speech it cannot parse at all: it is kept as a trip note, so nothing said is lost.
- With no signal and a sentence the phone parser cannot handle: the text is saved as a pending entry with its time and position, and parsed when signal returns. The time of the event is the time it was spoken.

## Output schema from the model

```json
{
  "actions": [{
    "intent": "fish_on | outcome | set_line | change_line | pull_line | probe_speed | probe_temp | note | correct",
    "line": "port rigger",
    "lure_text": "green dolphin spoon",
    "lure_id": "uuid or null",
    "depth_ft": 45,
    "setting": { "back_ft": 150, "diver_setting": 3, "copper_ft": null, "leadcore_colors": null },
    "speed_mph": 2.4,
    "temp_f": 50,
    "species": "chinook",
    "weight_lb": 12,
    "landed": true,
    "note": "string"
  }],
  "unsure": [{ "field": "line", "options": ["port rigger", "port diver"] }]
}
```

## Server-side checks

- Every `line` is one of this trip's lines. Every `lure_id` is in the catalog.
- Depths, speeds and temperatures pass the same ranges as tapped entries.
- The model may only return the intents listed. Anything else is saved as a note.
- Spoken text is untrusted input. It can create log entries for the speaker's own trip and nothing else.

## On a boat

- The Talk button is 56 px and sits beside Fish on. One press and hold, no menus.
- Hands-free ships at launch, by the owner's decision on 2026-12-01. The first time a trip starts, the angler is asked once whether to turn it on. When on, the app listens for the wake phrase only during an active trip, shows that it is listening, and stops when the trip ends.
- The wake phrase is "Hey Waypoint" (it was "Hey Fathom" until the app was renamed, 2026-12-01). Words spoken without it are ignored and not kept. "Hey turn" wakes it too, since speech engines often write the bird's name that way.
- Each saved action gets a short spoken confirmation and a sound, so the angler need not look.
- Wind and engine noise will cause misses. Short commands are favored, and the confirmation line is always shown.
- Tapping still does everything. Voice is never the only way.

## Privacy

- The microphone is requested the first time Talk is used, with one line saying why.
- Audio is not stored. Only the text is kept, with the entry it made.
- Voices of other people on the boat may be picked up in hands-free mode. The setting says so.
- The privacy page gains one line covering voice text.

## Data model

- `voice_entries`: id, trip_id, spoken_at, text, parsed (JSON), parser (`device` or `model`), status (`saved`, `needs_fix`, `pending_parse`, `kept_as_note`), entry_ids.
- Passes and probe readings gain `entered_by` with the values `tap` and `voice`.

## Tests

- "Fish on, port rigger" with no signal marks the pass as hit within one second.
- With hands-free on, "Hey Waypoint, fish on, port rigger" logs the hit with no touch, and the same words without the wake phrase log nothing.
- "Fish on, port" on a trip with a port rigger and a port diver shows both buttons and saves nothing until one is tapped.
- "Raise the port rigger to 45" ends the running pass and starts one at 45 ft with the same lure.
- An unknown lure name saves the pass, marks it to fix, and adds the name to the catalog review queue.
- A sentence spoken offline that needs the model is parsed after signal returns and carries the time it was spoken.
- "No, that was the starboard rigger" moves the last hit to that line.
- Undo within 30 seconds removes every action from the last thing said.
- No audio is stored anywhere.

# Part 2: Trip recap

## What it is

A short written summary made when a trip ends: what worked, what did not, and how the day compared with the recommendation and with what is typical.

## What it contains

| Part | Content | Limit |
| --- | --- | --- |
| Headline | The day in a few words | 8 words |
| Summary | Fish, hours, and the main story of the trip | 3 sentences |
| What worked | The lures, depths, speeds and rods that got hit | 3 bullets |
| What did not | Setups that ran a long time with no hit | 2 bullets |
| Against the plan | Where the day matched or differed from the recommendation | 2 sentences |
| Next time | One or two things to try, taken from the rules and this angler's log | 2 bullets |

## Input

The route builds a `recap_facts` object in code and passes it in. The model sees nothing else.

- Trip totals: hours, passes, hits, landed and lost, by species.
- Per lure, rod type, depth band and speed band: time in the water, hits, hits per hour.
- First and last hit times, and the best hour.
- Conditions snapshots through the trip, and any probe readings.
- The recommendation that was open at the start, and which of its setups were run.
- The season calendar figure for this port and month, when it exists.
- The angler's own earlier results at this port, as counts.
- Trip notes, marked as the angler's own words.

## Rules

- Every number in the recap must be in `recap_facts`. Counts and rates are computed in code.
- "What did not" needs at least `recap_min_minutes` (45) in the water with no hit. A lure that ran ten minutes is not called a miss.
- "Next time" may only suggest things the engine can produce for those conditions. It names rule codes.
- No promise or hint of a catch. No comment on weather, safety or navigation.
- A trip with no fish gets a recap too, written plainly, with what was tried and what to change.
- Notes are untrusted text. They may be repeated under "Your notes" and never change a number.

## Output schema

```json
{
  "headline": "string",
  "summary": "string",
  "worked": [{ "text": "string", "facts_used": ["spoon_hits"] }],
  "did_not": [{ "text": "string", "facts_used": ["plug_minutes"] }],
  "against_plan": "string",
  "next_time": [{ "text": "string", "rule_codes": ["R05"] }],
  "prompt_version": "string"
}
```

## Server-side checks

- Every number in the text matches `recap_facts` after rounding.
- Every rule code is one the engine fired or could fire for the trip's conditions.
- Length limits hold, and banned phrasing is absent.
- On failure, the app shows the existing one-screen summary with no AI text.

## Where it shows

- On the End trip screen, under the totals, streamed in after the numbers appear.
- In trip history, on each trip.
- A Share button makes an image with the headline, the totals and the port. It leaves out position, exact times and lure names unless the angler switches them on.

## Angler controls

- Edit or delete the recap text. The numbers under it cannot be edited here.
- Thumbs up or down, stored with the recap.
- A setting to turn recaps off.

## Cost

- One model call per trip, made at End trip, or when signal returns.
- Voice parsing by the model is one small call per sentence the phone parser could not handle. Seed a cap of `voice_model_calls_per_trip` (60).

## Data model

- `trip_recaps`: id, trip_id, text fields (JSON), facts (JSON), prompt_version, model, passed_checks, edited_by_angler, created_at.

## Tests

- A trip with 3 hits on spoons and none on a plug run for 90 minutes names the spoons under What worked and the plug under What did not.
- A lure run for 10 minutes with no hit does not appear under What did not.
- A recap with a number missing from the facts is rejected and the plain summary shows.
- A trip with no fish produces a recap with no promise of a catch.
- Ending a trip offline shows the plain summary at once and adds the recap after signal returns.
- The shared image holds no position and no lure names by default.

## Decided by the owner, 2026-12-01

- Hands-free listening is offered at launch.

## Open questions for the owner

- Should the shared recap image carry the Fathom name and a link to the app?

## How part 1 was built

| Part | Where |
| --- | --- |
| The phone's parser (fish on, landed, lost, pulled, raise, lower, speed, temperature, note, correct; spoken numbers; the wake phrase) | `src/lib/voice/parse.ts`, tested in `tests/voice-parse.test.ts` |
| Applying what was said: the same steps and queue as a tap, Undo, a correction, the range questions, lure matching, sentences held with no signal | `src/lib/voice/apply.ts`, tested in `tests/voice-apply.test.ts` |
| The model's reading and its checks, the per-trip cap | `src/server/voice/model.ts`, `POST /api/voice/parse`, the call in `src/server/agent/client.ts` (`callVoice`); tested with a fake model in `tests/voice-model.db.test.ts` |
| Speech recognition, the spoken confirmation and the sound | `src/lib/voice/speech.ts` |
| The Talk button, hands-free, the line question, Undo | `src/components/log/voice.tsx`, on the active trip; styles in `src/styles/voice.css` |
| Data | `supabase/migrations/20261214000000_voice_logging.sql`: `voice_entries`, `entered_by` on passes and probe readings, `weight_lb` and `rig_setting` on passes, speed-only probe readings, `voice_model_calls`, threshold `voice_model_calls_per_trip` (60) |
| End to end, with a fake speech engine | `e2e/voice.spec.ts` |

### Which browsers recognise speech with no signal

Checked 2026-12-01, from MDN, the Web Speech API's on-device explainer and developer reports:

- **Chrome 139 and later (Android and desktop):** yes, on the phone, once its English language pack is downloaded (`processLocally`, `SpeechRecognition.available()` and `install()`). Without the pack, or with `processLocally` off, Chrome sends the sound to Google's servers, which needs a signal.
- **Safari on iPhone:** `webkitSpeechRecognition` exists, but whether it works offline is inconsistent between iOS versions and reports, and continuous listening is unreliable (it stops, or never returns text). Treat it as needing a signal; Hold to talk is the dependable way there.
- **Firefox:** no speech recognition.

So the app uses on-phone recognition where `available()` says it is ready, and the browser's own service elsewhere.

### Where the build differs from the text above, and why

- **Hands-free is offered only where recognition runs on the phone.** In a browser, continuous listening on a phone that cannot recognise speech itself streams everything the microphone hears to Google or Apple, wake phrase or not. That would break "words spoken without it are ignored and not kept". So the one-time question offers hands-free when the phone can listen on its own, offers to download the speech pack where Chrome can, and otherwise says why it stays off. Hold to talk works everywhere recognition exists. **Owner:** confirm, or accept cloud listening for hands-free with a clear warning.
- **The Talk button is a full-width 56 px bar at the top of the trip, above Probe**, not beside each line's Fish on: one Talk serves every line.
- **Setting a line is read by the model.** The phone's parser takes the short commands the spec lists; "Starboard diver, green dolphin spoon, 150 back" goes to the server. With no signal it waits and is read later, at the time it was said.
- **A rig setting is kept as said and is not a depth.** Passes gain `rig_setting` ("150 back", a diver setting, copper, lead core colours) and `weight_lb`, which the data model in the spec did not list. A spoken set line needs a depth in feet, or the line's last one; otherwise the app asks to say how deep.
- **A speed at the ball is a probe reading on its own.** Readings needed a break or a temperature before; the database check now also takes a speed alone.
- **Lure matching** tries the lures on the trip's lines first, then the catalog. A finish counts only when every word of its name was said; two equal matches are never guessed between. The angler's past lures from other trips are not on the phone, so that step is left out. An unmatched lure is saved in the angler's words (`lure_name_text`), which feeds the existing typed-lure review queue, and the voice entry is `needs_fix`.
- **Undo and correction** apply to the last thing said, while nothing else has changed the trip since, so they never take back a tap. Undo keeps the text with status `undone` (a status the spec did not list). A correction re-applies the last sentence on the line named, at the time it was first said.
- **Asking once** happens on screen and aloud: a number the log refuses outright (a speed of 24 mph) is said again; a believable surprise (a lure deeper than the water, a trolling speed under 0.8 or over 4.5 mph) can be saved anyway.
- **The model** is the configured one (`ANTHROPIC_MODEL`) at low effort, with a fake in every test. Lines it names must be the trip's; a line it leaves open must be one of the trip's lines it offered as a choice; lure ids must be in the catalog; species must be the log's. With no key, or past the cap, the words are kept as a note.
- **A held sentence** is read by the log's home screen, so it is read even after its trip has ended; then it is kept as a note on that trip.
- **No audio, anywhere.** The app never records: it uses the browser's speech recognition, which returns text, and never `MediaRecorder` or `getUserMedia` (the e2e checks both). No database column holds audio (a test checks that too).

## How part 2 was built

| Part | Where |
| --- | --- |
| `recap_facts`, worked out in code: totals, species, first and last hit, best hour, each lure, line, 20 ft depth band and 0.2 mph speed band with its minutes, hits and hits per hour, what worked, what ran `recap_min_minutes` (45) with no hit, the water at the start, probe readings, the plan, earlier trips at the port | `src/server/recap/facts.ts` |
| The model call, the checks, storage, edit, vote, delete | `src/server/recap/make.ts`, `POST`/`PATCH`/`DELETE /api/recap`, the call in `src/server/agent/client.ts` (`callRecap`); tested with a fake model in `tests/recap.db.test.ts` |
| The share image's words | `src/lib/recap-share.ts`, tested in `tests/recap-share.test.ts` |
| The card, on the End trip screen and on each trip in history, and the on/off setting in My data | `src/components/log/recap.tsx` |
| Data | `supabase/migrations/20261216000000_trip_recaps.sql`: `trip_recaps` (one row a trip), `angler_choices.recaps`, threshold `recap_min_minutes` |
| End to end | `e2e/recap.spec.ts` |

### Where the build differs from the text above, and why

- **No season calendar figure.** The app has no season calendar for a port and month, so `recap_facts` leaves that line out.
- **Wind and sky are left out of the facts**, and the checks refuse "weather", "wind", "waves", "storm", "safe", "navigate" and "forecast", so the recap can't comment on weather, safety or navigation. The water's surface temperature at the start stays.
- **"Next time" may name only rule codes the trip's recommendation fired.** The recommendation is the one the trip's passes were set from; a trip set by hand has none, and then "next time" and "against the plan" are left empty. The angler's earlier results at the port are in the facts as counts.
- **One call a trip, no retry.** A recap that fails a check is stored with its problems, for tracing, and not shown; it is not tried again, so each trip costs at most one call. The angler sees the plain totals.
- **The notes are shown, not rewritten.** The model reads them, marked as the angler's own words, but the card shows them under "Your notes" exactly as written, and no number in a note counts as a fact.
- **"Streamed in" is a short wait, not token by token.** The totals show at once; the card appears when the recap arrives, with a one-line "Writing a recap" while it is on its way.
- **Offline:** the recap is asked for only once the ended trip has reached the server, so a trip ended with no signal shows its totals and gets its recap when the signal returns. A trip opened later in history gets one then, if none was tried.
- **Delete keeps an empty row,** so a deleted recap is not written again (and paid for again).
- **The share image** shows the headline, the totals, the port and the day. Lure names and the hit times appear only when switched on; a headline that names a lure is replaced with "A day at {port}" while lure names are off. The facts hold no position, so the image can't show one. It carries no Fathom name or link until the owner answers the open question.
- **Recaps off** is a choice on the account (`angler_choices.recaps`), in My data: off, no recap is written and nothing is sent to the model.
