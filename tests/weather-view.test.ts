/** The Weather screen's choices (docs/WEATHER-RADAR.md, 2): which port, which side, and the address every way in uses. */
import { describe, expect, it } from "vitest";
import { pickWeatherPort, pickWeatherSide, weatherHref } from "@/lib/weather-view";

const PORTS = [{ name: "Grand Haven", slug: "grand-haven" }, { name: "Muskegon", slug: "muskegon" }, { name: "St. Joseph", slug: "st-joseph" }];

describe("the Weather screen's port", () => {
  it("is the port in the address, by slug or by name", () => {
    expect(pickWeatherPort(PORTS, { asked: "st-joseph", last: "Muskegon", home: "Grand Haven" })?.name).toBe("St. Joseph");
    expect(pickWeatherPort(PORTS, { asked: "Muskegon", last: null, home: null })?.name).toBe("Muskegon");
  });
  it("without one, the port last looked at, then the home port, then the first port", () => {
    expect(pickWeatherPort(PORTS, { asked: null, last: "Muskegon", home: "Grand Haven" })?.name).toBe("Muskegon");
    expect(pickWeatherPort(PORTS, { asked: null, last: null, home: "St. Joseph" })?.name).toBe("St. Joseph");
    expect(pickWeatherPort(PORTS, { asked: "nowhere", last: "Gone", home: null })?.name).toBe("Grand Haven");
    expect(pickWeatherPort([], { asked: null, last: null, home: null })).toBeNull();
  });
});

describe("the Weather screen's side", () => {
  it("is the side the way in asks for, then the side used last, then Radar the first time", () => {
    expect(pickWeatherSide({ asked: "forecast", stored: "radar", radarReady: true })).toBe("forecast");
    expect(pickWeatherSide({ asked: null, stored: "forecast", radarReady: true })).toBe("forecast");
    expect(pickWeatherSide({ asked: "sideways", stored: "nonsense", radarReady: true })).toBe("radar");
  });
  it("is Forecast while the radar isn't built", () => {
    expect(pickWeatherSide({ asked: "radar", stored: "radar", radarReady: false })).toBe("forecast");
  });
});

describe("the address of the Weather screen", () => {
  it("names the port by slug and adds only what is asked", () => {
    expect(weatherHref({ port: "St. Joseph" })).toBe("/weather?port=st-joseph");
    expect(weatherHref({ port: "Grand Haven", side: "forecast" })).toBe("/weather?port=grand-haven&side=forecast");
    expect(weatherHref({ port: "Muskegon", side: "forecast", date: "2026-10-16", window: "midday" })).toBe("/weather?port=muskegon&side=forecast&date=2026-10-16&window=midday");
  });
});
