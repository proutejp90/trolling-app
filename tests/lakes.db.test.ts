/** The data model for more than one lake (docs/LAKES-WALLEYE-SPEC.md, sections 14 and 16 step 1). Lake Michigan is unchanged. */
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readChoices, saveLastPorts } from "../src/server/account";
import { activeLakes, readLakes } from "../src/server/lakes";
import { modelSetup } from "../src/server/jobs/model";
import { loadRuleset, rulesetForPort } from "../src/server/ruleset";

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("lakes", () => {
  let db: pg.Client;
  const A = randomUUID();
  const columns = async (table: string) => (await db.query("select column_name from information_schema.columns where table_schema = 'public' and table_name = $1", [table])).rows.map((r) => r.column_name as string);
  const refuses = async (sql: string, params: unknown[] = []) => {
    await db.query("savepoint s");
    try { await db.query(sql, params); await db.query("release savepoint s"); return false; } catch { await db.query("rollback to savepoint s"); return true; }
  };
  beforeAll(async () => { db = new pg.Client({ connectionString: url }); await db.connect(); await db.query("begin"); await db.query("insert into auth.users (id, email) values ($1, 'lakes-test@example.com')", [A]); });
  afterAll(async () => { await db.query("rollback"); await db.end(); });

  it("holds the four lakes with the spec's bounds and model sources; only Lake Michigan is on", async () => {
    const lakes = await readLakes(db);
    expect(lakes.map((l) => [l.id, l.name, l.active, l.admin_only, l.model_source])).toEqual([
      ["michigan", "Lake Michigan", true, false, "lmhofs"], ["huron", "Lake Huron", false, false, "lmhofs"],
      ["st_clair", "Lake St. Clair", false, false, null], ["erie", "Lake Erie", false, false, "leofs"],
    ]);
    expect(lakes.map((l) => [l.lat_min, l.lat_max, l.lon_min, l.lon_max])).toEqual([
      [41.5, 46.2, -88.2, -84.75], [43.0, 46.4, -84.75, -79.6], [42.25, 42.75, -83.0, -82.35], [41.3, 43.0, -83.6, -78.8],
    ]);
    expect((await activeLakes(db)).map((l) => l.id)).toEqual(["michigan"]);
  });

  it("a lake in testing shows to admins only", async () => {
    await db.query("update public.lakes set active = true, admin_only = true where id = 'erie'");
    expect((await activeLakes(db)).map((l) => l.id)).toEqual(["michigan"]);
    expect((await activeLakes(db, { admin: true })).map((l) => l.id)).toEqual(["michigan", "erie"]);
    await db.query("update public.lakes set active = false, admin_only = false where id = 'erie'");
  });

  it("every Lake Michigan port is a salmon and trout port in its own state", async () => {
    const { rows } = await db.query("select lake, basin, jurisdiction, state, target_species from public.ports where lake = 'michigan'");
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect([r.lake, r.basin, r.jurisdiction, r.target_species]).toEqual(["michigan", null, r.state, ["chinook", "brown_trout", "lake_trout"]]);
  });

  it("a port on another lake needs no shore, and takes a basin, a jurisdiction, a target, an order and a marine zone", async () => {
    await db.query(`insert into public.ports (name, state, lake, lat, lon, basin, jurisdiction, target_species, sort_north_south, marine_zone)
      values ('Lakes Test Port', 'OH', 'erie', 41.5, -82.9, 'erie_west', 'OH', '{walleye}', 3, 'LEZ142')`);
    expect(await refuses("insert into public.ports (name, state, lake, lat, lon) values ('Nowhere', 'MI', 'superior', 47, -87)")).toBe(true);
    expect(await refuses("update public.ports set basin = 'erie_north' where name = 'Lakes Test Port'")).toBe(true);
    expect(await refuses("update public.ports set jurisdiction = 'TX' where name = 'Lakes Test Port'")).toBe(true);
    expect(await refuses("update public.ports set target_species = '{}' where name = 'Lakes Test Port'")).toBe(true);
  });

  it("the lake model job is told Lake Michigan's bounds and only Lake Michigan's ports", async () => {
    const setup = await modelSetup(db, (await loadRuleset(db)).thresholds);
    expect(setup.lakes).toEqual([{ id: "michigan", model_source: "lmhofs", lat: [41.5, 46.2], lon: [-88.2, -84.75] }]);
    expect(setup.ports.map((p) => p.name)).not.toContain("Lakes Test Port");
    expect(setup.ports.length).toBeGreaterThan(0);
    expect(setup.ports.every((p) => p.lake === "michigan")).toBe(true);
  });

  it("an angler keeps one default setup for each target, and a rod takes what is behind the board and a side", async () => {
    await db.query("insert into public.boat_setups (user_id, name, is_default) values ($1, 'Salmon', true)", [A]);
    const { rows: [w] } = await db.query("insert into public.boat_setups (user_id, name, is_default, target) values ($1, 'Walleye', true, 'walleye') returning id", [A]);
    expect((await db.query("select target from public.boat_setups where user_id = $1 order by name", [A])).rows.map((r) => r.target)).toEqual(["salmon_trout", "walleye"]);
    expect(await refuses("insert into public.boat_setups (user_id, name, is_default, target) values ($1, 'Second', true, 'walleye')", [A])).toBe(true);
    expect(await refuses("insert into public.boat_setups (user_id, name, target) values ($1, 'Muskie', 'muskie')", [A])).toBe(true);
    await db.query("insert into public.boat_rods (setup_id, rod_type, count, behind_board, side, weight_oz) values ($1, 'flat_line', 2, 'snap_weight', 'port', 2)", [w.id]);
    expect(await refuses("insert into public.boat_rods (setup_id, rod_type, count, behind_board) values ($1, 'flat_line', 1, 'anchor')", [w.id])).toBe(true);
    expect(await refuses("insert into public.boat_rods (setup_id, rod_type, count, side) values ($1, 'flat_line', 1, 'bow')", [w.id])).toBe(true);
  });

  it("the profile remembers the port last used on each lake", async () => {
    await db.query("insert into public.profiles (user_id, last_port_by_lake) values ($1, $2)", [A, JSON.stringify({ erie: randomUUID() })]);
    expect(await refuses("update public.profiles set last_port_by_lake = '[]' where user_id = $1", [A])).toBe(true);
  });

  it("a pass carries how the lure got to depth", async () => {
    const cols = await columns("passes");
    for (const c of ["delivery_method", "lead_ft", "weight_oz", "leadcore_colors", "diver_model", "diver_setting", "board", "board_position"]) expect(cols).toContain(c);
    const { rows: [port] } = await db.query("select name from public.ports where lake = 'michigan' limit 1");
    const { rows: [trip] } = await db.query("insert into public.trips (user_id, port_id, started_at) select $1, id, now() from public.ports where name = $2 returning id", [A, port.name]);
    const pass = (extra: string, value: unknown) => refuses(`insert into public.passes (trip_id, started_at, ended_at, lure_type, outcome, ${extra}) values ($1, now(), now(), 'spoon', 'no_hit', $2)`, [trip.id, value]);
    expect(await pass("delivery_method", "snap_weight")).toBe(false);
    expect(await pass("delivery_method", "kite")).toBe(true);
    expect(await pass("board", "inline")).toBe(false);
    expect(await pass("board_position", "front")).toBe(true);
    // The walleye lure types are allowed on a pass.
    await db.query("insert into public.passes (trip_id, started_at, ended_at, lure_type, outcome) values ($1, now(), now(), 'crankbait', 'no_hit'), ($1, now(), now(), 'crawler_harness', 'no_hit')", [trip.id]);
  });

  it("dive observations belong to their angler and say how the depth was found", async () => {
    await db.query("insert into public.dive_observations (user_id, line_type, line_test_lb, feet_out, speed_mph, depth_ft, method) values ($1, 'mono', 10, 80, 2.0, 18, 'ticked_bottom')", [A]);
    expect(await refuses("insert into public.dive_observations (user_id, feet_out, depth_ft, method) values ($1, 80, 18, 'copied')", [A])).toBe(true);
    // A maker's figure says where it was printed.
    expect(await refuses("insert into public.dive_observations (feet_out, depth_ft, method) values (80, 18, 'maker')")).toBe(true);
    await db.query("insert into public.dive_observations (feet_out, depth_ft, method, source_url, source_note) values (80, 18, 'maker', 'https://example.com/box', 'On the box')");
    expect((await db.query("select relrowsecurity from pg_class where oid = 'public.dive_observations'::regclass")).rows[0].relrowsecurity).toBe(true);
  });

  it("the three new thresholds are seeded as defaults; scoped values sit in threshold_scopes, which starts empty", async () => {
    expect(await columns("thresholds")).not.toContain("lake");
    const { rows } = await db.query("select name, value from public.thresholds where name in ('border_notice_miles', 'clarity_port_miles', 'clarity_max_age_days') order by name");
    expect(rows.map((r) => [r.name, Number(r.value)])).toEqual([["border_notice_miles", 2], ["clarity_max_age_days", 5], ["clarity_port_miles", 5]]);
    // The only scoped values: where a steep wave starts being described on shallow water (docs/LAKES-WALLEYE-SPEC.md, 8).
    const scoped = await db.query("select name, lake, basin, value, species from public.threshold_scopes order by lake, basin nulls first");
    expect(scoped.rows.map((r) => [r.name, r.lake, r.basin, Number(r.value), r.species])).toEqual([
      ["steep_wave_min_ft", "erie", "erie_west", 1.5, null], ["steep_wave_min_ft", "huron", "saginaw_inner", 1.5, null],
      ["steep_wave_min_ft", "huron", "saginaw_outer", 1.5, null], ["steep_wave_min_ft", "st_clair", null, 1.5, null],
    ]);
    expect(Number((await db.query("select value from public.thresholds where name = 'steep_wave_min_ft'")).rows[0].value)).toBe(2);
  });

  it("a scoped threshold needs a scope and an existing name, is unique per scope, and a port reads its basin, then its lake, then the default", async () => {
    expect(await refuses("insert into public.threshold_scopes (name, value) values ('station_max_miles', '9')")).toBe(true);
    expect(await refuses("insert into public.threshold_scopes (name, lake, value) values ('no_such_threshold', 'erie', '9')")).toBe(true);
    await db.query("insert into public.threshold_scopes (name, lake, basin, value) values ('station_max_miles', 'erie', null, '40'), ('station_max_miles', 'erie', 'erie_west', '15')");
    expect(await refuses("insert into public.threshold_scopes (name, lake, value) values ('station_max_miles', 'erie', '41')")).toBe(true);
    const ruleset = await loadRuleset(db);
    const read = (port: { lake: string; basin: string | null }) => Number(rulesetForPort(ruleset, port).thresholds.find((t) => t.name === "station_max_miles")!.value);
    expect(read({ lake: "erie", basin: "erie_west" })).toBe(15);
    expect(read({ lake: "erie", basin: "erie_central" })).toBe(40);
    expect(read({ lake: "michigan", basin: null })).toBe(25);
    // A Lake Michigan port reads the defaults (an earlier test in this file adds one Erie port).
    for (const p of ruleset.ports.filter((x) => x.lake === "michigan")) expect(rulesetForPort(ruleset, p).thresholds).toEqual(ruleset.thresholds);
    await db.query("delete from public.threshold_scopes where name = 'station_max_miles'");
  });

  it("the port last used on each lake is kept on the account, and only real ports on their own lake are kept", async () => {
    await db.query("insert into public.ports (name, state, lake, lat, lon, jurisdiction) values ('Lakes Test Erie Port', 'OH', 'erie', 41.5, -82.5, 'OH')");
    await saveLastPorts(db, A, { michigan: "Ludington", erie: "Lakes Test Erie Port", huron: "Ludington", superior: "Nowhere" });
    expect((await readChoices(db, A)).last_port_by_lake).toEqual({ michigan: "Ludington", erie: "Lakes Test Erie Port" });
    await saveLastPorts(db, A, { michigan: "Holland" });
    expect((await readChoices(db, A)).last_port_by_lake).toEqual({ michigan: "Holland" });
  });

  it("regulation links and lake notices are link-only tables the public can read", async () => {
    await db.query("insert into public.regulation_links (jurisdiction, lake, species, url, notes) values ('ON', 'erie', 'walleye', 'https://www.ontario.ca/document/ontario-fishing-regulations-summary', '')");
    expect(await refuses("insert into public.regulation_links (jurisdiction, lake, url) values ('ON', 'erie', 'http://insecure.example')")).toBe(true);
    await db.query("insert into public.lake_notices (lake, basin, kind, season_start, season_end, url) values ('erie', 'erie_east', 'algae', '07-01', '10-31', 'https://coastalscience.noaa.gov/science-areas/habs/hab-forecasts/lake-erie/')");
    expect(await refuses("insert into public.lake_notices (lake, kind, season_start, season_end, url) values ('erie', 'locusts', '07-01', '10-31', 'https://example.com')")).toBe(true);
    expect(await refuses("insert into public.lake_notices (lake, kind, season_start, season_end, url) values ('erie', 'algae', 'July', '10-31', 'https://example.com')")).toBe(true);
  });

  it("the catalog takes crankbaits and crawler harnesses with their own fields, and report rows take walleye fields", async () => {
    const models = await columns("models");
    for (const c of ["lip", "max_dive_ft", "blade_style", "blade_size", "hooks", "bait"]) expect(models).toContain(c);
    const { rows: [maker] } = await db.query("insert into public.makers (name) values ('Lakes Test Maker') returning id");
    await db.query("insert into public.models (maker_id, name, lure_type, body_style, lip, max_dive_ft) values ($1, 'Test Deep', 'crankbait', 'deep_diver', 'deep', 27)", [maker.id]);
    await db.query("insert into public.models (maker_id, name, lure_type, blade_style, blade_size, hooks, bait) values ($1, 'Test Harness', 'crawler_harness', 'colorado', '#6', 2, 'crawler')", [maker.id]);
    expect(await refuses("insert into public.models (maker_id, name, lure_type, blade_style) values ($1, 'Bad', 'crawler_harness', 'round')", [maker.id])).toBe(true);
    expect(await refuses("insert into public.models (maker_id, name, lure_type, hooks) values ($1, 'Bad', 'crawler_harness', 5)", [maker.id])).toBe(true);
    const report = await columns("report_rows");
    for (const c of ["presentation", "lead_ft", "weight"]) expect(report).toContain(c);
  });
});
