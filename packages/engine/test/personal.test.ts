/** The personal results stage: golden scenarios G19 to G21, and the limits the build spec sets on it. */
import { describe, expect, it } from "vitest";
import { evaluate, type EngineResult, type PersonalPass } from "../src";
import { catalog, ctx, PLUG_ONLY, profileWithBreakAt, rules, thresholds } from "./helpers";

// July 10 with a break at 50 ft: plugs at 50 to 70 ft and 2.4 to 2.8 mph. The rules rank Chrome, green back first; Plain red is out (R11).
const base = { date: "2026-07-10", temp_source_level: 1 as const, temp_profile: profileWithBreakAt(50), clarity: "clear" as const, sky: "bright" as const };
const PLUG = "plug:House plug, small (placeholder)";
const finish = (name: string) => `${PLUG}/${name}`;
const pass = (over: Partial<PersonalPass> = {}): PersonalPass => ({ lure_type: "plug", lure_id: PLUG, finish_id: null, depth_ft: 60, speed_mph: 2.5, hours: 0.5, hit: false, ...over });
/** `count` passes, the first `hits` of them hits. */
const passes = (count: number, hits: number, over: Partial<PersonalPass> = {}) => Array.from({ length: count }, (_, i) => pass({ ...over, hit: i < hits }));
const run = (personal?: PersonalPass[], extra: object = PLUG_ONLY) => evaluate(ctx({ ...base, ...extra, ...(personal ? { personal_passes: personal } : {}) }), rules, thresholds, catalog);
const order = (r: EngineResult) => r.setups.map((s) => s.finish_name);
const plain = run();

