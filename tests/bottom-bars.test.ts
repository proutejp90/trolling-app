import { describe, expect, it } from "vitest";
import { tabFor, tripBarLine, tripLength } from "@/lib/bottom-bars";
import type { TripState } from "@/lib/trip";
import { dialArc } from "@/components/quiz/home-answer";

describe("tabFor", () => {
  it("lights Today on Home and the tab of each screen", () => {
    expect(tabFor("/")).toBe("today");
    expect(tabFor("/?fish=coho")).toBe("today");
    expect(tabFor("/map")).toBe("map");
    expect(tabFor("/map/")).toBe("map");
    expect(tabFor("/weather")).toBe("weather");
    expect(tabFor("/log")).toBe("log");
    expect(tabFor("/log/trip/abc")).toBe("log");
  });
  it("lights no tab on a port's pages or other screens", () => {
    expect(tabFor("/port/leland/catches")).toBeNull();
    expect(tabFor("/settings")).toBeNull();
    expect(tabFor("/mapping")).toBeNull();
  });
});

describe("tripLength", () => {
  const start = "2026-10-14T12:00:00Z";
  const at = (min: number) => Date.parse(start) + min * 60_000;
  it("says just started under a minute", () => expect(tripLength(start, at(0.5))).toBe("Just started"));
  it("gives minutes", () => expect(tripLength(start, at(25))).toBe("25 min"));
  it("gives hours and minutes", () => expect(tripLength(start, at(102))).toBe("1 h 42 min"));
});

describe("tripBarLine", () => {
  const trip = {
    id: "t", port: "Grand Haven", started_at: "2026-10-14T12:00:00Z", ended_at: null, clarity: null, speed_source: null,
    water_depth_ft: null, break_depth_ft: null, tally: { passes: 3, hits: 2, landed: 1 },
    lines: [{ current: { lure: "a" } }, { current: { lure: "b" } }, { current: null }, { off: true, current: { lure: "c" } }],
  } as unknown as TripState;
  it("counts the lines down and the fish", () => {
    expect(tripBarLine(trip, Date.parse("2026-10-14T13:42:00Z"))).toEqual({ title: "Trip on · 1 h 42 min", sub: "Grand Haven · 2 lines down · 1 fish" });
  });
  it("says one line in the singular", () => {
    const one = { ...trip, lines: [trip.lines[0]] } as TripState;
    expect(tripBarLine(one, Date.parse("2026-10-14T12:00:10Z")).sub).toBe("Grand Haven · 1 line down · 1 fish");
    expect(tripBarLine(one, Date.parse("2026-10-14T12:00:10Z")).title).toBe("Trip on · just started");
  });
});

describe("dialArc", () => {
  it("draws the short way for a range under half the dial and the long way past it", () => {
    expect(dialArc(10, 40)).toMatch(/ 0 0 1 /);
    expect(dialArc(0, 100)).toMatch(/ 0 1 1 /);
  });
  it("starts and ends at the dial's ends: bottom left to bottom right", () => {
    const [, ax, ay] = dialArc(0, 100).match(/^M([\d.]+),([\d.]+)/)!;
    const [, bx, by] = dialArc(0, 100).match(/ ([\d.]+),([\d.]+)$/)!;
    expect(Number(ax)).toBeLessThan(80);
    expect(Number(bx)).toBeGreaterThan(80);
    expect(Number(ay)).toBeCloseTo(Number(by), 1);
    expect(Number(ay)).toBeGreaterThan(80);
  });
  it("never draws an empty arc", () => expect(dialArc(50, 50)).not.toMatch(/M([\d.]+),([\d.]+) A.* \1,\2$/));
});
