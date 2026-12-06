/** docs/LAKES-WALLEYE-SPEC.md, section 8: a wave is steep when its height in feet is more than half its period in seconds. The app describes it and rates nothing. */
import { describe, expect, it } from "vitest";
import { chopLine, isSteep, steepestHour } from "@/lib/wave-chop";

describe("wave chop", () => {
  it("steep is height in feet over half the period in seconds", () => {
    expect(isSteep(2, 3)).toBe(true);
    expect(isSteep(2, 4)).toBe(false);
    expect(isSteep(2, 5)).toBe(false);
    expect(isSteep(2, null)).toBe(false);
    expect(isSteep(2, 0)).toBe(false);
  });

  it("says the height, the period and the reason, in the spec's words", () => {
    expect(chopLine(2, 3, 1.5)).toBe("2 ft at 3 seconds: short, steep chop");
    expect(chopLine(2.5, 3.4, 2)).toBe("2.5 ft at 3.4 seconds: short, steep chop");
    expect(chopLine(1, 1, 1.5)).toBe(null); // steep, but under the height the port's water makes matter
    expect(chopLine(3, 7, 1.5)).toBe(null); // tall, not steep
    expect(chopLine(2, null, 1.5)).toBe(null);
  });

  it("the same wave is described at a shallow-water port and not at one with a higher floor", () => {
    expect(chopLine(1.8, 3, 1.5)).not.toBe(null);
    expect(chopLine(1.8, 3, 2)).toBe(null);
  });

  it("never rates the day", () => {
    expect(chopLine(6, 4, 1.5)).not.toMatch(/caution|fishable|safe|danger|rough|stay|go\b/i);
  });

  it("picks the tallest steep hour of a forecast, the earliest when two tie", () => {
    const hours = [
      { valid_at: "2026-10-14T12:00:00Z", height_ft: 2, period_s: 3 },
      { valid_at: "2026-10-14T13:00:00Z", height_ft: 3, period_s: 4 },
      { valid_at: "2026-10-14T14:00:00Z", height_ft: 3, period_s: 4 },
      { valid_at: "2026-10-14T15:00:00Z", height_ft: 4, period_s: 9 },
    ];
    expect(steepestHour(hours, 1.5)).toEqual({ valid_at: "2026-10-14T13:00:00Z", text: "3 ft at 4 seconds: short, steep chop" });
    expect(steepestHour(hours, 3.5)).toBe(null);
    expect(steepestHour([], 1.5)).toBe(null);
  });
});
