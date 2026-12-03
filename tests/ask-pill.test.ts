/** The Ask Waypoint pill steps out of the way while the angler scrolls down (docs/MOBILE-POLISH.md, 5). */
import { describe, expect, it } from "vitest";
import { pillAfterScroll } from "../src/lib/ask";

describe("the Ask Waypoint pill and scrolling", () => {
  it("tucks away when scrolling down, comes back when scrolling up", () => {
    expect(pillAfterScroll(200, 260, true)).toBe(false);
    expect(pillAfterScroll(260, 200, false)).toBe(true);
  });
  it("ignores a jitter of a few pixels either way", () => {
    expect(pillAfterScroll(200, 203, true)).toBe(true);
    expect(pillAfterScroll(200, 197, false)).toBe(false);
  });
  it("always shows near the top of the page", () => {
    expect(pillAfterScroll(40, 70, false)).toBe(true);
  });
});
