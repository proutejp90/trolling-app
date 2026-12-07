/**
 * How to run it / If nothing bites, one tip at a time (docs/HOME-DETAILS.md, 4): each tip rule's topic word and its
 * icon. A test fails when a tip rule in seed/rules.ts has none.
 */
import { Anchor, Cable, CalendarDays, Fish, Gauge, Lightbulb, Sailboat, Thermometer, Waves, type LucideIcon } from "lucide-react";

export interface TipTopic { topic: string; icon: LucideIcon }

export const TIP_TOPIC: Record<string, TipTopic> = {
  R19: { topic: "Speed", icon: Gauge },
  P12: { topic: "Lures", icon: Fish },
  C05: { topic: "Spread", icon: Sailboat },
  C06: { topic: "Water", icon: Thermometer },
  C07: { topic: "Leaders", icon: Cable },
  C08: { topic: "Speed", icon: Gauge },
  B06: { topic: "Warm water", icon: Waves },
  B09: { topic: "From shore", icon: Anchor },
  B18: { topic: "Boards", icon: Sailboat },
  L04: { topic: "Water", icon: Thermometer },
  L07: { topic: "Speed", icon: Gauge },
  L08: { topic: "Season", icon: CalendarDays },
  W17: { topic: "Leaders", icon: Cable },
  W18: { topic: "Boards", icon: Sailboat },
  W19: { topic: "Season", icon: CalendarDays },
};

export const tipTopic = (code: string): TipTopic => TIP_TOPIC[code] ?? { topic: "Tip", icon: Lightbulb };

/** A tip's first sentence is its headline; the rest is the detail. A full stop inside a number does not end it. */
export function splitTip(text: string): { head: string; detail: string | null } {
  const at = text.search(/\.\s/);
  if (at < 0) return { head: text.trim(), detail: null };
  const rest = text.slice(at + 1).trim();
  return { head: text.slice(0, at + 1).trim(), detail: rest || null };
}
