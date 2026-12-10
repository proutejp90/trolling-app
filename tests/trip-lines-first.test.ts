/** The trip screen, lines first (docs/TRIP-LINES-FIRST.md): the order rods are set in, the strip's words, the rows' words and a trip left open. */
import { describe, expect, it } from "vitest";
import { allDownCount, paceWord, rangeWord, SET_ORDER, setGroup, setOrder, staleWords, tripStale, TRIP_STALE_HOURS } from "@/lib/log-screens";
import { addNote, addProbe, emptyLog, endTrip, fishOn, lastLogged, linesDown, pull, setLine, startTrip, stillOut, type LineState, type LogState, type Setup } from "@/lib/trip";
import { rowSetup } from "@/lib/trip-view";
import { rodOrder } from "@/lib/edit-rods";
import { validOp } from "@/server/log/sync";
import type { Catalog } from "@/lib/log-store";

let n = 0;
const ids = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const spoon: Setup = { lure_type: "spoon", lure_id: null, finish_id: null, attractor_id: null, attractor_finish_id: null, leader_in: null, lure_depth_ft: 60, speed_mph: 2.4 };
const row = (name: string, extra: Partial<LineState> = {}) => ({ line: { name, current: null, last: null, hit: null, ...extra } as LineState });
/** A time on the phone's own clock, so the day and hour words don't depend on the machine's time zone. */
const local = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m).toISOString();
const begin = (at: string, lines = ["Port rigger", "Starboard diver", "Flat line"]) => startTrip(emptyLog(), { port: "Ludington", lines, clarity: "clear", speed_source: "gps" }, at, ids);

describe("the order rods are set in (section 3a)", () => {
  it("is one list: riggers, divers, everything else, then flat lines", () => {
    expect(SET_ORDER).toEqual(["rigger", "diver", "other", "flat"]);
    expect(["Port rigger", "Center rigger", "Starboard diver", "Port slide diver", "Lead core 5", "Copper 300", "SWR 1", "Torpedo", "Port board", "Mast line", "Bouncer", "Flat line", "Something else"].map(setGroup))
      .toEqual([0, 0, 1, 1, 2, 2, 2, 2, 2, 2, 2, 3, 2]);
  });
  it("keeps the trip's own order inside a group, with a rod added mid-trip first in its group", () => {
    const rows = [row("Flat line"), row("Port diver"), row("Port rigger"), row("Lead core 5"), row("Starboard rigger"), row("Center rigger", { added_at: "2026-12-04T12:00:00.000Z" })];
    expect(setOrder(rodOrder(rows)).map((r) => r.line.name)).toEqual(["Center rigger", "Port rigger", "Starboard rigger", "Port diver", "Lead core 5", "Flat line"]);
  });
});

describe("the strip (section 2)", () => {
  it("says today's range in the small line, and nothing without one", () => {
    expect(rangeWord({ min: 1, max: 1.5 })).toBe("Range 1.0–1.5");
    expect(rangeWord(null)).toBeNull();
  });
  it("says fast or slow only outside the range, at the tenth the screen shows", () => {
    const range = { min: 1.8, max: 2.2 };
    expect(paceWord(2.4, range)).toBe("A little fast");
    expect(paceWord(1.6, range)).toBe("A little slow");
    expect(paceWord(2.2, range)).toBeNull();
    expect(paceWord(2.24, range)).toBeNull();
    expect(paceWord(null, range)).toBeNull();
    expect(paceWord(2.4, null)).toBeNull();
  });
});

