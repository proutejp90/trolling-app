/**
 * Templated reasons, one sentence per rule. Shown by the quiz now and used as
 * the fallback whenever the agent is unavailable (Phase 3). They state no
 * numbers: depths and speeds are always read from the engine output.
 */
import type { SetupLureType, Tag } from "@recommender/engine";

import { coverageLimit } from "./year-round";

export const REASONS: Record<string, string> = {
  R01: "In April and May, Chinook hold near shore in the top of the water column.",
  R02: "In June and July, fish are suspended offshore and moving north.",
  R03: "In August, fish are offshore and some begin to stage near river mouths.",
  R04: "In September and October, fish stage at river mouths and pierheads.",
  R05: "Depth starts where the water cools into the preferred temperature band, or at the break, and runs below it.",
  R06: "With no temperature data, depth comes from July fishing reports.",
  R07: "With no temperature data, depth comes from August fishing reports.",
  R08: "North or east wind brings cold water up on this shore, so the range moves shallower.",
  R09: "This shallow, every color still shows.",
  R10: "Red and orange fade at this depth unless the finish is fluorescent.",
  R11: "At this depth, green, blue, silver, chartreuse, chrome, glow and fluorescent finishes are what still show.",
  R12: "Glow leads when lures run deep or light is low.",
  R13: "UV finishes are left out unless the lure runs shallow in clear water.",
  R14: "Stained water favors chartreuse, firetiger and glow, and colors fade at shallower depths.",
  R15: "Clear water under a bright sky favors chrome or silver with a green or blue back, in smaller sizes.",
  R16: "Staging fish respond to fluorescent and glow finishes, ladderback patterns first.",
  R17: "For staging fish, plugs hold their action across a wide speed range.",
  R18: "Offshore, plugs run best in a narrow, faster band.",
  R20: "Past the depth where blue fades, only silver, chrome and glow still show.",
  P01: "Spoons lead when lures run this shallow.",
  P02: "Flasher and fly leads at this depth, with one spoon line kept.",
  P03: "This deep, run flasher and fly and meat only.",
  P04: "In the dark, glow spoons lead, with one glow plug from July on.",
  P05: "For staging fish, plugs lead and meat follows.",
  P06: "From July on, meat rigs go on the deepest lines once the sun is well up.",
  P07: "Bright and calm near the surface calls for clean lures with no attractors.",
  P08: "Stained water calls for at least one flasher and fly.",
  P09: "Warm water at the lure moves a spoon line to flasher and fly.",
  P10: "This deep, use larger attractors and fewer lines.",
  P11: "Meat takes no more than half the lines.",
  C01: "In cold water, salmon have moved deep and trout have moved shallow, so the fishing is near shore.",
  C02: "In early spring the fish are very shallow, along sandbars and the beach, so lures run near the top.",
  C03: "In late fall, lines run about halfway down the water where it is fished.",
  C04: "In cold water, body baits lead and small spoons follow. Salmon plugs and meat rigs are left out.",
  C09: "A March fishing report favored gold, green and orange, with blue and silver spoons for coho. It is one report, so it only breaks ties.",
  B10: "Brown trout are a near-shore fish in cold water, so lures run in the top of the water.",
  B07: "As the shore warms in summer, brown trout move deeper and offshore.",
  B01: "In early spring, brown trout feed in shallow water near shore, so lures run near the top.",
  B12: "In summer, depth starts where the water cools to the temperature brown trout like, and runs a little below it.",
  B08: "In fall, brown trout come back near shore before they spawn, so lures run shallow again.",
  B11: "For brown trout, stickbaits and crankbaits lead and small spoons follow.",
  B02: "In early spring, orange, gold and pink take brown trout.",
  B03: "In stained water, orange, yellow and chartreuse show best to brown trout.",
  B04: "In clear water under a bright sky, natural gold, brown, green and blue lead for brown trout.",
  B05: "In low light, black and gold give brown trout a clear outline.",
  B14: "Brown trout in cold water take a slow troll.",
  B15: "In clear, bright water, a slightly faster troll gives brown trout less time to look.",
  B16: "In summer, brown trout in deeper water take a faster troll.",
  B17: "In fall, brown trout take a medium troll.",
  L10: "Lake trout hold near the bottom, so lures run just above it.",
  L01: "In spring, lake trout hold near the bottom in moderate depths.",
  L03: "In summer, lake trout hold near the bottom in deep water.",
  L02: "For lake trout, a fly behind a dodger leads and spoons follow.",
  L05: "Deep or in low light, glow and UV finishes show best to lake trout.",
  L06: "Under a bright sky, green, blue, chartreuse and white lead for lake trout.",
  L11: "Lake trout take a slow, steady troll.",
  // Walleye (docs/LAKES-WALLEYE-SPEC.md, section 10). Each says what its rule does and no more; the rules are starting
  // values for the captains to confirm, and a sentence changes with its rule.
  W01: "Walleye are often suspended and spread out, so the spread is staggered to cover water.",
  W02: "In spring and fall, walleye are shallow.",
  W03: "Lures run at the depth of your sonar marks and just above it, never below the fish.",
  W04: "In spring, depth starts from the season's usual range for walleye.",
  W05: "In summer, depth starts from the season's usual range for walleye.",
  W06: "In fall, depth starts from the season's usual range for walleye.",
  W07: "In cold water, stickbaits are the only lure in the spread, and they are run slow.",
  W08: "In stained or muddy water, crankbaits go first.",
  W09: "In spring, crankbaits lead and crawler harnesses follow.",
  W10: "In summer, crawler harnesses lead, spoons follow, and a crankbait is added.",
  W11: "In fall, crankbaits lead again and spoons follow.",
  W12: "In cold water, walleye take a slow troll.",
  W13: "A crawler harness is trolled slowly.",
  W14: "In warm water, spoons and crankbaits take a faster troll.",
  W15: "In stained or muddy water, chartreuse, orange, black and purple show best.",
  W16: "In clear water, natural silver and white lead.",
  W17: "In clear water, run longer leads.",
  W18: "Depth is staggered across the board lines, shallowest outside and deepest inside.",
  W19: "On late fall nights on Lake Erie, walleye come in near shore.",
  W20: "In the Central Basin in summer, how deep the lures run is capped.",
  W21: "Lake St. Clair is too shallow for depth bands, so the fishing is weed edges, the shipping channel and speed.",
};

