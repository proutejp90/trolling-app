# Brown and lake trout rules

Approved by the owner as drafted on 2026-12-01 (the draft "Brown and lake trout rules: draft for mark-up", 2026-11-30; no row was changed). This file is the draft as approved, then how the app carries it out.

The sources were read from search summaries: the research machine could not open the pages. Three numbers have no source at all and went in as the draft's guesses (marked *estimate* below).

## Evidence

Science is agency or research data; Reports is agency fishing reports; Lore is captain and angler experience. As with the salmon rules, a Lore rule never overrides a Science one.

## Brown trout (B01 to B09)

Browns are a cold-water, near-shore fish: body baits shallow and slow in spring, river mouths in fall, piers in winter.

| Rule | When | What the app recommends | Evidence | Source |
| --- | --- | --- | --- | --- |
| B01 | March to April, near shore in 7 to 20 ft of water | Stickbaits or body baits on planer boards, 50 to 150 ft back, top 10 ft, 1.0 to 1.5 mph; orange or gold first | Reports + Lore | DNR Grand Haven, Apr 2026; Capt. Jim Hirt (MidWest Outdoors) |
| B02 | March to April, in or beside a harbor or channel | Body baits and small spoons, orange or pink, 1.0 to 1.5 mph | Reports | DNR Mar 2024; DNR Ludington, Apr 2025 |
| B03 | Spring, stained water or a river plume | Work the plume and its edges; orange or yellow first, chartreuse and firetiger next; 1.0 to 1.5 mph | Reports + Lore | DNR 2025; MidWest Outdoors |
| B04 | Spring, clear water, bright sky | Longer leads, 100 to 150 ft; natural colours (goby, smelt, gold) or greens and blues; 1.5 to 2.0 mph | Reports + Lore | DNR 2025; FishUSA (a retailer) |
| B05 | Low light in shallow spring water | Firetiger or black and gold first | Lore (one column) | MidWest Outdoors |
| B06 | October to June, near a warm-water discharge | Stickbaits or spoons through the plume's edge, shallow, 1.0 to 2.0 mph | Science + Reports | Wisconsin DNR; Indiana DNR |
| B07 | May to August, once the shore warms past 50 to 65 °F | Move deeper; spoons or stickbaits in the 50 to 65 °F layer, about 2.0 mph | Science + Lore | Michigan DNR, brown trout |
| B08 | Late August to October, near spawning river mouths and pier heads | Stickbaits or spoons shallow near the mouth, best in low light, 1.5 to 2.0 mph | Science + Reports | Michigan DNR, brown trout; DNR Oct 21, 2026 |
| B09 | November to April, from a pier or harbor wall | Not trolling: a tip to cast spoons or body baits, or fish spawn, at the pier heads | Reports | DNR Mar 2026; DNR Apr 2024 |

## Lake trout (L01 to L08)

Lakers are a near-bottom fish: low and slow, a dodger or cowbells ahead of a Spin-N-Glo or fly, 40 to 60 ft of water in spring and 100 ft and deeper in summer. L05 and L06 lean on Lake Huron reports, so they are the weakest here.

| Rule | When | What the app recommends | Evidence | Source |
| --- | --- | --- | --- | --- |
| L01 | Late April to May, east shore | 40 to 60 ft of water; spoons, or a Spin-N-Glo behind a dodger, near bottom, 1.7 to 2.0 mph | Reports | DNR May 6, 2026; DNR South Haven, Apr 2025 |
| L02 | Always: the default lake trout setup | Downrigger near but not on bottom; dodger, flasher or cowbells with a Spin-N-Glo or fly on an 18 to 24 in leader; 1.7 to 2.0 mph | Reports + Lore | DNR Jun 24, 2026; Game & Fish; Lakeland Boating |
| L03 | Mid-June to September, offshore over reefs or humps | 100 to 150 ft of water or deeper; spoons, or a dodger with fly or Spin-N-Glo, near bottom, 1.5 to 2.0 mph | Reports + Lore | DNR St. Joseph, Jun 2025; Game & Fish |
| L04 | Always, when the app knows the temperature near bottom | Put the lures where the water near bottom is 40 to 55 °F | Science | Michigan DNR, lake trout; USGS |
| L05 | Low light, or very deep water | Glow or UV spoons and glow flies first | Reports (Lake Huron ports) | DNR Jul 2026 (two reports) |
| L06 | Daylight, bright sky | White flasher with a green fly; spoons in green, blue, chartreuse, white or pearl | Reports (mostly Lake Huron) | DNR Jul 2026 |
| L07 | Cold surface water (early spring, late fall) with lakers marked high | Run lures high and fast, 3 to 4 mph, with S-turns | Lore (one article) | MidWest Outdoors, Go High and Fast |
| L08 | October to November, lakers on rocky shoals and reefs to spawn | Troll near bottom over rocky shoals, 1.5 to 2.0 mph; a note to check the season's regulations | Science | Michigan DNR, lake trout; USGS |

## Choosing the target

A "Fishing for" choice on Home and on the desktop with three options, Chinook, Brown trout and Lake trout, pre-picked by month and changeable by the angler. The setup then follows that species' rules; the salmon rules stay as they are.

| Months | Pre-picked target |
| --- | --- |
| November to April | Brown trout |
| May | Lake trout |
| June to October | Chinook |

