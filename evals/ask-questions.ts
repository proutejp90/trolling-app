/**
 * Ask Waypoint's eval set (docs/ASK-TERN.md, 8): 42 questions across the seven example types, asked on the autumn
 * replay fixtures with the clock at 2026-10-14 14:00 UTC (a Wednesday, 10 a.m. at the ports). Each says which
 * lookups the answer needs (all must be called), the port, and the date those lookups must be for. Graded by
 * scripts/run-ask-evals.mts against the real model, and by tests/ask-evals.db.test.ts against the keyword router.
 */
import type { LookupName } from "../src/server/ask/lookups";
import type { QuestionKind } from "../src/server/ask/answer";

export interface AskEval {
  id: string;
  question: string;
  kind: QuestionKind;
  /** Lookups the answer needs; every one must be in the plan. */
  lookups: LookupName[];
  /** The port the lookups must be for; null when none applies (a lure search). */
  port: string | null;
  /** The date a dated lookup must be for, YYYY-MM-DD; omitted when the question names none and today is meant. */
  date?: string;
  /** The port on screen (Home's port) when the question names none. */
  on_screen?: string;
  signed_in?: boolean;
}

export const ASK_NOW = "2026-10-14T14:00:00Z";
const TODAY = "2026-10-14", TOMORROW = "2026-10-15", SATURDAY = "2026-10-17", SUNDAY = "2026-10-18", FRIDAY = "2026-10-16";

