import { describe, expect, it } from "vitest";
import { DEPTH_BAND_FT, SPEED_BAND_MPH, bandLabel, hitPlot, logCsv, personalResults, portView, statsBy, type DataPass, type LogData } from "../src/lib/log-stats";

let n = 0;
const pass = (over: Partial<DataPass> = {}): DataPass => ({
  id: `p${++n}`, trip_id: "t1", port: "Ludington", line_name: "Port rigger", started_at: "2026-07-10T10:00:00Z", ended_at: "2026-07-10T10:30:00Z",
  lure_type: "spoon", lure_id: "L1", lure_name: "Magnum spoon", finish_id: "F1", finish_name: "Green glow", attractor_id: null, attractor_finish_id: null, leader_in: null,
  lure_depth_ft: 62, speed_mph: 2.5, speed_source: "gps", break_depth_ft: null, water_depth_ft: 140, clarity: "clear", lat: 43.95, lon: -86.55,
  outcome: "no_hit", hit_at: null, species: null, recommendation_id: null, ...over,
});

describe("statsBy", () => {
  const passes = [
    pass({ outcome: "landed" }), pass({ outcome: "lost", lure_depth_ft: 65 }), pass({ lure_depth_ft: 45, speed_mph: 2.1 }), pass({ lure_depth_ft: 48, speed_mph: 2.15, outcome: "hit" }),
    pass({ lure_type: "plug", lure_id: "L2", lure_name: "House plug", started_at: "2026-07-10T11:00:00Z", ended_at: "2026-07-10T12:30:00Z" }),
    pass({ lure_type: "plug", lure_id: null, lure_name: null }),
  ];
  it("counts passes, hours, hits and hits per hour by lure type, most hits first", () => {
    expect(statsBy(passes, "lure_type").map((r) => [r.key, r.name, r.passes, r.hours, r.hits, r.hits_per_hour])).toEqual([
      ["spoon", "Spoon", 4, 2, 3, 1.5], ["plug", "Plug", 2, 2, 0, 0],
    ]);
  });
  it("names the bands with the most hits, in the 10 ft and 0.2 mph bands the personal results use", () => {
    expect([DEPTH_BAND_FT, SPEED_BAND_MPH]).toEqual([10, 0.2]);
    const spoon = statsBy(passes, "lure_type")[0]!;
    expect(spoon.best_depth).toEqual({ from: 60, to: 70, passes: 2, hits: 2 });
    expect(spoon.best_speed).toEqual({ from: 2.4, to: 2.6, passes: 2, hits: 2 });
    expect(statsBy(passes, "lure_type")[1]!.best_depth).toBeNull(); // no hits, so no best band
    expect(bandLabel(spoon.best_depth!, "ft")).toBe("60 to 70 ft");
    expect(bandLabel(spoon.best_speed!, "mph", 1)).toBe("2.4 to 2.6 mph");
  });
  it("by lure, a pass with no lure recorded is grouped under its type as not recorded", () => {
    expect(statsBy(passes, "lure").map((r) => [r.name, r.passes, r.hits])).toEqual([["Magnum spoon", 4, 3], ["House plug", 1, 0], ["Plug, lure not recorded", 1, 0]]);
  });
  it("a lost fish and a bare hit both count as hits; hours never go below zero", () => {
    expect(statsBy([pass({ outcome: "lost", started_at: "2026-07-10T10:30:00Z", ended_at: "2026-07-10T10:00:00Z" })], "lure_type")[0]).toMatchObject({ hits: 1, hours: 0, hits_per_hour: null });
  });
});

describe("portView", () => {
  const many = (count: number, over: Partial<DataPass> = {}) => Array.from({ length: count }, () => pass(over));
  it("says nothing until there are 20 passes at the port, and how many are missing", () => {
    expect(portView([...many(12), ...many(30, { port: "Muskegon" })], "Ludington", 20)).toEqual({ port: "Ludington", passes: 12, needed: 8, best: null });
  });
  it("after that, gives what has worked: lure type, lure, depth and speed band with their counts", () => {
    const v = portView([...many(14), ...many(6, { outcome: "landed", lure_type: "plug", lure_id: "L2", lure_name: "House plug", lure_depth_ft: 33, speed_mph: 2.0 })], "Ludington", 20);
    expect(v).toMatchObject({ passes: 20, needed: 0 });
    expect(v.best).toEqual({
      lure_type: { name: "Plug", passes: 6, hits: 6 }, lure: { name: "House plug", passes: 6, hits: 6 },
      depth: { from: 30, to: 40, passes: 6, hits: 6 }, speed: { from: 2, to: 2.2, passes: 6, hits: 6 },
    });
  });
  it("with 20 passes and no hit at all, there is nothing that worked to name", () => {
    expect(portView(many(20), "Ludington", 20)).toEqual({ port: "Ludington", passes: 20, needed: 0, best: { lure_type: null, lure: null, depth: null, speed: null } });
  });
});

