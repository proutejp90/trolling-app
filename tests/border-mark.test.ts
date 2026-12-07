import { describe, expect, it } from "vitest";
import { against, ontarioMark } from "@/lib/border";
import { ONTARIO_LINE } from "@/lib/border-lines";
import { frameFor, MICHIGAN_LAKE } from "@/lib/lake-geo";

describe("the Ontario line on the lake map (docs/LAKES-WALLEYE-SPEC.md, 9)", () => {
  const erie = { id: "erie", name: "Lake Erie", bounds: { south: 41.3, north: 42.95, west: -83.6, east: -78.8 } };
  it("is a single open path inside Lake Erie's card, with its label on the Ontario side", () => {
    const f = frameFor(erie), mark = ontarioMark(erie, f.project, f)!;
    expect(mark.d.startsWith("M")).toBe(true);
    expect(mark.d).not.toContain("Z");
    expect(mark.d.split(" L").length).toBeGreaterThan(20);
    // The label sits on Ontario's side of the line, inside the card.
    const where = f.unproject(mark.label.x + 22, mark.label.y);
    expect(against(where, ONTARIO_LINE).side.code).toBe("ON");
    expect(mark.label.x).toBeGreaterThan(0);
    expect(mark.label.x).toBeLessThan(f.width - 40);
    expect(mark.label.y).toBeGreaterThan(0);
    expect(mark.label.y).toBeLessThan(f.height);
  });
  it("is not drawn on Lake Michigan", () => {
    const f = frameFor(MICHIGAN_LAKE);
    expect(ontarioMark(MICHIGAN_LAKE, f.project, f)).toBeNull();
  });
});
