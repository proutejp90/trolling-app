import { describe, expect, it } from "vitest";
import { confidenceLine, firstClause, noReadings, readingsNote, spreadLine, tripDateLine } from "../src/lib/home-h1c";

const TZ = "America/Detroit";

describe("tripDateLine", () => {
  it("says Today with the weekday and the update time", () => {
    expect(tripDateLine({ date: "2026-10-14", today: "2026-10-14", updatedAt: "2026-10-14T14:02:00Z", stale: false }, TZ)).toBe("Today, Wed Oct 14 · 10:02 AM");
  });
  it("names another day with a comma after the weekday", () => {
    expect(tripDateLine({ date: "2026-10-15", today: "2026-10-14", updatedAt: "2026-10-14T14:02:00Z", stale: false }, TZ)).toBe("Thu, Oct 15 · 10:02 AM");
  });
  it("shows nothing after the day when there is no update yet", () => {
    expect(tripDateLine({ date: "2026-10-14", today: "2026-10-14", updatedAt: null, stale: false }, TZ)).toBe("Today, Wed Oct 14");
  });
  it("says Stale before the time when the readings are old", () => {
    expect(tripDateLine({ date: "2026-10-14", today: "2026-10-14", updatedAt: "2026-10-14T14:02:00Z", stale: true }, TZ)).toBe("Today, Wed Oct 14 · Stale · 10:02 AM");
  });
});

describe("firstClause", () => {
  it("cuts at the first comma and lowers the first letter", () => {
    expect(firstClause("No buoy near Muskegon is reporting, so depth comes from month defaults.")).toBe("no buoy near Muskegon is reporting");
  });
  it("cuts at a full stop or semicolon", () => {
    expect(firstClause("Live readings back the depth. Reports agree.")).toBe("live readings back the depth");
    expect(firstClause("The buoy is fresh; reports agree")).toBe("the buoy is fresh");
  });
  it("keeps an acronym's capitals", () => {
    expect(firstClause("NOAA's lake model sets the depth, not a buoy.")).toBe("NOAA's lake model sets the depth");
  });
  it("gives null for nothing, or a clause too long to read as a line", () => {
    expect(firstClause("")).toBeNull();
    expect(firstClause("A".repeat(10) + " " + "word ".repeat(20))).toBeNull();
  });
});

describe("confidenceLine", () => {
  it("joins the confidence word and the short reason", () => {
    expect(confidenceLine("low", "No live readings yet, so depth is from month defaults.")).toBe("Low confidence · no live readings yet");
  });
  it("with no reason, or one too long for a line, says the level and claims nothing", () => {
    expect(confidenceLine("high", "")).toBe("High confidence");
    expect(confidenceLine("medium", null)).toBe("Medium confidence");
    expect(confidenceLine("low", undefined)).toBe("Low confidence");
    expect(confidenceLine("low", "Water temperatures are inside the usual band for brown trout in December, but there are no catches logged here")).toBe("Low confidence");
  });
  it("takes a second reason when the first is too long: the agent's words, then the template's", () => {
    expect(confidenceLine("low", "Water temperatures are inside the usual band for brown trout in December, but there are no catches logged here", "Depth comes from the brown trout rules.")).toBe("Low confidence · depth comes from the brown trout rules");
  });
  it("adds when the readings are from, when given", () => {
    expect(confidenceLine("low", "Depth comes from the brown trout rules.", null, "3:01 PM")).toBe("Low confidence · depth comes from the brown trout rules · readings 3:01 PM");
  });
});

describe("spreadLine", () => {
  it("names the default setup's line count", () => {
    expect(spreadLine({ name: "My rods", isDefault: true, lines: 4 })).toEqual({ text: "Your default spread · 4 lines", action: "Edit rods" });
    expect(spreadLine({ name: "My rods", isDefault: true, lines: 1 })).toEqual({ text: "Your default spread · 1 line", action: "Edit rods" });
  });
  it("names another setup by its name", () => {
    expect(spreadLine({ name: "Kids' trip", isDefault: false, lines: 2 })).toEqual({ text: "Kids' trip · 2 lines", action: "Edit rods" });
  });
  it("says there are no rods yet", () => {
    expect(spreadLine(null)).toEqual({ text: "No rods set up yet", action: "Set up my rods" });
    expect(spreadLine({ name: "My rods", isDefault: true, lines: 0 })).toEqual({ text: "No rods set up yet", action: "Set up my rods" });
  });
});

describe("noReadings and readingsNote", () => {
  const none = { value: "—" }, some = { value: "8" };
  it("is true only when all three tiles have no reading", () => {
    expect(noReadings({ wind: none, waves: none, water: none })).toBe(true);
    expect(noReadings({ wind: some, waves: none, water: none })).toBe(false);
  });
  it("says the buoy hasn't reported, with the check time, when nothing has", () => {
    expect(readingsNote({ port: "Muskegon", isToday: true, kind: "today", none: true, checked: "10:02 AM", readingsFrom: null }))
      .toEqual({ line: "No buoy readings yet · checked 10:02 AM", note: "Muskegon's buoy hasn't reported for this time · checked 10:02 AM" });
  });
  it("says only when fresh readings are from", () => {
    expect(readingsNote({ port: "Muskegon", isToday: true, kind: "today", none: false, checked: "10:02 AM", readingsFrom: "9:40 AM" })).toEqual({ line: null, note: "Readings from 9:40 AM · checked 10:02 AM" });
    // The stations' full names, when the tiles above carry only "Buoy · 8 hr old" (docs/HOME-POLISH.md, 1).
    expect(readingsNote({ port: "Muskegon", isToday: true, kind: "today", none: false, checked: "10:02 AM", readingsFrom: "9:40 AM", stations: "Readings from Muskegon Buoy, MI" }).note).toBe("Readings from Muskegon Buoy, MI · checked 10:02 AM");
  });
  it("says when it checked when there is no reading time", () => {
    expect(readingsNote({ port: "Muskegon", isToday: true, kind: "today", none: false, checked: "10:02 AM", readingsFrom: null })).toEqual({ line: null, note: "Checked 10:02 AM" });
    expect(readingsNote({ port: "Muskegon", isToday: true, kind: "today", none: true, checked: null, readingsFrom: null }).line).toBe("No buoy readings yet");
  });
  it("says what kind of day another day is", () => {
    expect(readingsNote({ port: "Muskegon", isToday: false, kind: "forecast", none: false, checked: "10:02 AM", readingsFrom: null }).note).toBe("A forecast day");
    expect(readingsNote({ port: "Muskegon", isToday: false, kind: "past", none: false, checked: null, readingsFrom: null }).note).toBe("Shown for review, not as advice");
    expect(readingsNote({ port: "Muskegon", isToday: false, kind: "beyond", none: true, checked: null, readingsFrom: null })).toEqual({ line: "Forecasts do not reach this date", note: null });
  });
});
