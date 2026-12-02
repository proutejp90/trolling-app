import { describe, expect, it } from "vitest";
import { resolvePlaceTime } from "../src/server/ask/place-time";

const ports = ["Ludington", "Grand Haven", "Muskegon", "Manistee", "Pentwater", "St. Joseph", "South Haven"];
// Wednesday 14 October 2026, 10:00 in Michigan.
const now = new Date("2026-10-14T14:00:00Z");
const tz = "America/Detroit";
const at = (text: string, extra: { current?: string | null; home?: string | null } = {}) => resolvePlaceTime(text, { ports, now, timeZone: tz, current: extra.current ?? null, home: extra.home ?? null });

describe("resolve_place_time", () => {
  it("finds the port named in the question, in any case or spelling of St.", () => {
    expect(at("What's working out of Ludington right now?")).toMatchObject({ port: "Ludington", port_from: "question", date: "2026-10-14", part_of_day: "now" });
    expect(at("how's the water off grand haven")).toMatchObject({ port: "Grand Haven" });
    expect(at("break off St Joseph today")).toMatchObject({ port: "St. Joseph" });
    expect(at("anything at south haven")).toMatchObject({ port: "South Haven" });
  });
  it("resolves tomorrow morning and Saturday in the angler's time zone", () => {
    expect(at("How's the water off Grand Haven tomorrow morning?")).toMatchObject({ date: "2026-10-15", part_of_day: "morning" });
    expect(at("Is it fishable Saturday out of Muskegon?")).toMatchObject({ port: "Muskegon", date: "2026-10-17", part_of_day: null });
    // Late at night in Michigan it is already the next day in UTC: the angler's own day counts.
    expect(resolvePlaceTime("tomorrow", { ports, now: new Date("2026-10-15T03:30:00Z"), timeZone: tz, current: "Ludington", home: null }).date).toBe("2026-10-15");
    expect(at("first light tomorrow")).toMatchObject({ part_of_day: "first_light" });
    expect(at("this evening")).toMatchObject({ part_of_day: "evening", date: "2026-10-14" });
  });
  it("reads a past month for a log question: last August, or August alone, is the August just gone", () => {
    expect(at("What worked for me last August around 80 feet?")).toMatchObject({ month: { year: 2026, month: 8 }, date: "2026-10-14" });
    expect(at("What worked for me in August?")).toMatchObject({ month: { year: 2026, month: 8 } });
    expect(at("what worked in november")).toMatchObject({ month: { year: 2025, month: 11 } });
    expect(at("Where's the break today?").month).toBeNull();
  });
  it("with no port named, uses the port on screen, then the home port, then asks", () => {
    expect(at("Where's the break today?", { current: "Pentwater", home: "Ludington" })).toMatchObject({ port: "Pentwater", port_from: "current" });
    expect(at("Where's the break today?", { home: "Ludington" })).toMatchObject({ port: "Ludington", port_from: "home" });
    expect(at("Where's the break today?")).toMatchObject({ port: null, port_from: null });
  });
});
