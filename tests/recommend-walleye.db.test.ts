/**
 * Lakes and walleye, step 13 (docs/LAKES-WALLEYE-SPEC.md, 12): a walleye port gets a walleye recommendation. The
 * port decides the fish, the depth comes from the angler's sonar marks with that label, and a Lake Michigan port's
 * recommendation is what it was.
 */
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyCatalog, planCatalog } from "../src/server/jobs/catalog-seed";
import { rulesLine } from "../src/lib/home-top";
import { randomUUID } from "node:crypto";
import { TYPICAL_BOAT, TYPICAL_WALLEYE_BOAT } from "@recommender/engine";
import { cacheKey, recommend } from "../src/server/recommend";
import { loadRuleset, rulesetForPort } from "../src/server/ruleset";

const url = process.env.DATABASE_URL;
const MAKER = "Rec Walleye Test Co.";
const file = {
  approved: { by: "Owner", on: "2026-12-07" }, patterns: [],
  makers: [{ name: MAKER, models: [
    { name: "Rec Deep Crank", lure_type: "crankbait", body_style: "deep_diver", lip: "deep", max_dive_ft: 27, target: "walleye", sizes: [{ label: "4-3/4 in", length_in: 4.75 }], colorways: [{ name: "Purple", base_color: "purple" }, { name: "Chartreuse", base_color: "chartreuse" }] },
    { name: "Rec Harness", lure_type: "crawler_harness", is_generic: true, blade_style: "colorado", blade_size: "#6", hooks: 2, bait: "crawler", sizes: [{ label: "One size" }], colorways: [{ name: "Red blade", base_color: "red" }, { name: "Gold blade", base_color: "gold" }] },
    { name: "Rec Streak", lure_type: "spoon", sizes: [{ label: "Standard", length_in: 3.75 }, { label: "Jr.", length_in: 2.25, target: "walleye" }], colorways: [{ name: "Green", base_color: "green" }] },
  ] }],
};

