/** How the recommendation reads the lake model (G24 to G27). Hand-built rows in the job's shape. */
import { describe, expect, it } from "vitest";
import { asRange, breakTrend, modelView, toPoint, type ModelRow } from "../src/server/model";

const now = new Date("2026-05-10T14:00:00Z");
const hours = (h: number) => new Date(now.getTime() + h * 3_600_000);
/** A column over 61 m (200 ft): warm above the break, cold below it. */
function row(label: ModelRow["label"], validAt: Date, opts: { breakM?: number; surfaceC?: number; bandM?: number | null; bottomM?: number; runAt?: Date } = {}): ModelRow {
  const bottom = opts.bottomM ?? 60.96, breakM = opts.breakM ?? 12.2, surface = opts.surfaceC ?? 14;
  const profile = Array.from({ length: 20 }, (_, k) => {
    const depth = ((k + 0.5) / 20) * bottom;
    return { depth_m: Math.round(depth * 100) / 100, temp_c: depth < breakM ? surface : 6 };
  });
  return { label, bottom_depth_m: bottom, run_at: opts.runAt ?? hours(-3), valid_at: validAt, is_forecast: validAt > now, profile, surface_temp_c: surface, break_depth_m: breakM, band_depth_m: opts.bandM === undefined ? breakM : opts.bandM };
}
const view = (rows: ModelRow[], over: Partial<Parameters<typeof modelView>[0]> = {}) =>
  modelView({ rows, tripTime: now, now, point: "mid", maxAgeHours: 12, upwellingDropF: 2, ...over });

describe("lake model view", () => {
  it("states a depth as a range one layer thick", () => {
    // 200 ft of water in 20 layers is 10 ft a layer: a break at 40 ft is 35 to 45.
    expect(asRange(12.19, 60.96)).toEqual({ min: 35, max: 45 });
    expect(asRange(0.5, 60.96)).toEqual({ min: 0, max: 7 }); // never above the surface
    expect(asRange(60.5, 60.96)).toEqual({ min: 193, max: 200 }); // never below the bottom
    // In 60 ft of water a layer is 3 ft, so the range is tighter.
    expect(asRange(6.1, 18.29)).toEqual({ min: 19, max: 22 });
  });

  it("G24: a run three hours old gives the profile at the chosen point, in feet and °F", () => {
    const { view: v, stale_hours } = view([row("near", now, { bottomM: 18.9 }), row("mid", now), row("off", now)]);
    expect(stale_hours).toBeNull();
    expect(v).toMatchObject({ point: "mid", age_hours: 3, is_forecast: false, break_today_ft: null });
    expect(v!.points.map((p) => p.label)).toEqual(["near", "mid", "off"]);
    const mid = v!.points[1]!;
    expect(mid).toMatchObject({ water_depth_ft: 200, layer_ft: 10, surface_temp_f: 57.2, break_ft: { min: 35, max: 45 } });
    expect(mid.profile).toHaveLength(20);
    expect(mid.profile[0]).toEqual({ depth_ft: 5, temp_f: 57.2 });
    expect(mid.profile[19]).toEqual({ depth_ft: 195, temp_f: 42.8 });
  });

  it("uses the point the angler picked, and mid when that one is missing", () => {
    const rows = [row("near", now, { bottomM: 18.9 }), row("mid", now), row("off", now)];
    expect(view(rows, { point: "off" }).view!.point).toBe("off");
    expect(view(rows.slice(1), { point: "near" }).view!.point).toBe("mid");
  });

  it("G26: a run fifteen hours old is skipped, and says how old it was", () => {
    const old = [row("mid", now, { runAt: hours(-15) })];
    expect(view(old)).toEqual({ view: null, stale_hours: 15 });
    expect(view([row("mid", now, { runAt: hours(-12) })]).view).not.toBeNull(); // at the limit
    expect(view([])).toEqual({ view: null, stale_hours: null });
  });

  it("G27: three days ahead uses the forecast for that time, with today's break beside it", () => {
    const trip = hours(72);
    const { view: v } = view([row("mid", now, { breakM: 12.2 }), row("mid", trip, { breakM: 18.3 })], { tripTime: trip });
    expect(v).toMatchObject({ is_forecast: true, point: "mid", break_today_ft: { min: 35, max: 45 } });
    expect(v!.points[0]!.break_ft).toEqual({ min: 55, max: 65 });
    expect(v!.points[0]!.valid_at).toBe(trip.toISOString());
    // No profile within 90 minutes of the trip: nothing to show for that day.
    expect(view([row("mid", now)], { tripTime: trip }).view).toBeNull();
  });

  it("reads an upwelling off the near point: colder at the surface and the cold layer shallower than a day before", () => {
    const yesterday = row("near", hours(-24), { bottomM: 18.3, surfaceC: 18, bandM: 12 });
    const today = (surfaceC: number, bandM: number | null) => view([yesterday, row("near", now, { bottomM: 18.3, surfaceC, bandM }), row("mid", now)]).view!.upwelling;
    expect(today(12, 3)).toBe(true);
    expect(today(17.5, 3)).toBe(false); // not 2 °F colder
    expect(today(12, 11.5)).toBe(false); // the cold layer has not come up a layer
    expect(today(12, null)).toBe(false);
    expect(view([row("near", now), row("mid", now)]).view!.upwelling).toBeNull(); // no day before to compare
  });

  it("gives no break where the water does not cool with depth", () => {
    expect(toPoint({ ...row("mid", now), break_depth_m: null }).break_ft).toBeNull();
  });
});

