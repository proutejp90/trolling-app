/** The lake model's surface grid: stored from the job's upload, read back for the lake map (docs/PORT-MAP-REPORTS.md, 3.1). */
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { modelUpload, storeModel } from "../src/server/jobs/model";
import { lakeSurface } from "../src/server/lake";

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("lake surface grid", () => {
  let db: pg.Client;
  const now = new Date("2026-08-10T15:00:00Z");
  const upload = (valid: string, cells: (number | null)[][]) => modelUpload.parse({ run_at: valid, points: [], profiles: [], surface: { valid_at: valid, cell_deg: 0.05, cells } });
  beforeAll(async () => { db = new pg.Client({ connectionString: url }); await db.connect(); });
  afterAll(async () => { await db.query("delete from public.lake_surface"); await db.end(); });
  beforeEach(async () => { await db.query("delete from public.lake_surface"); });

  it("stores the job's grid, and the map reads the newest one, in °F, with its range and run time", async () => {
    await storeModel(db, upload("2026-08-10T06:00:00Z", [[43.225, -86.725, 10]]), now);
    await storeModel(db, upload("2026-08-10T12:00:00Z", [[43.225, -86.725, 15], [43.275, -86.725, 20]]), now);
    const s = await lakeSurface(db, now);
    expect(s).toEqual({ valid_at: "2026-08-10T12:00:00.000Z", cell_deg: 0.05, cells: [[43.225, -86.725, 59, null], [43.275, -86.725, 68, null]], min_f: 59, max_f: 68, break_ft: null, has_breaks: false,
      temp_scale: { lo: 59, hi: 69, step: 2, bands: 5, below: false, above: false }, break_scale: { cap_ft: 150, step_ft: 30 } });
  });

  it("an upload with no grid stores none, and a grid older than a day is not shown", async () => {
    await storeModel(db, modelUpload.parse({ run_at: "2026-08-10T12:00:00Z", points: [], profiles: [] }), now);
    expect(await lakeSurface(db, now)).toBeNull();
    await storeModel(db, upload("2026-08-08T12:00:00Z", [[43.225, -86.725, 15]]), now);
    expect(await lakeSurface(db, now)).toBeNull();
  });

  it("keeps only the last few grids", async () => {
    for (const h of ["00", "06", "12", "18"]) await storeModel(db, upload(`2026-08-09T${h}:00:00Z`, [[43.225, -86.725, 15]]), now);
    await storeModel(db, upload("2026-08-10T00:00:00Z", [[43.225, -86.725, 15]]), now);
    expect(Number((await db.query("select count(*) from public.lake_surface")).rows[0].count)).toBe(4);
  });

  it("carries each cell's break in feet; a column that cools under break_min_drop_f is mixed and has none", async () => {
    // [lat, lon, °C, break m, cooling °C]: 12 m is 39 ft; 0.5 °C of cooling is 0.9 °F, under the 2 °F rule.
    await storeModel(db, upload("2026-08-10T12:00:00Z", [[43.225, -86.725, 15, 12, 7], [43.275, -86.725, 16, 9, 0.5], [43.325, -86.725, 17, null, 0.1], [43.375, -86.725, 18, 18.3, 6]]), now);
    const s = (await lakeSurface(db, now))!;
    expect(s.cells.map((c) => c[3])).toEqual([39, null, null, 60]);
    expect(s.break_ft).toEqual({ min_ft: 39, max_ft: 60 });
  });

  it("takes a cell whose centre sits just past the box's edge, as the 2026-12-01 12Z run sent", () => {
    expect(modelUpload.safeParse({ run_at: "2026-12-01T12:00:00Z", points: [], profiles: [], surface: { valid_at: "2026-12-01T12:00:00Z", cell_deg: 0.05, cells: [[43.225, -84.725, 5]] } }).success).toBe(true);
  });

  it("refuses a cell outside Lake Michigan or a temperature the lake can't have", async () => {
    // A cell over Lake Huron is in no shape the upload forbids (Lake Huron has its own grid), but it is not Lake Michigan's.
    await expect(storeModel(db, upload("2026-08-10T12:00:00Z", [[45, -82.5, 10]]), now)).rejects.toThrow(/outside michigan/);
    expect(await lakeSurface(db, now)).toBeNull();
    expect(modelUpload.safeParse({ run_at: "2026-08-10T12:00:00Z", points: [], profiles: [], surface: { valid_at: "2026-08-10T12:00:00Z", cell_deg: 0.05, cells: [[47.5, -86.5, 10]] } }).success).toBe(false);
    expect(modelUpload.safeParse({ run_at: "2026-08-10T12:00:00Z", points: [], profiles: [], surface: { valid_at: "2026-08-10T12:00:00Z", cell_deg: 0.05, cells: [[43.2, -86.7, 60]] } }).success).toBe(false);
  });
});
