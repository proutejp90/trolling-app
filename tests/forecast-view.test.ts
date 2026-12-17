import { describe, expect, it } from "vitest";
import { chartLabel, chartScale, focusIndex, forecastSummary, hourRows, skyIcon, summaryLine, timeWindow, CLOUD_PCT, PARTLY_PCT, RAIN_PCT, SCALE_FLOOR_MPH, SHOWERS_PCT, SKY_KINDS, SKY_LABEL, timeRange, duringYourTime, duringLines, yourTimeLine } from "../src/lib/forecast-view";

const TZ = "America/Detroit";
// 24 hours of Oct 14 at the port (EDT, UTC-4): wind rises from 4 to 22 mph at 10 PM, then eases.
const hours = Array.from({ length: 24 }, (_, h) => ({
  valid_at: new Date(Date.UTC(2026, 9, 14, 4 + h)).toISOString(),
  wind_speed_mph: h <= 22 ? 4 + h * (18 / 22) : 20, wind_dir_deg: h < 12 ? 225 : 0,
  sky_cover_pct: h * 4, precip_pct: h === 11 ? 93 : h, air_temp_f: 50 + h / 2,
})).map((x) => ({ ...x, wind_speed_mph: Math.round(x.wind_speed_mph * 10) / 10 }));
const waves = hours.filter((_, h) => h % 3 === 0).map((x, i) => ({ valid_at: x.valid_at, height_ft: Math.round((1 + i * 0.4) * 10) / 10 }));
const sunrise = "2026-10-14T11:57:00Z", sunset = "2026-10-14T23:04:00Z";
const at = (h: number) => hours[h]!.valid_at;

describe("skyIcon", () => {
  const hour = (sky: number | null, rain: number | null, h = 12, short: string | null = null) => ({ ...hours[h]!, sky_cover_pct: sky, precip_pct: rain, short_forecast: short });
  const kind = (...a: Parameters<typeof hour>) => skyIcon(hour(...a), sunrise, sunset).icon;
  it("names its thresholds", () => expect([RAIN_PCT, SHOWERS_PCT, CLOUD_PCT, PARTLY_PCT]).toEqual([50, 30, 70, 30]));
  it("has eight kinds, each with the words a screen reader says", () => {
    expect(SKY_KINDS).toEqual(["sun", "moon", "partly", "night-partly", "cloud", "showers", "rain", "storm"]);
    expect(SKY_KINDS.map((k) => SKY_LABEL[k])).toEqual(["Clear", "Night, clear", "Partly cloudy", "Night, partly cloudy", "Cloudy", "Showers", "Rain likely", "Thunderstorms"]);
  });
  it("is a storm when the hour's short forecast mentions thunder, before anything else", () => {
    expect(skyIcon(hour(10, 5, 12, "Slight Chance Thunderstorms"), sunrise, sunset)).toEqual({ icon: "storm", label: "Thunderstorms" });
    expect(kind(100, 90, 2, "Showers And Thunderstorms Likely")).toBe("storm");
    expect(kind(100, 90, 12, "T-storms")).toBe("storm");
    expect(kind(100, 90, 12, "Rain Showers")).toBe("rain");
    // The forecast panel does not carry the short forecast today: with none, this rule is skipped.
    expect(skyIcon({ ...hours[12]!, sky_cover_pct: 100, precip_pct: 90 }, sunrise, sunset).icon).toBe("rain");
  });
  it("is rain when the chance is at least 50%, whatever the cloud", () => {
    expect(skyIcon(hour(10, 50), sunrise, sunset)).toEqual({ icon: "rain", label: "Rain likely" });
    expect(kind(100, 49)).toBe("cloud");
  });
  it("is showers in daylight at 30 to 49% with under 70% cover; at night or under heavier cloud it is not", () => {
    expect(skyIcon(hour(40, 30), sunrise, sunset)).toEqual({ icon: "showers", label: "Showers" });
    expect([kind(0, 49), kind(69, 30)]).toEqual(["showers", "showers"]);
    expect(kind(40, 29)).toBe("partly");
    expect(kind(70, 40)).toBe("cloud");
    expect([kind(40, 40, 2), kind(10, 40, 2)]).toEqual(["night-partly", "moon"]);
  });
  it("is cloud from 70% cover, and partly from 30%: the sun's by day, the moon's by night", () => {
    expect(skyIcon(hour(70, 0), sunrise, sunset)).toEqual({ icon: "cloud", label: "Cloudy" });
    expect(skyIcon(hour(69, 0), sunrise, sunset)).toEqual({ icon: "partly", label: "Partly cloudy" });
    expect(kind(30, 0)).toBe("partly");
    expect(skyIcon(hour(30, 0, 2), sunrise, sunset)).toEqual({ icon: "night-partly", label: "Night, partly cloudy" });
    expect(kind(70, 0, 2)).toBe("cloud");
  });
  it("is the sun by day and the moon by night under 30%", () => {
    expect(skyIcon(hour(29, 0, 12), sunrise, sunset)).toEqual({ icon: "sun", label: "Clear" });
    expect(skyIcon(hour(0, 0, 2), sunrise, sunset)).toEqual({ icon: "moon", label: "Night, clear" });
    expect(kind(0, 0, 20)).toBe("moon");
  });
  it("with no cloud figure it shows only day or night, and with no sun times it takes the day", () => {
    expect(kind(null, null, 2)).toBe("moon");
    expect(skyIcon(hour(null, null, 2), null, null).icon).toBe("sun");
  });
  it("returns every one of the eight kinds across a day of hours", () => {
    const day = [hour(0, 0, 12), hour(0, 0, 2), hour(40, 0, 12), hour(40, 0, 2), hour(80, 0, 12), hour(40, 35, 12), hour(80, 60, 12), hour(80, 60, 12, "Thunderstorms")];
    expect(day.map((h) => skyIcon(h, sunrise, sunset).icon)).toEqual([...SKY_KINDS]);
  });
});

