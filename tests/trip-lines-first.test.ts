/** The trip screen, lines first (docs/TRIP-LINES-FIRST.md): rod order, the lines-in setups, and a trip left open. */
import { describe, expect, it } from "vitest";
import { emptyLog, fishOn, setLine, startTrip, touched, type LogState, type Setup, type TripState } from "@/lib/trip";
import { allDownCount, endAtLabel, lastLogged, linesInSetup, setGroup, setOrder, speedCellLine, staleTrip, stillOutTitle, TRIP_STALE_HOURS } from "@/lib/log-screens";

const spoon: Setup = { lure_type: "spoon", lure_id: "l1", finish_id: null, attractor_id: null, attractor_finish_id: null, leader_in: null, lure_depth_ft: 50, speed_mph: 2.2 };
let k = 0;
const id = () => `id${++k}`;
const START = "2026-12-04T11:12:00.000Z"; // Fri 6:12 AM in Michigan
const H = 3_600_000;
const started = (lines: string[]): LogState => startTrip(emptyLog(), { port: "Grand Haven", lines, clarity: "clear", speed_source: "gps" }, START, id);

describe("rod order", () => {
  it("puts riggers first, then divers, then the other rods, then flat lines", () => {
    expect(["Port rigger", "Center rigger", "Slide diver", "Port magnum diver", "Copper 300", "SWR 5", "Lead core 10", "Torpedo", "Port board", "Bouncer", "Flat line"].map(setGroup))
      .toEqual([1, 1, 2, 2, 3, 3, 3, 3, 3, 3, 4]);
  });
  it("keeps the trip's own order inside each group", () => {
    const rows = ["Flat line", "Copper 300", "Port diver", "Port rigger", "Starboard diver", "Starboard rigger"].map((name) => ({ line: { name, current: null, last: null, hit: null } }));
    expect(setOrder(rows).map((r) => r.line.name)).toEqual(["Port rigger", "Starboard rigger", "Port diver", "Starboard diver", "Copper 300", "Flat line"]);
  });
});

describe("the strip", () => {
  it("shows today's range, or the pace outside it, and nothing without a range", () => {
    const r = { min: 1, max: 1.5 };
    expect(speedCellLine(1.3, r)).toBe("Range 1.0–1.5");
    expect(speedCellLine(null, r)).toBe("Range 1.0–1.5");
    expect(speedCellLine(1.62, r)).toBe("A little fast");
    expect(speedCellLine(0.8, r)).toBe("A little slow");
    expect(speedCellLine(1.3, null)).toBeNull();
  });
});

describe("lines in", () => {
  it("takes today's setup first, then the rod's last, else none", () => {
    const today = { ...spoon, lure_depth_ft: 70 };
    expect(linesInSetup(today, { ...spoon, lure_depth_ft: 40 })?.lure_depth_ft).toBe(70);
    expect(linesInSetup(null, { ...spoon, lure_depth_ft: 40 })?.lure_depth_ft).toBe(40);
    expect(linesInSetup(null, null)).toBeNull();
  });
  it("once a rod has run on this trip, its last setup comes first, so Down puts back what the angler chose", () => {
    const today = { ...spoon, lure_depth_ft: 70 }, mine = { ...spoon, lure_type: "plug" as const, lure_depth_ft: 40 };
    expect(linesInSetup(today, mine, true)).toEqual(mine);
    expect(linesInSetup(today, null, true)).toEqual(today);
  });
  it("counts only rods with a setup, and leaves the button out under two", () => {
    expect(allDownCount([spoon, spoon, null, spoon])).toBe(3);
    expect(allDownCount([spoon, null])).toBe(0);
  });
});

describe("a trip left open", () => {
  it("is stale only after the stale hours with nothing logged", () => {
    const s = started(["Port rigger"]);
    const t0 = Date.parse(START);
    expect(TRIP_STALE_HOURS).toBe(4);
    expect(staleTrip(s.trip!, t0 + 3.9 * H, null)).toBeNull();
    expect(staleTrip(s.trip!, t0 + 4 * H, null)).toEqual({ since: START });
  });

  it("counts from the last thing the angler logged, kept by touched", () => {
    const s0 = started(["Port rigger"]);
    const at = "2026-12-04T16:58:00.000Z";
    const s1 = touched(s0, setLine(s0, 0, spoon, at, id), at);
    expect(s1.trip!.logged_at).toBe(at);
    expect(lastLogged(s1.trip!)).toBe(at);
    expect(staleTrip(s1.trip!, Date.parse(at) + 3 * H, null)).toBeNull();
    // A step that changes nothing (fish on with no line down) leaves the time alone.
    const s2 = touched(s1, s1, "2026-12-04T18:00:00.000Z");
    expect(s2.trip!.logged_at).toBe(at);
  });

  it("keeps a voice step's Undo working: the trip it remembers is the one with the time", () => {
    const s0 = started(["Port rigger"]);
    const at = "2026-12-04T12:00:00.000Z";
    const s1 = setLine(s0, 0, spoon, at, id);
    const said = { ...s1, voiceLast: { op: { type: "voice", id: "v1", trip_id: s1.trip!.id, spoken_at: at, text: "x", parsed: null, parser: "device", status: "saved", entry_ids: [] }, at, before: s0.trip!, after: s1.trip!, actions: [] } } as LogState;
    const s2 = touched(s0, said, at);
    expect(s2.voiceLast!.after).toBe(s2.trip);
  });

  it("works for a trip saved before the field, from its lines, hits and probe", () => {
    let s = started(["Port rigger", "Starboard rigger"]);
    s = setLine(s, 0, spoon, "2026-12-04T12:00:00.000Z", id);
    s = setLine(s, 1, spoon, "2026-12-04T13:00:00.000Z", id);
    s = fishOn(s, 1, "2026-12-04T16:58:00.000Z");
    const old: TripState = { ...s.trip! };
    delete old.logged_at;
    expect(lastLogged(old)).toBe("2026-12-04T16:58:00.000Z");
  });

  it("I'm still out waits another stale hours from when it was tapped", () => {
    const s = started(["Port rigger"]);
    const tapped = Date.parse(START) + 5 * H;
    expect(staleTrip(s.trip!, tapped + 3 * H, new Date(tapped).toISOString())).toBeNull();
    expect(staleTrip(s.trip!, tapped + 4 * H, new Date(tapped).toISOString())).toEqual({ since: START });
  });

  it("names the day by the phone's clock", () => {
    const tz = "America/Detroit";
    const since = "2026-12-04T16:58:00.000Z"; // Fri 11:58 AM
    expect(stillOutTitle(START, Date.parse("2026-12-04T20:00:00Z"), tz)).toBe("Still out?");
    expect(stillOutTitle(START, Date.parse("2026-12-05T14:00:00Z"), tz)).toBe("Still out from yesterday?");
    expect(stillOutTitle(START, Date.parse("2026-12-10T14:00:00Z"), tz)).toBe("Still out from Friday?");
    expect(endAtLabel(since, Date.parse("2026-12-04T22:00:00Z"), tz)).toBe("11:58 AM");
    expect(endAtLabel(since, Date.parse("2026-12-10T14:00:00Z"), tz)).toBe("Fri 11:58 AM");
  });
});