describe("a rod's row (sections 3 and 9)", () => {
  const catalog = { lures: [{ id: "l1", name: "Magnum spoon", type: "spoon", finishes: [{ id: "f1", name: "Green glow", look: null }] }] } as unknown as Catalog;
  it("says the lure, its colour and its depth in one line", () => {
    expect(rowSetup({ ...spoon, lure_id: "l1", finish_id: "f1", lure_depth_ft: 50 }, catalog)).toBe("Magnum spoon, Green glow · 50 ft");
    expect(rowSetup(spoon, null)).toBe("Spoon · 60 ft");
  });
  it("says how a walleye rod gets down, and leaves out a depth nothing gives", () => {
    const harness: Setup = { ...spoon, lure_type: "crawler_harness", lure_depth_ft: 0, delivery_method: "snap_weight", weight_oz: 2, lead_ft: 50, board: "none" };
    expect(rowSetup(harness, null)).toBe("Crawler harness · 2 oz snap weight, 50 ft out");
    expect(rowSetup({ ...harness, lure_depth_ft: 22 }, null)).toBe("Crawler harness · 2 oz snap weight, 50 ft out · 22 ft");
  });
  it("counts only rods with a setup for the one button, and offers it from two", () => {
    expect(allDownCount([true, true, false, true])).toBe(3);
    expect(allDownCount([true, false])).toBeNull();
    expect(allDownCount([])).toBeNull();
  });
});

describe("putting lines down together", () => {
  it("logs every rod named at the same time, each with its own setup", () => {
    const s = linesDown(begin(local(4, 6, 12)), [{ index: 0, setup: spoon }, { index: 2, setup: { ...spoon, lure_depth_ft: 20 } }], local(4, 6, 20), ids, { lat: 43.9, lon: -86.5 });
    expect(s.trip!.lines.map((l) => l.current?.lure_depth_ft ?? null)).toEqual([60, null, 20]);
    expect(s.trip!.lines.map((l) => l.current?.started_at ?? null)).toEqual([local(4, 6, 20), null, local(4, 6, 20)]);
    expect(new Set(s.trip!.lines.flatMap((l) => (l.current ? [l.current.id] : []))).size).toBe(2);
    expect(s.trip!.lines[0]!.current).toMatchObject({ lat: 43.9, lon: -86.5 });
    // Nothing is queued for a line that is still down.
    expect(s.outbox.filter((o) => o.type === "pass")).toEqual([]);
  });
});