export const TYPE_NAME: Record<SetupLureType, string> = {
  spoon: "Spoon", flasher_fly: "Flasher and fly", meat_rig: "Meat rig", plug: "Plug", crankbait: "Crankbait", crawler_harness: "Crawler harness",
};

/** A plug that is a stickbait or crankbait is a body bait: the cold-water spread runs these and never a salmon plug. */
export const typeName = (type: string, bodyStyle?: string | null): string =>
  type === "plug" && (bodyStyle === "stickbait" || bodyStyle === "crankbait") ? "Body bait" : (TYPE_NAME as Record<string, string>)[type] ?? type;

/** Said for plugs in cold water, where no speed has been set and the summer plug ranges stand in. */
export const COLD_SPEED_REASON = { text: "No cold-water speed is set yet, so the range is the whole of the summer plug range.", tags: ["lore"] as Tag[] };

export const TYPE_SPEED_REASON: Record<Exclude<SetupLureType, "plug" | "crankbait" | "crawler_harness">, { text: string; tags: Tag[] }> = {
  spoon: { text: "Spoon speed comes from captain experience.", tags: ["lore"] },
  flasher_fly: { text: "Flasher and fly speed comes from captain experience.", tags: ["lore"] },
  meat_rig: { text: "Meat rig speed is an estimate: sources say only that meat runs slower than spoons.", tags: ["lore"] },
};

/** One sentence per evidence tag, shown when the tag is tapped. Fixed here so the agent never writes them. */
export const TAG_EXPLAINER: Record<Tag | "your_log", string> = {
  science: "Based on fisheries research.",
  reports: "Based on recent Michigan DNR fishing reports.",
  lore: "Captain and angler experience. No research backs it.",
  your_log: "Based on your own logged trips.",
};

/** Shown with every result. */
export const SPEED_CAVEAT = "Speeds are speed at the lure, which can differ from the speed your GPS shows.";
export const FOOTER = "A starting setup based on conditions, reports and angler experience.";
/** What the rules cover is said by period, in src/lib/year-round.ts. These two hold all year. */
export const KNOWN_LIMITS = [
  "Color depth bands come from angling literature and have not been measured for this lake.",
  "Speed and lure type guidance is captain and angler experience. No research supports it.",
];

/**
 * Good to know's standing lines, each beside its lead (docs/HOME-DETAILS.md, 5), so a line and its lead can't drift
 * apart. The cover line is said by period.
 */
const LEADS: Record<string, string> = {
  [SPEED_CAVEAT]: "Speed at the lure",
  [KNOWN_LIMITS[0]!]: "Color bands not measured here",
  [KNOWN_LIMITS[1]!]: "Experience, not research",
};
export function standingLines(season: { cold: boolean }): { lead: string; text: string }[] {
  return [
    { lead: LEADS[SPEED_CAVEAT]!, text: SPEED_CAVEAT },
    { lead: season.cold ? "Cold-water rules are thinner" : "Chinook only, April to October", text: coverageLimit(season) },
    ...KNOWN_LIMITS.map((text) => ({ lead: LEADS[text]!, text })),
  ];
}

/**
 * Why this setup, against the spread (docs/HOME-DETAILS.md, 3): a reason is shared when every lure type's group has it,
 * matched on its rule codes, or on its text when it has none. Every other reason is that lure type's own.
 */
type GroupReason = { text: string; rule_codes: string[]; tags: Tag[] };
const sameReason = (a: GroupReason, b: GroupReason) => (a.rule_codes.length || b.rule_codes.length ? a.rule_codes.length === b.rule_codes.length && a.rule_codes.every((c) => b.rule_codes.includes(c)) : a.text === b.text);
export function ownAndShared<R extends GroupReason>(groups: Record<string, R[]>): { own: Record<string, R[]>; shared: R[] } {
  const types = Object.keys(groups);
  const isShared = (r: R) => types.length > 1 && types.every((t) => groups[t]!.some((x) => sameReason(x, r)));
  const first = groups[types[0]!] ?? [];
  return {
    own: Object.fromEntries(types.map((t) => [t, groups[t]!.filter((r) => !isShared(r))])),
    shared: first.filter(isShared),
  };
}

/**
 * Where depth came from is said once, in the confidence box. This line is added
 * there only when the confidence reason does not already name the source.
 */
export function depthSourceLine(confidenceReason: string, depthSource: string): string | null {
  return confidenceReason.toLowerCase().includes(depthSource.toLowerCase()) ? null : `Depth comes from ${depthSource}.`;
}

const RESTATES_DEPTH_SOURCE = /\bmonth(ly)? defaults?\b|\bdepth (comes|is|are)\b[^.;]*\b(from|estimate|starting)\b|\bno (live |recent )?(water|buoy) (data|reading)/i;

/** The caveats to show: any that restate where depth came from are dropped, since the confidence box covers it. */
export function caveatsToShow(caveats: string[], depthSource: string): string[] {
  return caveats.filter((c) => !c.toLowerCase().includes(depthSource.toLowerCase()) && !RESTATES_DEPTH_SOURCE.test(c));
}
