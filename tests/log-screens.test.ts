import { describe, expect, it } from "vitest";
import {
  boatSpeed, breakOffset, downMinutes, gridColor, lastTrip, noteIcon, notesOrder, noteWhere, passesByTrip, podium, portGrid, portsByPasses, ringState,
  seasonBar, speedLine, speedTrack, statsSeason, SWAP_MINUTES, swapAlert, swapDue, swapFraction, todaysSpeedRange, tripTotals, typeBar,
} from "@/lib/log-screens";
import type { DataNote, DataPass, DataProbe, DataTrip, LogData } from "@/lib/log-stats";

const trip = (id: string, port: string, day: string, extra: Partial<DataTrip> = {}): DataTrip => ({
  id, port, started_at: `2026-${day}T10:10:00Z`, ended_at: `2026-${day}T15:40:00Z`, lines: ["Port rigger"], clarity: "clear", speed_source: "gps", ...extra,
});
let n = 0;
const pass = (trip_id: string, port: string, extra: Partial<DataPass> = {}): DataPass => ({
  id: `p${++n}`, trip_id, port, line_name: "Port rigger", started_at: "2026-10-14T11:00:00Z", ended_at: "2026-10-14T11:30:00Z",
  lure_type: "spoon", lure_id: "l1", lure_name: "Magnum spoon", finish_id: null, finish_name: null, attractor_id: null, attractor_finish_id: null, leader_in: null,
  lure_depth_ft: 55, speed_mph: 2.3, speed_source: "gps", break_depth_ft: null, water_depth_ft: null, clarity: null, lat: null, lon: null,
  outcome: "no_hit", hit_at: null, species: null, recommendation_id: null, ...extra,
});
const probe = (trip_id: string, break_depth_ft: number | null, taken_at = "2026-10-14T11:05:00Z"): DataProbe => ({
  id: `r${++n}`, trip_id, port: "Ludington", taken_at, lat: null, lon: null, break_depth_ft, profile: null, speed_at_ball_mph: null, ball_depth_ft: null, surface_speed_mph: null,
});
const note = (id: string, extra: Partial<DataNote> = {}): DataNote => ({ id, subject_type: "port", subject_id: null, subject: "Ludington", port: "Ludington", body: "North wind.", pinned: false, written_at: "2026-10-14T12:00:00Z", ...extra });

describe("the boat's one speed (section 2 and 10)", () => {
  it("takes today's range from the spread's shared speed, or the setups' span, or none", () => {
    expect(todaysSpeedRange({ engine: { spread_speed_mph: { min: 1.8, max: 2.2 }, setups: [{ speed_mph: { min: 2.5, max: 2.9 } }] } })).toEqual({ min: 1.8, max: 2.2 });
    expect(todaysSpeedRange({ engine: { spread_speed_mph: null, setups: [{ speed_mph: { min: 2.0, max: 2.4 } }, { speed_mph: { min: 1.9, max: 2.2 } }] } })).toEqual({ min: 1.9, max: 2.4 });
    expect(todaysSpeedRange({ engine: { spread_speed_mph: null, setups: [] } })).toBeNull();
    expect(todaysSpeedRange(null)).toBeNull();
  });
  it("says fast, on pace or slow against the range, and where the speed comes from without one", () => {
    const range = { min: 1.8, max: 2.2 };
    expect(speedLine(2.4, range, "gps")).toBe("Today's range 1.8–2.2 mph. You're a little fast.");
    expect(speedLine(2.0, range, "gps")).toBe("Today's range 1.8–2.2 mph. You're on pace.");
    expect(speedLine(2.2, range, "gps")).toBe("Today's range 1.8–2.2 mph. You're on pace.");
    expect(speedLine(1.6, range, "probe")).toBe("Today's range 1.8–2.2 mph. You're a little slow.");
    expect(speedLine(null, range, "gps")).toBe("Today's range 1.8–2.2 mph.");
    expect(speedLine(2.0, null, "gps")).toBe("Speed from the phone's GPS.");
    expect(speedLine(2.0, null, "probe")).toBe("Speed from the probe at the ball.");
  });
  it("places the range band and the boat's tick on one track", () => {
    const t = speedTrack(2.0, { min: 1.8, max: 2.2 })!;
    expect(t.from).toBeGreaterThan(0); expect(t.to).toBeLessThan(1);
    expect(t.tick).toBeCloseTo((t.from + t.to) / 2, 5);
    expect(speedTrack(9, { min: 1.8, max: 2.2 })!.tick).toBeLessThanOrEqual(1);
    expect(speedTrack(null, { min: 1.8, max: 2.2 })!.tick).toBeNull();
    expect(speedTrack(2.0, null)).toBeNull();
  });
  it("reads the boat's speed from the GPS, or the probe at the ball when the trip says so", () => {
    expect(boatSpeed("gps", 2.3, { speed_at_ball_mph: 2.0 })).toBe(2.3);
    expect(boatSpeed("probe", 2.3, { speed_at_ball_mph: 2.0 })).toBe(2.0);
    expect(boatSpeed("probe", 2.3, null)).toBe(2.3);
    expect(boatSpeed("gps", null, { speed_at_ball_mph: 2.1 })).toBe(2.1);
    expect(boatSpeed(null, null, null)).toBeNull();
  });
});

