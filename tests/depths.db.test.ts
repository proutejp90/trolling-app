/** Dive depths against Postgres (docs/LAKES-WALLEYE-SPEC.md, section 7): My depths, a pass that ticked bottom, the shared figure and its floor. */
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { depthInput, UNKNOWN_DEPTH } from "../src/lib/dive-depth";
import { addDepth, depthLures, deviceWords, listMyDepths, lookupDepth, removeDepth, sharedDepth } from "../src/server/depths";
import { applyCatalog, planCatalog } from "../src/server/jobs/catalog-seed";
import { applyOps, getTrip, syncInput } from "../src/server/log/sync";

const url = process.env.DATABASE_URL;
const MAKER = "Depth Test Co.";
const file = { approved: { by: "Owner", on: "2026-12-07" }, patterns: [], makers: [{ name: MAKER, models: [
  { name: "Test Deep Crank", lure_type: "crankbait", body_style: "deep_diver", sizes: [{ label: "4-3/4 in" }], colorways: [{ name: "Depth Purple" }] },
  { name: "Test Salmon Spoon", lure_type: "spoon", sizes: [{ label: "Standard" }], colorways: [{ name: "Depth Green" }] },
] }] };

describe.skipIf(!url)("dive depths", () => {
  let db: pg.Client, model: string, size: string;
  const me = randomUUID(), others = Array.from({ length: 6 }, () => randomUUID());
  const now = new Date("2027-06-10T15:00:00Z");
  const wipeUsers = () => db.query("delete from auth.users where email like 'depth-test-%'");
  const wipeCatalog = async () => {
    await db.query("delete from public.dive_observations where lure_model_id in (select m.id from public.models m join public.makers k on k.id = m.maker_id where k.name = $1) or source_note = 'depth test'", [MAKER]);
    await db.query("delete from public.colorways where model_id in (select m.id from public.models m join public.makers k on k.id = m.maker_id where k.name = $1)", [MAKER]);
    await db.query("delete from public.models where maker_id in (select id from public.makers where name = $1)", [MAKER]);
    await db.query("delete from public.makers where name = $1", [MAKER]);
    await db.query("delete from public.patterns where canonical_name like $1", [`${MAKER}%`]);
  };
  beforeAll(async () => {
    db = new pg.Client({ connectionString: url }); await db.connect();
    await wipeUsers(); await wipeCatalog();
    await applyCatalog(db, planCatalog(file));
    const row = (await db.query("select m.id as model, s.id as size from public.models m join public.model_sizes s on s.model_id = m.id where m.name = 'Test Deep Crank'")).rows[0];
    model = row.model; size = row.size;
  });
  afterAll(async () => { await wipeUsers(); await wipeCatalog(); await db.end(); });
  beforeEach(async () => {
    await wipeUsers();
    await db.query("delete from public.dive_observations where source_note = 'depth test'");
    const all = [me, ...others];
    await db.query(`insert into auth.users (id, email) values ${all.map((_, i) => `($${i * 2 + 1}, $${i * 2 + 2})`).join(", ")}`, all.flatMap((id, i) => [id, `depth-test-${i}@example.com`]));
  });

  const typed = (over: object = {}) => depthInput.parse({ lure_model_id: model, line_type: "mono", line_test_lb: 10, feet_out: 80, speed_mph: 2, depth_ft: 18, ...over });
  const key = () => ({ lure_model_id: model, device_id: null, line_type: "mono", line_test_lb: 10, feet_out: 80 });
  const consent = (user: string, answer: "yes" | "no") => db.query(
    "insert into public.angler_choices (user_id, improve_app, answered_at) values ($1, $2, now()) on conflict (user_id) do update set improve_app = excluded.improve_app", [user, answer]);
  const ticked = (user: string, depth: number, over: object = {}) => db.query(
    "insert into public.dive_observations (user_id, lure_model_id, line_type, line_test_lb, feet_out, speed_mph, depth_ft, method) values ($1, $2, 'mono', 10, 80, 2, $3, 'ticked_bottom')", [user, (over as { model?: string }).model ?? model, depth]);

  it("My depths keeps what an angler types, names the lure, lists the newest first, and is theirs alone", async () => {
    const a = await addDepth(db, me, typed());
    const b = await addDepth(db, me, typed({ lure_model_id: null, device_id: "Jet Diver 30", line_type: null, line_test_lb: null, feet_out: 50, depth_ft: 22 }));
    expect(a.ok && b.ok).toBe(true);
    const rows = await listMyDepths(db, me);
    expect(rows.map((r) => [r.lure_name, r.device_id, r.feet_out, r.depth_ft, r.method])).toEqual(expect.arrayContaining([
      [`${MAKER} Test Deep Crank`, null, 80, 18, "typed"], [null, "Jet Diver 30", 50, 22, "typed"]]));
    expect(rows).toHaveLength(2);
    expect(await listMyDepths(db, others[0]!)).toEqual([]);
    // Nobody else can take it away; its angler can.
    expect(await removeDepth(db, others[0]!, rows[0]!.id)).toBe(false);
    expect(await removeDepth(db, me, rows[0]!.id)).toBe(true);
    expect(await listMyDepths(db, me)).toHaveLength(1);
  });

  it("refuses a lure the catalog does not have", async () => {
    expect(await addDepth(db, me, typed({ lure_model_id: randomUUID() }))).toEqual({ ok: false, error: "unknown_lure" });
  });

  it("offers the walleye lures for a depth, and no salmon and trout lure", async () => {
    const names = (await depthLures(db)).map((l) => l.name);
    expect(names).toContain(`${MAKER} Test Deep Crank`);
    expect(names).not.toContain(`${MAKER} Test Salmon Spoon`);
  });

  describe("a pass that ticked bottom", () => {
    const trip = () => ({ type: "trip", id: randomUUID(), port: "Ludington", started_at: "2027-06-10T10:00:00Z", lines: ["Port board"], clarity: "clear", speed_source: "gps" });
    const pass = (tripId: string, over: object = {}) => ({
      type: "pass", id: randomUUID(), trip_id: tripId, line_name: "Port board", started_at: "2027-06-10T10:05:00Z", ended_at: "2027-06-10T10:50:00Z",
      lure_type: "plug", lure_id: size, lure_depth_ft: 20, speed_mph: 2.1, speed_source: "gps", water_depth_ft: 23.5, outcome: "no_hit",
      delivery_method: "snap_weight", weight_oz: 2, lead_ft: 50, board: "inline", ticked_bottom: true, ...over,
    });
    const send = (user: string, ops: unknown[]) => applyOps(db, user, syncInput.parse({ ops }).ops, now);

    it("puts the water depth, the lure, what took it down and the feet out into My depths, once, however often the pass is sent", async () => {
      const t = trip(), p = pass(t.id);
      await send(me, [t, p]); await send(me, [p]);
      const rows = await listMyDepths(db, me);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ lure_name: `${MAKER} Test Deep Crank`, device_id: "2 oz snap weight", feet_out: 50, speed_mph: 2.1, depth_ft: 23.5, method: "ticked_bottom" });
      expect((await getTrip(db, me, t.id))!.passes[0]!.ticked_bottom).toBe(true);
    });

    it("follows the pass: a corrected depth replaces it, the mark turned off removes it, and a deleted pass takes it along", async () => {
      const t = trip(), p = pass(t.id);
      await send(me, [t, p]);
      await send(me, [{ ...p, water_depth_ft: 25 }]);
      expect((await listMyDepths(db, me)).map((r) => r.depth_ft)).toEqual([25]);
      await send(me, [{ ...p, ticked_bottom: false }]);
      expect(await listMyDepths(db, me)).toEqual([]);
      await send(me, [p]);
      expect(await listMyDepths(db, me)).toHaveLength(1);
      await send(me, [{ type: "pass_delete", id: p.id }]);
      expect(await listMyDepths(db, me)).toEqual([]);
    });

    it("writes nothing without the feet out or the water depth, and still keeps the pass and its mark", async () => {
      const t = trip(), noLead = pass(t.id, { lead_ft: null }), noWater = pass(t.id, { water_depth_ft: null }), plain = pass(t.id, { ticked_bottom: undefined });
      const r = await send(me, [t, noLead, noWater, plain]);
      expect(r.results.map((x) => x.status)).toEqual(["saved", "saved", "saved", "saved"]);
      expect(await listMyDepths(db, me)).toEqual([]);
      const kept = (await getTrip(db, me, t.id))!.passes;
      expect(kept.map((x) => x.ticked_bottom).sort()).toEqual([false, true, true]);
    });

    it("removing the depth from My depths clears the pass's mark, so the next sync of the trip does not bring it back", async () => {
      const t = trip(), p = pass(t.id);
      await send(me, [t, p]);
      expect(await removeDepth(db, me, (await listMyDepths(db, me))[0]!.id)).toBe(true);
      expect((await getTrip(db, me, t.id))!.passes[0]!.ticked_bottom).toBe(false);
    });
  });

  describe("the shared figure", () => {
    it("is the middle of the anglers' ticked-bottom depths, one figure an angler, from those who said yes only", async () => {
      const depths = [18, 20, 22, 24, 40];
      for (const [i, d] of depths.entries()) { await consent(others[i]!, "yes"); await ticked(others[i]!, d); }
      // One angler's three readings count once, as their middle.
      await ticked(others[4]!, 26); await ticked(others[4]!, 28);
      expect(await sharedDepth(db, key())).toEqual({ depth_ft: 22, anglers: 5 });
      // An angler who said no, and one who never answered, are not in it.
      await consent(others[5]!, "no"); await ticked(others[5]!, 90); await ticked(me, 90);
      expect(await sharedDepth(db, key())).toEqual({ depth_ft: 22, anglers: 5 });
      // Typed depths are never shared.
      await addDepth(db, others[0]!, typed({ depth_ft: 99 }));
      expect((await sharedDepth(db, key()))!.depth_ft).toBe(22);
    });

    it("is shown at five anglers and not at four; another lure, line or distance back has its own", async () => {
      for (const [i, d] of [18, 20, 22, 24].entries()) { await consent(others[i]!, "yes"); await ticked(others[i]!, d); }
      expect(await lookupDepth(db, null, key())).toEqual({ depth_ft: null, source: "unknown", label: UNKNOWN_DEPTH });
      await consent(others[4]!, "yes"); await ticked(others[4]!, 26);
      expect(await lookupDepth(db, null, key())).toEqual({ depth_ft: 22, source: "shared", label: "from 5 Waypoint anglers", anglers: 5 });
      expect((await lookupDepth(db, null, { ...key(), feet_out: 120 })).source).toBe("unknown");
      expect((await lookupDepth(db, null, { ...key(), line_test_lb: 12 })).source).toBe("unknown");
      expect((await lookupDepth(db, null, { ...key(), feet_out: 84 })).source).toBe("shared");
    });
  });

  it("looks a depth up in order: the angler's own, then shared, then a maker's figure, then nothing", async () => {
    await db.query("insert into public.dive_observations (lure_model_id, line_type, line_test_lb, feet_out, depth_ft, method, source_url, source_note) values ($1, 'mono', 10, 80, 24, 'maker', 'https://example.com/box', 'depth test')", [model]);
    expect(await lookupDepth(db, me, key())).toEqual({ depth_ft: 24, source: "maker", label: "maker's figure", source_url: "https://example.com/box" });
    for (const [i, d] of [18, 20, 22, 24, 26].entries()) { await consent(others[i]!, "yes"); await ticked(others[i]!, d); }
    expect((await lookupDepth(db, me, key())).source).toBe("shared");
    await addDepth(db, me, typed({ depth_ft: 17 }));
    expect(await lookupDepth(db, me, key())).toEqual({ depth_ft: 17, source: "mine", label: "from your depths" });
    // Another angler still sees the shared figure, not this angler's.
    expect((await lookupDepth(db, others[5]!, key())).source).toBe("shared");
  });

  it("names what took the lure down from the pass's delivery record", () => {
    expect(deviceWords({ delivery_method: "snap_weight", weight_oz: 2 })).toBe("2 oz snap weight");
    expect(deviceWords({ delivery_method: "lead_core", leadcore_colors: 3 })).toBe("3 colors lead core");
    expect(deviceWords({ delivery_method: "mini_diver", diver_model: "Jet 30", diver_setting: 2.5 })).toBe("Jet 30, setting 2.5");
    expect(deviceWords({ delivery_method: "flat_line" })).toBeNull();
    expect(deviceWords({})).toBeNull();
  });
});
