import { describe, expect, it } from "vitest";
import { against, borderNotice, jurisdictionAt, lineNear, ontarioLineIn } from "@/lib/border";
import { ONTARIO_LINE, STATE_LINES } from "@/lib/border-lines";

// Places from the seeded ports and well-known towns, only to say which side of a line they are on.
const MONROE = { lat: 41.89, lon: -83.33 }, TOLEDO_WATER = { lat: 41.7, lon: -83.4 }, LEAMINGTON = { lat: 42.0, lon: -82.6 };
const PORT_HURON_LAKE = { lat: 43.2, lon: -82.45 }, GODERICH = { lat: 43.74, lon: -81.75 }, LUDINGTON = { lat: 43.95, lon: -86.5 };
const MID_ERIE_US = { lat: 41.6, lon: -82.3 };

describe("the Ontario line and the state lines (docs/LAKES-WALLEYE-SPEC.md, 9)", () => {
  it("knows which side of the Ontario line a position is on", () => {
    expect(against(LEAMINGTON, ONTARIO_LINE).side.code).toBe("ON");
    expect(against(GODERICH, ONTARIO_LINE).side.code).toBe("ON");
    expect(against(MONROE, ONTARIO_LINE).side.code).toBe("US");
    expect(against(PORT_HURON_LAKE, ONTARIO_LINE).side.code).toBe("US");
  });

  it("tags a catch across the line ON, and nothing on this side or on Lake Michigan", () => {
    expect(jurisdictionAt(LEAMINGTON.lat, LEAMINGTON.lon)).toBe("ON");
    expect(jurisdictionAt(MONROE.lat, MONROE.lon)).toBeNull();
    expect(jurisdictionAt(LUDINGTON.lat, LUDINGTON.lon)).toBeNull();
    expect(jurisdictionAt(null, null)).toBeNull();
  });

  it("gives one reminder within the distance, in the spec's words, and none farther off", () => {
    const [lon, lat] = ONTARIO_LINE.points.find(([lo]) => lo > -81.5 && lo < -80.5)!;
    const near = lineNear({ lat: lat - 1 / 69.05, lon }, 2);
    expect(near?.code).toBe("ON");
    expect(borderNotice(near!)).toBe("Near the Ontario line. Ontario licence and limits apply across it.");
    expect(lineNear({ lat: lat - 4 / 69.05, lon }, 2)).toBeNull();
    expect(lineNear(MID_ERIE_US, 2)).toBeNull();
    expect(lineNear(LUDINGTON, 2)).toBeNull();
  });

  it("names the state on the far side of a state line", () => {
    // Just north of the Michigan and Ohio line in the lake, then just south of it.
    const [a, b] = [STATE_LINES[0]!.points.at(-2)!, STATE_LINES[0]!.points.at(-1)!];
    const mid = { lat: (a[1] + b[1]) / 2, lon: (a[0] + b[0]) / 2 };
    expect(lineNear({ lat: mid.lat + 0.01, lon: mid.lon - 0.01 }, 2)?.name).toBe("Ohio");
    expect(lineNear({ lat: mid.lat - 0.01, lon: mid.lon + 0.01 }, 2)?.name).toBe("Michigan");
    expect(against(MONROE, STATE_LINES[0]!).side.code).toBe("MI");
    expect(against(TOLEDO_WATER, STATE_LINES[0]!).side.code).toBe("OH");
  });

  it("draws the line on Huron, St. Clair and Erie, and not on Lake Michigan", () => {
    expect(ontarioLineIn({ south: 41.5, north: 46.2, west: -88.2, east: -84.75 }, 0)).toEqual([]);
    expect(ontarioLineIn({ south: 41.3, north: 42.95, west: -83.6, east: -78.8 }).length).toBeGreaterThan(20);
    expect(ontarioLineIn({ south: 42.28, north: 42.72, west: -82.95, east: -82.4 }).length).toBeGreaterThan(3);
  });
});
