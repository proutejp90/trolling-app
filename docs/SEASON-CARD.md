# Home's season card

What charters usually keep out of the selected port in this month, from the Michigan DNR's charter logs (`charter_months`, `docs/CHARTER-MONTHS.md`). History, not a forecast: nothing here reaches the engine or the explaining agent.

Built from the owner's spec "Home season card: design spec" (16 Dec 2026), in the design the owner chose from the mockups: **option C, with stronger visuals, in the mixed fish colours** (design canvas boards "Season card, option C with stronger visuals" and "Season card, mixed fish colours"). Where the spec and the app's rules differ, the app's rules win; DECISIONS.md, "Home's season card", lists each place.

## Where it sits

On Home, after On the water now and the radar card, before Go deeper. It speaks for the port and the month of the day Home is showing (a planned day in another month shows that month). A port with no charter data (every port off Lake Michigan's ten) shows no card.

## The figures

All worked out once, when the charter months are loaded (`db:seed`, `db:seed:charter`, `db:seed:sql`), by `seasonCards` in `src/lib/season-card.ts`, and stored one card per port and month in `charter_season` (`src/server/season-card.ts`). Home reads one row through `GET /api/season?port=&month=`. Nothing is computed on the request path.

- **Window:** the last `charter_years` (10) years of the logs: 2016 to 2025. Stored with each card.
- **Rate:** kept fish over angler hours, per 100 hours. Released fish are left out.
- **A month shows** with at least `season_min_hours` (1,000) angler hours over the window, in at least `season_min_years` (5) of its years. 59 of the 87 port-months with any charter hours qualify.
- **Which fish:** Chinook, coho, steelhead, lake trout, brown trout, at 2 kept per 100 hours or more this month, if it reaches 3 in some qualifying month at the port. Highest first, at most four.
- **Peak:** this month is at least 85% of that fish's own best qualifying month at the port.
- **The sentence,** first match wins: the top fish is Peak ("Best chinook month of the year here."); another fish shown is Peak ("Coho is at its best here this month."); the top fish's rate next month is 1.3 times this month's or more ("Lake trout usually picks up in July."); 0.7 times or less ("Chinook usually tapers off after June."); else none. A next month that doesn't qualify is not compared.
- The spec's worked examples are tests (`tests/season-card.test.ts`): Grand Haven in May, St. Joseph in April, Leland in June, Ludington in August, December everywhere.

## The card (option C)

- **Header,** above the card like every Home section: "Typical for May · Grand Haven".
- **The lead fish:** its colour tile, "Most kept", its name, and Peak when it is. The card is faintly tinted in its colour.
- **The sentence,** when there is one.
- **Its season:** one smooth line with a soft fill in the fish's colour, one point per charter month, zero on the base line and the season's best at the top; this month a dot with a dashed drop line and a month pill. No numbers on the face. A screen reader gets the same as words: "Chinook through the charter season, kept per 100 angler hours: April about 13, May about 25 (this month), …".
- **Also biting:** each other fish with its colour square, a five-step meter against the lead fish (`seasonMeter`), and a small Peak tag when it is. Each row's screen-reader name: "Coho, about 7 kept per 100 charter angler hours."
- **See full season** goes to the port's catches page, Charter season, with the card's month picked (`/port/<slug>/catches?month=5#charter-season`).
- **Credit,** under the card: the DNR's line word for word, ours, and About this data (`/sources`, which has the DNR's statement and how these figures are worked out).
- **Too few trips:** "Off season here", "Too few charter trips in October to say.", "Charters here usually run May to September.", and the year as a ribbon: the run lit, this month marked "Now".
- **Loading:** the same shapes, flat, at a three-fish card's height. **Error:** no card; Home carries on.
- **Motion:** the card fades in (`--motion-base`) and the meters rise (`--motion-slow`) when the port or month changes; none with reduced motion.

Peak is a word and a star, outlined in lume: Home keeps lume fills for things you can tap. Nothing is said by colour alone: every fish is named beside its colour.

## Colours

The fish colours are app-wide (`--fish-*` in `src/styles/waterline-additions.css`, `fishColor` in `src/lib/fish.ts`), so the species squares elsewhere changed with them. The owner's mix: Chinook blue, coho spawning red, lake trout olive green, steelhead orange, brown trout bronze.

| Fish | Night | Day | Red light |
| --- | --- | --- | --- |
| Chinook | #0082eb | #3659a6 | ink |
| Coho | #ba406b | #b33366 | ink |
| Steelhead | #eb7c00 | #db5400 | ink |
| Lake trout | #66a566 | #318e30 | ink |
| Brown trout | #966a00 | #884800 | ink |

Checked with the dataviz validator over every pair (`--pairs all`): Night against its card (#12171c), Day against its (#f1f3f6). Both pass the lightness band, chroma, normal-vision separation (worst ΔE 16.2 Night, 15.5 Day) and 3:1 contrast. Colour-blind separation is in the 6 to 8 band for one pair each (Night steelhead and lake trout, 7.6; Day steelhead and lake trout, 7.0), which the validator allows only with secondary encoding: here every fish is named in words beside its colour.

## Full season (the catches page)

The owner's boards "Home · Season card, full season" and "Port page · Leland catches, Waterline colours". The catches page's Charter season section shows the port's whole charter season on this card's rules: kept fish per 100 angler hours, the newest ten years, the same month floors, FISH_BEST_MIN for a fish to be drawn and Peak at 85% of its own best month. `fullSeason` in `src/lib/season-card.ts`; the server works it out on request from `charter_months` (`charterFull`).

- **Month chips,** one a charter month that qualifies. The page opens on `?month=` from Home's link, else this month, else none (off season: the line says when charters run and each curve marks its best month).
- **The line** for the picked month: the card's sentence, or, when none fits, "Lake trout is the most kept fish here in September."
- **Three views of the same numbers:** Each fish (a small curve each, its own scale, the picked month marked, "Peak now" or "Best in May"); Together (every drawn fish on one scale with grid lines, the month's column lit); Table (every fish and month, the month lit, * on a Peak, "<0.1" for a trace). Fish under 3 in every month are named as left off and are in the table.
- **Credit** as on the card, and About this data.

It replaced the Usually, by month grid (`docs/CHARTER-MONTHS.md`), which counted kept and released fish.

## Not in this card

The "where charters are fishing" line (waits on the DNR's grid shapefile), any change to the engine from this data, week-level detail, and raw numbers on the card face.