describe("a trip left open (section 5)", () => {
  const start = local(4, 6, 12);
  const hours = (iso: string, h: number) => Date.parse(iso) + h * 3_600_000;
  it("is four hours", () => expect(TRIP_STALE_HOURS).toBe(4));
  it("takes the last thing the angler logged: a pass, a hit, a note or a probe reading; the start when nothing was", () => {
    let s = begin(start);
    expect(lastLogged(s.trip!)).toBe(start);
    s = setLine(s, 0, spoon, local(4, 6, 30), ids);
    expect(lastLogged(s.trip!)).toBe(local(4, 6, 30));
    s = fishOn(s, 0, local(4, 7, 5));
    expect(lastLogged(s.trip!)).toBe(local(4, 7, 5));
    s = addProbe(s, { break_depth_ft: 60, profile: null, speed_at_ball_mph: null, ball_depth_ft: null, surface_speed_mph: null }, local(4, 8, 0), ids);
    expect(lastLogged(s.trip!)).toBe(local(4, 8, 0));
    s = addNote(s, { about: { kind: "pattern" }, body: "Bait balls at 60.", pinned: false }, local(4, 9, 0), ids);
    expect(lastLogged(s.trip!)).toBe(local(4, 9, 0));
    s = setLine(s, 1, spoon, local(4, 10, 0), ids);
    s = pull(s, 1, local(4, 11, 58));
    expect(lastLogged(s.trip!)).toBe(local(4, 11, 58));
  });
  it("reads a trip saved before this from what it still holds", () => {
    const s = setLine(begin(start), 0, spoon, local(4, 6, 30), ids);
    const old = { ...s.trip!, last_logged_at: undefined };
    expect(lastLogged(old)).toBe(local(4, 6, 30));
  });
  it("is stale once nothing has been logged for four hours, and not before", () => {
    const s = setLine(begin(start), 0, spoon, local(4, 6, 30), ids);
    expect(tripStale(s.trip!, hours(local(4, 6, 30), 3.9))).toBe(false);
    expect(tripStale(s.trip!, hours(local(4, 6, 30), 4))).toBe(true);
  });
  it("I'm still out hides it until another four hours pass with nothing logged, and is not something logged", () => {
    let s = setLine(begin(start), 0, spoon, local(4, 6, 30), ids);
    s = stillOut(s, local(4, 11, 0));
    expect(tripStale(s.trip!, hours(local(4, 11, 0), 3.9))).toBe(false);
    expect(tripStale(s.trip!, hours(local(4, 11, 0), 4))).toBe(true);
    expect(lastLogged(s.trip!)).toBe(local(4, 6, 30));
    // Logging anything starts the four hours again.
    s = pull(s, 0, local(4, 16, 0));
    expect(tripStale(s.trip!, hours(local(4, 16, 0), 1))).toBe(false);
  });
  it("names the day by the phone's clock: today, yesterday, then the weekday", () => {
    const s = pull(setLine(begin(start), 0, spoon, local(4, 6, 30), ids), 0, local(4, 11, 58));
    // 4 December 2026 is a Friday.
    expect(staleWords(s.trip!, Date.parse(local(7, 9)))).toEqual({
      title: "Still out from Friday?", body: "This trip started Fri 6:12 AM. Nothing logged since 11:58 AM.", end: "End it at Fri 11:58 AM", end_at: local(4, 11, 58),
    });
    expect(staleWords(s.trip!, Date.parse(local(5, 9)))).toMatchObject({ title: "Still out from yesterday?", body: "This trip started yesterday 6:12 AM. Nothing logged since 11:58 AM.", end: "End it at yesterday 11:58 AM" });
    expect(staleWords(s.trip!, Date.parse(local(4, 17)))).toMatchObject({ title: "Still out from today?", body: "This trip started today 6:12 AM. Nothing logged since 11:58 AM.", end: "End it at today 11:58 AM" });
    // A week or more back, a weekday alone would name the wrong day.
    expect(staleWords(s.trip!, Date.parse(local(14, 9)))).toMatchObject({ title: "Still out from Dec 4?", end: "End it at Dec 4 11:58 AM" });
  });
  it("names the day of the last entry when it is not the day the trip started", () => {
    const s = pull(setLine(begin(start), 0, spoon, local(4, 23, 30), ids), 0, local(5, 0, 40));
    expect(staleWords(s.trip!, Date.parse(local(7, 9))).body).toBe("This trip started Fri 6:12 AM. Nothing logged since Sat 12:40 AM.");
  });
  it("with nothing logged, ends at its start", () => {
    const s = begin(start);
    expect(staleWords(s.trip!, Date.parse(local(7, 9)))).toMatchObject({ body: "This trip started Fri 6:12 AM. Nothing logged since.", end: "End it at Fri 6:12 AM", end_at: start });
  });
  it("End it ends the trip at the last logged time: its length and its passes are right, and the server takes them", () => {
    let s: LogState = setLine(begin(start), 0, spoon, local(4, 6, 30), ids);
    s = setLine(s, 1, spoon, local(4, 11, 58), ids);
    const ended = endTrip(s, lastLogged(s.trip!));
    expect(ended.trip!.ended_at).toBe(local(4, 11, 58));
    const passes = ended.outbox.filter((o) => o.type === "pass");
    expect(passes.map((p) => [p.started_at, p.ended_at])).toEqual([[local(4, 6, 30), local(4, 11, 58)], [local(4, 11, 58), local(4, 11, 58)]]);
    for (const op of ended.outbox) expect(validOp(op)).toBe(true);
  });
  it("never ends a pass before it started", () => {
    const s = setLine(begin(start), 0, spoon, local(4, 9, 0), ids);
    const ended = endTrip(s, local(4, 8, 0));
    expect(ended.outbox.filter((o) => o.type === "pass").map((p) => p.ended_at)).toEqual([local(4, 9, 0)]);
    expect(ended.trip!.ended_at).toBe(local(4, 9, 0));
  });
});
