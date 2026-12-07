/** docs/LAKES-WALLEYE-SPEC.md, section 8: a threshold is looked up by basin, then lake, then the default. */
import { describe, expect, it } from "vitest";
import { scopedThresholds, type ThresholdScopeRow } from "@/lib/threshold-scope";
import type { Threshold } from "@recommender/engine";

const base: Threshold[] = [
  { name: "a_ft", value: 10, unit: "ft", is_owner_estimate: false, note: "" },
  { name: "b_mph", value: { min: 1, max: 2 }, unit: "mph", is_owner_estimate: false, note: "" },
];
const row = (r: Partial<ThresholdScopeRow> & { name: string; value: ThresholdScopeRow["value"] }): ThresholdScopeRow => ({ species: null, lake: null, basin: null, ...r });
const value = (list: Threshold[], name: string) => list.find((t) => t.name === name)?.value;

describe("scoped thresholds", () => {
  it("with no scoped rows the defaults come back untouched", () => {
    expect(scopedThresholds(base, [], { lake: "michigan", basin: null })).toEqual(base);
  });

  it("a lake's value replaces the default on that lake only", () => {
    const scopes = [row({ name: "a_ft", value: 3, lake: "erie" })];
    expect(value(scopedThresholds(base, scopes, { lake: "erie", basin: null }), "a_ft")).toBe(3);
    expect(value(scopedThresholds(base, scopes, { lake: "michigan", basin: null }), "a_ft")).toBe(10);
  });

  it("a basin's value beats its lake's, and the lake's beats the default", () => {
    const scopes = [row({ name: "a_ft", value: 4, lake: "erie" }), row({ name: "a_ft", value: 2, lake: "erie", basin: "erie_west" })];
    expect(value(scopedThresholds(base, scopes, { lake: "erie", basin: "erie_west" }), "a_ft")).toBe(2);
    expect(value(scopedThresholds(base, scopes, { lake: "erie", basin: "erie_central" }), "a_ft")).toBe(4);
  });

  it("a row for one species applies only to that species, and beats a row for every species at the same level", () => {
    const scopes = [row({ name: "a_ft", value: 5, lake: "erie" }), row({ name: "a_ft", value: 6, lake: "erie", species: "walleye" })];
    expect(value(scopedThresholds(base, scopes, { lake: "erie", basin: null, species: "walleye" }), "a_ft")).toBe(6);
    expect(value(scopedThresholds(base, scopes, { lake: "erie", basin: null, species: "chinook" }), "a_ft")).toBe(5);
    expect(value(scopedThresholds(base, scopes, { lake: "erie", basin: null }), "a_ft")).toBe(5);
  });

  it("a species row with no lake applies on every lake, below any lake or basin row", () => {
    const scopes = [row({ name: "a_ft", value: 7, species: "walleye" }), row({ name: "a_ft", value: 8, lake: "huron" })];
    expect(value(scopedThresholds(base, scopes, { lake: "erie", basin: null, species: "walleye" }), "a_ft")).toBe(7);
    expect(value(scopedThresholds(base, scopes, { lake: "huron", basin: null, species: "walleye" }), "a_ft")).toBe(8);
  });

  it("a scoped row for a name with no default is ignored, and everything else about the threshold is kept", () => {
    const out = scopedThresholds(base, [row({ name: "missing", value: 1, lake: "erie" }), row({ name: "b_mph", value: { min: 3, max: 4 }, lake: "erie" })], { lake: "erie", basin: null });
    expect(out.map((t) => t.name)).toEqual(["a_ft", "b_mph"]);
    expect(out[1]).toEqual({ ...base[1], value: { min: 3, max: 4 } });
  });
});
