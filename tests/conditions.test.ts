/** The fallback ladder and what the conditions service says about gaps. Pure function, hand-built rows. */
import { describe, expect, it } from "vitest";
import { thresholds } from "../seed/thresholds";
import { buildConditions, type ForecastRow, type ObservationRow } from "../src/server/conditions";

const now = new Date("2026-07-15T16:00:00Z");
const port = { id: "p1", name: "Muskegon", shore: "east" as const, lat: 43.227, lon: -86.341 };
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);
const obs = (o: Partial<ObservationRow> & { observed_at: Date }): ObservationRow => ({
  station_name: "Muskegon Buoy", source: "ndbc", distance_mi: 3.5, rank: 1, wind_dir_deg: null, wind_speed_ms: null,
  wave_height_m: null, air_temp_c: null, water_temp_c: null, temp_profile: null, ...o,
});
const profile = [{ depth_m: 0, temp_c: 20 }, { depth_m: 6, temp_c: 18 }, { depth_m: 12, temp_c: 12 }, { depth_m: 18, temp_c: 7 }];
const build = (observations: ObservationRow[], extra: Partial<Parameters<typeof buildConditions>[0]> = {}) =>
  buildConditions({ port, date: "2026-07-15", timeOfDay: "day", now, observations, forecasts: [], thresholds, connected: true, ...extra });

const windRows = (station: string, source: string, distance: number, hours: number, dir: number) =>
  Array.from({ length: hours }, (_, i) => obs({ observed_at: hoursAgo(i + 0.5), wind_dir_deg: dir, wind_speed_ms: 5, station_name: station, source, distance_mi: distance }));

