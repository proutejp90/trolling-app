import { describe, expect, it } from "vitest";
import { advisoryLine, columnSummary, depthLine, depthScale, scaleBand, SPEED_SCALE, freshness, rangeText, rulesLine, spreadDepth, spreadRows, waterNow, whySummary, windChange, ageWords, stationKind, measuredFrom, readingStations, lureLine } from "../src/lib/home-top";

const tz = "America/Detroit";
const setup = (rank: number, lure_type: string, depth: [number, number], extra: object = {}) => ({ rank, lure_type, depth_ft: { min: depth[0], max: depth[1] }, speed_mph: { min: 2.4, max: 3 }, finish_id: `f${rank}`, finish_name: `Finish ${rank}`, lure_name: `Lure ${rank}`, body_style: null, ...extra });

describe("the answer card's numbers", () => {
  it("the lure depth runs across every setup", () => {
    expect(spreadDepth([setup(1, "plug", [25, 37]), setup(2, "spoon", [30, 50])] as never)).toEqual({ min: 25, max: 50 });
    expect(spreadDepth([])).toBeNull();
  });
  it("one row a lure type, in rank order, with its line count and first setup", () => {
    const rows = spreadRows([setup(1, "plug", [25, 37], { body_style: "stickbait" }), setup(2, "plug", [25, 37], { body_style: "crankbait" }), setup(3, "spoon", [25, 37]), setup(4, "spoon", [25, 37])] as never);
    expect(rows.map((r) => [r.type, r.count, r.first.rank, r.name, r.top])).toEqual([["plug", 2, 1, "Body bait", true], ["spoon", 2, 3, "Spoon", false]]);
  });
  it("a range reads as one number when both ends agree", () => {
    expect(rangeText({ min: 2.4, max: 3 }, 1)).toBe("2.4–3.0");
    expect(rangeText({ min: 30, max: 30 })).toBe("30");
  });
});

describe("the summaries of the closed panels", () => {
  it("the water column says where the spread sits against the break", () => {
    expect(columnSummary({ min: 25, max: 37 }, { min: 39, max: 42 })).toBe("Spread at 25–37 ft, just above the break at 39–42 ft");
    expect(columnSummary({ min: 25, max: 37 }, { min: 96, max: 106 })).toBe("Spread at 25–37 ft, above the break at 96–106 ft");
    expect(columnSummary({ min: 50, max: 70 }, { min: 55, max: 60 })).toBe("Spread at 50–70 ft, break at 55–60 ft");
    expect(columnSummary({ min: 25, max: 37 }, null)).toBe("Spread at 25–37 ft");
  });
  it("why the app thinks so counts each kind of evidence, largest first, leaving out none it has", () => {
    const r = (tags: string[]) => ({ text: tags.join() + Math.random(), tags });
    expect(whySummary([r(["lore"]), r(["lore"]), r(["science", "lore"]), r(["reports"])])).toBe("4 reasons: Experience 3, Science 1, Reports 1");
    expect(whySummary([r(["lore"])])).toBe("1 reason: Experience 1");
  });
});

