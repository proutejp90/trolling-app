/**
 * How a lure gets to depth (docs/LAKES-WALLEYE-SPEC.md, section 7). A logged pass and a recommended line carry the
 * same record. Every delivery method is one a walleye rod type supplies (section 6); a rule that names a method no
 * rod type supplies is refused.
 */
import { z } from "zod";
import { DELIVERY_METHODS } from "./schema";
import { BEHIND_BOARD, rodTypesFor, type BehindBoard, type RodRow, type RodType, type SetupTarget } from "./rods";

export type DeliveryMethod = (typeof DELIVERY_METHODS)[number];
export const DELIVERY_BOARDS = ["none", "inline", "mast"] as const;
export const BOARD_POSITIONS = ["outside", "middle", "inside"] as const;

export const deliverySchema = z.object({
  delivery_method: z.enum(DELIVERY_METHODS),
  /** Feet of line from the lure to the weight, the board or the rod tip. */
  lead_ft: z.number().min(0).max(1000).nullable().default(null),
  weight_oz: z.number().min(0).max(64).nullable().default(null),
  leadcore_colors: z.number().min(0).max(10).nullable().default(null),
  diver_model: z.string().trim().min(1).max(60).nullable().default(null),
  diver_setting: z.number().min(0).max(10).nullable().default(null),
  board: z.enum(DELIVERY_BOARDS).nullable().default(null),
  board_position: z.enum(BOARD_POSITIONS).nullable().default(null),
}).strict();
export type Delivery = z.infer<typeof deliverySchema>;
/** The record's fields, as a pass's columns are named. */
export const DELIVERY_FIELDS = ["delivery_method", "lead_ft", "weight_oz", "leadcore_colors", "diver_model", "diver_setting", "board", "board_position"] as const;

const BEHIND: Record<BehindBoard, DeliveryMethod> = { flat: "flat_line", snap_weight: "snap_weight", diving_weight: "inline_weight", jet_diver: "mini_diver", leadcore_segment: "lead_core" };
const BY_ROD: Partial<Record<RodType, DeliveryMethod>> = { downrigger: "downrigger", diver: "mini_diver", flat_line: "flat_line", bottom_bouncer: "bottom_bouncer", lead_core: "lead_core" };

/** The method a rod delivers its lure by; null for a salmon rod with no walleye method (a copper, a slide diver). */
export function deliveryMethodOf(rod: Pick<RodRow, "rod_type" | "behind_board">): DeliveryMethod | null {
  if (rod.rod_type === "inline_board" || rod.rod_type === "mast_board") return BEHIND[rod.behind_board ?? "flat"];
  return BY_ROD[rod.rod_type] ?? null;
}
/** The board a rod's line runs off. */
export const deliveryBoardOf = (rod: Pick<RodRow, "rod_type">): (typeof DELIVERY_BOARDS)[number] => (rod.rod_type === "inline_board" ? "inline" : rod.rod_type === "mast_board" ? "mast" : "none");

/** Every method the rod types offered for a target can supply. */
export function deliveryMethodsSupplied(target: SetupTarget = "walleye"): DeliveryMethod[] {
  const { first, more } = rodTypesFor(target), out = new Set<DeliveryMethod>();
  for (const rod_type of [...first, ...more]) {
    const behinds: (BehindBoard | null)[] = rod_type === "inline_board" || rod_type === "mast_board" ? BEHIND_BOARD.map((b) => b.value) : [null];
    for (const behind_board of behinds) { const m = deliveryMethodOf({ rod_type, behind_board }); if (m) out.add(m); }
  }
  return DELIVERY_METHODS.filter((m) => out.has(m));
}

/** Rules that name a delivery method no walleye rod type supplies, or one that is not a method at all: "W03: planer_mast". */
export function undeliverableRules(rules: readonly { code: string; recommend: Record<string, unknown> }[]): string[] {
  const supplied: readonly string[] = deliveryMethodsSupplied("walleye");
  return rules.flatMap((r) => {
    const named = r.recommend.delivery_method;
    if (named === undefined || named === null) return [];
    const list = Array.isArray(named) ? named : [named];
    return list.filter((m) => typeof m !== "string" || !supplied.includes(m)).map((m) => `${r.code}: ${String(m)}`);
  });
}