describe("water temperature ladder", () => {
  it("level 1: a buoy within 25 miles with temperature at depth", () => {
    const c = build([obs({ observed_at: hoursAgo(1), water_temp_c: 20, temp_profile: profile, station_name: "Muskegon Buoy", source: "seagull" })]);
    expect(c.temp_source_level).toBe(1);
    expect(c.temp_profile).toEqual([{ depth_ft: 0, temp_f: 68 }, { depth_ft: 20, temp_f: 64.4 }, { depth_ft: 39, temp_f: 53.6 }, { depth_ft: 59, temp_f: 44.6 }]);
    expect(c).toMatchObject({ age_minutes: 60, stale: false, water_temp_surface_f: 68, temp_station: { name: "Muskegon Buoy", distance_mi: 3.5 } });
  });

  it("level 2: surface temperature only, and it says so", () => {
    const c = build([obs({ observed_at: hoursAgo(1), water_temp_c: 15.8 })]);
    expect(c.temp_source_level).toBe(2);
    expect(c.temp_profile).toBeNull();
    expect(c.water_temp_surface_f).toBe(60.4);
    expect(c.messages).toContain("No buoy nearby reports temperature at depth right now, only at the surface.");
  });

  it("ignores a profile from a buoy more than 25 miles away", () => {
    const c = build([
      obs({ observed_at: hoursAgo(1), temp_profile: profile, water_temp_c: 20, station_name: "Ludington buoy", distance_mi: 54 }),
      obs({ observed_at: hoursAgo(1), water_temp_c: 19 }),
    ]);
    expect(c.temp_source_level).toBe(2);
    expect(c.temp_station?.name).toBe("Muskegon Buoy");
  });

  it("uses the nearest station that is reporting: one whose newest reading is 3 hours old is not used", () => {
    const quiet = obs({ observed_at: hoursAgo(3), water_temp_c: 18 });
    const reporting = obs({ observed_at: hoursAgo(1), water_temp_c: 19, station_name: "Port Sheldon buoy", distance_mi: 22.9 });
    expect(build([quiet, reporting]).temp_station?.name).toBe("Port Sheldon buoy");
    const only = build([quiet]);
    expect(only.temp_source_level).toBe(5);
    expect(only.temp_station).toBeNull();
    expect(only.messages).toContain("No buoy within 25 miles has reported in the last 120 minutes. Results use month defaults.");
    // The station still shows on the Conditions screen with its age; it is just not read.
    expect(only.readings[0]).toMatchObject({ station: "Muskegon Buoy", age_minutes: 180, used_for: [] });
  });

  it("each measurement comes from the nearest station reporting it: wind from one, water from another", () => {
    const c = build([
      obs({ observed_at: hoursAgo(0.5), wind_speed_ms: 6, wind_dir_deg: 222, station_name: "Muskegon light", distance_mi: 1 }),
      obs({ observed_at: hoursAgo(1), water_temp_c: 12, wind_speed_ms: 2, wind_dir_deg: 100, station_name: "Muskegon spotter", distance_mi: 3 }),
    ], { timeOfDay: "now", date: "2026-07-15" });
    expect(c.temp_station?.name).toBe("Muskegon spotter");
    expect(c.wind_source).toBe("Measured");
    expect(c.wind_calm).toBe(false); // 6 m/s at the nearer station, not the 2 m/s farther out
  });

  it("level 5 in winter: buoys linked but silent", () => {
    const c = build([obs({ observed_at: hoursAgo(30), water_temp_c: 5 })]);
    expect(c.temp_source_level).toBe(5);
    expect(c.messages).toContain("Live water data is unavailable until buoys return. Results use month defaults.");
    expect(c.temp_station).toBeNull();
  });

  it("level 5 in winter with an empty cache, when buoys are linked but none has reported", () => {
    const c = build([], { buoysInRange: 3 });
    expect(c.messages[0]).toBe("Live water data is unavailable until buoys return. Results use month defaults.");
  });

  it("level 5 with no station in range, naming the port", () => {
    const c = build([obs({ observed_at: hoursAgo(1), water_temp_c: 19, distance_mi: 41.9 })]);
    expect(c.temp_source_level).toBe(5);
    expect(c.messages[0]).toBe("No buoy within 25 miles of Muskegon is in the cache. Results use month defaults.");
  });

  it("does not use today's water for a trip a week out", () => {
    const c = build([obs({ observed_at: hoursAgo(1), temp_profile: profile, water_temp_c: 20 })], { date: "2026-07-22" });
    expect(c.temp_source_level).toBe(5);
    expect(c.messages[0]).toBe("Forecasts do not reach 7 days ahead. Results use month defaults.");
    expect(c).toMatchObject({ day_kind: "beyond", is_today: false, days_to_trip: 7 });
  });

  it("buoy readings apply to today only: tomorrow falls to month defaults and says so", () => {
    const c = build([obs({ observed_at: hoursAgo(1), temp_profile: profile, water_temp_c: 20 })], { date: "2026-07-16" });
    expect(c).toMatchObject({ temp_source_level: 5, day_kind: "forecast", is_today: false, days_to_trip: 1 });
    expect(c.messages[0]).toBe("Buoy readings apply to today only. Results use month defaults.");
  });

  it("a past date is labeled as past and uses no live data", () => {
    const c = build([obs({ observed_at: hoursAgo(1), temp_profile: profile, water_temp_c: 20 })], { date: "2026-07-14" });
    expect(c).toMatchObject({ temp_source_level: 5, day_kind: "past", days_to_trip: -1 });
    expect(c.messages[0]).toBe("This date has passed. It is shown for review, not as advice. Results use month defaults.");
  });

  it("fills a partial newest report from the same station's earlier rows", () => {
    const c = build([obs({ observed_at: hoursAgo(0.2), wave_height_m: 0.5 }), obs({ observed_at: hoursAgo(1), water_temp_c: 17 })]);
    expect(c.temp_source_level).toBe(2);
    expect(c.readings[0]).toMatchObject({ water_temp_f: 62.6, wave_height_ft: 1.6, age_minutes: 12 });
  });

  it("says live data is not connected when there is no database", () => {
    const c = build([], { connected: false });
    expect(c.temp_source_level).toBe(5);
    expect(c.messages).toEqual(["Live water data is not connected. Results use month defaults."]);
  });
});

