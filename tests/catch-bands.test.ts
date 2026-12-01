/** How a logged fish is coarsened before it is shared (docs/BUILD-SPEC.md, "Shared catch reports"). */
import { describe, expect, it } from "vitest";
import { depthBand, speedBand, timeWindow, zoneFor } from "../src/lib/catch-bands";

describe("catch bands", () => {
  it("puts depth in 20 ft bands from the surface", () => {
    expect([0, 19.9, 20, 62, 99, 100].map(depthBand)).toEqual([0, 0, 20, 60, 80, 100]);
    expect(depthBand(null)).toBeNull();
  });
  it("puts speed in 0.2 mph bands, without floating point slips", () => {
    expect([2.53, 2.4, 2.6, 1.99, 3.0].map(speedBand)).toEqual([2.4, 2.4, 2.6, 1.8, 3.0]);
    expect(speedBand(null)).toBeNull();
  });
  it("names the zone from the water's depth", () => {
    expect([30, 60, 61, 150, 151].map(zoneFor)).toEqual(["near", "near", "mid", "mid", "offshore"]);
    expect(zoneFor(null)).toBeNull();
  });
  it("names the time window from the hour at the port, never the exact time", () => {
    const at = (iso: string) => timeWindow(new Date(iso), "America/Detroit");
    expect(at("2026-08-08T09:30:00Z")).toBe("early"); // 5:30 AM
    expect(at("2026-08-08T12:30:00Z")).toBe("morning"); // 8:30 AM
    expect(at("2026-08-08T16:00:00Z")).toBe("midday"); // noon
    expect(at("2026-08-08T20:00:00Z")).toBe("afternoon"); // 4 PM
    expect(at("2026-08-09T00:30:00Z")).toBe("evening"); // 8:30 PM
  });
});