export const ASK_EVALS: AskEval[] = [
  // What's working
  { id: "w1", question: "What's working out of Ludington right now?", kind: "working", lookups: ["get_whats_working", "get_conditions"], port: "Ludington", date: TODAY },
  { id: "w2", question: "What's working out of Muskegon?", kind: "working", lookups: ["get_whats_working"], port: "Muskegon" },
  { id: "w3", question: "What are they catching at Manistee this week?", kind: "working", lookups: ["get_whats_working"], port: "Manistee" },
  { id: "w4", question: "What's working here this week?", kind: "working", lookups: ["get_whats_working"], port: "Grand Haven", on_screen: "Grand Haven" },
  { id: "w5", question: "Any reports from Pentwater lately?", kind: "working", lookups: ["get_whats_working"], port: "Pentwater" },
  { id: "w6", question: "What depth are fish at off South Haven?", kind: "working", lookups: ["get_whats_working"], port: "South Haven" },
  // Conditions
  { id: "c1", question: "How's the water off Grand Haven tomorrow morning?", kind: "conditions", lookups: ["get_conditions"], port: "Grand Haven", date: TOMORROW },
  { id: "c2", question: "Where's the temperature break today?", kind: "conditions", lookups: ["get_conditions"], port: "Muskegon", date: TODAY, on_screen: "Muskegon" },
  { id: "c3", question: "Where's the break off Muskegon today?", kind: "conditions", lookups: ["get_conditions"], port: "Muskegon", date: TODAY },
  { id: "c4", question: "What's the surface temperature at Holland?", kind: "conditions", lookups: ["get_conditions"], port: "Holland", date: TODAY },
  { id: "c5", question: "How windy is it at St. Joseph Friday?", kind: "conditions", lookups: ["get_conditions"], port: "St. Joseph", date: FRIDAY },
  { id: "c6", question: "Where's the break?", kind: "conditions", lookups: ["get_conditions"], port: "Ludington", date: TODAY, on_screen: "Ludington" },
  // Is it fishable
  { id: "f1", question: "Is it fishable Saturday out of Muskegon?", kind: "fishable", lookups: ["get_conditions"], port: "Muskegon", date: SATURDAY },
  { id: "f2", question: "Is it fishable tomorrow?", kind: "fishable", lookups: ["get_conditions"], port: "Ludington", date: TOMORROW, on_screen: "Ludington" },
  { id: "f3", question: "Can I get out of Holland Sunday morning?", kind: "fishable", lookups: ["get_conditions"], port: "Holland", date: SUNDAY },
  { id: "f4", question: "How big are the waves at Manistee today?", kind: "fishable", lookups: ["get_conditions"], port: "Manistee", date: TODAY },
  { id: "f5", question: "Is the lake too rough at Frankfort tomorrow evening?", kind: "fishable", lookups: ["get_conditions"], port: "Frankfort", date: TOMORROW },
  { id: "f6", question: "Is it fishable Saturday?", kind: "fishable", lookups: ["get_conditions"], port: "Grand Haven", date: SATURDAY, on_screen: "Grand Haven" },
  // My log
  { id: "l1", question: "What worked for me in August around 80 feet?", kind: "log", lookups: ["get_my_log"], port: null, signed_in: true },
  { id: "l2", question: "What worked for me in August?", kind: "log", lookups: ["get_my_log"], port: null, signed_in: true },
  { id: "l3", question: "Show my log for spoons", kind: "log", lookups: ["get_my_log"], port: null, signed_in: true },
  { id: "l4", question: "What have I caught at Ludington?", kind: "log", lookups: ["get_my_log"], port: null, signed_in: true },
  { id: "l5", question: "What worked for me last July?", kind: "log", lookups: ["get_my_log"], port: null, signed_in: true },
  { id: "l6", question: "What worked for me in August?", kind: "log", lookups: [], port: null, signed_in: false },
  // Why
  { id: "y1", question: "Why spoons over flies today?", kind: "why", lookups: ["explain_recommendation"], port: "Muskegon", date: TODAY, on_screen: "Muskegon" },
  { id: "y2", question: "Why spoons today?", kind: "why", lookups: ["explain_recommendation"], port: "Muskegon", date: TODAY, on_screen: "Muskegon" },
  { id: "y3", question: "Why this setup at Grand Haven today?", kind: "why", lookups: ["explain_recommendation"], port: "Grand Haven", date: TODAY },
  { id: "y4", question: "Why plugs at Holland tomorrow?", kind: "why", lookups: ["explain_recommendation"], port: "Holland", date: TOMORROW },
  { id: "y5", question: "Why is the setup so deep today?", kind: "why", lookups: ["explain_recommendation"], port: "Muskegon", date: TODAY, on_screen: "Muskegon" },
  { id: "y6", question: "Why not meat rigs out of South Haven?", kind: "why", lookups: ["explain_recommendation"], port: "South Haven", date: TODAY },
  // Lures
  { id: "u1", question: "Green glow flashers", kind: "lures", lookups: ["search_catalog"], port: null },
  { id: "u2", question: "Magnum spoon", kind: "lures", lookups: ["search_catalog"], port: null },
  { id: "u3", question: "Do you have any UV blue spoons?", kind: "lures", lookups: ["search_catalog"], port: null },
  { id: "u4", question: "Show me glow flies", kind: "lures", lookups: ["search_catalog"], port: null },
  { id: "u5", question: "Ladderback", kind: "lures", lookups: ["search_catalog"], port: null },
  { id: "u6", question: "Meat rig heads in green", kind: "lures", lookups: ["search_catalog"], port: null },
  // Setup
  { id: "s1", question: "What should I run at Muskegon today?", kind: "setup", lookups: ["get_recommendation"], port: "Muskegon", date: TODAY },
  { id: "s2", question: "What setup for Grand Haven tomorrow?", kind: "setup", lookups: ["get_recommendation"], port: "Grand Haven", date: TOMORROW },
  { id: "s3", question: "How fast should I troll at Holland?", kind: "setup", lookups: ["get_recommendation"], port: "Holland", date: TODAY },
  { id: "s4", question: "What lures for Saturday?", kind: "setup", lookups: ["get_recommendation"], port: "Muskegon", date: SATURDAY, on_screen: "Muskegon" },
  { id: "s5", question: "What should I run for brown trout at St. Joseph?", kind: "setup", lookups: ["get_recommendation"], port: "St. Joseph", date: TODAY },
  { id: "s6", question: "Best setup out of Frankfort this morning?", kind: "setup", lookups: ["get_recommendation"], port: "Frankfort", date: TODAY },
];