describe("wind history", () => {
  const wind = (station: string, source: string, distance: number, hours: number, dir: number) =>
    Array.from({ length: hours }, (_, i) => obs({ observed_at: hoursAgo(i + 0.5), wind_dir_deg: dir, wind_speed_ms: 5, station_name: station, source, distance_mi: distance }));

  it("gives one direction per hour for the last 48 hours from the nearest station that covers them", () => {
    const c = build([...wind("Muskegon Buoy", "ndbc", 3.5, 48, 20), ...wind("Muskegon County Airport", "nws", 6, 48, 200)]);
    expect(c.wind_station).toBe("Muskegon Buoy");
    expect(c.wind_history).toHaveLength(48);
    expect(c.wind_history[0]).toEqual({ hours_ago: 1, dir_deg: 20 });
  });

  it("falls back to an airport when the buoy has too few hours", () => {
    const c = build([...wind("Muskegon Buoy", "ndbc", 3.5, 5, 20), ...wind("Muskegon County Airport", "nws", 6, 40, 200)]);
    expect(c.wind_station).toBe("Muskegon County Airport");
  });

  it("averages directions around north correctly", () => {
    const rows = [obs({ observed_at: hoursAgo(0.2), wind_dir_deg: 350 }), obs({ observed_at: hoursAgo(0.6), wind_dir_deg: 10 }), ...wind("Muskegon Buoy", "ndbc", 3.5, 40, 0).slice(1)];
    expect(build(rows).wind_history[0]!.dir_deg % 360).toBe(0);
  });

  it("does not apply this week's wind to a trip weeks away", () => {
    const c = build(wind("Muskegon Buoy", "ndbc", 3.5, 48, 20), { date: "2026-08-20" });
    expect(c.wind_history).toEqual([]);
    expect(c.wind_station).toBeNull();
  });

  it("says when there is too little wind history", () => {
    const c = build(wind("Muskegon Buoy", "ndbc", 3.5, 6, 20));
    expect(c.wind_history).toEqual([]);
    expect(c.messages).toContain("There is too little wind history to check for an upwelling.");
  });
});

describe("forecast, sky and light", () => {
  const forecastAt = (c: ReturnType<typeof build>, f: Partial<ForecastRow>) => [{ valid_at: new Date(c.trip_time!), sky_cover_pct: null, wind_dir_deg: null, wind_speed_ms: null, hazards: [], ...f }];
  const base = build([]);

  it("places the trip on the clock from sunrise", () => {
    expect(base.light_period).toBe("day");
    expect(base.hours_after_sunrise).toBe(5);
    expect(new Date(base.trip_time!).getTime() - new Date(base.sunrise!).getTime()).toBe(5 * 3_600_000);
  });

  it("reads overcast at 70 percent cover and bright below it", () => {
    expect(build([], { forecasts: forecastAt(base, { sky_cover_pct: 70 }) }).sky).toBe("overcast");
    expect(build([], { forecasts: forecastAt(base, { sky_cover_pct: 69 }) }).sky).toBe("bright");
  });

  it("reads calm at 6 mph and under", () => {
    expect(build([], { forecasts: forecastAt(base, { wind_speed_ms: 2.6 }) }).wind_calm).toBe(true); // 5.8 mph
    expect(build([], { forecasts: forecastAt(base, { wind_speed_ms: 3.2 }) }).wind_calm).toBe(false); // 7.2 mph
  });

  it("calls the light low before sunrise and after sunset, whatever the cloud", () => {
    for (const timeOfDay of ["before_sunrise", "after_sunset"] as const) {
      const dark = build([], { timeOfDay });
      expect(build([], { timeOfDay, forecasts: forecastAt(dark, { sky_cover_pct: 5 }) }).sky).toBe("low_light");
    }
  });

  it("says whether any forecast covers the date, before a time is chosen", () => {
    const noTime = build([], { timeOfDay: null });
    expect(noTime.forecast_covers_date).toBe(false);
    // One forecast hour near the daytime trip is enough: part of the date is covered.
    expect(build([], { timeOfDay: null, forecasts: forecastAt(base, { sky_cover_pct: 40 }) }).forecast_covers_date).toBe(true);
    const weekEarlier = [{ valid_at: new Date(new Date(base.trip_time!).getTime() - 7 * 86_400_000), sky_cover_pct: 40, wind_dir_deg: null, wind_speed_ms: null, hazards: [] }];
    expect(build([], { timeOfDay: null, forecasts: weekEarlier }).forecast_covers_date).toBe(false);
  });

  it("leaves sky and wind unknown, and says so, when no forecast covers the trip", () => {
    expect(base).toMatchObject({ sky: null, wind_calm: null, forecast: null });
    expect(base.messages).toContain("No forecast covers that time, so sky and wind come from your answers.");
  });

  it("knows nothing about the clock until the angler says when", () => {
    expect(build([], { timeOfDay: null })).toMatchObject({ trip_time: null, light_period: null, hours_after_sunrise: null });
  });
});

