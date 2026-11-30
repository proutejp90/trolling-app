import { describe, expect, it } from "vitest";
import { coverageLimit, dayName, seasonLine, targetsLine } from "../src/lib/year-round";
import { averageSurface } from "../src/server/season";

const limits = { max_f: 50, days: 7, start: 1101, end: 415, guard_start: 601, guard_end: 930 };
const week = (station: string, distance_mi: number, temps_f: number[]) =>
  temps_f.map((f, i) => ({ station, distance_mi, day: `2026-05-0${i + 1}`, temp_c: (f - 32) * 5 / 9 }));

describe("the 7-day surface average", () => {
  it("averages the nearest station's days", () => {
    expect(averageSurface(week("Buoy A", 3, [47, 48, 48, 49, 48, 48, 48]), 4)).toMatchObject({ temp_f: 48, station: "Buoy A", days: 7 });
  });
  it("one cold day in a week that averages 53 does not make it cold", () => {
    const a = averageSurface(week("Buoy A", 3, [55, 55, 54, 55, 44, 54, 54]), 4)!;
    expect(a.temp_f).toBe(53);
  });
  it("passes over a station with too few days and takes the next nearest", () => {
    const rows = [...week("Near", 2, [41, 41]), ...week("Far", 12, [52, 52, 52, 52, 52])];
    expect(averageSurface(rows, 4)).toMatchObject({ station: "Far", temp_f: 52, days: 5 });
    expect(averageSurface(week("Near", 2, [41, 41]), 4)).toBeNull();
    expect(averageSurface([], 4)).toBeNull();
  });
});

describe("the season line", () => {
  it("names the rules, the station and the temperature that decided it", () => {
    expect(seasonLine({ cold: true, basis: "measured", temp_f: 48 }, { name: "Ludington buoy", days: 7 }, limits))
      .toBe("Cold-water rules apply. The surface at Ludington buoy averaged 48 °F over the last 7 days, below the 50 °F line.");
    expect(seasonLine({ cold: false, basis: "measured", temp_f: 52 }, { name: "Ludington buoy", days: 5 }, limits))
      .toBe("Chinook rules apply. The surface at Ludington buoy averaged 52 °F over 5 of the last 7 days, not below the 50 °F line.");
  });
  it("says when the model decided, and that it is modeled", () => {
    expect(seasonLine({ cold: true, basis: "modeled", temp_f: 41.4 }, null, limits)).toMatch(/NOAA's lake model decided: it puts the surface at 41 °F, below the 50 °F line\. That is modeled, not measured\./);
  });
  it("says when the calendar decided", () => {
    expect(seasonLine({ cold: true, basis: "dates", temp_f: null }, null, limits))
      .toBe("Cold-water rules apply. No surface temperature is available for this date, so the calendar decided: the cold-water rules run from November 1 to April 15.");
    expect(seasonLine({ cold: false, basis: "dates", temp_f: null }, null, limits)).toMatch(/^Chinook rules apply\. No surface temperature/);
  });
  it("in summer speaks only when a cold surface might suggest the cold season", () => {
    expect(seasonLine({ cold: false, basis: "summer_guard", temp_f: 45 }, null, limits)).toMatch(/Chinook rules apply\. The surface is 45 °F, but from June 1 to September 30 .* upwelling/);
    expect(seasonLine({ cold: false, basis: "summer_guard", temp_f: 66 }, null, limits)).toBeNull();
    expect(seasonLine({ cold: false, basis: "summer_guard", temp_f: null }, null, limits)).toBeNull();
  });
});

describe("words", () => {
  it("lists the targets, first one first", () => {
    expect(targetsLine(["Brown trout", "Steelhead", "Coho"])).toBe("Brown trout, steelhead and coho");
    expect(targetsLine(["Chinook"])).toBe("Chinook");
  });
  it("names a day of the year", () => { expect(dayName(415)).toBe("April 15"); expect(dayName(1101)).toBe("November 1"); });
  it("says what the rules cover by period", () => {
    expect(coverageLimit({ cold: false })).toMatch(/April to October.*Chinook/);
    expect(coverageLimit({ cold: true })).not.toMatch(/Chinook/);
  });
});