describe("personal results stage", () => {
  it("does nothing, and says nothing, for an angler with no log", () => {
    expect(plain.personal).toBeNull();
    expect(order(plain)).toEqual(["Chrome, green back", "Green glow", "Chrome, blue back", "Blue glow"]);
  });

  it("G19: 30 passes, green glow 6 hits in 14, the rules' first choice 1 in 9: green glow moves to rank 1 with its counts", () => {
    const r = run([...passes(14, 6, { finish_id: finish("Green glow") }), ...passes(9, 1, { finish_id: finish("Chrome, green back") }), ...passes(7, 0, { finish_id: finish("Blue glow") })]);
    expect(order(r)).toEqual(["Green glow", "Chrome, green back", "Chrome, blue back", "Blue glow"]);
    expect(r.setups.map((s) => s.rank)).toEqual([1, 2, 3, 4]);
    expect(r.finish_ranking.plug![0]!.name).toBe("Green glow");
    expect(r.personal).toMatchObject({
      status: "applied", passes: 30, needed: 0,
      best: { level: "finish", lure_type: "plug", finish_id: finish("Green glow"), name: "Green glow", hits: 6, passes: 14 },
      first: { name: "Chrome, green back", hits: 1, passes: 9 },
    });
    expect(r.personal!.reason).toBe("Your log: 6 hits in 14 passes on Green glow at this depth, here, around this time of year. The rules' first choice, Chrome, green back, has 1 hit in 9 passes.");
    // Nothing else about the spread moved: depths and the lure are the rules' own, and the speed stays inside the rules' range.
    expect(r.setups.map((s) => [s.depth_ft, s.lure_id])).toEqual(plain.setups.map((s) => [s.depth_ft, s.lure_id]));
    expect(r.spread_speed_mph!.min).toBeGreaterThanOrEqual(plain.spread_speed_mph!.min);
    expect(r.spread_speed_mph!.max).toBeLessThanOrEqual(plain.spread_speed_mph!.max);
    expect(r.depth_ft).toEqual(plain.depth_ft);
  });

  it("G20: with 12 passes in the set the stage does not run", () => {
    const r = run(passes(12, 12, { finish_id: finish("Green glow") }));
    expect(r.personal).toMatchObject({ status: "too_few", passes: 12, needed: 8, best: null, reason: null });
    expect(r.setups).toEqual(plain.setups);
    expect(r.spread_speed_mph).toEqual(plain.spread_speed_mph);
  });

  it("G21: 3 hits in 6 passes on plain red: red stays excluded, a note states the counts, and the conflict is listed", () => {
    const r = run([...passes(6, 3, { finish_id: finish("Plain red") }), ...passes(24, 0, { finish_id: finish("Chrome, green back") })]);
    expect(r.setups.some((s) => s.finish_name === "Plain red")).toBe(false);
    expect(r.excluded_finishes).toContainEqual(expect.objectContaining({ name: "Plain red", rule_code: "R11" }));
    expect(r.personal!.conflicts).toEqual([{ finish_id: finish("Plain red"), name: "Plain red", rule_code: "R11", hits: 3, passes: 6 }]);
    expect(r.notes).toContain("Your log has 3 hits in 6 passes on Plain red. Rule R11 keeps it out at this depth, so it is not in the spread.");
    expect(order(r)).toEqual(order(plain)); // and an excluded finish can never be the one moved up
  });

  it("counts only passes in the same depth band as the setup", () => {
    const r = run([...passes(30, 30, { depth_ft: 20, finish_id: finish("Green glow") }), ...passes(5, 0, { depth_ft: null })]);
    expect(r.personal).toMatchObject({ status: "too_few", passes: 0, needed: 20 });
    // 50 to 70 ft is the setup; a pass at 50 and one at 69 are in it, one at 70 starts the next band.
    expect(run([...passes(10, 0, { depth_ft: 50 }), ...passes(10, 0, { depth_ft: 69 }), ...passes(10, 0, { depth_ft: 70 })]).personal!.passes).toBe(20);
  });

  it("ignores an option with fewer passes than an option needs, however well it did", () => {
    const r = run([...passes(4, 4, { finish_id: finish("Green glow") }), ...passes(26, 1, { finish_id: finish("Chrome, green back") })]);
    expect(r.personal).toMatchObject({ status: "kept", passes: 30 });
    expect(order(r)).toEqual(order(plain));
  });

  it("leaves the rules' order alone when the angler's best option does not beat the rules' first choice", () => {
    const r = run([...passes(10, 2, { finish_id: finish("Green glow") }), ...passes(20, 8, { finish_id: finish("Chrome, green back") })]);
    expect(r.personal).toMatchObject({ status: "kept", best: { name: "Chrome, green back", hits: 8, passes: 20 } });
    expect(r.personal!.reason).toBe("Your log agrees with the rules' first choice: 8 hits in 20 passes on Chrome, green back.");
    expect(order(r)).toEqual(order(plain));
  });

  it("says so when the rules' first choice has never been logged", () => {
    const r = run(passes(30, 9, { finish_id: finish("Blue glow") }));
    expect(order(r)[0]).toBe("Blue glow");
    expect(r.personal!.reason).toBe("Your log: 9 hits in 30 passes on Blue glow at this depth, here, around this time of year. You have not logged the rules' first choice, Chrome, green back.");
  });

  it("with no finishes logged, works by lure type and keeps each type's share of the lines", () => {
    const all = run(undefined, {});
    expect(all.setups.map((s) => s.lure_type)).toEqual(["flasher_fly", "flasher_fly", "flasher_fly", "spoon"]);
    const r = run([...passes(10, 5, { lure_type: "spoon", lure_id: null }), ...passes(20, 1, { lure_type: "flasher_fly", lure_id: null })], {});
    expect(r.setups.map((s) => s.lure_type)).toEqual(["spoon", "flasher_fly", "flasher_fly", "flasher_fly"]);
    expect(r.setups.map((s) => s.rank)).toEqual([1, 2, 3, 4]);
    expect(r.personal).toMatchObject({ status: "applied", best: { level: "lure_type", lure_type: "spoon", name: "Spoon", hits: 5, passes: 10 } });
    expect(r.personal!.reason).toBe("Your log: 5 hits in 10 passes on spoons at this depth, here, around this time of year. The rules' first choice, flasher and fly, has 1 hit in 20 passes.");
  });

  it("never brings back a lure type the rules left out of the spread", () => {
    const r = run([...passes(25, 25, { lure_type: "meat_rig", lure_id: null }), ...passes(5, 0)], {});
    expect(r.setups.some((s) => s.lure_type === "meat_rig")).toBe(false);
    expect(r.personal!.status).toBe("kept");
  });

  it("narrows the spread speed to the angler's best speed band when that band lies inside the rules' range", () => {
    const fast = run([...passes(12, 6, { speed_mph: 2.65 }), ...passes(18, 1, { speed_mph: 2.45 })]);
    expect(plain.spread_speed_mph).toEqual({ min: 2.4, max: 2.8 });
    expect(fast.spread_speed_mph).toEqual({ min: 2.6, max: 2.8 });
    expect(fast.personal!.speed).toEqual({ band: { min: 2.6, max: 2.8 }, from: { min: 2.4, max: 2.8 }, hits: 6, passes: 12 });
    expect(fast.personal!.speed_reason).toBe("Your log: 6 hits in 12 passes at 2.6 to 2.8 mph, so the spread speed is narrowed to it. The rules allow 2.4 to 2.8 mph.");
    expect(fast.setups.every((s) => s.speed_mph.min >= 2.6 && s.speed_mph.max <= 2.8)).toBe(true);
  });

  it("never sets a speed outside the rules' range", () => {
    const outside = run([...passes(12, 12, { speed_mph: 3.1 }), ...passes(18, 0, { speed_mph: 2.5 })]);
    expect(outside.spread_speed_mph).toEqual(plain.spread_speed_mph);
    expect(outside.personal!.speed).toBeNull();
    const straddling = run([...passes(12, 12, { speed_mph: 2.3 }), ...passes(18, 0, { speed_mph: 2.5 })]); // the 2.2 to 2.4 band is half outside
    expect(straddling.spread_speed_mph).toEqual(plain.spread_speed_mph);
  });

  it("does not run on a recommendation that has no setup yet", () => {
    const r = evaluate(ctx({ date: "2026-07-10", temp_source_level: 2, ...PLUG_ONLY, personal_passes: passes(30, 30) }), rules, thresholds, catalog);
    if (r.status !== "ok") expect(r.personal).toBeNull();
  });
});
