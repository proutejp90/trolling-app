import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { colorSummary, nameColorDisagreements, planCatalog } from "../src/server/jobs/catalog-seed";
import { mergeBaseColors, ownPatternName, parseCsv, readRows, type BaseColorRow } from "../src/server/jobs/base-colors";

const catalog = JSON.parse(readFileSync("seed/catalog/catalog.json", "utf8"));
const rows = readRows(readFileSync("seed/catalog/base_colors_proposed.csv", "utf8"));

const file = () => ({
  approved: { by: "owner", on: "2026-11-30" },
  patterns: [{ name: "Wonderbread" }, { name: "Black Ladder" }],
  makers: [
    { name: "A", models: [{ name: "Spoon", lure_type: "spoon", colorways: [{ name: "Wonderbread", pattern: "Wonderbread" }, { name: "Plain Thing" }, { name: "Mystery" }] }] },
    { name: "B", models: [{ name: "Spoon", lure_type: "spoon", colorways: [{ name: "WB UV", pattern: "Wonderbread" }, { name: "Black Ladder Glo Green", pattern: "Black Ladder" }] }] },
  ],
});
const row = (maker: string, color: string, shared: string, base: string, secondary = "", approved = ""): BaseColorRow =>
  ({ maker, model: "Spoon", maker_color_name: color, shared_pattern: shared, base_color: base, secondary_color: secondary, confidence: "high", basis: "photo", note: "", approved });
const sample = (): BaseColorRow[] => [
  row("A", "Wonderbread", "Wonderbread", "white", "pink"), row("B", "WB UV", "Wonderbread", "white", "purple"),
  row("A", "Plain Thing", "", "gold"), row("A", "Mystery", "", ""), row("B", "Black Ladder Glo Green", "Black Ladder", "green", "black"),
];

describe("parseCsv", () => {
  it("reads quoted fields with commas, doubled quotes and line breaks", () => {
    expect(parseCsv('a,b,c\n1,"two, three","say ""hi""\nthere"\r\n4,,6\n')).toEqual([
      { a: "1", b: "two, three", c: 'say "hi"\nthere' }, { a: "4", b: "", c: "6" },
    ]);
  });
});

describe("mergeBaseColors", () => {
  it("gives a shared pattern one base color, and every maker's version uses it", () => {
    const out = mergeBaseColors(file(), sample());
    expect(out.problems).toEqual([]);
    expect(out.file.patterns!.find((p) => p.name === "Wonderbread")).toMatchObject({ base_color: "white", secondary_color: "pink", review: "needs_review" });
    const colorways = out.file.makers.flatMap((m) => m.models.flatMap((x) => x.colorways ?? []));
    expect(colorways.filter((c) => c.pattern === "Wonderbread").map((c) => c.name)).toEqual(["Wonderbread", "WB UV"]);
    expect(out.notes.some((n) => n.startsWith("Wonderbread: the makers' versions differ in their second color"))).toBe(true);
  });
  it("gives a color with no shared pattern a pattern of its own, and a blank row none", () => {
    const out = mergeBaseColors(file(), sample());
    expect(out.file.patterns!.find((p) => p.name === ownPatternName("A", "Plain Thing"))).toMatchObject({ base_color: "gold", review: "needs_review" });
    const a = out.file.makers[0]!.models[0]!.colorways!;
    expect(a.find((c) => c.name === "Plain Thing")!.pattern).toBe("A Plain Thing");
    expect(a.find((c) => c.name === "Mystery")!.pattern).toBeUndefined();
    expect(out.counts).toEqual({ shared_patterns: 1, own_patterns: 2, approved: 0, blank: 1 });
  });
  it("files Black Ladder as a marking, not a shared pattern", () => {
    const out = mergeBaseColors(file(), sample());
    expect(out.file.patterns!.some((p) => p.name === "Black Ladder")).toBe(false);
    expect(out.file.patterns!.find((p) => p.name === "B Black Ladder Glo Green")).toMatchObject({ base_color: "green", secondary_color: "black", marking: "ladder" });
  });
  it("refuses a pattern with two base colors, and changes nothing", () => {
    const bad = sample(); bad[1] = row("B", "WB UV", "Wonderbread", "blue");
    const out = mergeBaseColors(file(), bad);
    expect(out.problems).toEqual(["The pattern Wonderbread is given two base colors (white and blue). One pattern takes one base color."]);
    expect(out.file).toEqual(file());
  });
  it("refuses a row for a color the file does not have, or a color that is not on the list", () => {
    const out = mergeBaseColors(file(), [...sample(), row("A", "Ghost", "", "teal")]);
    expect(out.problems).toEqual(["A, Spoon, Ghost is not in the catalog file.", "A, Spoon, Ghost: teal is not one of the catalog's base colors."]);
  });
  it("approves a pattern only when every row for it says yes", () => {
    const some = sample(); some[0]!.approved = "yes";
    expect(mergeBaseColors(file(), some).file.patterns!.find((p) => p.name === "Wonderbread")!.review).toBe("needs_review");
    some[1]!.approved = "yes";
    expect(mergeBaseColors(file(), some).file.patterns!.find((p) => p.name === "Wonderbread")!.review).toBe("approved");
  });
});