describe("the top bar and the advisory", () => {
  it("one rule for freshness: when the app checked, and separately when the readings are from (docs/MOBILE-POLISH.md, 1)", () => {
    const at = { checked_at: "2026-11-30T07:30:00Z", readings_at: "2026-11-30T06:00:00Z", stale_hours: 6 };
    // Checked 20 minutes ago: fresh, whatever the age of the readings, which are said on their own.
    expect(freshness({ ...at, now: "2026-11-30T07:50:00Z", is_today: true }, tz)).toEqual({ text: "Checked 2:30 AM", readings: "Readings from 1:00 AM", stale: false });
    expect(freshness({ ...at, now: "2026-11-30T13:31:00Z", is_today: true }, tz)).toEqual({ text: "Stale · Checked 2:30 AM", readings: "Readings from 1:00 AM", stale: true });
    // Another day has no live data to go stale.
    expect(freshness({ ...at, now: "2026-11-30T20:00:00Z", is_today: false }, tz)).toEqual({ text: "Checked 2:30 AM", readings: "Readings from 1:00 AM", stale: false });
    expect(freshness({ ...at, readings_at: null, now: "2026-11-30T07:50:00Z", is_today: true }, tz)).toEqual({ text: "Checked 2:30 AM", readings: null, stale: false });
    expect(freshness({ ...at, checked_at: null, now: "2026-11-30T07:50:00Z", is_today: true }, tz)).toBeNull();
  });
  it("an advisory says until when and who issued it", () => {
    const alert = { event: "Small Craft Advisory", headline: "Small Craft Advisory issued November 29 at 8:40PM EST until November 30 at 4:00PM EST by NWS Grand Rapids MI", ends_at: "2026-11-30T21:00:00Z" };
    expect(advisoryLine(alert, "2026-11-30T12:00:00Z", tz)).toBe("Until 4:00 PM today · NWS Grand Rapids");
    expect(advisoryLine({ ...alert, ends_at: "2026-12-01T21:00:00Z" }, "2026-11-30T12:00:00Z", tz)).toBe("Until Tue 4:00 PM · NWS Grand Rapids");
    expect(advisoryLine({ ...alert, ends_at: null, headline: "Gale Warning" }, "2026-11-30T12:00:00Z", tz)).toBe("No end time given · National Weather Service");
  });
  it("the rules line is the season row's own words", () => {
    expect(rulesLine({ cold: true, basis: "measured", temp_f: 46.3, line: "x" })).toBe("Cold-water rules · surface averaged 46 °F");
    expect(rulesLine({ cold: true, basis: "modeled", temp_f: 46.3, line: "x" })).toBe("Cold-water rules · model surface 46 °F");
    expect(rulesLine({ cold: false, basis: "summer_guard", temp_f: 66, line: null })).toBe("Chinook rules");
    expect(rulesLine({ cold: true, basis: "dates", temp_f: null, line: "x" })).toBe("Cold-water rules");
  });
});