describe("chartScale", () => {
  it("tops out at 25 mph, or the day's highest wind when that is more", () => {
    expect(SCALE_FLOOR_MPH).toBe(25);
    expect(chartScale(hours)).toBe(25);
    expect(chartScale([{ ...hours[0]!, wind_speed_mph: 31.2 }])).toBe(31.2);
    expect(chartScale([{ ...hours[0]!, wind_speed_mph: null }])).toBe(25);
    expect(chartScale([])).toBe(25);
  });
});

describe("timeWindow and focusIndex", () => {
  it("places a chosen time on the clock from the day's sunrise and sunset, three hours long", () => {
    expect(timeWindow("midday", sunrise, sunset)).toEqual({ from: Date.parse("2026-10-14T17:00:00Z"), to: Date.parse("2026-10-14T20:00:00Z") });
    expect(timeWindow("first_light", sunrise, sunset)).toEqual({ from: Date.parse("2026-10-14T11:00:00Z"), to: Date.parse("2026-10-14T14:00:00Z") });
    expect(timeWindow("now", sunrise, sunset)).toBeNull();
    expect(timeWindow("midday", null, sunset)).toBeNull();
    expect(timeWindow(null, sunrise, sunset)).toBeNull();
  });
  it("is the current hour today, else the first hour of the angler's time, else the first hour", () => {
    expect(focusIndex(hours, "2026-10-14T14:20:00Z", null)).toBe(10);
    expect(focusIndex(hours, null, timeWindow("midday", sunrise, sunset))).toBe(13);
    expect(focusIndex(hours, null, null)).toBe(0);
    expect(focusIndex(hours, "2026-10-14T02:00:00Z", null)).toBe(0); // before the first hour
    expect(focusIndex([], null, null)).toBe(-1);
  });
});

describe("forecastSummary", () => {
  it("gives the wind now, the peak, the wave range and the highest rain chance", () => {
    const s = forecastSummary(hours, waves, { station: "Ludington Buoy", height_ft: 2.3, period_s: 4, age_minutes: 12 }, "2026-10-14T14:20:00Z", null);
    expect(s.wind).toEqual({ mph: hours[10]!.wind_speed_mph, dir_deg: 225, valid_at: at(10), basis: "now" });
    expect(s.peak).toEqual({ mph: 22, dir_deg: 0, valid_at: at(22) });
    expect(s.waves).toEqual({ min: 1, max: 3.8 });
    expect(s.observed).toEqual({ station: "Ludington Buoy", height_ft: 2.3, age_minutes: 12 });
    expect(s.rain).toEqual({ pct: 93, valid_at: at(11) });
  });
  it("on another day reads the wind at the first hour of the angler's time", () => {
    const s = forecastSummary(hours, null, null, null, timeWindow("midday", sunrise, sunset));
    expect(s.wind).toMatchObject({ valid_at: at(13), basis: "your time" });
    expect(s.waves).toBeNull();
    expect(s.observed).toBeNull();
  });
  it("with neither, reads the first hour; the earliest hour wins a tie for the peak", () => {
    const flat = hours.map((x) => ({ ...x, wind_speed_mph: 9, precip_pct: null }));
    const s = forecastSummary(flat, [], null, null, null);
    expect(s.wind).toMatchObject({ valid_at: at(0), basis: "first hour" });
    expect(s.peak).toMatchObject({ mph: 9, valid_at: at(0) });
    expect(s.rain).toBeNull();
    expect(s.waves).toBeNull();
  });
  it("has nothing to say with no hours", () => {
    expect(forecastSummary([], null, null, null, null)).toEqual({ wind: null, peak: null, waves: null, observed: null, rain: null });
  });
});

