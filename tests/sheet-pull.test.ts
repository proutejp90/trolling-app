import { describe, expect, it } from "vitest";
import { PULL_SLOP_PX, pullCloses, pullStarts } from "../src/lib/sheet-pull";

describe("pulling a bottom sheet down from anywhere on it", () => {
  it("waits until the finger has moved past the slop", () => {
    expect(pullStarts({ dx: 0, dy: PULL_SLOP_PX - 1, scrolled: false })).toBe("wait");
    expect(pullStarts({ dx: 2, dy: 1, scrolled: false })).toBe("wait");
  });

  it("starts on a downward move when the content is at its top", () => {
    expect(pullStarts({ dx: 0, dy: PULL_SLOP_PX, scrolled: false })).toBe("pull");
    expect(pullStarts({ dx: 4, dy: 20, scrolled: false })).toBe("pull");
  });

  it("leaves the content to scroll when it is scrolled down, or the finger moves up", () => {
    expect(pullStarts({ dx: 0, dy: 30, scrolled: true })).toBe("leave");
    expect(pullStarts({ dx: 0, dy: -30, scrolled: false })).toBe("leave");
  });

  it("leaves a sideways swipe alone, so a row that scrolls across still scrolls", () => {
    expect(pullStarts({ dx: 30, dy: 10, scrolled: false })).toBe("leave");
    expect(pullStarts({ dx: -20, dy: 20, scrolled: false })).toBe("pull");
  });

  it("closes past 30% of the sheet's height, or on a quick flick of a real distance (docs/MOTION-SPEC.md)", () => {
    expect(pullCloses({ dy: 121, height: 400, ms: 1000 })).toBe(true);
    expect(pullCloses({ dy: 119, height: 400, ms: 1000 })).toBe(false);
    expect(pullCloses({ dy: 64, height: 800, ms: 80 })).toBe(true);
    // A short nudge settles back, however quick.
    expect(pullCloses({ dy: 40, height: 800, ms: 20 })).toBe(false);
    expect(pullCloses({ dy: 0, height: 400, ms: 0 })).toBe(false);
  });
});
