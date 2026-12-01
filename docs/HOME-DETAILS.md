# Home details: the reasons, the tips and Good to know

The owner picked these on the design canvas (Conditions Recommender: Data Viz Designs) on 1 December 2026:

| Section | Pick | Board |
|---|---|---|
| Why the app thinks so | B · Grouped by evidence | Home · Why the app thinks so · three options |
| Why this setup (each lure card) | B3 · Against the spread | Home · Why this setup · B made more visual |
| How to run it / If nothing bites | B · One tip at a time | Home · How to run it and Good to know · options |
| Good to know | B · Today, then always | Home · How to run it and Good to know · options |

This replaces the restyle in PR #112, which put "Why the app thinks so" in rows (option A). Close #112 when this is built. Everything else on Home stays as `docs/HOME-REFINE.md` describes it.

The mockups are drawn with fabricated content from the autumn fixture (Muskegon, staging fish).

## 1. Rules that hold for all four

- **Grid.** Each panel's content sits on its own 6-column grid: 12px padding, 12px gutters. Every label, value, bar, tile and button starts on a column edge.
- **Corners.** Panels 16px, tiles and inner cards 12px, controls and chips 8px, bars 2px. A dot is fully round.
- **Colour only where it means something.**
  - Evidence colours stay as they are: Science in sonar, Reports in warn, Experience in neutral ink. Each one always has its word next to it.
  - Lume marks only what belongs to this card or this moment: the card's own row, the current tip.
  - Warn marks only a gap in today's data.
  - Text uses the text tokens, never an evidence colour.
- **Touch.** Every control is at least 48px tall.
- **Words.** All sentences come from the engine, the agent or `src/lib/reasons.ts` as they are now. The new words are listed in section 6; the owner has approved them.
- **Tag labels.** Tag names come from `EVIDENCE_TAGS` in `src/components/ui/chip.tsx`. The mockups say "Experience", which arrives with PR #93. Until that merges, the label shows "Lore".
- **Themes.** Build and check in Night, Day and Red light, at 390 and 360px.

## 2. Why the app thinks so (B)

![Why the app thinks so, grouped by evidence](home-details/why-grouped-390-night.png)

This is the Home collapsible in `src/components/quiz/result.tsx` (`#home-why`). Its title and summary line stay as they are. From top to bottom, the open panel holds:

1. **Lead.** The data age chip (`dataAge`), then the mode and water-depth line, then `explanation.confidence_reason` at 16/24 in ink-2.
2. **What these reasons rest on.** A label with the reason count on the right, then:
   - one stacked bar, 8px tall, with one segment per kind of evidence;
   - a segment's length is the number of reasons carrying that tag, so a reason with two tags counts in both;
   - 2px gaps between segments, and a kind with no reasons gets no segment;
   - a legend under the bar, two columns per kind: dot, count, name.
   - Screen readers get the same numbers as text, for example "Science, 4 of 8 reasons". Use `evidenceShare`.
