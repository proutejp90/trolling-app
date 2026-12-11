/** The route's structured arguments (one set of nullable fields) mapped to each lookup's own schema (docs/ASK-TERN.md, 2). */
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { describe, expect, it } from "vitest";
import { argsFor, routeWire } from "../src/server/ask/prompt";
import { LOOKUP_INPUTS } from "../src/server/ask/lookups";
import { modelWrites } from "../evals/ask-grade";

const empty = { port: null, date: null, part_of_day: null, species: null, days: null, year: null, month: null, from: null, to: null, depth_min_ft: null, depth_max_ft: null, lure_type: null, text: "", colors: [] as string[], jurisdiction: null, notice: null, marks_depth_ft: null };

describe("the route's arguments", () => {
  it("are a structured object the model fills, not a string of JSON", () => {
    const shape = routeWire.shape.calls.element.shape;
    expect(Object.keys(shape)).toEqual(["lookup", "args"]);
    expect(routeWire.safeParse({ calls: [{ lookup: "get_conditions", args: { ...empty, port: "Muskegon", date: "2026-12-02" } }] }).success).toBe(true);
  });
  it("convert to the API's structured output format with every argument field required (null when unused)", () => {
    const schema = JSON.stringify(zodOutputFormat(routeWire));
    const args = JSON.parse(schema).schema.properties.calls.items.properties.args;
    expect(args.required.sort()).toEqual(Object.keys(empty).sort());
    expect(args.additionalProperties).toBe(false);
  });
  it("stay inside the model provider's limit of 16 fields that may be one type or another, with one to spare", () => {
    // 17 was refused outright ("Schemas contains too many parameters with union types"), and every route call failed.
    const args = JSON.parse(JSON.stringify(zodOutputFormat(routeWire))).schema.properties.calls.items.properties.args.properties as Record<string, { anyOf?: unknown[]; type?: unknown }>;
    const either = Object.values(args).filter((f) => Array.isArray(f.anyOf) || Array.isArray(f.type)).length;
    expect(Object.keys(args).length).toBe(17);
    expect(either).toBeLessThanOrEqual(15);
  });
  it("read an empty list of colors or an empty text as none", () => {
    expect(argsFor("search_catalog", { ...empty, text: "spoons", colors: [] })).toEqual({ text: "spoons" });
    expect(argsFor("search_catalog", { ...empty, text: "", colors: ["green"] })).toEqual({ colors: ["green"] });
    expect(argsFor("resolve_place_time", { ...empty, text: "" })).toEqual({});
  });
  it("keep only the fields each lookup takes, so its strict schema passes", () => {
    const c = argsFor("get_conditions", { ...empty, port: "Grand Haven", date: "2026-12-03", part_of_day: "morning", species: "chinook", text: "x" });
    expect(c).toEqual({ port: "Grand Haven", date: "2026-12-03", part_of_day: "morning" });
    expect(LOOKUP_INPUTS.get_conditions.safeParse(c).success).toBe(true);
    expect(argsFor("get_whats_working", { ...empty, port: "Ludington", days: 10 })).toEqual({ port: "Ludington", days: 10 });
    expect(argsFor("search_catalog", { ...empty, text: "green glow", colors: ["green"] })).toEqual({ text: "green glow", colors: ["green"] });
    expect(argsFor("resolve_place_time", { ...empty, text: "tomorrow at Holland" })).toEqual({ text: "tomorrow at Holland" });
  });
  it("turn a year and month into the log's month, and a month alone into the season's", () => {
    expect(argsFor("get_my_log", { ...empty, year: 2026, month: 8, depth_min_ft: 70, depth_max_ft: 90 }, 2026)).toEqual({ month: { year: 2026, month: 8 }, depth_min_ft: 70, depth_max_ft: 90 });
    expect(argsFor("get_my_log", { ...empty, month: 8 }, 2026)).toEqual({ month: { year: 2026, month: 8 } });
    expect(argsFor("get_season", { ...empty, port: "Leland", month: 6 })).toEqual({ port: "Leland", month: 6 });
  });
  it("leave a value the lookup's schema turns down as it is, so the row shows what was sent", () => {
    const a = argsFor("get_conditions", { ...empty, port: "Muskegon", date: "today" });
    expect(a).toEqual({ port: "Muskegon", date: "today" });
    expect(LOOKUP_INPUTS.get_conditions.safeParse(a).success).toBe(false);
  });
  it("hands the links lookup its port, the jurisdiction asked about and the notice, and nothing else", () => {
    const a = argsFor("get_port_links", { ...empty, port: "Luna Pier", jurisdiction: "ON", species: "walleye" });
    expect(a).toEqual({ port: "Luna Pier", jurisdiction: "ON" });
    expect(LOOKUP_INPUTS.get_port_links.safeParse(a).success).toBe(true);
    expect(LOOKUP_INPUTS.get_port_links.safeParse({ port: "Luna Pier", jurisdiction: "Ontario" }).success).toBe(false);
  });
});

describe("which eval answers the model is graded on", () => {
  const a = { fast: false, sign_in: false, answer: "Harnesses at 24 to 28 ft." };
  it("the ones it wrote: not a limits, notice or depths answer, a sign-in, a phone search, or a salmon question at a walleye port", () => {
    expect(modelWrites({ kind: "working" }, a)).toBe(true);
    for (const kind of ["limits", "notice", "depths"] as const) expect(modelWrites({ kind }, a)).toBe(false);
    expect(modelWrites({ kind: "working" }, { ...a, fast: true })).toBe(false);
    expect(modelWrites({ kind: "log" }, { ...a, sign_in: true })).toBe(false);
    expect(modelWrites({ kind: "working" }, { ...a, answer: "Luna Pier is a walleye port, so this is for walleye. Waypoint has no salmon or trout numbers there." })).toBe(false);
  });
});
