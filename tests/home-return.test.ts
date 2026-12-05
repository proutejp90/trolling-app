/** Home's answers kept across a visit to the Weather screen (docs/WEATHER-RADAR.md, 2: Back returns to where you came from). */
import { describe, expect, it } from "vitest";
import { homeSnapshot, returningTo } from "@/lib/home-return";

const AT = new Date("2026-10-14T14:00:00Z");
const answers = { port: "Muskegon", date: "2026-10-14", window: null, sky: "bright", wind: null, mode: null, target: null, depthKind: "break", depthValue: "60", waterPoint: null } as const;

describe("Home's answers on the way back from Weather", () => {
  it("come back for the same port within the hour", () => {
    const raw = homeSnapshot(answers, AT);
    expect(returningTo(raw, "Muskegon", new Date("2026-10-14T14:40:00Z"))).toMatchObject({ sky: "bright", depthKind: "break", depthValue: "60", date: "2026-10-14" });
  });
  it("don't come back for another port, after an hour, or from anything unreadable", () => {
    const raw = homeSnapshot(answers, AT);
    expect(returningTo(raw, "Ludington", AT)).toBeNull();
    expect(returningTo(raw, "Muskegon", new Date("2026-10-14T15:01:00Z"))).toBeNull();
    expect(returningTo("{not json", "Muskegon", AT)).toBeNull();
    expect(returningTo(null, "Muskegon", AT)).toBeNull();
    expect(returningTo(JSON.stringify({ port: "Muskegon", saved_at: AT.toISOString(), depthKind: "sideways" }), "Muskegon", AT)).toBeNull();
  });
});
