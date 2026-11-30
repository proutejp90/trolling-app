import { describe, expect, it } from "vitest";
import { ago, windHistoryLine } from "../src/lib/format";

describe("reading ages", () => {
  it("uses the singular for one minute, hour and day", () => {
    expect(ago(0)).toBe("just now");
    expect(ago(1)).toBe("1 minute ago");
    expect(ago(59)).toBe("59 minutes ago");
    expect(ago(60)).toBe("1 hour ago");
    expect(ago(89)).toBe("1 hour ago");
    expect(ago(90)).toBe("2 hours ago");
    expect(ago(1440)).toBe("24 hours ago");
    expect(ago(2100)).toBe("35 hours ago");
    expect(ago(2160)).toBe("2 days ago");
    expect(ago(2159)).toBe("36 hours ago");
  });
  it("says 1 day ago when it rounds to one", () => {
    // Days start at 36 hours, which rounds to 2, so "1 day" cannot occur today; the wording is ready if the cut-over moves.
    expect(ago(2160, 24)).toBe("2 days ago");
    expect(ago(1500, 24)).toBe("1 day ago");
  });
});

describe("wind history line", () => {
  it("says how much history there is when it is too short", () => {
    expect(windHistoryLine({ station: "Muskegon Buoy", hours: 6, north_east_hours: null, enough: false, used: false }, 0)).toBe("Wind history needs a day of readings. 6 hours so far.");
    expect(windHistoryLine({ station: null, hours: 1, north_east_hours: null, enough: false, used: false }, 0)).toBe("Wind history needs a day of readings. 1 hour so far.");
    expect(windHistoryLine({ station: null, hours: 0, north_east_hours: null, enough: false, used: false }, 0)).toBe("Wind history needs a day of readings. None so far.");
  });
  it("reports the count, and says when the trip is too far off for it to be used", () => {
    const w = { station: "Muskegon CG Station", hours: 48, north_east_hours: 12, enough: true, used: true };
    expect(windHistoryLine(w, 0)).toBe("Muskegon CG Station: 12 of 48 hours from the north or east.");
    expect(windHistoryLine({ ...w, used: false }, 124)).toBe("Muskegon CG Station: 12 of 48 hours from the north or east. Not used for this trip: it is 124 days away.");
  });
});

describe("wind direction", async () => {
  const { compassPoint, windFrom } = await import("../src/lib/format");
  it("is a compass point with degrees, the direction the wind blows from", () => {
    expect(windFrom(222)).toBe("SW (222°)");
    expect(windFrom(0)).toBe("N (0°)");
    expect(windFrom(359.6)).toBe("N (0°)");
    expect(windFrom(22.4)).toBe("NNE (22°)");
    expect(compassPoint(349)).toBe("N");
    expect(compassPoint(-90)).toBe("W");
    expect(compassPoint(202.5)).toBe("SSW");
  });
});

describe("what is measured right now", async () => {
  const { measuredNow } = await import("../src/lib/format");
  const reading = (over: object) => ({ station: "Muskegon CG Station", in_range: true, age_minutes: 35, wind_speed_mph: 13.9, wind_dir_deg: 240, used_for: ["wind"], ...over });
  it("names each measurement with its station and age, and leaves out what nobody measured", () => {
    expect(measuredNow({
      surface_source: "Measured", water_temp_surface_f: 42.1, surface_station: { name: "Muskegon Buoy", distance_mi: 3.1, age_minutes: 80 },
      readings: [reading({})], forecast_panel: { observed_waves: { station: "Muskegon Buoy", height_ft: 2, period_s: 5, age_minutes: 80 } },
    } as never)).toEqual([
      "Water 42.1 °F at the surface. Muskegon Buoy, 1 hour ago.",
      "Wind 14 mph from WSW (240°). Muskegon CG Station, 35 minutes ago.",
      "Waves 2 ft. Muskegon Buoy, 1 hour ago.",
    ]);
  });
  it("a modeled temperature is not a measurement, and a far-off station is not here", () => {
    expect(measuredNow({ surface_source: "Modeled", water_temp_surface_f: 48.7, surface_station: null, readings: [reading({ in_range: false })], forecast_panel: { observed_waves: null } } as never)).toEqual([]);
  });
});

import { lookWords } from "../src/lib/swatch";
describe("lookWords", () => {
  it("says a colorway's colours, finishes and marking in plain words", () => {
    expect(lookWords({ base_color: "white", secondary_color: "pink", marking: "dots", finish_types: ["glow", "paint"] })).toBe("White, with pink. Glow. Dots marking.");
    expect(lookWords({ base_color: "green", secondary_color: null, marking: "none", finish_types: ["uv"] })).toBe("Green. UV.");
    expect(lookWords({ base_color: null, secondary_color: null, marking: null, finish_types: [] })).toBe("Colour not confirmed yet.");
  });
});
