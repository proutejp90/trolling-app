/**
 * The data behind Home's details (docs/HOME-DETAILS.md): each tip's topic and icon, splitting a tip into its headline
 * and detail, a reason's own and shared place in the spread, and a lead for every standing line in Good to know.
 */
import { describe, expect, it } from "vitest";
import { rules as RULES } from "../seed/rules";
import { splitTip, TIP_TOPIC, tipTopic } from "../src/lib/tips";
import { KNOWN_LIMITS, ownAndShared, SPEED_CAVEAT, standingLines } from "../src/lib/reasons";
import { coverageLimit } from "../src/lib/year-round";
import { basisRows, basisText, conditionChips } from "../src/lib/chips";

describe("tip topics", () => {
  it("every tip rule in the seed has a topic and an icon", () => {
    const tipRules = RULES.filter((r) => r.stage === "tip").map((r) => r.code);
    expect(tipRules.length).toBeGreaterThan(8);
    for (const code of tipRules) expect(TIP_TOPIC[code], code).toBeDefined();
  });
  it("the topics the spec lists", () => {
    expect(TIP_TOPIC.R19!.topic).toBe("Speed");
    expect(TIP_TOPIC.B09!.topic).toBe("From shore");
    expect(TIP_TOPIC.L08!.topic).toBe("Season");
  });
  it("a rule missing from the map is a plain tip", () => {
    expect(tipTopic("Z99").topic).toBe("Tip");
  });
  it("splits at the first full stop: headline, then the rest as detail", () => {
    expect(splitTip("Look for the warmest water in reach. A degree or two warmer holds bait. Check the surface.")).toEqual({ head: "Look for the warmest water in reach.", detail: "A degree or two warmer holds bait. Check the surface." });
    expect(splitTip("Vary your speed until a fish hits, then hold that speed.")).toEqual({ head: "Vary your speed until a fish hits, then hold that speed.", detail: null });
    // A decimal is not a sentence's end.
    expect(splitTip("Troll at 1.5 mph. Then slow down.")).toEqual({ head: "Troll at 1.5 mph.", detail: "Then slow down." });
  });
});

describe("own and shared reasons", () => {
  const r = (text: string, codes: string[] = [], tags: ("science" | "reports" | "lore")[] = ["lore"]) => ({ text, rule_codes: codes, tags });
  it("one lure type: everything is its own, nothing shared", () => {
    const a = r("A", ["R1"]);
    expect(ownAndShared({ spoon: [a] })).toEqual({ own: { spoon: [a] }, shared: [] });
  });
  it("two lure types: a reason in both is shared; matching by rule codes, or by text without them", () => {
    const shared1 = r("Water is 60 °F", ["R2"]), shared1b = r("Water is 60 degrees", ["R2"]);
    const shared2 = r("Clear water"), shared2b = r("Clear water");
    const own = r("Spoons lead", ["R5"]);
    const out = ownAndShared({ spoon: [shared1, own, shared2], plug: [shared1b, shared2b] });
    expect(out.shared).toEqual([shared1, shared2]);
    expect(out.own).toEqual({ spoon: [own], plug: [] });
  });
  it("three lure types: shared only when every type has it", () => {
    const all = r("All", ["R1"]), two = r("Two", ["R2"]);
    const out = ownAndShared({ spoon: [all, two], plug: [all, two], flasher_fly: [all] });
    expect(out.shared).toEqual([all]);
    expect(out.own).toEqual({ spoon: [two], plug: [two], flasher_fly: [] });
  });
});

describe("Good to know's standing lines", () => {
  it("every standing line has its lead, and the lines are the ones Good to know has always shown", () => {
    for (const cold of [false, true]) {
      const lines = standingLines({ cold });
      expect(lines.map((l) => l.text)).toEqual([SPEED_CAVEAT, coverageLimit({ cold }), ...KNOWN_LIMITS]);
      for (const l of lines) expect(l.lead.length, l.text).toBeGreaterThan(3);
    }
    expect(standingLines({ cold: false }).map((l) => l.lead)).toEqual(["Speed at the lure", "Chinook only, April to October", "Color bands not measured here", "Experience, not research"]);
    expect(standingLines({ cold: true })[1]!.lead).toBe("Cold-water rules are thinner");
  });
});

describe("Based on tiles", () => {
  it("the tiles carry the same words as the chips other screens show", () => {
    const input = { water: { temp_f: 60.3, has_station: true }, inputs: { sky: "partly_cloudy", wind_calm: false, clarity: "clear" }, sources: { sky: "forecast" as const, wind: "buoy" as const, depth_kind: "break" as const }, upwelling: false };
    expect(basisRows(input).map(basisText)).toEqual(conditionChips(input).map((c) => c.text));
    expect(basisRows(input).find((b) => b.label === "Depth")).toEqual({ label: "Depth", value: "", source: "your break", tone: "neutral" });
  });
});