describe("personalResults", () => {
  it("groups by port and month at the port's clock, newest month first, each with what is still needed", () => {
    const rows = personalResults([
      pass({ outcome: "landed" }), pass(), pass({ started_at: "2026-08-01T03:30:00Z", ended_at: "2026-08-01T03:50:00Z" }), // 11:30 PM July 31 at the port
      pass({ port: "Muskegon", started_at: "2026-09-02T12:00:00Z", ended_at: "2026-09-02T12:20:00Z" }),
    ], 20);
    expect(rows.map((r) => [r.port, r.month, r.month_name, r.passes, r.hits, r.needed])).toEqual([["Muskegon", 9, "September", 1, 0, 19], ["Ludington", 7, "July", 3, 1, 17]]);
    expect(rows[1]!.best.lure).toEqual({ name: "Magnum spoon", passes: 3, hits: 1 });
  });
});

describe("hitPlot", () => {
  it("places each hit with a position east and north of the middle of them all, in miles", () => {
    const plot = hitPlot([pass({ outcome: "landed", lat: 44, lon: -86.5 }), pass({ outcome: "hit", lat: 44.0145, lon: -86.5 }), pass({ lat: 45, lon: -86 }), pass({ outcome: "landed", lat: null, lon: null })]);
    expect(plot.points).toHaveLength(2);
    expect(plot.unplaced).toBe(1);
    expect(plot.points[0]!.north_mi).toBeCloseTo(-0.5, 1);
    expect(plot.points[1]!.north_mi).toBeCloseTo(0.5, 1);
    expect(plot.points[0]!.east_mi).toBeCloseTo(0, 5);
    expect(plot.span_mi).toBeGreaterThanOrEqual(1);
  });
  it("is empty with no placed hits", () => expect(hitPlot([pass()])).toEqual({ points: [], unplaced: 0, span_mi: 1 }));
});

describe("logCsv", () => {
  const data: LogData = {
    trips: [{ id: "t1", port: "Ludington", started_at: "2026-07-10T09:00:00Z", ended_at: "2026-07-10T13:00:00Z", lines: ["Port rigger"], clarity: "clear", speed_source: "gps" }],
    passes: [pass({ id: "p-a", outcome: "landed", hit_at: "2026-07-10T10:20:00Z", species: "chinook" })],
    probes: [{ id: "r1", trip_id: "t1", port: "Ludington", taken_at: "2026-07-10T09:30:00Z", lat: 43.9, lon: -86.5, break_depth_ft: 62, profile: [{ depth_ft: 20, temp_f: 60 }], speed_at_ball_mph: 2.4, ball_depth_ft: 60, surface_speed_mph: 2.6 }],
    notes: [{ id: "n1", subject_type: "port", subject_id: "x", subject: "Ludington", port: "Ludington", body: 'Said "go deep",\nthen =SUM(A1)', pinned: true, written_at: "2026-07-10T14:00:00Z" }],
  };
  const csv = logCsv(data);
  const lines = csv.trim().split("\r\n");
  it("is one sheet with a kind column, a header and one row per trip, pass, reading and note", () => {
    expect(lines[0]!.startsWith("kind,id,trip_id,port,started_at,ended_at,")).toBe(true);
    expect(csv.split("\r\n").filter((l) => /^(trip|pass|probe|note),/.test(l)).map((l) => l.split(",")[0])).toEqual(["trip", "pass", "probe", "note"]);
    expect(lines.find((l) => l.startsWith("pass,"))).toContain("p-a,t1,Ludington,2026-07-10T10:00:00Z,2026-07-10T10:30:00Z");
    expect(lines.find((l) => l.startsWith("pass,"))).toContain("Magnum spoon,Green glow");
  });
  it("quotes commas, quotes and line breaks, and defuses a cell a spreadsheet would run as a formula", () => {
    expect(csv).toContain('"Said ""go deep"",\nthen =SUM(A1)"');
    expect(logCsv({ ...data, notes: [{ ...data.notes[0]!, body: "=HYPERLINK(1)" }] })).toContain(",'=HYPERLINK(1)");
  });
  it("writes the same number of cells on every row", () => {
    const cells = (line: string) => line.replace(/"(?:[^"]|"")*"/g, "x").split(",").length;
    const rows = logCsv({ ...data, notes: [] }).trim().split("\r\n");
    expect(new Set(rows.map(cells)).size).toBe(1);
  });
});
