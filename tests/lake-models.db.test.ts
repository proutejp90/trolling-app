/**
 * One lake model run per lake (docs/LAKES-WALLEYE-SPEC.md, sections 2 and 4, build step 10): the job is told every
 * lake that is on and has a model it can read, a grid is stored for the lake it names, and the map reads one lake.
 */
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { SurfaceRefused, modelSetup, modelUpload, storeModel } from "../src/server/jobs/model";
import { lakeChoice, lakePorts, lakeSurface } from "../src/server/lake";
import { loadRuleset } from "../src/server/ruleset";

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("lake models, one lake at a time", () => {
  let db: pg.Client;
  const now = new Date("2026-08-10T15:00:00Z");
  const grid = (lake: string | undefined, valid: string, cells: (number | null)[][]) =>
    modelUpload.parse({ run_at: valid, points: [], profiles: [], surface: { ...(lake ? { lake } : {}), valid_at: valid, cell_deg: 0.05, cells } });
  const lakesOff = () => db.query("update public.lakes set active = (id = 'michigan'), admin_only = false");
  beforeAll(async () => {
    db = new pg.Client({ connectionString: url }); await db.connect();
    await db.query("delete from public.ports where name like 'Model Test %'");
    await db.query(`insert into public.ports (name, state, lake, lat, lon, basin, jurisdiction, target_species, time_zone) values
      ('Model Test Monroe', 'MI', 'erie', 41.90, -83.33, 'erie_west', 'MI', '{walleye}', 'America/Detroit'),
      ('Model Test Bay', 'MI', 'huron', 43.64, -83.85, 'saginaw_inner', 'MI', '{walleye}', 'America/Detroit')`);
  });
  afterAll(async () => {
    await db.query("delete from public.ports where name like 'Model Test %'");
    await db.query("delete from public.lake_surface");
    await lakesOff();
    await db.end();
  });
  beforeEach(async () => { await db.query("delete from public.lake_surface"); await lakesOff(); });

  it("with only Lake Michigan on, the job is told what it always was", async () => {
    const setup = await modelSetup(db, (await loadRuleset(db)).thresholds);
    expect(setup.lakes).toEqual([{ id: "michigan", model_source: "lmhofs", lat: [41.5, 46.2], lon: [-88.2, -84.75] }]);
    expect(setup.ports.every((p) => p.lake === "michigan" && (p.shore === "east" || p.shore === "west"))).toBe(true);
  });

  it("a lake that is on, in testing or not, is sent with its model, its bounds and its ports; a lake with no model is not", async () => {
    await db.query("update public.lakes set active = true, admin_only = true where id in ('erie', 'st_clair')");
    await db.query("update public.lakes set active = true where id = 'huron'");
    const setup = await modelSetup(db, (await loadRuleset(db)).thresholds);
    expect(setup.lakes.map((l) => [l.id, l.model_source])).toEqual([["michigan", "lmhofs"], ["huron", "lmhofs"], ["erie", "leofs"]]);
    expect(setup.lakes.find((l) => l.id === "erie")).toMatchObject({ lat: [41.3, 43], lon: [-83.6, -78.8] });
    const monroe = setup.ports.find((p) => p.name === "Model Test Monroe")!, bay = setup.ports.find((p) => p.name === "Model Test Bay")!;
    expect([monroe.lake, monroe.shore, bay.lake, bay.shore]).toEqual(["erie", null, "huron", null]);
  });

  it("a sample point and its profile off a Lake Erie port are stored", async () => {
    const port = (await db.query("select id from public.ports where name = 'Model Test Monroe'")).rows[0].id as string;
    const layers = [1, 3, 5].map((d) => ({ depth_m: d, temp_c: 22 - d }));
    const upload = modelUpload.parse({
      run_at: "2026-08-10T12:00:00Z",
      points: [{ port_id: port, label: "near", lat: 41.88251, lon: -83.2569, node_index: 288, bottom_depth_m: 6.69 }],
      profiles: [{ port_id: port, label: "near", valid_at: "2026-08-10T15:00:00Z", is_forecast: true, profile: layers, surface_temp_c: 21, break_depth_m: null, band_depth_m: null }],
    });
    expect(await storeModel(db, upload, now)).toEqual({ points: 1, profiles: 1 });
    expect((await db.query("select mp.label, mp.lon from public.model_points mp where mp.port_id = $1", [port])).rows.map((r) => [r.label, Number(r.lon)])).toEqual([["near", -83.2569]]);
  });

  it("the job is sent the Ontario line, so a sample point stays on its port's side of it", async () => {
    const setup = await modelSetup(db, (await loadRuleset(db)).thresholds);
    expect(setup.ontario_line.length).toBeGreaterThan(50);
    // [lon, lat], from the St. Marys River to Buffalo.
    for (const [lon, lat] of setup.ontario_line) { expect(lon).toBeLessThan(-78); expect(lon).toBeGreaterThan(-85); expect(lat).toBeGreaterThan(41); expect(lat).toBeLessThan(47); }
  });

  it("a sample point that moves to another node loses the forecast cell and the wave hours kept for the old one; one that stays keeps them", async () => {
    const port = (await db.query("select id from public.ports where name = 'Model Test Monroe'")).rows[0].id as string;
    const at = (node: number, lat: number) => modelUpload.parse({ run_at: "2026-08-10T12:00:00Z", profiles: [], points: [{ port_id: port, label: "near", lat, lon: -83.2569, node_index: node, bottom_depth_m: 6.69 }] });
    await storeModel(db, at(288, 41.88251), now);
    const id = (await db.query("update public.model_points set nws = '{\"grid_id\":\"DTX\",\"grid_x\":1,\"grid_y\":2,\"grid_url\":\"u\"}' where port_id = $1 returning id", [port])).rows[0].id;
    await db.query("insert into public.wave_forecasts (model_point_id, run_at, valid_at, wave_height_m, source) values ($1, $2, $2, 0.5, 'nws_grid')", [id, now]);
    const kept = async () => { const r = (await db.query("select nws, (select count(*)::int from public.wave_forecasts w where w.model_point_id = mp.id) as hours from public.model_points mp where id = $1", [id])).rows[0]; return [r.nws?.grid_id ?? null, r.hours]; };
    await storeModel(db, at(288, 41.88251), now);
    expect(await kept()).toEqual(["DTX", 1]);
    await storeModel(db, at(301, 41.9), now);
    expect(await kept()).toEqual([null, 0]);
  });

  it("each lake keeps its own grid: the same hour for two lakes is two grids, and the map reads the one it asks for", async () => {
    await storeModel(db, grid(undefined, "2026-08-10T12:00:00Z", [[43.225, -86.725, 15]]), now);
    await storeModel(db, grid("erie", "2026-08-10T12:00:00Z", [[41.875, -83.225, 24], [41.925, -83.225, 25]]), now);
    await storeModel(db, grid("huron", "2026-08-10T12:00:00Z", [[43.725, -83.625, 20]]), now);
    expect((await db.query("select lake_id from public.lake_surface order by lake_id")).rows.map((r) => r.lake_id)).toEqual(["erie", "huron", "michigan"]);
    // An upload that names no lake is Lake Michigan's, and reading with no lake named reads Lake Michigan's.
    expect((await lakeSurface(db, now))!.cells).toEqual([[43.225, -86.725, 59, null]]);
    expect((await lakeSurface(db, now, "erie"))!.cells.map((c) => c[2])).toEqual([75.2, 77]);
    expect((await lakeSurface(db, now, "huron"))!.cells).toHaveLength(1);
    expect(await lakeSurface(db, now, "st_clair")).toBeNull();
  });

  it("a lake's older grids are trimmed without touching another lake's", async () => {
    await storeModel(db, grid("michigan", "2026-08-09T00:00:00Z", [[43.225, -86.725, 15]]), now);
    for (const h of ["00", "06", "12", "18"]) await storeModel(db, grid("erie", `2026-08-09T${h}:00:00Z`, [[41.875, -83.225, 24]]), now);
    await storeModel(db, grid("erie", "2026-08-10T00:00:00Z", [[41.875, -83.225, 24]]), now);
    const count = async (lake: string) => Number((await db.query("select count(*) from public.lake_surface where lake_id = $1", [lake])).rows[0].count);
    expect([await count("erie"), await count("michigan")]).toEqual([4, 1]);
  });

  it("a grid that names no lake the app has, or reaches outside its lake's box, is refused and nothing is stored", async () => {
    await expect(storeModel(db, grid("superior", "2026-08-10T12:00:00Z", [[43.225, -86.725, 15]]), now)).rejects.toBeInstanceOf(SurfaceRefused);
    // A Lake Michigan cell posted as Lake Erie's.
    await expect(storeModel(db, grid("erie", "2026-08-10T12:00:00Z", [[41.875, -83.225, 24], [43.225, -86.725, 15]]), now)).rejects.toBeInstanceOf(SurfaceRefused);
    // And a Lake Erie cell posted with no lake named.
    await expect(storeModel(db, grid(undefined, "2026-08-10T12:00:00Z", [[41.875, -83.225, 24]]), now)).rejects.toBeInstanceOf(SurfaceRefused);
    expect(Number((await db.query("select count(*) from public.lake_surface")).rows[0].count)).toBe(0);
    // A cell whose centre straddles the box's edge is kept.
    await storeModel(db, grid("erie", "2026-08-10T12:00:00Z", [[41.275, -83.625, 24]]), now);
    expect(await lakeSurface(db, now, "erie")).not.toBeNull();
  });

  it("the map offers only the lakes this visitor may see, and opens on the current port's lake", async () => {
    // Only Lake Michigan on: one lake, whatever is asked for.
    expect((await lakeChoice(db, "erie", { port: "Model Test Monroe" }))).toMatchObject({ lake: { id: "michigan" }, lakes: [{ id: "michigan" }], port_lake: null });
    await db.query("update public.lakes set active = true, admin_only = true where id = 'erie'");
    // A lake in testing is an admin's only.
    expect((await lakeChoice(db, "erie", { port: "Model Test Monroe" })).lakes.map((l) => l.id)).toEqual(["michigan"]);
    const owner = await lakeChoice(db, null, { admin: true, port: "Model Test Monroe" });
    expect(owner.lakes.map((l) => l.id)).toEqual(["michigan", "erie"]);
    expect([owner.lake.id, owner.port_lake]).toEqual(["erie", "erie"]);
    expect(owner.lake.bounds).toEqual({ south: 41.3, north: 43, west: -83.6, east: -78.8 });
    // The chip's choice wins over the current port's lake; the current port does not change.
    expect(await lakeChoice(db, "michigan", { admin: true, port: "Model Test Monroe" })).toMatchObject({ lake: { id: "michigan" }, port_lake: "erie" });
    // No current port, or one that is unknown: Lake Michigan.
    expect((await lakeChoice(db, null, { admin: true })).lake.id).toBe("michigan");
    expect((await lakeChoice(db, null, { admin: true, port: "Nowhere" })).lake.id).toBe("michigan");
  });

  it("a lake's ports are its own: listed ones for everyone, a lake in testing's for an admin", async () => {
    const michigan = await lakePorts(db, "michigan");
    expect(michigan.length).toBeGreaterThan(0);
    expect(michigan.map((p) => p.name)).not.toContain("Model Test Monroe");
    expect(michigan.map((p) => p.lat)).toEqual([...michigan.map((p) => p.lat)].sort((a, b) => b - a));
    await db.query("update public.lakes set active = true, admin_only = true where id = 'erie'");
    expect(await lakePorts(db, "erie")).toEqual([]);
    const erie = await lakePorts(db, "erie", { admin: true });
    expect(erie.map((p) => p.name)).toContain("Model Test Monroe");
    expect(erie.every((p) => p.target_species.includes("walleye"))).toBe(true);
    // A lake that is off shows nobody its ports.
    expect(await lakePorts(db, "huron", { admin: true })).toEqual([]);
  });
});
