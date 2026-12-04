/** The top bar's light for the conditions (DECISIONS, Dec 2026: the lake model is judged by its own limit). */
import { describe, expect, it } from "vitest";
import { conditionsLight, mostSerious, STATUS_WORD } from "@/lib/status";

const base = { is_today: true, stale_hours: 6, model_stale_hours: 12 };

describe("conditionsLight", () => {
  it("a buoy reading is Live up to the stale limit, Stale past it", () => {
    expect(conditionsLight({ ...base, level: 2, age_minutes: 45 })).toBe("live");
    expect(conditionsLight({ ...base, level: 1, age_minutes: 360 })).toBe("live");
    expect(conditionsLight({ ...base, level: 1, age_minutes: 361 })).toBe("stale");
  });

  it("the lake model says Lake model, not Live, and is not Stale at the buoys' 6 hours", () => {
    // A run lands about 3.5 h old and the next lands 6 h later: 9.5 h is a model working as it should.
    expect(conditionsLight({ ...base, level: "1m", age_minutes: 9.5 * 60 })).toBe("model");
    expect(conditionsLight({ ...base, level: "1m", age_minutes: 12 * 60 })).toBe("model");
  });

  it("the lake model is Stale only past its own limit", () => {
    expect(conditionsLight({ ...base, level: "1m", age_minutes: 13.5 * 60 })).toBe("stale");
  });

  it("no light on another day, or with nothing measured or modeled", () => {
    expect(conditionsLight({ ...base, is_today: false, level: 2, age_minutes: 45 })).toBeNull();
    expect(conditionsLight({ ...base, level: 5, age_minutes: null })).toBeNull();
  });

  it("Lake model has its own word, and is less serious than Stale", () => {
    expect(STATUS_WORD.model).toBe("Lake model");
    expect(mostSerious(["model", "stale"])).toBe("stale");
    expect(mostSerious(["model", "live"])).toBe("model");
  });
});
