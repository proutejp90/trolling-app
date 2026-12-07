/**
 * Water clarity as the angler enters it (docs/LAKES-WALLEYE-SPEC.md, section 8, build step 11): Clear, Stained, Muddy
 * on a walleye port; the words Lake Michigan has always used on a salmon and trout port; one stored value either way.
 */
import { describe, expect, it } from "vitest";
import { basisRows, basisText } from "../src/lib/chips";
import { clarityAnswer, clarityName, clarityOptions, clarityToKeep, clarityKey } from "../src/lib/clarity";
import { youSaid } from "../src/lib/home-view";

describe("water clarity entry", () => {
  it("a walleye port offers Clear, Stained and Muddy; a salmon and trout port offers what it always has", () => {
    expect(clarityOptions("walleye").map((o) => o.label)).toEqual(["Clear", "Stained", "Muddy", "Not sure"]);
    expect(clarityOptions("salmon_trout").map((o) => o.label)).toEqual(["Clear", "Stained", "Murky", "Not sure"]);
    expect(clarityOptions().map((o) => o.label)).toEqual(["Clear", "Stained", "Murky", "Not sure"]);
  });

  it("the value kept and sent is the same on every lake: muddy is the rules' murky", () => {
    expect(clarityOptions("walleye").map((o) => o.value)).toEqual(["clear", "stained", "murky", "unknown"]);
    expect(clarityOptions("walleye").map((o) => o.value)).toEqual(clarityOptions("salmon_trout").map((o) => o.value));
  });

  it("names an answer in the port's own words", () => {
    expect(clarityName("murky", "walleye")).toBe("Muddy");
    expect(clarityName("murky", "salmon_trout")).toBe("Murky");
    expect(clarityName("murky")).toBe("Murky");
    expect([clarityName("clear", "walleye"), clarityName("stained", "walleye"), clarityName("unknown", "walleye")]).toEqual(["Clear", "Stained", "Not sure"]);
    // Anything that is not a clarity is left for the caller to name.
    expect(clarityName("bright", "walleye")).toBeNull();
    expect(clarityName(null, "walleye")).toBeNull();
  });

  it("an answer is kept for its port with the time it was given; Not sure keeps nothing", () => {
    expect(clarityKey("Monroe")).toBe("clarity:Monroe");
    expect(clarityToKeep("murky", "2026-12-07T12:00:00.000Z")).toBe('{"value":"murky","at":"2026-12-07T12:00:00.000Z"}');
    expect(clarityToKeep("unknown", "2026-12-07T12:00:00.000Z")).toBeNull();
    expect(clarityAnswer('{"value":"murky","at":"2026-12-07T12:00:00.000Z"}')).toEqual({ value: "murky", at: "2026-12-07T12:00:00.000Z" });
  });

  it("what was kept is read back only when it is a clarity with a time", () => {
    for (const raw of [null, "", "null", "not json", '{"value":"murky"}', '{"value":"muddy","at":"2026-12-07T12:00:00.000Z"}', '{"value":"unknown","at":"2026-12-07T12:00:00.000Z"}', '{"at":"2026-12-07T12:00:00.000Z"}', "[]", '"murky"']) {
      expect(clarityAnswer(raw)).toBeNull();
    }
  });

  it("the answer is shown back in the same words it was asked in", () => {
    const prefilled = [{ field: "clarity", value: "murky", source: "Your answer" }];
    const walleye = (v: string | number | null) => clarityName(v, "walleye") ?? String(v);
    const salmon = (v: string | number | null) => clarityName(v, "salmon_trout") ?? String(v);
    expect(youSaid(prefilled, walleye, null)).toBe("Muddy water");
    expect(youSaid(prefilled, salmon, null)).toBe("Murky water");
    const input = { water: { temp_f: null, has_station: false }, inputs: { sky: null, wind_calm: null, clarity: "murky" }, sources: { sky: null, wind: null, depth_kind: null }, upwelling: false };
    expect(basisRows(input).map(basisText)).toEqual(["Clarity murky · you"]);
    expect(basisRows(input, "walleye").map(basisText)).toEqual(["Clarity muddy · you"]);
    expect(basisRows({ ...input, inputs: { ...input.inputs, clarity: "clear" } }, "walleye").map(basisText)).toEqual(["Clarity clear · you"]);
  });
});