describe("a rod card", () => {
  it("says how far the lure sits from the break, or nothing without a probe", () => {
    expect(breakOffset(60, 55)).toBe("5 ft under the break");
    expect(breakOffset(40, 55)).toBe("15 ft over the break");
    expect(breakOffset(55, 55)).toBe("At the break");
    expect(breakOffset(60, null)).toBeNull();
  });
  it("fills the Down ring toward the swap time, and stops full", () => {
    expect(SWAP_MINUTES).toBe(45);
    const start = "2026-10-14T11:00:00Z", at = (min: number) => Date.parse(start) + min * 60_000;
    expect(downMinutes(start, at(18.6))).toBe(18);
    expect(swapFraction(start, at(0))).toBe(0);
    expect(swapFraction(start, at(22.5))).toBeCloseTo(0.5, 5);
    expect(swapFraction(start, at(90))).toBe(1);
  });
  it("says when a rod's swap time has passed, and which rods are due, in the order they went down", () => {
    const start = "2026-10-14T11:00:00Z", at = (min: number) => Date.parse(start) + min * 60_000;
    expect(swapDue(start, at(44.9))).toBe(false);
    expect(swapDue(start, at(45))).toBe(true);
    const lines = [
      { name: "Port rigger", current: { started_at: "2026-10-14T11:10:00Z" } },
      { name: "Starboard rigger", current: { started_at: start } },
      { name: "Port diver", current: null },
    ];
    expect(swapAlert(lines, at(30))).toBeNull();
    // The starboard rigger at 50 min; the port rigger, down 10 min later, is at 40.
    expect(swapAlert(lines, at(50))).toBe("Starboard rigger is past 45 min. Consider changing baits.");
    expect(swapAlert(lines, at(56))).toBe("Starboard rigger and Port rigger are past 45 min. Consider changing baits.");
  });
});

const season = (): LogData => {
  const trips = [trip("t1", "Ludington", "10-14"), trip("t2", "Pentwater", "10-02"), trip("t3", "Ludington", "09-20")];
  const passes = [
    pass("t1", "Ludington", { outcome: "landed", species: "chinook", lure_depth_ft: 55, hit_at: "2026-10-14T11:20:00Z" }),
    pass("t1", "Ludington", { outcome: "landed", species: "coho", lure_depth_ft: 60, hit_at: "2026-10-14T12:20:00Z" }),
    pass("t1", "Ludington", { outcome: "lost", lure_depth_ft: 58, hit_at: "2026-10-14T12:40:00Z" }),
    pass("t1", "Ludington"),
    pass("t2", "Pentwater", { started_at: "2026-10-02T11:00:00Z", ended_at: "2026-10-02T11:30:00Z", outcome: "landed", species: "chinook" }),
    pass("t2", "Pentwater", { started_at: "2026-10-02T11:00:00Z", ended_at: "2026-10-02T11:30:00Z" }),
    pass("t3", "Ludington", { started_at: "2026-09-20T11:00:00Z", ended_at: "2026-09-20T11:30:00Z" }),
  ];
  return { trips, passes, probes: [probe("t1", 52, "2026-10-14T10:30:00Z"), probe("t1", 50)], notes: [] };
};