In March to May and October the charter logs can change that (docs/CHARTER-MONTHS.md, Pre-picking the fish): at a port whose month has a rate, the target fish the charter boats caught most per angler hour is pre-picked, and a tie keeps the month's fish. The screens send `target: "auto"` and the server picks: the angler's preferred targets first, then the logs, then the month. A request that names no target still runs Chinook.

With Chinook chosen nothing changes: the Chinook rules apply in warm water and the cold-water rules C01 to C09 in cold water. With a trout target, B or L rules replace C01 to C09 and the Chinook rules for that species.

## Numbers

| Number | Value | Threshold | Where it comes from |
| --- | --- | --- | --- |
| Lake trout height off bottom | 2 to 8 ft | `lake_trout_bottom_offset_ft` | *estimate*: no source gives a number ("near but not on bottom") |
| Lake trout speed | 1.5 to 2.0 mph | `lake_trout_speed_mph` | Lakeland Boating and others |
| Lake trout speed when marked high | 3 to 4 mph | in L07's tip | One MidWest Outdoors article |
| Lake trout temperature near bottom | 40 to 55 °F | in L04's tip | Michigan DNR |
| Lake trout water depth | 40 to 60 ft April and May; 100 to 150 ft June to September | `lake_trout_spring_water_min_ft` / `_max_ft`, `lake_trout_summer_water_min_ft` / `_max_ft` | Michigan DNR reports |
| Lake trout "very deep" | past 100 ft | `lake_trout_deep_ft` | The draft's summer water depth |
| Brown trout speed, spring | 1.0 to 1.5 mph, 1.5 to 2.0 in clear, bright water | `brown_spring_speed_mph`, `brown_clear_speed_mph` | Capt. Jim Hirt; Ontario guides |
| Brown trout lure depth, near shore | top 10 ft | `brown_lure_depth_max_ft` | *estimate*: no source gives a number |
| Brown trout spring water depth | 7 to 20 ft | `brown_spring_water_min_ft` / `_max_ft` | B01 |
| Brown trout temperature | 50 to 65 °F | `brown_temp_band_f` | Michigan DNR |
| Planer board lead for browns | 50 to 150 ft | in B18's tip | Several angler sources |
| Fly or Spin-N-Glo leader behind a dodger | 21 in, the middle of 18 to 24 | `leader_dodger_in` | One travel article |
| Brown trout summer depth | not set: from the 50 to 65 °F layer, and 15 ft below where it starts | B12 | No source gives a number |

## How the app carries it out

The engine runs one stage at a time (location, depth, presentation, color, speed, tip), so each draft row is split into the stages it speaks to. Rules filed under the species `brown_trout` or `lake_trout` run only when that is the target (`context.target`); without it they are skipped with the reason "only when the target is brown trout" or "... lake trout". With a trout target, the Chinook and cold-water rules are skipped, except Chinook color rules whose strongest tag is Science (R09 to R13 and R20: how deep a color still shows, glow when deep or dark, UV only shallow in clear water), which hold for any fish.

| Draft row | Rules in the app |
| --- | --- |
| B01 | B10 (location: near shore, top 10 ft), B01 (depth over 7 to 20 ft, March and April), B11 (body baits first, small spoons second; no meat rig, no flasher and fly), B02 (orange, gold, pink first in March and April), B14 (1.0 to 1.5 mph), B18 (tip: boards 50 to 150 ft back) |
| B02 | B02 and B14. The app cannot tell whether the angler is in a harbor, so B02 is a March and April color rule |
| B03 | B03 (orange, yellow, chartreuse first in stained or murky water) |
| B04 | B04 (gold, brown, green, blue first in clear water under a bright sky), B15 (1.5 to 2.0 mph), B18 |
| B05 | B05 (black and gold first in low light). Firetiger is not a base color; chartreuse is B03's |
| B06 | B06 (tip, October to June) |
| B07 | B07 (offshore, May to August, outside the cold season), B12 (depth from the 50 to 65 °F layer), B16 (1.8 to 2.2 mph) |
| B08 | B08 (top 10 ft again, September and October), B17 (1.5 to 2.0 mph) |
| B09 | B09 (tip, November to April) |
| L01 | L10 (location: offshore, 2 to 8 ft off bottom), L01 (over 40 to 60 ft, April and May), L11 (1.5 to 2.0 mph) |
| L02 | L02 (a fly behind a dodger first, spoons second; nothing else), with the dodger's leader `leader_dodger_in` |
| L03 | L03 (over 100 to 150 ft, June to September) |
| L04 | L04, a tip. As a depth rule it would put lures where the water first reaches 40 to 55 °F, which in summer is mid-water, against "near bottom" |
| L05 | L05 (glow and UV first in low light or past 100 ft) |
| L06 | L06 (green, blue, chartreuse, white first under a bright sky) |
| L07 | L07 (tip, in the cold season) |
| L08 | L08 (tip, October and November) |

Three engine additions carry it: a depth set as a height off bottom (`depth_off_bottom_thresholds`, which uses the water depth the angler or model gives, or else the rule's own range of water), a depth-from-temperature rule that names its own band (`band_threshold`), and a presentation rule that asks for a dodger (`attractor_body_style`; with no dodger in the catalog a flasher stands in). A speed rule can also read its range from a threshold (`speed_threshold`). With a trout target the app does not ask offshore or staging, and the regulations link shows in any month.

Spoons follow body baits for brown trout only when a spoon in the catalog holds its action at the brown trout speed. When none does, the result says so and runs body baits only.
