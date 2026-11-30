import { describe, expect, it } from "vitest";
import { shortDate, windSpark, youSaid } from "../src/lib/home-view";
import { forecastLine } from "../src/lib/forecast-view";

const name = (v: string | number | null) => ({ clear: "Clear", unknown: "Not sure", bright: "Bright", breezy: "Breezy or more", morning: "Morning", staging: "Near the river mouth" } as Record<string, string>)[String(v)] ?? String(v);
const p = (field: string, value: string | number | null, source: string | null) => ({ field, value, source });

describe("the You said row", () => {
  it("joins the angler's own answers, in the order they were asked, and leaves out what the data supplied", () => {
    expect(youSaid([p("time_window", "morning", "Your answer"), p("sky", "bright", "Your answer"), p("wind", "breezy", "Measured"), p("clarity", "clear", "Your last answer"), p("mode", "staging", "Your answer"), p("lines", 6, "Your answer"), p("depth", "50 to 70 ft down", "Your answer")], name, "125 ft"))
      .toBe("Morning · Bright · Clear water · Near the river mouth · 6 lines · 125 ft");
  });
  it("says a not-sure clarity as it is, and nothing when the angler said nothing", () => {
    expect(youSaid([p("clarity", "unknown", "Your answer")], name, null)).toBe("Not sure");
    expect(youSaid([p("sky", "bright", "Forecast"), p("lines", 4, "Default")], name, null)).toBeNull();
  });
});

describe("the date above the port", () => {
  it("reads weekday, month and day", () => { expect(shortDate("2026-07-15")).toBe("Wed Jul 15"); });
});

describe("the small wind line", () => {
  const hours = [4, 8, 12, 10].map((mph, i) => ({ valid_at: `2026-07-15T${String(10 + i).padStart(2, "0")}:00:00Z`, wind_speed_mph: mph }));
  it("draws the day's wind across the box, highest at the top", () => {
    const s = windSpark(hours, null, null, 76, 26)!;
    expect(s.points).toHaveLength(4);
    expect(s.points[0]).toMatchObject({ x: 0 });
    expect(s.points[3]).toMatchObject({ x: 76 });
    expect(Math.min(...s.points.map((q) => q.y))).toBe(s.points[2]!.y);
    for (const q of s.points) { expect(q.y).toBeGreaterThanOrEqual(0); expect(q.y).toBeLessThanOrEqual(26); }
    expect(s.yours).toBeNull();
    expect(s.now).toBeNull();
  });
  it("marks the angler's hours and now only when there are some", () => {
    const s = windSpark(hours, { from: Date.parse("2026-07-15T11:00:00Z"), to: Date.parse("2026-07-15T13:00:00Z") }, "2026-07-15T12:00:00Z", 76, 26)!;
    expect(s.yours!.x1).toBeCloseTo(76 / 3, 1);
    expect(s.yours!.x2).toBeCloseTo(76, 1);
    expect(s.now!.x).toBeCloseTo((76 * 2) / 3, 1);
  });
  it("has nothing to draw from fewer than two hours of wind", () => {
    expect(windSpark(hours.slice(0, 1), null, null, 76, 26)).toBeNull();
    expect(windSpark([], null, null, 76, 26)).toBeNull();
  });
});

describe("the forecast summary line, shared by Home and Conditions", () => {
  const tz = "America/Detroit";
  const day = [0, 1, 2, 3, 4, 5].map((i) => ({ valid_at: `2026-07-15T${String(10 + i).padStart(2, "0")}:00:00Z`, wind_speed_mph: 10 + i, wind_dir_deg: 225, precip_pct: i * 8, sky_cover_pct: 20, air_temp_f: 60 }));
  const input = (over: object = {}) => ({ hours: day, waves: null, observed: null, now: null as string | null, window: { from: Date.parse("2026-07-15T10:00:00Z"), to: Date.parse("2026-07-15T14:00:00Z") }, timeZone: tz, ...over });
  it("leads with the angler's hours and adds the rain range when there is rain in them", () => {
    expect(forecastLine(input() as never)).toBe("Your time: 10–13 mph SW, rain to 24%");
  });
  it("leaves rain out when the hours have none", () => {
    expect(forecastLine(input({ hours: day.map((h) => ({ ...h, precip_pct: 0 })) }) as never)).toBe("Your time: 10–13 mph SW");
    expect(forecastLine(input({ hours: day.map((h) => ({ ...h, precip_pct: null })) }) as never)).toBe("Your time: 10–13 mph SW");
  });
  it("says so when no forecast covers the time", () => {
    expect(forecastLine(input({ hours: [] }) as never)).toBe("No forecast covers that time");
  });
});