describe("Your log", () => {
  it("totals each trip, newest first, with a square per landed fish by species", () => {
    const t = tripTotals(season());
    expect(t.map((x) => x.id)).toEqual(["t1", "t2", "t3"]);
    expect(t[0]).toMatchObject({ passes: 4, hits: 3, landed: 2, squares: ["chinook", "coho"] });
    expect(t[2]).toMatchObject({ passes: 1, hits: 0, landed: 0, squares: [] });
  });
  it("sums the season, oldest trip first in the bars, and names the species landed most", () => {
    const s = seasonBar(tripTotals(season()));
    expect(s.hits.map((x) => x.hits)).toEqual([0, 1, 3]);
    expect(s.landed).toEqual([{ species: "chinook", count: 2 }, { species: "coho", count: 1 }]);
    expect(s.rate).toBeCloseTo(4 / 7, 5);
    expect(s.sentence).toBe("4 hits from 7 passes over 3 trips. Most landed: chinook.");
    const one: LogData = { trips: [trip("t9", "Ludington", "10-14")], passes: [pass("t9", "Ludington")], probes: [], notes: [] };
    expect(seasonBar(tripTotals(one)).sentence).toBe("0 hits from 1 pass over 1 trip.");
  });
  it("puts the last trip's fish at their depths against its latest break, and sums them up only when all sit just under it", () => {
    const data = season();
    const last = lastTrip(data, "t1");
    expect(last.break_ft).toBe(50);
    expect(last.fish.map((f) => f.label)).toEqual(["Chinook · 55", "Coho · 60", "Lost · 58"]);
    expect(last.summary).toBe("All just under the break");
    expect(last.caught.map((p) => p.species)).toEqual(["chinook", "coho"]);
    expect(lastTrip({ ...data, probes: [probe("t1", 46)] }, "t1").summary).toBeNull(); // 60 is 14 ft under
    expect(lastTrip({ ...data, probes: [] }, "t1")).toMatchObject({ break_ft: null, summary: null });
  });
});

