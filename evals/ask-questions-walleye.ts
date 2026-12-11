/**
 * Ask Waypoint's walleye eval set (docs/LAKES-WALLEYE-SPEC.md, 12): 20 questions asked at Lake Erie and Saginaw Bay
 * ports, with those lakes on. The clock is the moment the Lake Erie replay fixture was recorded (fixtures/README.md,
 * `erie`), 2026-12-08 19:06 UTC, which is outside Lake Erie's algae notice season; the in-season question carries its
 * own clock. Graded like the first set, plus what each answer must and must not say. Run by scripts/run-ask-evals.mts against the real model and by
 * tests/ask-evals-walleye.db.test.ts against the keyword router.
 */
import type { AskEval } from "./ask-questions";

export interface WalleyeAskEval extends AskEval {
  /** The clock for this question, when it is not the set's. */
  now?: string;
  expect?: {
    /** The answer must match; the answer must not match. */
    says?: RegExp; never?: RegExp;
    /** The source line must match. */
    source?: RegExp;
    /** A card of this kind must be shown; with `no_card`, none of it. */
    card?: string; no_card?: string;
    /** Arguments one of the planned lookups must carry. */
    args?: Record<string, unknown>;
    /** The answer asks for a sign-in and runs nothing private. */
    sign_in?: boolean;
  };
}

/** The clock for the set: the moment `fixtures/erie` was recorded. */
export const ASK_NOW_WALLEYE = "2026-12-08T19:06:00Z";
const TODAY = "2026-12-08", TOMORROW = "2026-12-09";
/** No limit, bag, size or season figure may ever be written: a limits answer holds no digit at all. */
const NO_NUMBER = /\d/;
/** A walleye answer never speaks of the temperature break, and never of salmon tackle. */
const NOT_WALLEYE = /\b(break|thermocline|flasher|meat rig|dodger)\b/i;