describe("the catalog file with the proposed base colors", () => {
  const merged = mergeBaseColors(catalog, rows);
  const plan = planCatalog(catalog);
  it("is what the CSV gives: rerunning the merge changes nothing", () => {
    expect(merged.problems).toEqual([]);
    expect(merged.file).toEqual(catalog);
  });
  it("gives every color with a proposed base color a pattern with that base, and the blank ones none", () => {
    expect(plan.problems).toEqual([]);
    const pattern = new Map(plan.patterns.map((p) => [p.canonical_name, p]));
    for (const r of rows) {
      const c = plan.colorways.find((x) => x.maker === r.maker && x.model === r.model && x.maker_color_name === r.maker_color_name)!;
      const base = c.pattern ? pattern.get(c.pattern)?.base_color ?? null : null;
      // MOONGOOSE has no row color but is filed under the shared Mongoose pattern, so it takes that pattern's.
      if (r.base_color) expect(base, `${r.maker} ${r.maker_color_name}`).toBe(r.base_color);
      else if (r.shared_pattern) expect(base).toBe(pattern.get(r.shared_pattern)!.base_color);
      else expect(base, `${r.maker} ${r.maker_color_name}`).toBeNull();
    }
  });
  it("has every pattern approved by the owner, so all but the five blank colors can be recommended", () => {
    expect(rows.every((r) => r.approved === "yes")).toBe(true);
    // The salmon catalog's patterns are approved, and so, since, are the trout ones (tests/trout-catalog.test.ts).
    const salmon = new Set(rows.map((r) => r.shared_pattern || ownPatternName(r.maker, r.maker_color_name)));
    expect(plan.patterns.filter((p) => p.base_color && salmon.has(p.canonical_name)).every((p) => p.review_status === "reviewed")).toBe(true);
    // The flashers, flies and meat rigs of 2 December add 350 colours with no base colour yet: 166 stand on a plain
    // colour word in the name, 184 have none (tests/flies-meat-catalog.test.ts).
    // The walleye lures of 7 December add 411 more, none with a base colour of its own: 139 stand on a plain colour word
    // in the name or share an approved pattern's name, 272 have none (tests/walleye-catalog.test.ts). None is on a screen yet.
    expect(colorSummary(plan)).toEqual({ patterns_approved: 250, patterns_proposed: 0, colors_blank: 5 + 184 + 272, colors_proposed: 0, colors_recommendable: 294 + 166 + 139 });
  });
  it("lists the colors whose name's color word differs from the pattern's", () => {
    // The last five are walleye Silver Streak Jr. and Mini colours that share a salmon pattern's name.
    expect(nameColorDisagreements(plan).map((d) => d.color)).toEqual(["Blue Leopard Double UV", "Chrome-Green Dots", "Gold 42nd", "White XUV Green Jeans", "Black Fin Tuna", "RED DOT GLO WHITE",
      "Copper Greasy Chicken", "Purple Greasy Chicken", "Copper Blueberry Muffin", "Copper Greasy Chicken", "Purple Greasy Chicken"]);
  });
});