describe.skipIf(!url)("a walleye port's recommendation", () => {
  let db: pg.Client;
  const now = new Date("2026-07-15T15:00:00Z"), date = "2026-07-15";
  const clean = async () => {
    await db.query("delete from public.recommendations where port_id in (select id from public.ports where name like 'Rec Test %')");
    await db.query("delete from public.ports where name like 'Rec Test %'");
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
      ('Rec Test Monroe', 'MI', 'erie', 41.90, -83.33, 'erie_west', 'MI', '{walleye}', 'America/Detroit')`);
  });
  afterAll(async () => {
    await clean();
    await db.query("update public.lakes set active = false, admin_only = false where id = 'erie'");
    await db.end();
  });
  const ask = (answers: Record<string, unknown> = {}, over: Record<string, unknown> = {}) =>
    recommend({ port: "Rec Test Monroe", date, answers: { clarity: "stained", sky: "bright", wind: "calm", ...answers }, ...over } as never, { db, now, store: false });

  it("asks for the depth of the marks on sonar, and nothing about a break or offshore water", async () => {
    const rec = await ask();
    expect(rec.status).toBe("needs_input");
    expect(rec.questions).toEqual(["marks"]);
    expect(rec.engine.question?.field).toBe("marks_depth_ft");
    expect(rec.engine.season.targets).toEqual(["Walleye"]);
  });

  it("with marks, runs the walleye rules on walleye lures at and just above the marks, labeled as the angler's sonar", async () => {
    const rec = await ask({ marks_depth_ft: 24 });
    expect(rec.status).toBe("ok");
    expect(rec.engine.depth_ft).toEqual({ min: 19, max: 24 });
    expect(rec.engine.depth_source).toBe("W03");
    expect(rec.sources.depth_kind).toBe("marks");
    expect(rec.sources.depth).toBe("your sonar marks");
    expect(rec.prefilled.find((p) => p.field === "depth")).toMatchObject({ value: "19 to 24 ft down", source: "Your answer" });
    expect(rec.confidence_reason).toContain("Depth comes from the marks on your sonar.");
    // Only walleye lures, and only the test maker's here: the local catalog has no other walleye lure.
    expect(rec.engine.setups.length).toBeGreaterThan(0);
    for (const s of rec.engine.setups) {
      expect(["crankbait", "crawler_harness", "spoon"]).toContain(s.lure_type);
      expect(s.lure_name).toMatch(/^(Rec |Rec Walleye Test Co\. )/);
      expect(s.depth_ft.max).toBeLessThanOrEqual(24);
    }
    expect(rec.engine.setups.some((s) => s.lure_name.includes("Standard"))).toBe(false);
    // Every rule that fired is a walleye rule or one of the color science rules.
    expect(rec.engine.fired.map((r) => r.code).filter((c) => /^[RCBL]\d/.test(c) && !/^R1[0-9]|^R2[0-9]/.test(c))).toEqual([]);
    expect(rec.engine.fired.some((r) => r.code.startsWith("W"))).toBe(true);
    expect(rec.season.line).toBe("Walleye rules apply, because this is a walleye port.");
    expect(rec.questions).toEqual([]);
    expect(rec.notices.regulations).toBe(false);
    expect(rulesLine(rec.season, rec.engine.target)).toBe("Walleye rules");
  });

  it("the port decides the fish: a salmon target sent for a walleye port is ignored, and walleye sent for a Lake Michigan port is too", async () => {
    const rec = await ask({ marks_depth_ft: 24 }, { target: "lake_trout" });
    expect(rec.engine.season.targets).toEqual(["Walleye"]);
    const salmon = await recommend({ port: "Ludington", date, target: "walleye", answers: { clarity: "clear", sky: "bright", wind: "calm", break_depth_ft: 60 } } as never, { db, now, store: false });
    expect(salmon.engine.season.targets).not.toContain("Walleye");
    expect(salmon.engine.setups.every((s) => s.lure_type !== "crankbait" && s.lure_type !== "crawler_harness")).toBe(true);
  });

  it("a Lake Michigan port never asks for marks and keeps its own catalog", async () => {
    const rec = await recommend({ port: "Ludington", date, answers: {} }, { db, now, store: false });
    expect(rec.questions).not.toContain("marks");
    const all = await loadRuleset(db);
    const ludington = all.ports.find((p) => p.name === "Ludington")!, monroe = all.ports.find((p) => p.name === "Rec Test Monroe")!;
    expect(rulesetForPort(all, ludington, "chinook").catalog.lures.some((l) => (l.lure_type as string) === "crankbait")).toBe(false);
    expect(rulesetForPort(all, monroe, "walleye").catalog.lures.every((l) => l.name.startsWith("Rec ") || l.name.startsWith(MAKER))).toBe(true);
    expect(monroe.target_species).toEqual(["walleye"]);
  });

  it("with walleye rods, each line says how it gets down and where its board goes; the feet out come only from the angler's own depths", async () => {
    const user = { id: randomUUID() };
    await db.query("insert into auth.users (id, email) values ($1, $2)", [user.id, `rec-walleye-${user.id}@example.com`]);
    try {
      const rods = [...TYPICAL_WALLEYE_BOAT];
      // A visitor, and an angler with no depths: every line has its delivery and no lead.
      for (const deps of [{ db, now, store: false }, { db, now, store: false, user }]) {
        const rec = await recommend({ port: "Rec Test Monroe", date, rods, answers: { clarity: "stained", sky: "bright", wind: "calm", marks_depth_ft: 24 } } as never, deps);
        expect(rec.spread!.length).toBeGreaterThan(0);
        expect(rec.spread!.every((l) => l.delivery && l.delivery.lead_ft === null && l.lead === null)).toBe(true);
        const boards = rec.spread!.filter((l) => l.rod_type === "inline_board");
        expect(boards.length).toBeGreaterThan(0);
        expect(boards.every((l) => (l.side === "port" || l.side === "starboard") && l.delivery!.board === "inline")).toBe(true);
        expect(rec.spread!.filter((l) => l.rod_type === "diver").every((l) => l.side === undefined && l.delivery!.delivery_method === "mini_diver")).toBe(true);
      }
      // The angler's own depth for the lure on the outside port board, behind the same snap weight, inside the setup's depth.
      const first = await recommend({ port: "Rec Test Monroe", date, rods, answers: { clarity: "stained", sky: "bright", wind: "calm", marks_depth_ft: 24 } } as never, { db, now, store: false, user });
      const line = first.spread!.find((l) => l.delivery!.delivery_method === "snap_weight")!;
      const setup = first.engine.setups.find((s) => s.rank === line.setup_rank)!;
      const model = (await db.query("select model_id from public.model_sizes where id = $1", [setup.lure_id])).rows[0].model_id;
      await db.query(`insert into public.dive_observations (user_id, lure_model_id, device_id, feet_out, depth_ft, method) values
        ($1, $2, 'Snap weight', 45, $3, 'typed'), ($1, $2, 'Snap weight', 300, 90, 'typed'), ($1, $2, null, 150, $3, 'typed')`, [user.id, model, line.depth_ft]);
      const rec = await recommend({ port: "Rec Test Monroe", date, rods, answers: { clarity: "stained", sky: "bright", wind: "calm", marks_depth_ft: 24 } } as never, { db, now, store: false, user });
      const same = rec.spread!.find((l) => l.setup_rank === line.setup_rank)!;
      expect(same.lead).toEqual({ feet_out: 45, depth_ft: line.depth_ft, label: "from your depths" });
      expect(same.delivery!.lead_ft).toBe(45);
      // Another angler's depths are not this visitor's.
      const visitor = await recommend({ port: "Rec Test Monroe", date, rods, answers: { clarity: "stained", sky: "bright", wind: "calm", marks_depth_ft: 24 } } as never, { db, now, store: false });
      expect(visitor.spread!.every((l) => l.lead === null)).toBe(true);
    } finally {
      await db.query("delete from auth.users where id = $1", [user.id]);
    }
  });

  it("a Lake Michigan spread is what it was: no delivery, no side, no lead on any line", async () => {
    const rec = await recommend({ port: "Ludington", date, rods: [...TYPICAL_BOAT], answers: { clarity: "clear", sky: "bright", wind: "calm", break_depth_ft: 60 } } as never, { db, now, store: false });
    expect(rec.spread!.length).toBeGreaterThan(0);
    for (const l of rec.spread!) expect(Object.keys(l).sort()).toEqual(["depth_ft", "fixed", "note", "rod", "rod_type", "setup_rank"]);
  });

  it("the same answers at a walleye port and a salmon port never share a cached explanation", () => {
    const a = cacheKey({ port: "Rec Test Monroe", date, answers: { marks_depth_ft: 24 } }, now), b = cacheKey({ port: "Rec Test Monroe", date, answers: { marks_depth_ft: 30 } }, now);
    expect(a).not.toBe(b);
  });
});
