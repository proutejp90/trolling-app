/** The top bar's light answers one question: is today's data up to date? (DECISIONS, Dec 2026: fresh or not.) */
import { describe, expect, it } from "vitest";
import { conditionsLight, STATUS_WORD } from "@/lib/status";

const base = { is_today: true, stale_hours: 6, model_stale_hours: 12, surface_age_minutes: 40, forecast_stale: false };

describe("conditionsLight", () => {
  it("is Live when the readings, the depth source and the forecast are all current", () => {
    expect(conditionsLight({ ...base, level: 2, age_minutes: 45 })).toBe("live");
    expect(conditionsLight({ ...base, level: 1, age_minutes: 360 })).toBe("live");
  });

  it("is Live, not a separate state, when depth comes from the lake model on time", () => {
    // A run lands about 3.5 h old and the next lands 6 h later: 9.5 h is a model working as it should.
    expect(conditionsLight({ ...base, level: "1m", age_minutes: 9.5 * 60 })).toBe("live");
    expect(conditionsLight({ ...base, level: "1m", age_minutes: 12 * 60 })).toBe("live");
  });

  it("is Stale when anything stopped updating", () => {
    expect(conditionsLight({ ...base, level: 1, age_minutes: 361 })).toBe("stale");
    expect(conditionsLight({ ...base, level: "1m", age_minutes: 13.5 * 60 })).toBe("stale");
    expect(conditionsLight({ ...base, level: "1m", age_minutes: 120, surface_age_minutes: 7 * 60 })).toBe("stale");
    expect(conditionsLight({ ...base, level: "1m", age_minutes: 120, forecast_stale: true })).toBe("stale");
  });

  it("no light on another day, or with nothing measured or modeled", () => {
    expect(conditionsLight({ ...base, is_today: false, level: 2, age_minutes: 45 })).toBeNull();
    expect(conditionsLight({ ...base, level: 5, age_minutes: null, surface_age_minutes: null })).toBeNull();
  });

  it("the top bar has no Lake model state any more", () => {
    expect(STATUS_WORD).toEqual({ live: "Live data", stale: "Stale", failed: "Sync failed", offline: "Offline" });
  });
});