describe("the Conditions screen's station list", () => {
  // Two feeds for one physical station, a few metres apart, as at the Muskegon Coast Guard station.
  const cg = { lat: 43.2270, lon: -86.3390 }, cgAgain = { lat: 43.2271, lon: -86.3391 };

  it("merges two sources for one station into one row with the newest reading for each field", () => {
    const c = build([
      obs({ station_name: "MKGM4 Muskegon", source: "seagull", distance_mi: 0.1, ...cgAgain, observed_at: hoursAgo(0.5), wind_dir_deg: 200, wind_speed_ms: 5 }),
      obs({ station_name: "Muskegon CG Station, Muskegon, MI", source: "ndbc", distance_mi: 0.1, ...cg, observed_at: hoursAgo(1), wind_dir_deg: 180, wind_speed_ms: 4, air_temp_c: 10 }),
      obs({ station_name: "Muskegon County Airport", source: "nws", distance_mi: 6.5, lat: 43.17, lon: -86.24, observed_at: hoursAgo(1), air_temp_c: 12 }),
    ]);
    expect(c.readings).toHaveLength(2);
    expect(c.readings[0]).toMatchObject({
      station: "Muskegon CG Station, Muskegon, MI", // named after the NDBC station
      sources: ["NDBC", "GLOS"], distance_mi: 0.1, age_minutes: 30,
      wind_dir_deg: 200, wind_speed_mph: 11.2, // the newer feed's wind
      air_temp_f: 50, // only the older feed has air temperature
    });
    expect(c.readings[1]).toMatchObject({ station: "Muskegon County Airport", sources: ["NWS"] });
  });

  it("marks the stations the engine read, and carries the freshness limits", () => {
    const c = build([
      ...windRows("Muskegon CG Station", "ndbc", 0.1, 48, 20),
      obs({ station_name: "Muskegon Buoy", source: "ndbc", distance_mi: 3.5, observed_at: hoursAgo(1), water_temp_c: 15 }),
      obs({ station_name: "Airport", source: "nws", distance_mi: 6.5, observed_at: hoursAgo(1), air_temp_c: 12 }),
    ]);
    expect(c.readings.map((r) => [r.station, r.used_for])).toEqual([["Muskegon CG Station", ["wind"]], ["Muskegon Buoy", ["water"]], ["Airport", []]]);
    expect(c.limits).toEqual({ fresh_hours: 3, stale_hours: 6, model_stale_hours: 12, max_miles: 25, break_min_drop_f: 2 });
    // A trip weeks away uses no station at all.
    const far = build([...windRows("Muskegon CG Station", "ndbc", 0.1, 48, 20)], { date: "2026-08-20" });
    expect(far.readings[0]!.used_for).toEqual([]);
  });

  it("keeps stations apart when they are more than a tenth of a mile from each other, or have no position", () => {
    const apart = build([
      obs({ station_name: "A", source: "ndbc", distance_mi: 3.1, lat: 43.2, lon: -86.4, observed_at: hoursAgo(1), water_temp_c: 10 }),
      obs({ station_name: "B", source: "seagull", distance_mi: 3.1, lat: 43.2, lon: -86.397, observed_at: hoursAgo(1), water_temp_c: 11 }),
    ]);
    expect(apart.readings.map((r) => r.station)).toEqual(["A", "B"]);
    const noPosition = build([
      obs({ station_name: "A", source: "ndbc", distance_mi: 3.1, observed_at: hoursAgo(1), water_temp_c: 10 }),
      obs({ station_name: "B", source: "seagull", distance_mi: 3.1, observed_at: hoursAgo(1), water_temp_c: 11 }),
    ]);
    expect(noPosition.readings).toHaveLength(2);
  });

  it("marks which stations are within the distance the app uses", () => {
    const c = build([
      obs({ station_name: "Near", distance_mi: 25, observed_at: hoursAgo(1), water_temp_c: 10 }),
      obs({ station_name: "Far", distance_mi: 25.1, observed_at: hoursAgo(1), water_temp_c: 10 }),
    ]);
    expect(c.readings.map((r) => [r.station, r.in_range])).toEqual([["Near", true], ["Far", false]]);
  });

  it("merging rows does not change what the engine reads", () => {
    const rows = [
      obs({ station_name: "Muskegon", source: "seagull", distance_mi: 3.1, lat: 43.18, lon: -86.34, observed_at: hoursAgo(0.5), water_temp_c: 14 }),
      obs({ station_name: "Muskegon Buoy, MI", source: "ndbc", distance_mi: 3.1, lat: 43.18, lon: -86.34, observed_at: hoursAgo(1), water_temp_c: 15 }),
    ];
    const withPosition = build(rows), without = build(rows.map((r) => ({ ...r, lat: undefined, lon: undefined })));
    expect(withPosition.readings).toHaveLength(1);
    expect({ ...withPosition, readings: null }).toEqual({ ...without, readings: null });
  });
});

