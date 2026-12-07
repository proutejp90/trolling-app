import { describe, expect, it } from "vitest";
import { rules } from "../../../seed/rules";
import { BEHIND_BOARD, DELIVERY_METHODS, deliveryBoardOf, deliveryMethodOf, deliveryMethodsSupplied, deliverySchema, rodTypesFor, ruleSchema, undeliverableRules } from "../src";

describe("delivery (docs/LAKES-WALLEYE-SPEC.md, section 7)", () => {
  it("names the spec's seven methods", () => {
    expect([...DELIVERY_METHODS]).toEqual(["flat_line", "snap_weight", "inline_weight", "bottom_bouncer", "lead_core", "mini_diver", "downrigger"]);
  });

  it("every method is supplied by a walleye rod type, and the walleye rod types supply nothing else", () => {
    expect(deliveryMethodsSupplied("walleye")).toEqual([...DELIVERY_METHODS]);
  });

  it("every walleye rod, with every choice behind a board, has a method", () => {
    const { first, more } = rodTypesFor("walleye");
    for (const rod_type of [...first, ...more]) {
      const behinds = rod_type === "inline_board" || rod_type === "mast_board" ? BEHIND_BOARD.map((b) => b.value) : [null];
      for (const behind_board of behinds) expect(deliveryMethodOf({ rod_type, behind_board }), `${rod_type} ${behind_board}`).not.toBeNull();
    }
  });

  it("maps what is behind a board to its method, and a rod to its board", () => {
    expect(deliveryMethodOf({ rod_type: "inline_board", behind_board: "flat" })).toBe("flat_line");
    expect(deliveryMethodOf({ rod_type: "inline_board", behind_board: "snap_weight" })).toBe("snap_weight");
    expect(deliveryMethodOf({ rod_type: "mast_board", behind_board: "diving_weight" })).toBe("inline_weight");
    expect(deliveryMethodOf({ rod_type: "inline_board", behind_board: "jet_diver" })).toBe("mini_diver");
    expect(deliveryMethodOf({ rod_type: "inline_board", behind_board: "leadcore_segment" })).toBe("lead_core");
    expect(deliveryMethodOf({ rod_type: "bottom_bouncer" })).toBe("bottom_bouncer");
    expect(deliveryMethodOf({ rod_type: "copper" })).toBeNull();
    expect(deliveryBoardOf({ rod_type: "inline_board" })).toBe("inline");
    expect(deliveryBoardOf({ rod_type: "mast_board" })).toBe("mast");
    expect(deliveryBoardOf({ rod_type: "diver" })).toBe("none");
  });

  it("a delivery record needs a known method and keeps the rest empty until it is given", () => {
    expect(deliverySchema.parse({ delivery_method: "snap_weight", lead_ft: 50, weight_oz: 2 })).toEqual({
      delivery_method: "snap_weight", lead_ft: 50, weight_oz: 2, leadcore_colors: null, diver_model: null, diver_setting: null, board: null, board_position: null });
    expect(deliverySchema.safeParse({ delivery_method: "planer" }).success).toBe(false);
    expect(deliverySchema.safeParse({ delivery_method: "flat_line", board: "big" }).success).toBe(false);
  });

  it("no seeded rule names a delivery method that no rod type supplies", () => {
    expect(undeliverableRules(rules)).toEqual([]);
  });

  it("a rule that names such a method is caught, by the check and by the rule's own schema", () => {
    const rule = { ...rules[0]!, code: "R98" };
    expect(undeliverableRules([{ ...rule, recommend: { delivery_method: "snap_weight" } }])).toEqual([]);
    expect(undeliverableRules([{ ...rule, recommend: { delivery_method: "planer_mast" } }])).toEqual(["R98: planer_mast"]);
    expect(undeliverableRules([{ ...rule, recommend: { delivery_method: ["flat_line", "copper"] } }])).toEqual(["R98: copper"]);
    expect(ruleSchema.safeParse({ ...rule, recommend: { delivery_method: "planer_mast" } }).success).toBe(false);
    expect(ruleSchema.safeParse({ ...rule, recommend: { delivery_method: "bottom_bouncer" } }).success).toBe(true);
  });
});
