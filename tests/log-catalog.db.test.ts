/**
 * The log's catalog (docs/LAKES-WALLEYE-SPEC.md, 1, 2 and 12): walleye ports and lures reach only those who are
 * offered a walleye port, and a walleye pass stays out of Lake Michigan's combined figures.
 */
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { saveImproveApp } from "../src/server/account";
import { applyCatalog, planCatalog } from "../src/server/jobs/catalog-seed";
import { rebuildCombined } from "../src/server/jobs/combined";
import { logCatalog } from "../src/server/log-catalog";
import { applyOps, syncInput } from "../src/server/log/sync";

const url = process.env.DATABASE_URL;
const MAKER = "Log Walleye Test Co.";
const file = {
  approved: { by: "Owner", on: "2026-12-07" }, patterns: [],
  makers: [{ name: MAKER, models: [
    { name: "Log Deep Crank", lure_type: "crankbait", body_style: "deep_diver", lip: "deep", max_dive_ft: 27, target: "walleye", sizes: [{ label: "4-3/4 in", length_in: 4.75 }], colorways: [{ name: "Purple", base_color: "purple" }] },
  ] }],
};

describe.skipIf(!url)("the log's catalog and walleye passes", () => {
  let db: pg.Client;
  const now = new Date("2026-08-10T15:00:00Z");
  const anglers = Array.from({ length: 5 }, (_, i) => ({ id: randomUUID(), email: `log-walleye-test-${i}@example.com` }));
  const clean = async () => {
    await db.query("delete from auth.users where email like 'log-walleye-test-%'");
    await db.query("delete from public.ports where name like 'Log Test %'");
    await db.query("delete from public.colorways where model_id in (select m.id from public.models m join public.makers k on k.id = m.maker_id where k.name = $1)", [MAKER]);
    await db.query("delete from public.models where maker_id in (select id from public.makers where name = $1)", [MAKER]);
    await db.query("delete from public.makers where name = $1", [MAKER]);
  };
  beforeAll(async () => {
    db = new pg.Client({ connectionString: url }); await db.connect();
    await clean();
    await applyCatalog(db, planCatalog(file));
    await db.query("update public.lakes set active = true, admin_only = true where id = 'erie'");
    await db.query(`insert into public.ports (name, state, lake, lat, lon, basin, jurisdiction, target_species, time_zone) values
      ('Log Test Monroe', 'MI', 'erie', 41.90, -83.33, 'erie_west', 'MI', '{walleye}', 'America/Detroit')`);
    for (const a of anglers) await db.query("insert into auth.users (id, email) values ($1, $2)", [a.id, a.email]);
  });
  afterAll(async () => {
    await clean();
    await db.query("delete from public.catalog_stats; delete from public.rule_audit; delete from public.catalog_submissions");
    await db.query("update public.lakes set active = false, admin_only = false where id = 'erie'");
    await db.end();
  });

  it("with the lake in testing, everyone but an admin gets the catalog as it was: no walleye port, no walleye part", async () => {
    const open = await logCatalog(db);
    expect(open.ports).not.toContain("Log Test Monroe");
    expect(open.ports).toContain("Ludington");
    expect(open.walleye).toBeUndefined();
    expect(Object.keys(open)).toEqual(["ports", "lures"]);
    expect(open.lures.some((l) => l.lure_type === "crankbait" || l.lure_type === "crawler_harness")).toBe(false);
  });

  it("an admin is offered the walleye port, named as one, with the walleye lures beside the salmon and trout ones", async () => {
    const open = await logCatalog(db), mine = await logCatalog(db, { admin: true });
    expect(mine.ports).toContain("Log Test Monroe");
    expect(mine.walleye!.ports).toContain("Log Test Monroe");
    expect(mine.walleye!.ports).not.toContain("Ludington");
    expect(mine.lures).toEqual(open.lures);
    const crank = mine.walleye!.lures.find((l) => l.model === "Log Deep Crank")!;
    expect(crank).toMatchObject({ lure_type: "crankbait", maker: MAKER });
    expect(crank.finishes.map((f) => f.name)).toEqual(["Purple"]);
    expect(mine.walleye!.lures.every((l) => !open.lures.some((o) => o.id === l.id))).toBe(true);
  });

  it("once the lake is open to everyone, everyone gets the walleye part", async () => {
    await db.query("update public.lakes set admin_only = false where id = 'erie'");
    try { expect((await logCatalog(db)).walleye!.ports).toContain("Log Test Monroe"); }
    finally { await db.query("update public.lakes set admin_only = true where id = 'erie'"); }
  });

  it("a walleye pass is saved with its crankbait, delivery and ticked bottom, and stays out of the combined figures and the lure review queue", async () => {
    const crank = (await db.query(`select s.id from public.model_sizes s join public.models m on m.id = s.model_id join public.makers k on k.id = m.maker_id where k.name = $1`, [MAKER])).rows[0].id as string;
    for (const a of anglers) {
      await saveImproveApp(db, a.id, "yes", now);
      const trip = randomUUID();
      const pass = (over: Record<string, unknown>) => ({
        type: "pass", id: randomUUID(), trip_id: trip, line_name: "Port board", started_at: "2026-07-10T10:00:00Z", ended_at: "2026-07-10T10:30:00Z",
        lure_id: null, finish_id: null, attractor_id: null, attractor_finish_id: null, leader_in: null, lure_depth_ft: 22, speed_mph: 2, speed_source: "gps",
        clarity: "murky", sky: "bright", outcome: "landed", hit_at: "2026-07-10T10:20:00Z", species: "walleye", ...over,
      });
      const { results } = await applyOps(db, a.id, syncInput.parse({ ops: [
        { type: "trip", id: trip, port: "Log Test Monroe", started_at: "2026-07-10T09:00:00Z", ended_at: "2026-07-10T14:00:00Z", lines: ["Port board"], clarity: "murky", speed_source: "gps" },
        pass({ lure_type: "crankbait", lure_id: crank, delivery_method: "snap_weight", weight_oz: 2, lead_ft: 40, board: "inline", board_position: "outside", ticked_bottom: true, water_depth_ft: 23 }),
        pass({ lure_type: "crawler_harness", lure_name_text: "Homemade harness", delivery_method: "bottom_bouncer", weight_oz: 3, lead_ft: 30, board: "none" }),
        pass({ lure_type: "spoon", lure_name_text: "Little walleye spoon", delivery_method: "flat_line", board: "none" }),
      ] }).ops, now);
      expect(results.map((r) => r.status)).toEqual(["saved", "saved", "saved", "saved"]);
    }
    const kept = (await db.query(`select x.lure_type, x.delivery_method, x.weight_oz::float, x.lead_ft::float, x.board, x.board_position, x.ticked_bottom, x.species
      from public.passes x join public.trips t on t.id = x.trip_id where t.user_id = $1 order by x.lure_type`, [anglers[0]!.id])).rows;
    expect(kept[0]).toEqual({ lure_type: "crankbait", delivery_method: "snap_weight", weight_oz: 2, lead_ft: 40, board: "inline", board_position: "outside", ticked_bottom: true, species: "walleye" });
    expect(kept.map((p) => p.lure_type)).toEqual(["crankbait", "crawler_harness", "spoon"]);
    // Ticked bottom with a lure, feet out and water depth is a measured dive depth in My depths.
    expect((await db.query("select feet_out::float, depth_ft::float, method, device_id from public.dive_observations where user_id = $1", [anglers[0]!.id])).rows)
      .toEqual([{ feet_out: 40, depth_ft: 23, method: "ticked_bottom", device_id: "2 oz snap weight" }]);
    // Five anglers who said yes: enough for a figure and for the review queue, and none of it is read.
    const out = await rebuildCombined(db, now);
    expect(out.passes_read).toBe(0);
    expect(out.submissions).toBe(0);
    expect((await db.query("select count(*)::int as n from public.catalog_stats where lure_type in ('crankbait', 'crawler_harness')")).rows[0].n).toBe(0);
  });
});
