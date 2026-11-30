/** The catalog review queue (docs/ACCOUNTS-PRIVACY.md, "Grow the catalog"): typed lures gathered without naming anyone. */
import { describe, expect, it } from "vitest";
import { gatherSubmissions, submissionKey, type TypedLure } from "../src/server/jobs/combined";

const typed = (angler: string, name: string, over: Partial<TypedLure> = {}): TypedLure => ({ angler, lure_type: "spoon", name, size: null, color: null, ...over });

describe("gatherSubmissions", () => {
  it("meets two anglers who typed the same lure in different case and spacing, and counts passes and anglers", () => {
    const rows = gatherSubmissions([typed("a", "Northern King NK28"), typed("a", "northern king  nk28"), typed("b", " Northern King NK28 ")]);
    expect(rows).toEqual([{ key: submissionKey("spoon", "Northern King NK28", null, null), raw_name: "Northern King NK28", lure_type: "spoon", size_text: null, color_text: null, times_logged: 3, anglers: 2 }]);
  });
  it("keeps a different size, colour or lure type apart, and shows the spelling most anglers used", () => {
    const rows = gatherSubmissions([
      typed("a", "Stinger", { size: "Stingray" }), typed("b", "Stinger", { size: "Magnum" }), typed("c", "Stinger", { lure_type: "plug" }),
      typed("d", "Dreamweaver SS", { color: "Blue Dolphin" }), typed("e", "dreamweaver ss", { color: "blue dolphin" }), typed("f", "dreamweaver ss", { color: "Blue  Dolphin" }),
    ]);
    expect(rows).toHaveLength(4);
    expect(rows.find((r) => r.color_text)!).toMatchObject({ raw_name: "dreamweaver ss", anglers: 3 });
  });
  it("ranks lures logged by more anglers first, and no row names an angler", () => {
    const rows = gatherSubmissions([typed("a", "Rare One"), typed("a", "Rare One"), typed("a", "Rare One"), typed("b", "Common"), typed("c", "Common")]);
    expect(rows.map((r) => r.raw_name)).toEqual(["Common", "Rare One"]);
    for (const r of rows) expect(Object.keys(r).sort()).toEqual(["anglers", "color_text", "key", "lure_type", "raw_name", "size_text", "times_logged"]);
  });
});
