/**
 * The phone's own parser for short spoken commands (docs/VOICE-AND-RECAP.md, part 1). It needs no signal. What it
 * cannot place is handed on whole, for the model on the server.
 */
import { describe, expect, it } from "vitest";
import { parseDevice, spokenNumbers, stripWake } from "../src/lib/voice/parse";

const LINES = ["Port rigger", "Starboard rigger", "Port diver", "Starboard diver"];
const DOWN = { lines: LINES, down: LINES };

describe("spoken numbers", () => {
  it("turns number words into digits, decimals included", () => {
    expect(spokenNumbers("raise the port rigger to forty five")).toBe("raise the port rigger to 45");
    expect(spokenNumbers("speed is two point four")).toBe("speed is 2.4");
    expect(spokenNumbers("about twelve pounds")).toBe("about 12 pounds");
    expect(spokenNumbers("one hundred fifty back")).toBe("150 back");
    expect(spokenNumbers("fifty degrees at sixty feet")).toBe("50 degrees at 60 feet");
  });
});

describe("the wake phrase", () => {
  it("keeps only what follows Hey Waypoint, and nothing without it", () => {
    expect(stripWake("hey waypoint, fish on port rigger")).toBe("fish on port rigger");
    expect(stripWake("Hey Waypoint fish on")).toBe("fish on");
    expect(stripWake("OK so hey waypoint lost it")).toBe("lost it");
    // Speech engines split the name in two, or hyphenate it.
    expect(stripWake("Hey way point, landed a coho")).toBe("landed a coho");
    expect(stripWake("hey way-point fish on")).toBe("fish on");
    expect(stripWake("fish on port rigger")).toBeNull();
    expect(stripWake("hey waypoint")).toBeNull();
    // The app's old names no longer wake it, and "waypoint" mid-sentence is not the wake phrase.
    expect(stripWake("hey tern, fish on")).toBeNull();
    expect(stripWake("hey fathom, fish on")).toBeNull();
    expect(stripWake("mark a waypoint at the reef")).toBeNull();
  });
});

describe("the phone parser", () => {
  it("fish on, by line", () => {
    expect(parseDevice("Fish on, port rigger", DOWN)).toEqual({ actions: [{ intent: "fish_on", line: "Port rigger" }], unsure: [], rest: null });
    expect(parseDevice("fish on starboard diver", DOWN).actions).toEqual([{ intent: "fish_on", line: "Starboard diver" }]);
  });

  it("a line name that could be two lines is never guessed", () => {
    expect(parseDevice("Fish on, port", DOWN)).toEqual({ actions: [{ intent: "fish_on", line: null }], unsure: [{ action: 0, field: "line", options: ["Port rigger", "Port diver"] }], rest: null });
  });

  it("with no line named, the one line down is the line; with several, the angler picks", () => {
    expect(parseDevice("fish on", { lines: LINES, down: ["Starboard rigger"] }).actions).toEqual([{ intent: "fish_on", line: "Starboard rigger" }]);
    expect(parseDevice("fish on", { lines: LINES, down: ["Port rigger", "Port diver"] }).unsure).toEqual([{ action: 0, field: "line", options: ["Port rigger", "Port diver"] }]);
  });

  it("landed or lost, with species and weight", () => {
    expect(parseDevice("Landed, king, about twelve pounds", DOWN).actions).toEqual([{ intent: "outcome", landed: true, species: "chinook", weight_lb: 12 }]);
    expect(parseDevice("Lost it", DOWN).actions).toEqual([{ intent: "outcome", landed: false }]);
    expect(parseDevice("landed a coho", DOWN).actions).toEqual([{ intent: "outcome", landed: true, species: "coho" }]);
    expect(parseDevice("landed a laker 9.5 lbs", DOWN).actions).toEqual([{ intent: "outcome", landed: true, species: "lake_trout", weight_lb: 9.5 }]);
  });

  it("several things in one breath", () => {
    expect(parseDevice("Fish on port rigger, landed, coho.", DOWN).actions).toEqual([
      { intent: "fish_on", line: "Port rigger" },
      { intent: "outcome", landed: true, species: "coho" },
    ]);
  });

  it("pulling, raising and lowering a line", () => {
    expect(parseDevice("Pulled the starboard diver, nothing", DOWN).actions).toEqual([{ intent: "pull_line", line: "Starboard diver" }]);
    expect(parseDevice("Raise the port rigger to 45", DOWN).actions).toEqual([{ intent: "change_line", line: "Port rigger", depth_ft: 45 }]);
    expect(parseDevice("lower the starboard rigger to sixty", DOWN).actions).toEqual([{ intent: "change_line", line: "Starboard rigger", depth_ft: 60 }]);
  });

  it("speed at the ball and a temperature at depth", () => {
    expect(parseDevice("Speed at the ball is 2.4", DOWN).actions).toEqual([{ intent: "probe_speed", speed_mph: 2.4 }]);
    expect(parseDevice("Fifty degrees at 60 feet", DOWN).actions).toEqual([{ intent: "probe_temp", temp_f: 50, depth_ft: 60 }]);
  });

  it("a note keeps its own words whole, commas and all", () => {
    expect(parseDevice("Note: bait balls at 80 feet off the point, lots of them", DOWN).actions).toEqual([{ intent: "note", note: "bait balls at 80 feet off the point, lots of them" }]);
  });

  it("a correction names the line it should have been", () => {
    expect(parseDevice("No, that was the starboard rigger", DOWN).actions).toEqual([{ intent: "correct", line: "Starboard rigger" }]);
  });

  it("anything it cannot place goes on whole to the model", () => {
    expect(parseDevice("Starboard diver, green dolphin spoon, 150 back", DOWN)).toEqual({ actions: [], unsure: [], rest: "Starboard diver, green dolphin spoon, 150 back" });
    expect(parseDevice("the birds are working over there", DOWN).rest).toBe("the birds are working over there");
    // A sentence the parser half understands goes whole, so nothing is split between the two.
    expect(parseDevice("fish on port rigger and set the high diver with a green spoon", DOWN).rest).toBe("fish on port rigger and set the high diver with a green spoon");
  });

  it("a number with no unit it knows is not taken as a depth or speed", () => {
    expect(parseDevice("raise the port rigger", DOWN).rest).toBe("raise the port rigger");
  });
});

