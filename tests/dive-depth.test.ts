/** Where a dive depth comes from, and how it is labeled (docs/LAKES-WALLEYE-SPEC.md, section 7). */
import { describe, expect, it } from "vitest";
import { deliveryWords, depthFor, depthInput, depthLabel, depthLine, feetOutBand, leadFor, leadWords, lineWords, matches, median, methodWords, placeWords, UNKNOWN_DEPTH, type DiveObservation } from "../src/lib/dive-depth";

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

describe("the lead for a line of a walleye spread", () => {
  const line = { lure_model_id: LURE, device: "2 oz snap weight", depth_ft: 22, range: { min: 19, max: 24 } };
  const snap = (over: Partial<DiveObservation> = {}) => row({ device_id: "2 oz snap weight", feet_out: 50, depth_ft: 21, ...over });
  it("comes from the angler's own depth for the same lure behind the same weight, inside the setup's depth", () => {
    expect(leadFor(line, [snap()])).toEqual({ feet_out: 50, depth_ft: 21, label: "from your depths" });
    expect(leadFor(line, [snap({ device_id: "2 OZ Snap Weight " })])?.feet_out).toBe(50);
  });
  it("takes the depth nearest the line's, the newest on a tie", () => {
    expect(leadFor(line, [snap({ feet_out: 40, depth_ft: 19 }), snap({ feet_out: 55, depth_ft: 23 }), snap({ feet_out: 60, depth_ft: 24 })])?.feet_out).toBe(55);
    expect(leadFor(line, [snap({ feet_out: 45, depth_ft: 21, created_at: "2027-05-01T12:00:00Z" }), snap({ feet_out: 52, depth_ft: 23, created_at: "2027-06-01T12:00:00Z" })])?.feet_out).toBe(52);
  });
  it("is nothing for another lure, another weight, a flat line's depth, a depth outside the setup's, or a maker's figure", () => {
    expect(leadFor(line, [snap({ lure_model_id: OTHER })])).toBeNull();
    expect(leadFor(line, [snap({ device_id: "3 oz snap weight" })])).toBeNull();
    expect(leadFor(line, [snap({ device_id: null })])).toBeNull();
    expect(leadFor(line, [snap({ depth_ft: 30 }), snap({ depth_ft: 12 })])).toBeNull();
    expect(leadFor(line, [snap({ method: "maker" })])).toBeNull();
    expect(leadFor({ ...line, lure_model_id: null }, [snap({ lure_model_id: null })])).toBeNull();
    expect(leadFor(line, [])).toBeNull();
  });
  it("a flat line matches a depth with no weight", () => {
    expect(leadFor({ ...line, device: null }, [row({ feet_out: 120, depth_ft: 20 })])?.feet_out).toBe(120);
  });
  it("is said in words, with where it came from, and said to be unknown when it is", () => {
    const d = { delivery_method: "snap_weight", weight_oz: 2 };
    expect(deliveryWords(d)).toBe("2 oz snap weight");
    expect(deliveryWords({ delivery_method: "flat_line" })).toBe("Flat line");
    expect(deliveryWords({ delivery_method: "mini_diver", diver_model: "Jet Diver" })).toBe("Jet Diver");
    expect(placeWords({ side: "port", board_position: "outside" })).toBe("Port side, outside");
    expect(placeWords({ side: "starboard", board_position: null })).toBe("Starboard side");
    expect(placeWords({})).toBeNull();
    expect(leadWords({ delivery: d, lead: { feet_out: 50, depth_ft: 21, label: "from your depths" } })).toBe("50 ft out ran 21 ft, from your depths");
    expect(leadWords({ delivery: d, lead: null })).toBe("Feet out not known yet");
    expect(leadWords({ delivery: { delivery_method: "downrigger" }, lead: null })).toBeNull();
    expect(leadWords({})).toBeNull();
  });
});