describe("on the water now", () => {
  const hour = (h: number, mph: number | null, extra: object = {}) => ({ valid_at: `2026-11-30T${String(h).padStart(2, "0")}:00:00Z`, wind_speed_mph: mph, wind_dir_deg: 315, sky_cover_pct: 50, precip_pct: 20, air_temp_f: 35, ...extra });
  it("how the wind changes by the day's end, in words that describe and never rate", () => {
    const day = [hour(12, 14), hour(15, 12), hour(18, 9), hour(23, 6)];
    expect(windChange(day, 14, Date.parse("2026-11-30T12:00:00Z"), tz)).toBe("Eases to 6 by 6 PM");
    expect(windChange(day.map((h, i) => ({ ...h, wind_speed_mph: [10, 14, 22, 18][i]! })), 10, Date.parse("2026-11-30T12:00:00Z"), tz)).toBe("Rises to 22 by 1 PM");
    expect(windChange(day.map((h) => ({ ...h, wind_speed_mph: 12 })), 13, Date.parse("2026-11-30T12:00:00Z"), tz)).toBe("Steady");
    expect(windChange([], 13, Date.parse("2026-11-30T12:00:00Z"), tz)).toBeNull();
  });
  const conditions = (over: object = {}) => ({
    now: "2026-11-30T12:10:00Z", time_window: "now", sunrise: "2026-11-30T12:40:00Z", sunset: "2026-11-30T22:00:00Z", water_temp_surface_f: 44.2,
    readings: [{ station: "Muskegon Buoy", used_for: ["water", "wind"], wind_speed_mph: 13.6, wind_dir_deg: 330, age_minutes: 20 }],
    forecast_panel: {
      is_today: true, time_zone: tz, hours: [hour(12, 14), hour(13, 13), hour(14, 12), hour(15, 11), hour(18, 9), hour(23, 6)],
      forecast_waves: { point: "near", water_depth_ft: 62, hours: [12, 13, 14, 15, 16].map((h, i) => ({ valid_at: `2026-11-30T${h}:00:00Z`, height_ft: [4, 3.6, 3.2, 3, 2][i]!, period_s: null, direction_deg: null })) },
      observed_waves: { station: "Muskegon Buoy", height_ft: 4.6, period_s: 6, age_minutes: 20 },
    },
    ...over,
  });
  // docs/HOME-POLISH.md, 1: one value a measure, the reading first with its source and age, the forecast named as one.
  it("today: each tile leads with the reading, says where it is from and how old, and names the forecast as a forecast", () => {
    const w = waterNow(conditions({ surface_source: "Measured", surface_station: { name: "Muskegon Buoy", age_minutes: 20 } }) as never);
    expect(w.wind).toEqual({ value: "14", unit: "mph NNW", from: "Buoy · 20 min old", sub: "Forecast: eases to 6 by 6 PM", source: "buoy" });
    expect(w.waves).toEqual({ value: "4.6", unit: "ft", from: "Buoy · 20 min old", sub: "Forecast: 3–4 ft, next 4 hr", source: "buoy" });
    // Whole degrees, as the summary says it.
    expect(w.water).toEqual({ value: "44", unit: "°F", from: "Buoy · 20 min old", sub: "Forecast: air 35°, 20% rain", source: "buoy" });
  });
  it("with no station wind, the forecast's hour, named as the forecast and never as now", () => {
    const wind = waterNow(conditions({ readings: [] }) as never).wind;
    expect(wind).toMatchObject({ value: "14", unit: "mph NW", from: "NWS forecast · 7 AM", source: "forecast" });
    expect(JSON.stringify(wind)).not.toMatch(/\bnow\b/);
  });
  it("with no buoy waves, the forecast's range is the value and says so", () => {
    const waves = waterNow(conditions({ forecast_panel: { ...conditions().forecast_panel, observed_waves: null } }) as never).waves;
    expect(waves).toMatchObject({ value: "3–4", unit: "ft", from: "NWS forecast · next 4 hr", source: "forecast" });
  });
  it("a modeled surface says Lake model and its age", () => {
    const water = waterNow(conditions({ surface_source: "Modeled", model: { age_hours: 3 } }) as never).water;
    expect(water.source).toBe("model");
    expect(water.from).toBe("Lake model · 3 hr old");
  });
  it("words an age in minutes, hours, then days, and a station by its kind", () => {
    expect([ageWords(12), ageWords(59), ageWords(60), ageWords(8 * 60 + 29), ageWords(3 * 24 * 60)]).toEqual(["12 min old", "59 min old", "1 hr old", "8 hr old", "3 days old"]);
    expect([stationKind("Muskegon Buoy, MI"), stationKind("Muskegon County Airport"), stationKind("Ludington, MI")]).toEqual(["Buoy", "Airport", "Station"]);
    expect(measuredFrom("South Haven Buoy", 480)).toBe("Buoy · 8 hr old");
  });
  it("names the stations in full once, under the tiles", () => {
    expect(readingStations(conditions({ surface_station: { name: "Muskegon Buoy", age_minutes: 20 } }) as never)).toBe("Readings from Muskegon Buoy");
  });
  // docs/HOME-POLISH.md, 7: color, then model, then maker, so a cut line loses the maker first.
  it("orders a lure's line color, model, maker", () => {
    expect(lureLine("Green Dolphin", "Magnum Spoon", { lure_model: "Magnum", lure_maker: "Moonshine Lures" })).toBe("Green Dolphin · Magnum · Moonshine Lures");
    expect(lureLine("Green Dolphin", "Magnum Spoon", undefined)).toBe("Green Dolphin · Magnum Spoon");
  });
  it("a tile with nothing to show says so, never a guess", () => {
    const w = waterNow(conditions({ readings: [], water_temp_surface_f: null, forecast_panel: { ...conditions().forecast_panel, hours: [], forecast_waves: null, observed_waves: null } }) as never);
    for (const t of [w.wind, w.waves, w.water]) expect(t).toMatchObject({ value: "—", sub: "No reading" });
  });
  it("another day: the forecast for the chosen time, with no buoy line", () => {
    const w = waterNow(conditions({ time_window: "midday", sunrise: "2026-11-30T12:40:00Z", sunset: "2026-11-30T22:00:00Z", forecast_panel: { ...conditions().forecast_panel, is_today: false, observed_waves: null } }) as never);
    expect(w.wind.source).toBe("forecast");
    expect(w.waves.sub).not.toMatch(/Buoy/);
  });
});

