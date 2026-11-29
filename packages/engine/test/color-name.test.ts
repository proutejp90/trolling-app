/** The color-name parser against the build spec's fixtures. Every row is a real listed name. */
import { describe, expect, it } from "vitest";
import { parseColorName, type KnownPattern } from "../src/color-name";

const patterns: KnownPattern[] = [
  { canonical_name: "Wonderbread", aliases: ["Wonder Bread"] },
  { canonical_name: "NBK", aliases: ["Natural Born Killer"] },
  { canonical_name: "Bloody Nose", aliases: [] },
  { canonical_name: "Kevorkian", aliases: [] },
];
const parse = (raw: string, type: Parameters<typeof parseColorName>[1] = "spoon") => parseColorName(raw, type, patterns);

describe("spec fixtures", () => {
  it("42nd Spoon-Gold Back", () => {
    expect(parse("42nd Spoon-Gold Back")).toMatchObject({ pattern_name: "42nd Spoon", back: "gold", finish_types: [], base_color: null });
  });
  it("Caramel Dolphin Double UV", () => {
    expect(parse("Caramel Dolphin Double UV")).toMatchObject({ family: "Dolphin", pattern_name: "Caramel Dolphin", finish_types: ["uv"], finish_strength: "double" });
  });
  it("Super Glow Hot Dolphin-Blue", () => {
    const p = parse("Super Glow Hot Dolphin-Blue");
    expect(p).toMatchObject({ finish_strength: "super", family: "Dolphin", base_color: "blue", pattern_name: "Hot Dolphin", parse_status: "parsed" });
    expect([...p.finish_types].sort()).toEqual(["fluorescent", "glow"]);
  });
  it("Purple Glow-Black Ladder", () => {
    expect(parse("Purple Glow-Black Ladder")).toMatchObject({ base_color: "purple", finish_types: ["glow"], marking: "ladder", pattern_name: null, parse_status: "parsed" });
  });
  it("Exclusive Color - NBK-Orange Back", () => {
    expect(parse("Exclusive Color - NBK-Orange Back")).toMatchObject({ edition: "exclusive", pattern_name: "NBK", pattern: "NBK", back: "orange" });
  });
  it("Glow Bloody Nose", () => {
    expect(parse("Glow Bloody Nose")).toMatchObject({ finish_types: ["glow"], finish_strength: "standard", pattern_name: "Bloody Nose", pattern: "Bloody Nose" });
  });
  it("Double Glow Black Ladder (plug)", () => {
    expect(parse("Double Glow Black Ladder", "plug")).toMatchObject({ finish_types: ["glow"], finish_strength: "double", marking: "ladder", base_color: null });
  });
  it("Glow Green Lightning (plug)", () => {
    expect(parse("Glow Green Lightning", "plug")).toMatchObject({ finish_types: ["glow"], base_color: "green", marking: "lightning" });
  });
  it("Glow Blue Spatter Back (plug)", () => {
    expect(parse("Glow Blue Spatter Back", "plug")).toMatchObject({ finish_types: ["glow"], base_color: "blue", marking: "spatter", back: null });
  });
  it("Silver Hammered Kevorkian", () => {
    expect(parse("Silver Hammered Kevorkian")).toMatchObject({ back: "silver", finish_types: ["hammered"], pattern_name: "Kevorkian", pattern: "Kevorkian" });
  });
  it("Chrome/Crushed Glow (attractor)", () => {
    const p = parse("Chrome/Crushed Glow", "attractor");
    expect(p.blade_color?.toLowerCase()).toBe("chrome");
    expect(p.tape?.toLowerCase()).toBe("crushed glow");
    expect(p.tape_texture).toBe("crush");
    expect([...p.finish_types].sort()).toEqual(["chrome", "glow"]);
  });
  it("NBK-Mountain Dew Chrome (attractor)", () => {
    expect(parse("NBK-Mountain Dew Chrome", "attractor")).toMatchObject({ blade_color: "NBK", pattern: "NBK", tape: "Mountain Dew", finish_types: ["chrome"] });
  });
  it("Limited Edition - UV Alewife (attractor)", () => {
    expect(parse("Limited Edition - UV Alewife", "attractor")).toMatchObject({ edition: "limited", finish_types: ["uv"], family: "Alewife", blade_color: null, tape: null });
  });
  it("Wonder Bread, by alias", () => {
    expect(parse("Wonder Bread")).toMatchObject({ pattern_name: "Wonder Bread", pattern: "Wonderbread" });
    expect(parse("wonder-bread").pattern).toBe("Wonderbread");
    expect(parse("WONDERBREAD").pattern).toBe("Wonderbread");
  });
  it("Mongolian Beef: no base color, so it goes to review", () => {
    expect(parse("Mongolian Beef")).toMatchObject({ pattern_name: "Mongolian Beef", pattern: null, base_color: null, parse_status: "needs_review" });
  });
});

describe("what the parser will not do", () => {
  it("never guesses a base color from a pattern name", () => {
    for (const name of ["Bloody Nose", "Wonder Bread", "Kevorkian", "NBK", "Mountain Dew", "Caramel Dolphin"]) expect(parse(name).base_color, name).toBeNull();
  });
  it("keeps the maker's name exactly as printed", () => {
    const raw = "  Exclusive Color - NBK-Orange Back ";
    expect(parse(raw).raw).toBe(raw);
  });
  it("reads the other finish and marking words in the table", () => {
    expect(parse("Everglo Frog").finish_types).toEqual(["glow"]);
    expect(parse("XUV Jeans")).toMatchObject({ finish_types: ["uv"], family: "Jeans" });
    expect(parse("Super UV Goby")).toMatchObject({ finish_types: ["uv"], finish_strength: "super", family: "Goby" });
    expect(parse("Holographic Green Dots")).toMatchObject({ finish_types: ["holographic"], base_color: "green", marking: "dots" });
    expect(parse("Super Pearl Splatter")).toMatchObject({ finish_types: ["pearl"], marking: "spatter" });
    expect(parse("Fluorescent Orange Ladderback")).toMatchObject({ finish_types: ["fluorescent"], base_color: "orange", marking: "ladder" });
    expect(parse("Chrome Blue Stripe").finish_types).toEqual(["chrome"]);
  });
  it("a color that is part of a family pattern's name stays in the name, and is still the stated color", () => {
    expect(parse("Blue Dolphin")).toMatchObject({ family: "Dolphin", pattern_name: "Blue Dolphin", base_color: "blue" });
    expect(parse("UV Green Dolphin")).toMatchObject({ pattern_name: "Green Dolphin", base_color: "green", finish_types: ["uv"] });
  });
  it("an empty or odd name comes back for review, not as an error", () => {
    expect(parse("")).toMatchObject({ pattern_name: null, parse_status: "needs_review" });
    expect(parse(" - / ")).toMatchObject({ parse_status: "needs_review" });
  });
});
