/** The angler's chosen setup in /api/recommend (docs/SETUP-FLOW-SPEC.md): only rods they have, and their targets. */
import { describe, expect, it } from "vitest";
import { TYPICAL_BOAT } from "@recommender/engine";
import { recommend, recommendInput } from "../src/server/recommend";

const now = new Date("2026-10-14T14:00:00Z");
const ask = (extra: Record<string, unknown>, date = "2026-10-14") =>
  recommend({ port: "Ludington", date, time_window: "first_light", answers: { clarity: "clear", sky: "bright", wind: "breezy", break_depth_ft: 60 }, ...extra } as never, { db: null, now });

describe("the boat in a recommendation", () => {
  it("with no setup saved, keeps today's spread and calls the boat Default", async () => {
    const r = await ask({});
    expect(r.status).toBe("ok");
    expect(r.boat).toEqual({ name: "Default", default: true, rods: null });
    expect(r.spread).toBeNull();
    expect(r.engine.lines).toBe(4);
  });
  it("2 downriggers and 2 coppers make a spread of 4 rods, with no diver or lead core in it", async () => {
    const r = await ask({ boat_name: "Two and two", rods: [{ rod_type: "downrigger", count: 2 }, { rod_type: "copper", count: 2, copper_ft: 300, on_board: true }] });
    expect(r.boat).toEqual({ name: "Two and two", default: false, rods: 4 });
    expect(r.engine.lines).toBe(4);
    expect(r.engine.setups).toHaveLength(4);
    expect(r.spread).toHaveLength(4);
    expect(new Set(r.spread!.map((s) => s.rod_type))).toEqual(new Set(["downrigger", "copper"]));
    expect(new Set(r.spread!.map((s) => s.setup_rank))).toEqual(new Set(r.engine.setups.map((s) => s.rank)));
  });
  it("a 3-color and a 10-color lead core run at different depths", async () => {
    const r = await ask({ rods: [{ rod_type: "lead_core", count: 1, leadcore_colors: 3, on_board: true }, { rod_type: "lead_core", count: 1, leadcore_colors: 10, on_board: true }] });
    const depths = r.spread!.map((s) => s.depth_ft);
    expect(depths).toHaveLength(2);
    expect(depths[0]).not.toBe(depths[1]);
  });
  it("18 rods, six anglers' worth, make a spread of 18: the rods are not held to 12", async () => {
    const r = await ask({ rods: [{ rod_type: "downrigger", count: 6 }, { rod_type: "diver", count: 6, line_type: "wire", diver_size: "standard", diver_position: "low" }, { rod_type: "torpedo", count: 6 }] });
    expect(r.boat.rods).toBe(18);
    expect(r.engine.lines).toBe(18);
    expect(r.engine.setups).toHaveLength(18);
    expect(r.spread).toHaveLength(18);
  });
  it("a typical boat is 8 rods", async () => {
    expect((await ask({ rods: TYPICAL_BOAT })).spread).toHaveLength(8);
  });
  it("preferred targets pick the fish when the season offers it, and leave it to the season when it does not", async () => {
    // Early spring offers lake trout; the summer season offers only Chinook.
    expect((await ask({ preferred_targets: ["lake_trout"] }, "2026-03-20")).engine.target).toBe("lake_trout");
    expect((await ask({ preferred_targets: ["lake_trout"] }, "2026-07-15")).engine.target).toBe("chinook");
    // The target picker still changes it for one trip.
    expect((await ask({ preferred_targets: ["lake_trout"], target: "brown_trout" }, "2026-03-20")).engine.target).toBe("brown_trout");
  });
  it("refuses a rod type it does not know, such as a thumper", () => {
    expect(recommendInput.safeParse({ port: "Ludington", date: "2026-10-14", rods: [{ rod_type: "thumper", count: 1 }] }).success).toBe(false);
  });
});
