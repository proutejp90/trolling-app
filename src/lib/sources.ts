/**
 * The Sources page's words (docs/CHARTER-MONTHS.md). The DNR's credit line and statement are theirs, word for
 * word, as DNR-Fish-Charter asked on 16 Dec 2026, with "[Site operator]" filled in as Waypoint.
 */
import { REGULATIONS_URL } from "./year-round";

export const DNR_CREDIT = "Data derived from the Michigan Department of Natural Resources.";

export const DNR_STATEMENT: string[] = [
  "This site uses information from the Michigan Department of Natural Resources (DNR). Waypoint is solely responsible for how it selects, summarizes, interprets, combines, updates, and displays that information, including any maps, calculations, or recommendations it creates. Source credit identifies where the information came from. The State of Michigan and DNR do not endorse this site or its content.",
  "DNR source information is provided “as is” and “as available.” The State of Michigan and DNR make no warranties, express or implied, about its accuracy, completeness, currency, or suitability for any purpose. To the fullest extent permitted by law, the State of Michigan and DNR disclaim liability for any loss, injury, or other damage arising from use of or reliance on information presented through this site, including errors or omissions in the original data and errors introduced by this site.",
  "Consult current official DNR sources and applicable Fisheries Orders before relying on any fishing regulation summary. Depth and contour information is for trip planning only and is not for navigation.",
];

export interface SourceUse { name: string; what: string }

/** What Waypoint takes from the DNR, and which parts are its own work. */
export const DNR_USES: SourceUse[] = [
  { name: "Weekly fishing reports", what: "The DNR's own words are shown as written. The depths, lures and colors pulled from them, and the summaries of the last reports, are Waypoint's reading of those words." },
  { name: "Charter logs", what: "Charter catch and angler hours by month, 2000 to 2025, supplied by the DNR's charter program. Waypoint assigned each grid to a port with the DNR's site list and calculated the catch rates from them: kept and released fish over angler hours for Ask Waypoint's season answers, and kept fish for the season card and the catches pages, for the last 10 years of the logs." },
  { name: "Home's season card and the catches page's charter season", what: "What charter boats usually keep at a port in a month, 2016 to 2025 (the last 10 years of the logs). Charter boats only. A port's figure covers the water near it, the grids the DNR's site list gives that port, and not where a boat launched; about 22% of charter angler hours are in grids the list gives no port, and they are left out. The rate is kept fish over angler hours, per 100 hours, with released fish left out. A month is shown when those years hold at least 1,000 angler hours across at least 5 of them. A fish is listed at 2 kept per 100 hours or more, if it reaches 3 in some month at that port. Peak means this month is at least 85% of that fish's own best month at the port. Bars are scaled to the top fish on the card. On the catches page, each fish's curve is scaled to its own best month, and the Together view puts every fish on one scale; a fish under 3 in every month is in the table only. The bars, the curves, the ratings and the sentences are Waypoint's calculations." },
];

/** The DNR's fishing guide and Fisheries Orders, the link the rest of the app already uses. */
export const OFFICIAL_LINK = { label: "Michigan DNR fishing guide and Fisheries Orders", href: REGULATIONS_URL };
