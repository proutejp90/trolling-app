/** Walleye lures in the database (docs/LAKES-WALLEYE-SPEC.md, section 5): loaded with their fields, and kept out of every salmon and trout list. */
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { applyCatalog, planCatalog } from "../src/server/jobs/catalog-seed";
import { CATALOG_LURES_SQL, catalogLuresSql, loadRuleset } from "../src/server/ruleset";

const url = process.env.DATABASE_URL;
const MAKER = "Walleye Test Co.";
const file = {
  approved: { by: "Owner", on: "2026-12-07" }, patterns: [],
  makers: [{ name: MAKER, models: [
    { name: "Test Deep Crank", lure_type: "crankbait", body_style: "deep_diver", lip: "deep", max_dive_ft: 27, target: "walleye", sizes: [{ label: "4-3/4 in", length_in: 4.75 }], colorways: [{ name: "Test Purple" }] },
    { name: "Test Harness", lure_type: "crawler_harness", is_generic: true, blade_style: "colorado", blade_size: "#6", hooks: 2, bait: "crawler", sizes: [{ label: "One size" }], colorways: [{ name: "Test Red blade" }] },
    { name: "Test Streak", lure_type: "spoon", sizes: [{ label: "Standard", length_in: 3.75 }, { label: "Jr.", length_in: 2.25, target: "walleye" }], colorways: [{ name: "Test Green" }] },
  ] }],
};

describe.skipIf(!url)("walleye lures in the catalog", () => {
  let db: pg.Client;
  const clean = async () => {
    await db.query("delete from public.colorways where model_id in (select m.id from public.models m join public.makers k on k.id = m.maker_id where k.name = $1)", [MAKER]);
    await db.query("delete from public.models where maker_id in (select id from public.makers where name = $1)", [MAKER]);
    await db.query("delete from public.makers where name = $1", [MAKER]);
    await db.query("delete from public.patterns where canonical_name like $1", [`${MAKER}%`]);
  };
  beforeAll(async () => { db = new pg.Client({ connectionString: url }); await db.connect(); });
  afterAll(async () => { await clean(); await db.end(); });
  beforeEach(async () => { await clean(); await applyCatalog(db, planCatalog(file)); });
  const mine = (rows: { maker: string; model: string; size_label: string }[]) => rows.filter((r) => r.maker === MAKER).map((r) => `${r.model}, ${r.size_label}`).sort();

  it("keeps a crankbait's lip and deepest dive, a harness's blade, hooks and bait, and each size's target", async () => {
    const { rows } = await db.query(
      `select m.name, m.lure_type, m.is_generic, m.lip, m.max_dive_ft::float, m.blade_style, m.blade_size, m.hooks, m.bait,
              (select array_agg(s.size_label || ':' || s.target order by s.size_label) from public.model_sizes s where s.model_id = m.id) as sizes
       from public.models m join public.makers k on k.id = m.maker_id where k.name = $1 order by m.name`, [MAKER]);
    expect(rows).toEqual([
      { name: "Test Deep Crank", lure_type: "crankbait", is_generic: false, lip: "deep", max_dive_ft: 27, blade_style: null, blade_size: null, hooks: null, bait: null, sizes: ["4-3/4 in:walleye"] },
      { name: "Test Harness", lure_type: "crawler_harness", is_generic: true, lip: null, max_dive_ft: null, blade_style: "colorado", blade_size: "#6", hooks: 2, bait: "crawler", sizes: ["One size:walleye"] },
      { name: "Test Streak", lure_type: "spoon", is_generic: false, lip: null, max_dive_ft: null, blade_style: null, blade_size: null, hooks: null, bait: null, sizes: ["Jr.:walleye", "Standard:salmon_trout"] },
    ]);
  });

  it("the salmon and trout list has the standard spoon only; the walleye list has the crankbait, the harness and the small spoon", async () => {
    expect(mine((await db.query(CATALOG_LURES_SQL)).rows)).toEqual(["Test Streak, Standard"]);
    expect(mine((await db.query(catalogLuresSql("walleye"))).rows)).toEqual(["Test Deep Crank, 4-3/4 in", "Test Harness, One size", "Test Streak, Jr."]);
    // A spoon with one salmon size is named without its size, though the model has a walleye size too.
    expect((await db.query(CATALOG_LURES_SQL)).rows.find((r) => r.maker === MAKER).sizes).toBe(1);
  });

  it("a recommendation's catalog never holds a walleye lure", async () => {
    const { catalog } = await loadRuleset(db);
    const types = new Set(catalog.lures.map((l) => l.lure_type as string));
    expect(types.has("crankbait") || types.has("crawler_harness")).toBe(false);
    const names = catalog.lures.map((l) => l.name).filter((n) => n.includes("Test "));
    expect(names.some((n) => n.includes("Jr.") || n.includes("Crank") || n.includes("Harness"))).toBe(false);
  });

  it("every size that was in the catalog before the walleye lures is a salmon and trout size", async () => {
    const { rows } = await db.query(
      `select count(*)::int as n from public.model_sizes s join public.models m on m.id = s.model_id join public.makers k on k.id = m.maker_id
       where s.target = 'walleye' and k.name in ('Generic', 'House') and m.lure_type not in ('crankbait', 'crawler_harness')`);
    expect(rows[0].n).toBe(0);
  });
});
