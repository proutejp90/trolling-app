/** Where a dive depth comes from, and how it is labeled (docs/LAKES-WALLEYE-SPEC.md, section 7). */
import { describe, expect, it } from "vitest";
import { depthFor, depthInput, depthLabel, depthLine, feetOutBand, lineWords, matches, median, methodWords, UNKNOWN_DEPTH, type DiveObservation } from "../src/lib/dive-depth";

const LURE = "11111111-1111-4111-8111-111111111111", OTHER = "22222222-2222-4222-8222-222222222222";
const row = (over: Partial<DiveObservation> = {}): DiveObservation => ({
  id: "a", lure_model_id: LURE, device_id: null, line_type: "mono", line_test_lb: 10, feet_out: 80, speed_mph: 2, depth_ft: 18, method: "typed", created_at: "2027-05-01T12:00:00Z", ...over });
const q = { lure_model_id: LURE, device_id: null, line_type: "mono", line_test_lb: 10, feet_out: 80 };
const none = { mine: [], shared: null, maker: [], minAnglers: 5 };

describe("matching a depth to a lure, a line and feet out", () => {
  it("needs the same lure, the same line class, and feet out in the same 10 ft step", () => {
    expect(matches(row(), q)).toBe(true);
    expect(matches(row({ feet_out: 84 }), q)).toBe(true);
    expect(matches(row({ feet_out: 86 }), q)).toBe(false);
    expect(matches(row({ lure_model_id: OTHER }), q)).toBe(false);
    expect(matches(row({ line_test_lb: 12 }), q)).toBe(false);
    expect(matches(row({ line_type: "braid" }), q)).toBe(false);
    expect(matches(row({ line_type: null, line_test_lb: null }), q)).toBe(false);
    expect(feetOutBand(78)).toBe(80);
  });
  it("matches a device by its name, whatever the capitals, when no lure is named", () => {
    const jet = { lure_model_id: null, device_id: "jet diver 30", line_type: null, line_test_lb: null, feet_out: 50 };
    expect(matches(row({ lure_model_id: null, device_id: "Jet Diver 30", line_type: null, line_test_lb: null, feet_out: 50 }), jet)).toBe(true);
    expect(matches(row({ lure_model_id: null, device_id: "Jet Diver 20", line_type: null, line_test_lb: null, feet_out: 50 }), jet)).toBe(false);
    // A lure behind a device is not the bare device, nor the bare lure.
    expect(matches(row({ device_id: "Jet Diver 30", line_type: null, line_test_lb: null, feet_out: 50 }), jet)).toBe(false);
    expect(matches(row({ device_id: "2 oz snap weight" }), q)).toBe(false);
  });
});

describe("the order a depth is taken in", () => {
  const shared = { depth_ft: 21, anglers: 6 };
  const maker = [row({ id: "m", method: "maker", depth_ft: 24, source_url: "https://example.com/box" })];
  it("the angler's own depth first, labeled from your depths; the latest when there are several", () => {
    const mine = [row({ id: "old", depth_ft: 16, created_at: "2027-04-01T12:00:00Z" }), row({ id: "new", depth_ft: 19, method: "ticked_bottom", created_at: "2027-06-01T12:00:00Z" })];
    expect(depthFor(q, { mine, shared, maker, minAnglers: 5 })).toEqual({ depth_ft: 19, source: "mine", label: "from your depths" });
  });
  it("then the shared median, with how many anglers, only at five or more", () => {
    expect(depthFor(q, { ...none, shared, maker })).toEqual({ depth_ft: 21, source: "shared", label: "from 6 Waypoint anglers", anglers: 6 });
    expect(depthFor(q, { ...none, shared: { depth_ft: 21, anglers: 4 }, maker }).source).toBe("maker");
  });
  it("then a maker's printed figure, with where it was printed", () => {
    expect(depthFor(q, { ...none, maker })).toEqual({ depth_ft: 24, source: "maker", label: "maker's figure", source_url: "https://example.com/box" });
  });
  it("then nothing: no depth, and the line that says how to start", () => {
    expect(depthFor(q, none)).toEqual({ depth_ft: null, source: "unknown", label: UNKNOWN_DEPTH });
    expect(UNKNOWN_DEPTH).toBe("Start 60 to 80 ft back. Depth unknown; tick bottom once and Waypoint will remember it.");
    expect(depthFor(q, { ...none, mine: [row({ feet_out: 120 })] }).source).toBe("unknown");
  });
  it("a maker's row among the angler's own is never called theirs", () => {
    expect(depthFor(q, { ...none, mine: maker }).source).toBe("unknown");
  });
  it("labels each source", () => {
    expect([depthLabel("mine"), depthLabel("shared", 12), depthLabel("maker")]).toEqual(["from your depths", "from 12 Waypoint anglers", "maker's figure"]);
  });
});

describe("a depth typed into My depths", () => {
  const ok = { lure_model_id: LURE, feet_out: 80, depth_ft: 18 };
  it("needs feet out, a depth, and a lure or a device", () => {
    expect(depthInput.parse(ok)).toEqual({ lure_model_id: LURE, device_id: null, line_type: null, line_test_lb: null, feet_out: 80, speed_mph: null, depth_ft: 18 });
    expect(depthInput.safeParse({ feet_out: 80, depth_ft: 18 }).success).toBe(false);
    expect(depthInput.safeParse({ device_id: "Jet Diver 30", feet_out: 80, depth_ft: 18 }).success).toBe(true);
    expect(depthInput.safeParse({ ...ok, depth_ft: 0 }).success).toBe(false);
    expect(depthInput.safeParse({ ...ok, feet_out: 2000 }).success).toBe(false);
    expect(depthInput.safeParse({ ...ok, line_type: "rope" }).success).toBe(false);
    expect(depthInput.safeParse({ ...ok, method: "maker" }).success).toBe(false);
    expect(depthInput.safeParse({ ...ok, device_id: "x".repeat(61) }).success).toBe(false);
  });
});

describe("words", () => {
  it("says a row in one line, its line and how it was added", () => {
    expect(depthLine(row())).toBe("80 ft back at 2 mph: 18 ft down");
    expect(depthLine(row({ speed_mph: null, depth_ft: 17.5 }))).toBe("80 ft back: 17.5 ft down");
    expect(lineWords(row())).toBe("10 lb mono");
    expect(lineWords(row({ line_test_lb: null, line_type: "braid" }))).toBe("Braid");
    expect(lineWords(row({ line_type: null, line_test_lb: null }))).toBeNull();
    expect([methodWords("ticked_bottom"), methodWords("typed")]).toEqual(["Ticked bottom", "Typed in"]);
  });
  it("takes the middle of the shared depths", () => {
    expect(median([20, 18, 30])).toBe(20);
    expect(median([18, 20, 22, 30])).toBe(21);
    expect(median([])).toBeNull();
  });
});
