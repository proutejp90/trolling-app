# Reports screen and shared catch reports

Built 2026-12-01 at the owner's "Build". The screen follows the owner's board "Reports · digest above the list" on the design canvas "Conditions Recommender: Data Viz Designs" (picture: `docs/ai-summaries/reports.png`) and section 2.4 of `docs/AI-SUMMARIES.md`. The shared-catch opt-in is the one `docs/ACCOUNTS-PRIVACY.md` names ("shared catch reports ... keep their own opt-in"), which no screen asked for until now. The port page and lake map are built in another session.

## The screen

`/reports?port={port}&date={YYYY-MM-DD}&target={chinook|brown_trout|lake_trout}`

1. **Heading:** "Reports for {port}" (the `h1`), then "Last 21 days, this port and its neighbors." and whose reports these are: "Chinook and salmon.", "Cold-season species.", "Brown trout only." or "Lake trout only.".
2. **Paused:** when the newest report is too old to use, the line that says so ("The DNR report is paused for the season …").
3. **The digest** (`DigestCard`), with "Jump to the list" in its footer. Hidden when AI summaries are turned off; the list stays. When no AI wrote it, its badge reads "From the reports".
4. **All reports**, with a count, newest first:
   - **Anglers on this app**: one grouped row, with the date span, a line such as "4 anglers reported 9 fish, 60 to 100 ft down, on spoons and flasher and fly." and the chip "Grouped · no names". Only when three or more anglers who said yes shared catches at the port in the window.
   - **Michigan DNR · {port}** for each report, with its date, one line in the app's own words ("Chinook 60 to 110 ft down in 90 to 170 ft of water, on spoons and flasher and fly, from boats on the lake.") and a chip: "DNR weekly", or "Nearby port · {n} mi" for a neighbor.
   - With none: "No reports for this port in the last 21 days. Reports from the DNR and anglers on this app will show here."

The list holds exactly the rows the digest is written from: the season's species (or the trout target alone), validated, from the last 21 days, for the port and its neighbors. Every line is written on the server from stored fields. A report's own notes are untrusted text and are never shown.

**Ways in:** the desktop digest's "See all {n} reports", and "Fishing reports" at the foot of the phone's "Why the app thinks so". The port page's Reports tab, built in the other session, should link here too.

## Shared catch reports

- In **My data → Your choices**, under the improve-the-app question: **Share my catches by port**, Yes or No, neither chosen until the angler answers. It is never asked at sign-in.
- The question, word for word: "Add my catches at a port to that port's grouped line for other anglers, with at least two others and without my name?"
- Under it: "Your catches are added to a port's one grouped line only when at least three anglers shared catches there in the last 21 days. No stops it at once."
- Yes stores `angler_choices.shared_reports = 'yes'`. A catch (a pass that ended in a hit or a landed fish) at a port then counts in that port's grouped row, and in the digest's grouped counts, with at least two other anglers who said yes. No stops it at the next request; nothing is kept per angler.
- The privacy page (version 2026-12-01.1) says what sharing shows, under "Who can see it". **Owner to approve the words.**

## Pieces

| Piece | Where |
| --- | --- |
| Each line's words | `src/server/reports/screen.ts`, tested in `tests/reports-screen.test.ts` |
| The screen's data | `src/server/reports/screen-data.ts` (`reportsFor`), `GET /api/reports`, tested in `tests/reports-screen.db.test.ts` |
| The digest, shared with the summaries route | `digestForRec` in `src/server/summaries/make.ts` |
| The screen | `src/app/reports/page.tsx`, `src/components/reports/reports-view.tsx` |
| The opt-in | `saveSharedReports` in `src/server/account.ts`, `PUT /api/account/choices` with `{ shared_reports }`, `ChoicesPanel` in `src/components/log/account.tsx`, `SHARE_QUESTION` in `src/lib/privacy.ts` |
| End to end | `e2e/reports.spec.ts`, and the choices test in `e2e/log.spec.ts` |