describe("Run this today's dial and column (docs/HOME-REFINE.md, 4.7)", () => {
  it("the speed bar runs 1 to 4 mph, with the range's band where the numbers put it", () => {
    expect(SPEED_SCALE).toEqual({ min: 1, max: 4 });
    expect(scaleBand({ min: 2.4, max: 3.0 }, 1, 4)).toEqual({ left: 46.7, width: 20 });
    // Off the scale, the band stops at its ends.
    expect(scaleBand({ min: 0.5, max: 5 }, 1, 4)).toEqual({ left: 0, width: 100 });
    // A single speed still shows: a sliver, never nothing.
    expect(scaleBand({ min: 2.5, max: 2.5 }, 1, 4)).toEqual({ left: 50, width: 2 });
  });
  it("the depth bar runs from the surface to the water depth, or a quarter past the deepest number on the card", () => {
    expect(depthScale({ min: 25, max: 37 }, { min: 39, max: 42 }, 62)).toBe(62);
    expect(scaleBand({ min: 25, max: 37 }, 0, 62)).toEqual({ left: 40.3, width: 19.4 });
    expect(depthScale({ min: 60, max: 80 }, null, null)).toBe(100);
    expect(depthScale({ min: 30, max: 50 }, { min: 70, max: 72 }, null)).toBe(90);
    expect(scaleBand({ min: 60, max: 80 }, 0, 100)).toEqual({ left: 60, width: 20 });
  });
  it("the line under the depth restates the break or the water, and says nothing when there is neither", () => {
    expect(depthLine({ min: 25, max: 37 }, { min: 39, max: 42 }, 62)).toBe("Above the 39 ft break");
    expect(depthLine({ min: 60, max: 80 }, { min: 60, max: 60 }, null)).toBe("Below the 60 ft break");
    expect(depthLine({ min: 30, max: 50 }, { min: 40, max: 40 }, null)).toBe("Across the 40 ft break");
    expect(depthLine({ min: 52, max: 58 }, null, 62)).toBe("62 ft of water");
    expect(depthLine({ min: 52, max: 58 }, null, null)).toBeNull();
  });
});

describe("answerScale (docs/RUN-CARD-E4.md)", () => {
  it("puts speed on the Gauge's 1 to 4 mph scale with a tick each mph", async () => {
    const { answerScale } = await import("../src/lib/home-top");
    const s = answerScale("speed", { min: 1.8, max: 2.2 });
    expect(s.band).toEqual({ left: 26.7, width: 13.3 });
    expect(s.ticks.map((t) => t.label)).toEqual(["1", "2", "3", "4"]);
    expect(s.mark).toBeNull();
    expect(s.describe).toBe("1.8–2.2 mph on a scale of 1 to 4 mph");
  });
  it("marks and names the break on depth, and drops an end tick that would touch it", async () => {
    const { answerScale } = await import("../src/lib/home-top");
    const s = answerScale("depth", { min: 60, max: 80 }, { min: 60, max: 60 }, null);
    expect(s.mark).toBe(60); // scale 0 to 100: a quarter past 80
    expect(s.ticks.map((t) => t.label)).toEqual(["0", "60 break", "100"]);
    expect(s.describe).toBe("60–80 ft on a scale of 0 to 100 ft, break at 60 ft");
    const near = answerScale("depth", { min: 60, max: 80 }, { min: 95, max: 95 }, null);
    expect(near.ticks.map((t) => t.label)).toEqual(["0", "95 break"]); // scale 120; the break sits 21% from its end
    expect(answerScale("depth", { min: 70, max: 90 }, null, null).ticks.map((t) => t.label)).toEqual(["0", "60", "120"]);
  });
  it("uses the water depth as the scale and a middle tick when there is no break", async () => {
    const { answerScale } = await import("../src/lib/home-top");
    const s = answerScale("depth", { min: 30, max: 50 }, null, 140);
    expect(s.ticks.map((t) => t.label)).toEqual(["0", "70", "140"]);
    expect(s.band.left).toBeCloseTo(21.4, 1);
    expect(s.mark).toBeNull();
  });
});