describe("the phone parser on a walleye trip (docs/LAKES-WALLEYE-SPEC.md, 12)", () => {
  const BOARDS = ["Port board 1", "Port board 2", "Starboard board 1", "Port diver"];
  const WALLEYE = { lines: BOARDS, down: BOARDS, target: "walleye" as const };

  it("\"40 back\" lets a line out that far, and changes nothing else about it", () => {
    const setting = (back_ft: number) => ({ back_ft, diver_setting: null, copper_ft: null, leadcore_colors: null });
    expect(parseDevice("Port diver 40 back", WALLEYE).actions).toEqual([{ intent: "change_line", line: "Port diver", setting: setting(40) }]);
    expect(parseDevice("let the starboard board out to sixty feet back", WALLEYE).actions).toEqual([{ intent: "change_line", line: "Starboard board 1", setting: setting(60) }]);
    // Two boards on the port side: the angler is asked which.
    const two = parseDevice("port board forty back", WALLEYE);
    expect(two.actions).toEqual([{ intent: "change_line", line: null, setting: setting(40) }]);
    expect(two.unsure).toEqual([{ action: 0, field: "line", options: ["Port board 1", "Port board 2"] }]);
  });

  it("anything more than a line and its feet back goes whole to the model", () => {
    for (const said of ["Port diver, purple crankbait, 40 back", "port diver two ounce snap weight 40 back", "port diver three colors"]) expect(parseDevice(said, WALLEYE).rest).toBe(said);
  });

  it("landed names a walleye; any other fish goes to the model", () => {
    expect(parseDevice("Landed, walleye, about five pounds", WALLEYE).actions).toEqual([{ intent: "outcome", landed: true, species: "walleye", weight_lb: 5 }]);
    expect(parseDevice("landed a king", WALLEYE).rest).toBe("landed a king");
    expect(parseDevice("landed a lake trout", WALLEYE).rest).toBe("landed a lake trout");
  });

  it("on a salmon and trout trip none of this is heard: the words go to the model as before", () => {
    expect(parseDevice("Port diver 40 back", DOWN).rest).toBe("Port diver 40 back");
    expect(parseDevice("landed a walleye", DOWN).rest).toBe("landed a walleye");
  });
});