describe("break depth across the coming days", () => {
  // 10 a.m. at the port on May 10 (14:00 UTC). A profile every six hours for five days at the mid point, the break sinking 1 m a day.
  const rows = (label: ModelRow["label"] = "mid") => Array.from({ length: 21 }, (_, i) => ({ label, bottom_depth_m: 60.96, valid_at: hours(-2 + i * 6), break_depth_m: 12.2 + Math.floor((i * 6 - 2 + 10) / 24) }));
  const trend = (over: Partial<Parameters<typeof breakTrend>[0]> = {}) => breakTrend({ rows: rows(), now, tripDate: "2026-05-12", tripTime: hours(46), point: "mid", timeZone: "America/Detroit", horizonDays: 5, ...over });

  it("gives one break a day from today to the horizon, read near the trip's time of day, as the model's range", () => {
    const t = trend();
    expect(t.map((d) => d.date)).toEqual(["2026-05-10", "2026-05-11", "2026-05-12", "2026-05-13", "2026-05-14", "2026-05-15"]); // today and five forecast days
    expect(t[0]).toEqual({ date: "2026-05-10", is_forecast: false, is_trip: false, break_ft: { min: 35, max: 45 }, mid_ft: 40 });
    expect(t[2]).toMatchObject({ date: "2026-05-12", is_forecast: true, is_trip: true });
    expect(t.map((d) => d.mid_ft)).toEqual([40, 43, 47, 50, 53, 56]);
  });
  it("uses only the chosen sample point, and skips a day with no profile near that hour", () => {
    expect(trend({ rows: [...rows(), ...rows("near").map((r) => ({ ...r, break_depth_m: 3 }))] }).map((d) => d.mid_ft)).toEqual([40, 43, 47, 50, 53, 56]);
    expect(trend({ rows: rows().filter((r) => r.valid_at.toISOString().slice(0, 10) !== "2026-05-11") }).map((d) => d.date)).not.toContain("2026-05-11");
  });
  it("keeps a day whose water does not cool with depth as a day with no break", () => {
    const flat = rows().map((r, i) => (i >= 4 && i < 8 ? { ...r, break_depth_m: null } : r));
    expect(trend({ rows: flat })[1]).toEqual({ date: "2026-05-11", is_forecast: true, is_trip: false, break_ft: null, mid_ft: null });
  });
  it("stops at the horizon, and is empty with nothing cached", () => {
    expect(trend({ horizonDays: 2 }).map((d) => d.date)).toEqual(["2026-05-10", "2026-05-11", "2026-05-12"]);
    expect(trend({ rows: [] })).toEqual([]);
  });
});

describe("a mixed column has no break", () => {
  // Late November near shore: 46.6 to 47.1 °F from the surface to the bottom. The steepest step is noise, not a break.
  const mixed = (validAt: Date, spreadC = 0.28): ModelRow => ({
    ...row("near", validAt, { bottomM: 18.9 }),
    profile: Array.from({ length: 20 }, (_, k) => ({ depth_m: Math.round(((k + 0.5) / 20) * 18.9 * 100) / 100, temp_c: 8.4 - (k === 12 ? spreadC : k > 12 ? spreadC : 0) })),
    surface_temp_c: 8.4, break_depth_m: 12.3,
  });

  it("a column that cools less than the minimum from top to bottom shows no break, and says it is mixed", () => {
    const p = toPoint(mixed(now), 2);
    expect(p.break_ft).toBeNull();
    expect(p.mixed).toEqual({ min_f: 46.6, max_f: 47.1 });
  });
  it("a column with a real drop keeps its break and is not called mixed", () => {
    const p = toPoint(row("mid", now), 2);
    expect(p.break_ft).toEqual({ min: 35, max: 45 });
    expect(p.mixed).toBeNull();
  });
  it("the line is the threshold: exactly the minimum counts as a break", () => {
    // 1.11 °C is 2.0 °F.
    expect(toPoint(mixed(now, 1.12), 2).break_ft).not.toBeNull();
    expect(toPoint(mixed(now, 1.0), 2).break_ft).toBeNull();
  });
  it("the view carries the minimum to every point and to today's break", () => {
    const { view: v } = view([mixed(now), row("mid", now), row("off", now)], { point: "near", breakMinDropF: 2 });
    expect(v!.points.find((x) => x.label === "near")!.break_ft).toBeNull();
    expect(v!.points.find((x) => x.label === "mid")!.break_ft).not.toBeNull();
  });
  it("the break trend leaves out a day whose column is mixed", () => {
    const rowsAt = [0, 24, 48].map((h) => ({ label: "near" as const, bottom_depth_m: 18.9, valid_at: hours(h), break_depth_m: 12.3, drop_f: h === 24 ? 0.5 : 6 }));
    const t = breakTrend({ rows: rowsAt, now, tripDate: "2026-05-10", tripTime: now, point: "near", timeZone: "America/Detroit", horizonDays: 2, breakMinDropF: 2 });
    expect(t.map((d) => d.break_ft === null)).toEqual([false, true, false]);
  });
});

describe("a buoy's steepest drop, by the same rule", () => {
  it("is no break when the readings span less than the minimum", async () => {
    const { profileBreak } = await import("../src/lib/water-column");
    expect(profileBreak([{ depth_ft: 0, temp_f: 47.1 }, { depth_ft: 30, temp_f: 46.9 }, { depth_ft: 60, temp_f: 46.6 }], 2)).toBeNull();
    expect(profileBreak([{ depth_ft: 0, temp_f: 60 }, { depth_ft: 30, temp_f: 58 }, { depth_ft: 50, temp_f: 48 }, { depth_ft: 80, temp_f: 45 }], 2)).toBe(40);
  });
});