describe("the words for the closed section and the chart", () => {
  const s = forecastSummary(hours, waves, null, "2026-10-14T14:20:00Z", null);
  // docs/HOME-POLISH.md, 1: a forecast value is said with its hour, never as "now".
  it("the closed summary carries the wind at its hour, the peak to come and the wave range", () => {
    expect(summaryLine(s, TZ)).toBe(`Wind ${Math.round(hours[10]!.wind_speed_mph!)} mph SW at 10 AM, 22 mph N by 10 PM · waves 1–4 ft`);
  });
  it("says when the peak has passed, and says nothing twice when now is the peak", () => {
    expect(summaryLine(forecastSummary(hours, null, null, "2026-10-15T03:30:00Z", null), TZ)).toBe("Wind 20 mph N at 11 PM, peak 22 mph N at 10 PM");
    expect(summaryLine(forecastSummary(hours, null, null, "2026-10-15T02:10:00Z", null), TZ)).toBe("Wind 22 mph N at 10 PM");
    expect(summaryLine(forecastSummary([], null, null, null, null), TZ)).toBe("No forecast covers that time");
  });
  it("the chart's label reads the first hour, the peak and the waves", () => {
    expect(chartLabel(hours, s, TZ)).toBe("Wind 4 mph from the SW at 12 AM, peak 22 mph from the N at 10 PM. Waves 1 to 4 ft. Every hour is in the table below.");
  });
});

describe("hourRows", () => {
  it("is one row per forecast hour with its wave height when a source gave one for that hour", () => {
    const rows = hourRows(hours, waves, sunrise, sunset, TZ);
    expect(rows).toHaveLength(24);
    expect(rows[0]).toMatchObject({ valid_at: at(0), hour: "12 AM", wind_mph: 4, wind_dir_deg: 225, wave_ft: 1, rain_pct: 0, air_f: 50, cloud_pct: 0, daylight: false });
    expect(rows[1]!.wave_ft).toBeNull();
    expect(rows[12]).toMatchObject({ hour: "12 PM", daylight: true });
    expect(rows.every((r) => r.sky.label.length > 0)).toBe(true);
  });
});

describe("timeRange", () => {
  it("says the angler's hours the way a person would: one AM or PM when both ends share it", () => {
    expect(timeRange({ from: Date.parse("2026-10-14T10:00:00Z"), to: Date.parse("2026-10-14T13:00:00Z") }, TZ)).toBe("6–9 AM");
    expect(timeRange({ from: Date.parse("2026-10-14T15:00:00Z"), to: Date.parse("2026-10-14T18:00:00Z") }, TZ)).toBe("11 AM–2 PM");
    expect(timeRange({ from: Date.parse("2026-10-14T21:00:00Z"), to: Date.parse("2026-10-15T00:00:00Z") }, TZ)).toBe("5–8 PM");
  });
});

describe("duringYourTime", () => {
  // 10 AM to 1 PM at the port: hours 10, 11 and 12 of the fixture day.
  const window = { from: Date.parse(at(10)), to: Date.parse(at(13)) };
  it("gives the range of wind, waves and rain across the angler's hours, and when each is highest", () => {
    const d = duringYourTime(hours, waves, window)!;
    expect(d.wind).toEqual({ min: hours[10]!.wind_speed_mph, max: hours[12]!.wind_speed_mph, from_deg: 225, to_deg: 0 });
    expect(d.rain).toEqual({ min: 10, max: 93, peak_at: at(11) });
    // Waves come every third hour: the one at noon is inside the window.
    expect(d.waves).toEqual({ min: 2.6, max: 2.6, peak_at: at(12) });
  });
  it("is null with no window, or when no forecast hour falls inside it", () => {
    expect(duringYourTime(hours, waves, null)).toBeNull();
    expect(duringYourTime(hours, waves, { from: Date.parse("2026-10-20T10:00:00Z"), to: Date.parse("2026-10-20T13:00:00Z") })).toBeNull();
  });
  it("leaves out what the forecast does not carry", () => {
    const bare = hours.map((h) => ({ ...h, wind_speed_mph: null, precip_pct: null }));
    expect(duringYourTime(bare, null, window)).toEqual({ wind: null, waves: null, rain: null });
  });
  it("says each in words: a range with its unit's number only, the wind's turn, and the hour of the highest", () => {
    const lines = duringLines(duringYourTime(hours, waves, window)!, TZ);
    expect(lines.wind).toEqual({ value: "12–14", sub: "SW turning N" });
    expect(lines.rain).toEqual({ value: "10–93", sub: "Highest at 11 AM" });
    expect(lines.waves).toEqual({ value: "2.6", sub: "Steady" });
    const calm = duringLines({ wind: { min: 8.2, max: 8.4, from_deg: 225, to_deg: 230 }, waves: null, rain: { min: 5, max: 5, peak_at: at(10) } }, TZ);
    expect(calm).toEqual({ wind: { value: "8", sub: "SW" }, waves: null, rain: { value: "5", sub: "Steady" } });
    expect(duringLines({ wind: { min: 8, max: 12, from_deg: null, to_deg: null }, waves: null, rain: null }, TZ).wind).toEqual({ value: "8–12", sub: "Forecast" });
  });
  it("puts the angler's hours first in the section's summary line", () => {
    expect(yourTimeLine(duringYourTime(hours, waves, window)!)).toBe("Your time: 12–14 mph SW, waves 2.6 ft");
    expect(yourTimeLine({ wind: { min: 8, max: 8, from_deg: 270, to_deg: 270 }, waves: { min: 1, max: 3, peak_at: at(12) }, rain: null })).toBe("Your time: 8 mph W, waves 1–3 ft");
    expect(yourTimeLine({ wind: null, waves: null, rain: null })).toBeNull();
  });
});