describe("Stats", () => {
  const passes = [
    ...Array.from({ length: 9 }, (_, i) => pass("t1", "Ludington", { lure_depth_ft: 55, speed_mph: 2.3, outcome: i < 4 ? "landed" : "no_hit", species: "chinook" })),
    ...Array.from({ length: 2 }, (_, i) => pass("t1", "Ludington", { lure_depth_ft: 42, speed_mph: 2.1, outcome: i < 1 ? "lost" : "no_hit", lure_id: "l2", lure_name: "Plug A", lure_type: "plug" })),
    ...Array.from({ length: 8 }, (_, i) => pass("t1", "Ludington", { lure_depth_ft: 65, speed_mph: 2.4, outcome: i < 4 ? "hit" : "no_hit", lure_id: "l3", lure_name: "Fly B", lure_type: "flasher_fly" })),
    pass("t1", "Ludington", { lure_depth_ft: 30, speed_mph: 2.0 }),
    pass("t2", "Pentwater", { lure_depth_ft: 30, speed_mph: 2.0 }),
  ];
  it("lists ports by passes, most first", () => {
    expect(portsByPasses(passes)).toEqual(["Ludington", "Pentwater"]);
  });
  it("counts the port's depth by speed boxes and rings the one with most hits, fewer passes first", () => {
    const g = portGrid(passes, "Ludington");
    expect(g.depths).toEqual([30, 40, 50, 60]);
    expect(g.speeds).toEqual([2.0, 2.2, 2.4]);
    const box = (d: number, s: number) => g.cells.find((c) => c.depth === d && c.speed === s);
    expect(box(50, 2.2)).toMatchObject({ hits: 4, passes: 9 });
    expect(box(60, 2.4)).toMatchObject({ hits: 4, passes: 8 });
    expect(g.best).toMatchObject({ depth: 60, speed: 2.4 });
    expect(g.bestLine).toBe("Best: 60–70 ft at 2.4–2.6 mph · 4 hits in 8 passes");
    expect(g.passes).toBe(20); expect(g.hits).toBe(9);
  });
  it("colours a box from its hit rate alone, along one smooth gradient", () => {
    expect(gridColor(0, 3)).toBeNull(); // no hits: the dark surface
    expect(gridColor(2, 4)).toBe("var(--rate-50)");
    expect(gridColor(9, 10)).toBe("var(--rate-50)");
    expect(gridColor(1, 5)).toBe("var(--rate-20)");
    expect(gridColor(1, 10)).toBe("color-mix(in oklab, var(--rate-0), var(--rate-20) 50%)");
    expect(gridColor(2, 8)).toBe(gridColor(1, 4)); // equal rates, equal colours
  });
  it("stands the top three lures on a podium and splits the port's hits by lure type", () => {
    expect(podium(passes, "Ludington").map((l) => [l.name, l.hits, l.passes])).toEqual([["Fly B", 4, 8], ["Magnum spoon", 4, 10], ["Plug A", 1, 2]]);
    const bar = typeBar(passes, "Ludington");
    expect(bar.total).toBe(9);
    expect(bar.rows.map((r) => [r.name, r.label])).toEqual([["Flasher and fly", "4 of 9"], ["Spoon", "4 of 9"], ["Plug", "1 of 9"]]);
  });
  it("sums the season's passes, hours on the water and hits per hour", () => {
    const s = statsSeason(season());
    expect(s).toMatchObject({ passes: 7, hits: 4, trips: 3, hours: 16.5 });
    expect(s.perHour).toBeCloseTo(4 / 16.5, 5);
    expect(s.sentence).toBe("4 hits on 3 trips. A hit is a fish on, landed or not.");
  });
});

describe("My data", () => {
  it("fills each port's ring toward the floor and says what is left", () => {
    expect(ringState(8, 20)).toEqual({ fraction: 0.4, done: false, line: "12 to go" });
    expect(ringState(26, 20)).toEqual({ fraction: 1, done: true, line: "Counts now" });
  });
  it("groups the passes by trip, newest trip first, each trip's passes in time order", () => {
    const groups = passesByTrip(season());
    expect(groups.map((g) => [g.trip.id, g.passes.length])).toEqual([["t1", 4], ["t2", 2], ["t3", 1]]);
  });
});

describe("Notes", () => {
  it("lists pinned notes first, then the rest, each newest first", () => {
    const o = notesOrder([note("a", { written_at: "2026-10-01T00:00:00Z" }), note("b", { pinned: true, written_at: "2026-09-01T00:00:00Z" }), note("c", { written_at: "2026-10-05T00:00:00Z" }), note("d", { pinned: true, written_at: "2026-10-09T00:00:00Z" })]);
    expect(o.pinned.map((x) => x.id)).toEqual(["d", "b"]);
    expect(o.recent.map((x) => x.id)).toEqual(["c", "a"]);
  });
  it("draws what a note is about, and where and when", () => {
    expect(noteIcon(note("a"))).toBe("port");
    expect(noteIcon(note("a", { subject_type: "pattern" }))).toBe("pattern");
    expect(noteIcon(note("a", { subject_type: "trip" }))).toBe("trip");
    expect(noteIcon(note("a", { subject_type: "lure" }))).toBe("lure");
    expect(noteWhere(note("a"), [], "UTC")).toBe("Ludington · Oct 14");
    expect(noteWhere(note("a", { subject_type: "trip", port: null, subject_id: "t1" }), [trip("t1", "Pentwater", "10-14")], "UTC")).toBe("Pentwater · Oct 14");
    expect(noteWhere(note("a", { subject_type: "pattern", port: null }), [], "UTC")).toBe("Oct 14");
  });
});