3. **Based on.** Six tiles in a 3-column grid (two grid columns each):
   - each input tile shows its label (13px caps, ink-3), its value (16px, 600) and its source with the source dot: Water, Sky, Wind, Clarity, Depth, plus Upwelling when it applies;
   - Depth has no value, so its tile shows the source as the value (for example "Your break") and "You gave it" or the source word under it;
   - the last tile is Your log: "N passes here yet", with a dashed edge while it is under the floor; it shows even with no log at all (section 8);
   - when Your log has results, the tile shows the existing `own` sentence instead;
   - build the tiles from a `basisRows` helper in `src/lib/chips.ts` that returns `{ label, value, source, tone }`;
   - `conditionChips` maps over it, so the chip words other screens use do not change (PR #112 has this helper; take it from there).
4. **Reasons, grouped.**
   - One group per kind of evidence, in the order Science, Reports, Experience, Your log. A kind with no reasons gets no group.
   - The group head is the tag chip and "N reasons" in caps.
   - Each reason appears once, under its **first** tag. Any other tags show as small chips at the end of its sentence.
   - Each reason row is a 3px bar in its group's colour, then the sentence at 16/24, with hairlines between rows.
   - Tapping a tag chip still opens its `TAG_EXPLAINER` sentence, as today.
5. **Actions.** Change conditions (button) and Fishing reports (link) as two equal 48px buttons, three columns each.

The "Writing reasons…" status line stays, just above the groups.

## 3. Why this setup, on each lure card (B3)

![Why this setup, against the spread](home-details/why-this-setup-390-night.png)

`SetupCard` in `result.tsx`. The disclosure stays closed by default and still reads "Why this setup". Its right side changes from nothing to "1 of its own" or "N of its own".

**Own and shared reasons.**
- A reason is **shared** when it appears in every lure type's group in this spread. It matches when the reasons have the same `rule_codes`; when there are no `rule_codes`, they match on the same text.
- Every other reason in the group is that lure type's **own**.
- Put this in `src/lib/reasons.ts` as `ownAndShared(groups)`, returning `{ own: Record<lureType, Reason[]>, shared: Reason[] }`, with unit tests.

**Open, top to bottom:**
1. **What sets each lure type apart.** A tile (12px corners) holding one row per lure type in the spread, in spread order:
   - columns 1–2 hold an 8 × 28px bar, then the type name (16px, 700);
   - columns 3–6 hold that type's own reasons, each with its tag chips under it;
   - the card you are on has a lume bar, ink text and a lume "This card" label after its tags;
   - the other rows have a quiet bar and ink-2 text;
   - a type with no reason of its own says "Nothing of its own: every reason is shared."
2. **Shared reasons.** The line "N more, shared with the spread", with the counts per kind under it, and a 48px Show button on the right.
   - Under that line is a strip with one block per shared reason, 8px tall with 3px gaps, coloured by its first tag. A reason with a second tag gets a small notch under its block. The strip is hidden from screen readers; the counts line says the same thing.
   - Show opens the shared reasons in the grouped layout from section 2, and its label becomes Hide.
   - Under the strip: "All of them are also in Why the app thinks so."
3. **When the spread has one lure type**, there is nothing to compare. The disclosure opens straight to the grouped reasons from section 2, and the right side reads "N reasons".

The evidence meter under each card (`EvidenceMeter`) goes away. Its numbers are in the counts line and in Why the app thinks so.

## 4. How to run it / If nothing bites (B)

![How to run it, one tip at a time](home-details/how-to-run-it-390-night.png)

This is the `result.tips` section inside Lure details. Its title logic stays the same: "How to run it" in the cold months, "If nothing bites" otherwise.

**Layout.**
- The panel head holds the title and "Swipe through N tips" (or "1 tip").
- **One card per tip** in a horizontal scroll-snap row. The next card peeks in about 40px on the right.
- Each card (16px corners, 236px tall at least) holds:
  - the topic icon in a 40px tile, and "n of N" on the right;
  - the topic word in caps;
  - the tip's first sentence at 20/28, 600;
  - any further sentences at 15/22 in ink-2.
- The current card's icon tile and topic word are lume. That is the only lume in the panel.
- Under the cards are dots for position (the current one wider and lume), then one 48px **topic button** per tip with its icon and topic word. Tapping a topic button jumps to its card. With more than four tips, the topic buttons scroll sideways.
- **Tags.** When every tip has the same single tag, that tag sits once in the panel head. Otherwise each card shows its own tags under its sentences.

**Data changes this needs.**
- **Tips must carry their tags.** Today `result.tips` holds `{ text, rule_code }`, and `result.tsx` labels every tip "Lore". That is wrong for B06 (Science, Reports), B09 (Reports), L04 and L08 (Science).
  - Add `tags` to the tip type in `packages/engine/src/types.ts`.
  - Fill it from the rule in `evaluate.ts`, where tips are pushed.
- **Each tip needs a topic and an icon.** Add `TIP_TOPIC` in a new `src/lib/tips.ts`, keyed by rule code (icons from lucide):

  | Rule | Topic | Icon |
  |---|---|---|
  | R19 | Speed | Gauge |
  | P12 | Lures | Fish |
  | C05 | Spread | Sailboat |
  | C06 | Water | Thermometer |
  | C07 | Leaders | Cable |
  | C08 | Speed | Gauge |
  | B06 | Warm water | Waves |
  | B09 | From shore | Anchor |
  | B18 | Boards | Sailboat |
  | L04 | Water | Thermometer |
  | L07 | Speed | Gauge |
  | L08 | Season | CalendarDays |

  - A rule missing from the map shows "Tip" with Lightbulb.
  - A unit test fails if a tip rule in `seed/rules.ts` has no topic.
- **Splitting a tip into headline and detail.** Split at the first ". ". A tip that is one sentence has no detail line.

**Accessibility.**
- The cards are a list in a region labelled with the panel title, and the topic buttons are a tablist that controls them.
- ArrowLeft and ArrowRight move between topics.
- Each card's text is in the reading order, so a screen reader can read every tip without swiping.
- With reduced motion, a jump does not animate.

## 5. Good to know (B)

![Good to know, today then always](home-details/good-to-know-390-night.png)

This is the "Good to know" section at the end of Lure details. It now has a panel head: the title, and "1 for today, 4 always true" (with the real counts).

**Today.** These lines are about this trip only:
- the agent's caveat (`caveatsToShow(explanation.caveats, …)` without `SPEED_CAVEAT`);
- the line "No Michigan DNR fishing report for this port or its neighbors in the last 21 days." when it applies.

Each one is a tile:
- the report-gap line uses the warn-soft fill, a warn edge, the alert icon in a 40px tile, and "Today" in warn caps over its lead and sentence;
- the agent's caveat uses a neutral tile with an info icon and no lead: the sentence is the heading;
- with nothing for today, this part is left out.

**How the app works.** These four lines hold every time. They sit in a 2-column grid of tiles (12px corners), each with an icon, a lead (15/20, 600) and the sentence (13/18, ink-2):

| Line | Lead | Icon |
|---|---|---|
| `SPEED_CAVEAT` | Speed at the lure | Crosshair |
| `coverageLimit` (summer) | Chinook only, April to October | Map |
| `coverageLimit` (cold) | Cold-water rules are thinner | Map |
| `KNOWN_LIMITS[0]` | Color bands not measured here | Palette |
| `KNOWN_LIMITS[1]` | Experience, not research | Users |

**Close.** The panel ends with `FOOTER` at 15/22, 600, in ink, after a 24 × 2px lume rule.

Put the leads next to the lines they belong to, in `src/lib/reasons.ts`, as `{ lead, text }` pairs, so a line and its lead can't drift apart. A test checks that every standing line has a lead.

## 6. New words (approved by the owner, 1 December 2026)

- Section headings and labels: "What sets each lure type apart", "This card", "Nothing of its own: every reason is shared.", "N more, shared with the spread", "All of them are also in Why the app thinks so.", "Swipe through N tips", "Today", "How the app works", "N for today, N always true".
- The tip topics in section 4.
- The Good to know leads in section 5. The mockup spells it "Colour"; the spec uses "Color" to match the app.

## 7. Acceptance

- [ ] Why the app thinks so:
  - [ ] Each reason appears once, under its first tag.
  - [ ] The stacked bar's segment lengths match `evidenceShare`.
  - [ ] The six tiles show the same values as today's chips.
- [ ] Why this setup:
  - [ ] Own and shared come from `ownAndShared`, with unit tests for spreads of one, two and three lure types.
  - [ ] The current card's row is the only lume.
  - [ ] Show and Hide work by tap and keyboard.
- [ ] Tips:
  - [ ] Each card shows its own rule's tags.
  - [ ] Every tip rule has a topic.
  - [ ] Topic buttons and arrow keys move between cards.
  - [ ] With reduced motion, nothing slides.
- [ ] Good to know:
  - [ ] The report-gap line shows under Today only when it applies.
  - [ ] The four standing lines always show, each with its lead.
  - [ ] The footer closes the panel.
- [ ] An e2e test in `e2e/home-refine.spec.ts`:
  - [ ] every kind of cell in these panels starts on one edge;
  - [ ] corners are only 16, 12, 8 and 2;
  - [ ] every control is at least 48px;
  - [ ] checked at 390 and 360px.
- [ ] The tests that read these sections are updated, not removed: "What the setup is based on" and "What these reasons rest on" in `quiz.spec.ts`, "a tag opens and closes its sentence", and the heading list in "each screen opens at the top".
- [ ] Night, Day and Red light all pass AA. Red light has no blue.

## 8. Settled with the owner (1 December 2026)

1. The new words in section 6 are approved.
2. The Your log tile in Why the app thinks so always shows, even before the angler has logged a pass. It then reads "0 passes here yet".
3. With more than four tips, the topic buttons scroll sideways. There is no "More" button.

## 9. How it was built

- `src/components/quiz/home-details.tsx` holds the four sections: `EvidenceStack`, `BasisTiles`, `ReasonGroups`, `SetupWhy`, `TipDeck`, `GoodToKnow`. Styles in `src/styles/details.css` (`hd-*`).
- Data: `ownAndShared` and `standingLines` in `src/lib/reasons.ts`; `TIP_TOPIC`, `tipTopic` and `splitTip` in `src/lib/tips.ts`; `basisRows` in `src/lib/chips.ts`; tip tags in the engine. Unit tests in `tests/home-details.test.ts` and `packages/engine/test/trout-rules.test.ts`.
- Each Based on tile carries its chip words in `data-basis-text`, and each grouped reason its sentence in `data-reason`, so tests read the same values the chips gave.
- e2e: "Home details" in `e2e/home-refine.spec.ts`; the reads in `quiz.spec.ts` and `log.spec.ts` updated.
- Where this differs from the spec: see DECISIONS.md, "Home details".