describe("what the Conditions screen says about wind history", () => {
  it("counts the hours when a station covers the window", () => {
    const c = build(windRows("Muskegon Buoy", "ndbc", 3.5, 48, 20));
    expect(c.wind_48h).toEqual({ station: "Muskegon Buoy", hours: 48, north_east_hours: 48, enough: true, used: true });
  });
  it("still shows the wind for a trip weeks away, and says it is not used", () => {
    const c = build(windRows("Muskegon Buoy", "ndbc", 3.5, 48, 200), { date: "2026-08-20" });
    expect(c.wind_48h).toEqual({ station: "Muskegon Buoy", hours: 48, north_east_hours: 0, enough: true, used: false });
    expect(c.days_to_trip).toBe(36);
    expect(c.wind_history).toEqual([]); // the engine still gets none
  });
  it("says how many hours there are when it is short of a day", () => {
    expect(build(windRows("Muskegon Buoy", "ndbc", 3.5, 6, 20)).wind_48h).toEqual({ station: "Muskegon Buoy", hours: 6, north_east_hours: null, enough: false, used: false });
    expect(build([]).wind_48h).toEqual({ station: null, hours: 0, north_east_hours: null, enough: false, used: false });
  });
});

describe("day selection and time windows", () => {
  it("G39: today is today at the port, not on the phone", () => {
    // 12:30 a.m. Eastern on the 16th is 11:30 p.m. Central on the 15th.
    const late = new Date("2026-07-16T04:30:00Z");
    const central = buildConditions({ port: { ...port, time_zone: "America/Chicago" }, date: "2026-07-15", timeOfDay: "now", now: late, observations: [], forecasts: [], thresholds, connected: true });
    expect(central).toMatchObject({ is_today: true, day_kind: "today" });
    const eastern = buildConditions({ port: { ...port, time_zone: "America/Detroit" }, date: "2026-07-15", timeOfDay: "now", now: late, observations: [], forecasts: [], thresholds, connected: true });
    expect(eastern).toMatchObject({ is_today: false, day_kind: "past" });
  });

  it("G34: today's window is now, read off the actual hour", () => {
    const c = build([], { timeOfDay: "now" });
    expect(c.trip_time).toBe(now.toISOString());
    expect(c).toMatchObject({ time_window: "now", light_period: "day" });
    const night = buildConditions({ port, date: "2026-07-15", timeOfDay: "now", now: new Date("2026-07-15T08:00:00Z"), observations: [], forecasts: [], thresholds, connected: true }); // 4 a.m.
    expect(night).toMatchObject({ light_period: "before_sunrise", sky: "low_light", sky_source: "Default" });
  });

  it("places the four windows around sunrise and sunset, and turns now into first light on another day", () => {
    const at = (w: "first_light" | "morning" | "midday" | "evening" | "now") => build([], { timeOfDay: w, date: "2026-07-16" });
    const sunrise = new Date(at("morning").sunrise!).getTime(), sunset = new Date(at("morning").sunset!).getTime();
    const offset = (c: ReturnType<typeof build>) => (new Date(c.trip_time!).getTime() - sunrise) / 3_600_000;
    expect(offset(at("first_light"))).toBe(-0.5);
    expect(offset(at("morning"))).toBe(2);
    expect(new Date(at("midday").trip_time!).getTime()).toBe((sunrise + sunset) / 2);
    expect(new Date(at("evening").trip_time!).getTime()).toBe(sunset - 1_800_000);
    expect(at("now")).toMatchObject({ time_window: "first_light", light_period: "before_sunrise" });
    expect(at("first_light").sky).toBe("low_light");
    expect(at("evening")).toMatchObject({ sky: "low_light", light_period: "day" }); // within 45 minutes of sunset
    expect(at("morning").sky).toBeNull(); // daylight with no forecast: nothing to prefill
  });

  const cover = (c: ReturnType<typeof build>, pct: number, windMs: number | null = null) => [{ valid_at: new Date(c.trip_time!), sky_cover_pct: pct, wind_dir_deg: 200, wind_speed_ms: windMs, hazards: [] }];

  it("G41: today, sky and wind are prefilled from the forecast and the buoy, each with its source", () => {
    const base = build([], { timeOfDay: "now" });
    const kt = 0.514444;
    const c = build([obs({ observed_at: hoursAgo(0.5), wind_speed_ms: 3 * kt, wind_dir_deg: 200 })], { timeOfDay: "now", forecasts: cover(base, 15, 8) });
    expect(c).toMatchObject({ sky: "bright", sky_source: "Forecast", wind_calm: true, wind_source: "Measured" }); // the forecast said breezy; the buoy is on the water
  });

  it("reads calm at 5 knots and under, from the buoy today and the forecast otherwise", () => {
    const kt = 0.514444, base = build([], { timeOfDay: "now" });
    const buoy = (knots: number) => build([obs({ observed_at: hoursAgo(0.5), wind_speed_ms: knots * kt, wind_dir_deg: 200 })], { timeOfDay: "now" }).wind_calm;
    expect([buoy(4.9), buoy(5), buoy(5.2)]).toEqual([true, true, false]);
    // A buoy reading over three hours old is not "now": the forecast is used.
    expect(build([obs({ observed_at: hoursAgo(4), wind_speed_ms: 1, wind_dir_deg: 200 })], { timeOfDay: "now", forecasts: cover(base, 15, 8) })).toMatchObject({ wind_calm: false, wind_source: "Forecast" });
    // An airport is not on the water.
    expect(build([obs({ source: "nws", station_name: "Airport", observed_at: hoursAgo(0.5), wind_speed_ms: 1, wind_dir_deg: 200 })], { timeOfDay: "now" }).wind_source).toBeNull();
    // Tomorrow has no buoy reading to use.
    const tomorrow = build([], { timeOfDay: "morning", date: "2026-07-16" });
    expect(build([obs({ observed_at: hoursAgo(0.5), wind_speed_ms: 1, wind_dir_deg: 200 })], { timeOfDay: "morning", date: "2026-07-16", forecasts: cover(tomorrow, 15, 8) })).toMatchObject({ wind_calm: false, wind_source: "Forecast" });
  });

  it("G46: tomorrow at first light the sky is low light whatever the cloud, labeled Forecast", () => {
    const first = build([], { timeOfDay: "first_light", date: "2026-07-16" });
    expect(build([], { timeOfDay: "first_light", date: "2026-07-16", forecasts: cover(first, 80) })).toMatchObject({ sky: "low_light", sky_source: "Forecast" });
  });

  it("G47: with no forecast in daylight, sky is unknown and nothing is called measured", () => {
    expect(build([], { timeOfDay: "now" })).toMatchObject({ sky: null, sky_source: null, wind_calm: null, wind_source: null });
  });
});

