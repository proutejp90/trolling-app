import { describe, expect, it } from "vitest";
import { zoomSpread } from "@/lib/lure-zoom";

const look = { base_color: "blue", secondary_color: "silver", marking: null, finish_types: ["glow"] };
const trait = (extra: Partial<{ glow: boolean; uv: boolean; house_brand: boolean }> = {}) => ({ look, photo: null, glow: false, uv: false, house_brand: false, ...extra });

describe("zoomSpread", () => {
  it("keeps the spread's order, labels the first as the top pick and skips setups with no picture", () => {
    const items = zoomSpread([
      { rank: 1, finish_id: "a", finish_name: "Blue glow", lure_name: "Stickbait", lure_type: "plug", body_style: null },
      { rank: 2, finish_id: "x", finish_name: "No picture", lure_name: "Spoon", lure_type: "spoon" },
      { rank: 3, finish_id: "b", finish_name: "Green alewife", lure_name: "Stinger", lure_type: "spoon" },
    ], { a: trait({ glow: true, house_brand: true }), b: trait() });
    expect(items.map((i) => i.name)).toEqual(["Blue glow", "Green alewife"]);
    expect(items[0]!.kicker).toMatch(/top pick$/);
    expect(items[1]!.kicker).not.toMatch(/top pick/);
    expect(items[0]!.marks).toEqual(["Glow", "House brand"]);
    expect(items[1]!.lure).toMatch(/^Stinger · /);
  });
});