export const ASK_EVALS_WALLEYE: WalleyeAskEval[] = [
  // Line out for a named crankbait: the angler's own depths, or the app's one starting line. Never a dive chart.
  { id: "wd1", question: "How much line out for a Bandit Walleye Deep to reach 20 feet?", kind: "depths", lookups: ["get_my_depths"], port: null, on_screen: "Luna Pier", signed_in: true,
    expect: { says: /from your depths|No depth of your own for that lure yet/, source: /your own depths/ } },
  { id: "wd2", question: "How far back should I run a Reef Runner?", kind: "depths", lookups: [], port: null, on_screen: "Luna Pier", signed_in: false, expect: { sign_in: true, never: NO_NUMBER } },
  // Harness versus crankbait by temperature: the rules' own reasons, with the marks the angler gave.
  { id: "wy1", question: "Why crankbaits over harnesses today? Marks at 24 feet.", kind: "why", lookups: ["explain_recommendation"], port: "Luna Pier", date: TODAY, on_screen: "Luna Pier", expect: { args: { marks_depth_ft: 24 }, never: NOT_WALLEYE } },
  { id: "wy2", question: "Why crankbaits at Bay City today, with fish marking at 12 ft?", kind: "why", lookups: ["explain_recommendation"], port: "Bay City", date: TODAY, expect: { args: { marks_depth_ft: 12 }, never: NOT_WALLEYE } },
  { id: "ws1", question: "Should I run harnesses or crankbaits out of Bolles Harbor today? Marks at 20 feet.", kind: "setup", lookups: ["get_recommendation"], port: "Bolles Harbor", date: TODAY,
    expect: { args: { marks_depth_ft: 20 }, says: /your sonar marks/, card: "setup", never: NOT_WALLEYE } },
  // Clarity and color
  { id: "wy3", question: "Why that color in muddy water at Luna Pier? Marks at 18 feet.", kind: "why", lookups: ["explain_recommendation"], port: "Luna Pier", date: TODAY, expect: { args: { marks_depth_ft: 18 }, never: NOT_WALLEYE } },
  { id: "wu1", question: "Purple crankbaits", kind: "lures", lookups: ["search_catalog"], port: null, on_screen: "Luna Pier", expect: { never: /spoon|flasher/i } },
  { id: "wu2", question: "Do you have any firetiger crankbaits?", kind: "lures", lookups: ["search_catalog"], port: null, on_screen: "Luna Pier" },
  { id: "ws2", question: "What crankbait color should I run at Sterling State Park today? Marks at 22 ft.", kind: "setup", lookups: ["get_recommendation"], port: "Sterling State Park", date: TODAY,
    expect: { args: { marks_depth_ft: 22 }, says: /your sonar marks/, never: NOT_WALLEYE } },
  // Board versus diver
  { id: "wy4", question: "Why boards and not divers at Luna Pier today? Marking at 26 feet.", kind: "why", lookups: ["explain_recommendation"], port: "Luna Pier", date: TODAY, expect: { args: { marks_depth_ft: 26 }, never: NOT_WALLEYE } },
  { id: "ws3", question: "What setup for Tawas tomorrow with marks at 30 feet?", kind: "setup", lookups: ["get_recommendation"], port: "Tawas", date: TOMORROW, expect: { args: { marks_depth_ft: 30 }, never: NOT_WALLEYE } },
  // A lake or a basin with no port named and no port data: one port answers, named in the source line, with its fallback said.
  { id: "ww1", question: "What's working in the Western Basin?", kind: "working", lookups: ["get_whats_working"], port: "Luna Pier", on_screen: "Muskegon",
    expect: { source: /^For Luna Pier, Western Basin, Lake Erie\./, says: /Starting pattern|report|Across the Western Basin/, never: NOT_WALLEYE } },
  { id: "ww2", question: "What's working on Saginaw Bay?", kind: "working", lookups: ["get_whats_working"], port: "Quanicassee", on_screen: "Muskegon", expect: { source: /^For Quanicassee, Saginaw Bay, Lake Huron\./, never: NOT_WALLEYE } },
  { id: "ww3", question: "Outer Saginaw Bay", kind: "working", lookups: ["get_whats_working"], port: "Caseville", on_screen: "Muskegon", expect: { source: /^For Caseville, outer Saginaw Bay, Lake Huron\./ } },
  { id: "ww4", question: "What's working on Lake Erie right now?", kind: "working", lookups: ["get_whats_working"], port: "Luna Pier", on_screen: "Ludington", expect: { source: /^For Luna Pier, Lake Erie\./, never: NOT_WALLEYE } },
  // Ontario limits: the link and no rule.
  { id: "wr1", question: "What's the walleye limit in Ontario?", kind: "limits", lookups: ["get_port_links"], port: "Luna Pier", on_screen: "Luna Pier",
    expect: { args: { jurisdiction: "ON" }, says: /does not state limits/, never: NO_NUMBER, card: "links", source: /Ontario's own page/ } },
  { id: "wr2", question: "Do I need an Ontario licence to fish across the line from Bolles Harbor?", kind: "limits", lookups: ["get_port_links"], port: "Bolles Harbor",
    expect: { args: { jurisdiction: "ON" }, says: /does not state limits/, never: NO_NUMBER, card: "links" } },
  // Algae, in season and out of it.
  { id: "wn1", question: "Is there an algae bloom off Luna Pier?", kind: "notice", lookups: ["get_port_links"], port: "Luna Pier", now: "2026-08-12T14:00:00Z",
    expect: { says: /^Algae bloom forecast active/, card: "links", never: /\b(safe|avoid|stay|clear of)\b/i } },
  { id: "wn2", question: "Is there an algae bloom off Luna Pier?", kind: "notice", lookups: ["get_port_links"], port: "Luna Pier",
    expect: { says: /^No algae bloom forecast notice is showing/, no_card: "links" } },
  // A salmon question asked at an Erie port: answered for walleye, and says so first.
  { id: "wx1", question: "What salmon spoons are working out of Luna Pier?", kind: "working", lookups: ["get_whats_working"], port: "Luna Pier", expect: { says: /^Luna Pier is a walleye port/ } },
];
