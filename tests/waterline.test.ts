/** Waterline components: the gauge's arc maths and the status light's "most serious state wins". */
import { beforeEach, describe, expect, it } from "vitest";
import { gaugeArc, SPEED_SCALE, TRACK } from "../src/lib/gauge";
import { currentStatus, mostSerious, reportStatus, resetStatus, STATUS_WORD } from "../src/lib/status";

describe("gauge arc", () => {
  it("draws 2.4 to 3.0 mph on the 1 to 4 scale exactly as the design system's own example does", () => {
    // From the Gauge README: stroke-dasharray "15 100", stroke-dashoffset -35.
    expect(gaugeArc({ min: 2.4, max: 3.0 })).toEqual({ length: 15, offset: -35 });
    expect(SPEED_SCALE).toEqual({ min: 1.0, max: 4.0 });
    expect(TRACK).toBe(75); // 270° of a ring drawn with pathLength 100
  });

  it("covers the whole track for the whole scale, and half of it for half", () => {
    expect(gaugeArc({ min: 1, max: 4 })).toEqual({ length: 75, offset: 0 });
    expect(gaugeArc({ min: 1, max: 2.5 })).toEqual({ length: 37.5, offset: 0 });
    expect(gaugeArc({ min: 2.5, max: 4 })).toEqual({ length: 37.5, offset: -37.5 });
  });

  it("a single value is a short arc, 2% of the scale, starting at the value", () => {
    expect(gaugeArc({ min: 2.5, max: 2.5 })).toEqual({ length: 1.5, offset: -37.5 });
    // At the very top of the scale the short arc is pulled back so it stays on the track.
    expect(gaugeArc({ min: 4, max: 4 })).toEqual({ length: 1.5, offset: -73.5 });
    expect(gaugeArc({ min: 1, max: 1 })).toEqual({ length: 1.5, offset: 0 });
  });

  it("never draws off the track: a range past either end is held to the scale", () => {
    expect(gaugeArc({ min: 0.2, max: 2.5 })).toEqual({ length: 37.5, offset: 0 });
    expect(gaugeArc({ min: 3.4, max: 6 })).toEqual({ length: 15, offset: -60 });
    expect(gaugeArc({ min: 5, max: 6 })).toEqual({ length: 1.5, offset: -73.5 });
    for (const r of [{ min: 1.8, max: 2.2 }, { min: 2.0, max: 2.5 }, { min: 3.9, max: 4.4 }]) {
      const a = gaugeArc(r);
      expect(-a.offset + a.length).toBeLessThanOrEqual(TRACK);
      expect(a.offset).toBeLessThanOrEqual(0);
    }
  });

  it("reads the same whichever way round the range is given, and on another scale", () => {
    expect(gaugeArc({ min: 3.0, max: 2.4 })).toEqual(gaugeArc({ min: 2.4, max: 3.0 }));
    expect(gaugeArc({ min: 25, max: 50 }, { min: 0, max: 100 })).toEqual({ length: 18.75, offset: -18.75 });
  });
});

describe("status light", () => {
  beforeEach(() => resetStatus());

  it("the most serious state wins: a failed sync, then offline, then stale, then live", () => {
    expect(mostSerious(["live", "stale", "offline", "failed"])).toBe("failed");
    expect(mostSerious(["live", "offline", "stale"])).toBe("offline");
    expect(mostSerious(["live", "stale"])).toBe("stale");
    expect(mostSerious(["live"])).toBe("live");
    expect(mostSerious([])).toBeNull();
    expect(mostSerious([null, undefined, "stale"])).toBe("stale");
  });

  it("shows one state at a time across everything the screens report, and falls back as each clears", () => {
    expect(currentStatus()).toBeNull();
    reportStatus("conditions", "live");
    expect(currentStatus()).toBe("live");
    reportStatus("network", "offline");
    expect(currentStatus()).toBe("offline");
    reportStatus("log", "failed");
    expect(currentStatus()).toBe("failed");
    reportStatus("conditions", "stale"); // a less serious report changes nothing on screen
    expect(currentStatus()).toBe("failed");
    reportStatus("log", null);
    expect(currentStatus()).toBe("offline");
    reportStatus("network", null);
    expect(currentStatus()).toBe("stale");
    reportStatus("conditions", null);
    expect(currentStatus()).toBeNull();
  });

  it("every state has its own word", () => {
    expect(STATUS_WORD).toEqual({ live: "Live data", model: "Lake model", stale: "Stale", failed: "Sync failed", offline: "Offline" });
  });
});