describe("48 hours of history for the charts", () => {
  const hourlyRows = (count: number, field: (i: number) => Partial<ObservationRow>) => Array.from({ length: count }, (_, i) => obs({ observed_at: hoursAgo(i + 0.5), ...field(i) }));
  it("gives each station shown its last 48 hours by the hour, newest reading in each hour, in display units", () => {
    const c = build([
      ...hourlyRows(60, (i) => ({ water_temp_c: 20 - i * 0.1, wind_speed_ms: 5, wind_dir_deg: 90, wave_height_m: 0.5 })),
      obs({ observed_at: hoursAgo(0.25), water_temp_c: 21 }), // a second, newer reading in the latest hour
    ]);
    const trend = c.readings[0]!.trend;
    expect(trend).toHaveLength(48); // 60 hours are cached; 48 are charted
    expect(trend[0]).toEqual({ hours_ago: 48, at: hoursAgo(47.5).toISOString(), water_temp_f: 59.5, wind_speed_mph: 11.2, wind_dir_deg: 90, wave_height_ft: 1.6 });
    expect(trend.at(-1)).toMatchObject({ hours_ago: 1, at: hoursAgo(0.25).toISOString(), water_temp_f: 69.8, wind_speed_mph: 11.2 }); // the newer reading's water, the older one's wind
    expect(trend.map((t) => t.hours_ago)).toEqual(Array.from({ length: 48 }, (_, i) => 48 - i)); // oldest first
  });
  it("leaves out an hour with no reading, so a chart can show the gap", () => {
    const rows = hourlyRows(48, () => ({ water_temp_c: 15 })).filter((_, i) => i < 10 || i >= 14);
    const hours = build(rows).readings[0]!.trend.map((t) => t.hours_ago);
    expect(hours).toHaveLength(44);
    for (const missing of [11, 12, 13, 14]) expect(hours).not.toContain(missing);
  });
  it("keeps each field's own gaps: a station that stops reporting waves still charts its water", () => {
    const trend = build(hourlyRows(6, (i) => ({ water_temp_c: 15, wave_height_m: i < 3 ? null : 0.3 }))).readings[0]!.trend;
    expect(trend.map((t) => t.wave_height_ft)).toEqual([1, 1, 1, null, null, null]);
    expect(trend.every((t) => t.water_temp_f === 59)).toBe(true);
  });
  it("merges two feeds for the same place into one trend", () => {
    const at = { lat: 43.2, lon: -86.3 };
    const c = build([
      obs({ observed_at: hoursAgo(0.5), water_temp_c: 15, source: "ndbc", station_name: "Muskegon Buoy", ...at }),
      obs({ observed_at: hoursAgo(1.5), wind_speed_ms: 4, wind_dir_deg: 10, source: "seagull", station_name: "Muskegon GLOS", ...at }),
    ]);
    expect(c.readings).toHaveLength(1);
    expect(c.readings[0]!.trend.map((t) => [t.hours_ago, t.water_temp_f, t.wind_speed_mph])).toEqual([[2, null, 8.9], [1, 59, null]]);
  });
  it("gives the wind strip its hours with direction and speed, from the station the 48-hour line names, even for a trip days away", () => {
    const rows = [...windRows("Muskegon CG Station", "nws", 2.1, 47, 45).filter((_, i) => i !== 20), ...windRows("Far Buoy", "ndbc", 20, 10, 200)];
    const c = build(rows);
    expect(c.wind_strip.station).toBe("Muskegon CG Station");
    expect(c.wind_strip.hours).toHaveLength(46);
    expect(c.wind_strip.hours[0]).toEqual({ hours_ago: 1, dir_deg: 45, speed_mph: 11.2 });
    expect(c.wind_strip.hours.map((h) => h.hours_ago)).not.toContain(21);
    expect(c.wind_48h).toMatchObject({ station: "Muskegon CG Station", hours: 46, north_east_hours: 46 });
    // The same strip on a day the wind rule does not use it: it is still what the stations measured.
    const later = build(rows, { date: "2026-07-25" });
    expect(later.wind_history).toEqual([]);
    expect(later.wind_strip.hours).toHaveLength(46);
  });
  it("has an empty strip when no station reported wind", () => {
    expect(build([obs({ observed_at: hoursAgo(1), water_temp_c: 15 })]).wind_strip).toEqual({ station: null, hours: [] });
  });
});
