import { describe, expect, it } from "vitest";
import { startPort, weatherHref } from "../src/components/weather/weather-view";
import { UnknownWeatherPortError, weather } from "../src/server/weather";

const ports = [{ name: "Ludington", slug: "ludington" }, { name: "Muskegon", slug: "muskegon" }, { name: "Grand Haven", slug: "grand-haven" }];

describe("Weather's port", () => {
  it("takes the address's port, then the last looked at, then the home port, then the first", () => {
    expect(startPort(ports, "grand-haven", "Ludington", "Muskegon")?.name).toBe("Grand Haven");
    expect(startPort(ports, "Muskegon", null, null)?.name).toBe("Muskegon");
    expect(startPort(ports, "atlantis", "Ludington", "Muskegon")?.name).toBe("Ludington");
    expect(startPort(ports, null, null, "Muskegon")?.name).toBe("Muskegon");
    expect(startPort(ports, null, null, null)?.name).toBe("Ludington");
    expect(startPort([], null, null, null)).toBeNull();
  });
  it("Full conditions and Ask link to the Forecast side by slug", () => {
    expect(weatherHref("Grand Haven")).toBe("/weather?port=grand-haven&view=forecast");
    expect(weatherHref("Muskegon", "radar")).toBe("/weather?port=muskegon&view=radar");
  });
});

describe("weather(), with no database", () => {
  const now = new Date("2026-10-14T14:00:00Z");
  it("gives today's conditions for a port by name or slug, with no answers", async () => {
    for (const q of ["Grand Haven", "grand-haven"]) {
      const w = await weather(q, { db: null, now });
      expect(w.conditions.port.name).toBe("Grand Haven");
      expect(w.conditions.forecast_panel.is_today).toBe(true);
    }
  });
  it("refuses a port that isn't listed", async () => {
    await expect(weather("Atlantis", { db: null, now })).rejects.toBeInstanceOf(UnknownWeatherPortError);
  });
});
