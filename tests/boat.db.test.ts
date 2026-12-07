/** My boat on the account: profiles, boat_setups and boat_rods (docs/SETUP-FLOW-SPEC.md, Data model). */
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { rodWithDefaults, TYPICAL_BOAT, TYPICAL_WALLEYE_BOAT } from "@recommender/engine";
import { emptyBoat, type Boat } from "../src/lib/boat";
import { readChoices, saveHomePort } from "../src/server/account";
import { readBoat, saveBoat } from "../src/server/boat";
import { applyOps, syncInput } from "../src/server/log/sync";

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("my boat on the account", () => {
  let db: pg.Client;
  const A = randomUUID(), B = randomUUID();
  const wipe = () => db.query("delete from auth.users where email like 'boat-test-%'");
  beforeAll(async () => { db = new pg.Client({ connectionString: url }); await db.connect(); });
  afterAll(async () => { await wipe(); await db.end(); });
  beforeEach(async () => {
    await wipe();
    await db.query("insert into auth.users (id, email) values ($1, 'boat-test-a@example.com'), ($2, 'boat-test-b@example.com')", [A, B]);
  });
  const full: Boat = {
    ...emptyBoat(), default_port: "Ludington", preferred_targets: ["salmon", "lake_trout"], people_fishing: 3, setup_completed_at: "2026-10-14T14:00:00.000Z", setup_skipped_steps: [4],
    setups: [
      { id: null, name: "Full spread", is_default: false, people_fishing: 3, rods: [...TYPICAL_BOAT] },
      { id: null, name: "Solo, 4 rods", is_default: false, people_fishing: 1, rods: [{ rod_type: "downrigger", count: 2, runs_sliders: false, has_probe: true }, { rod_type: "lead_core", count: 1, leadcore_colors: 3, on_board: true }, { rod_type: "lead_core", count: 1, leadcore_colors: 10, on_board: true }] },
    ],
  };

  it("starts empty, and keeps everything set up, rods in order, with the first setup the default", async () => {
    expect(await readBoat(db, A)).toEqual(emptyBoat());
    expect(await saveBoat(db, A, full)).toEqual({ written: true });
    const b = await readBoat(db, A);
    expect(b).toMatchObject({ default_port: "Ludington", preferred_targets: ["salmon", "lake_trout"], people_fishing: 3, setup_skipped_steps: [4], setup_completed_at: "2026-10-14T14:00:00.000Z" });
    expect(b.setups.map((s) => [s.name, s.is_default, s.rods.length])).toEqual([["Full spread", true, 5], ["Solo, 4 rods", false, 3]]);
    expect(b.setups[0]!.rods[2]).toEqual({ rod_type: "diver", count: 2, line_type: "braid", diver_size: "standard", diver_position: "high" });
    expect(b.setups[1]!.rods.map((r) => r.leadcore_colors ?? null)).toEqual([null, 3, 10]);
    // The home port is the same port Home and the summaries read.
    expect((await readChoices(db, A)).home_port).toBe("Ludington");
    // Another angler sees none of it.
    expect(await readBoat(db, B)).toEqual(emptyBoat());
  });

  it("keeps a setup's id when it is saved again, replaces its rods, and drops setups left out", async () => {
    await saveBoat(db, A, full);
    const [first] = (await readBoat(db, A)).setups;
    await saveBoat(db, A, { ...full, setups: [{ ...first!, rods: [{ rod_type: "copper", count: 2, copper_ft: 300, on_board: true }] }] });
    const b = await readBoat(db, A);
    expect(b.setups.map((s) => [s.id, s.name, s.rods.map((r) => `${r.count} ${r.rod_type}`)])).toEqual([[first!.id, "Full spread", ["2 copper"]]]);
    expect(Number((await db.query("select count(*) from public.boat_rods r join public.boat_setups s on s.id = r.setup_id where s.user_id = $1", [A])).rows[0].count)).toBe(1);
  });

  it("keeps 18 rods of one kind: a row's count is not held to 12", async () => {
    await saveBoat(db, A, { ...emptyBoat(), setups: [{ id: null, name: "Six aboard", is_default: true, people_fishing: 6, rods: [{ rod_type: "downrigger", count: 18, runs_sliders: false, has_probe: false }] }] });
    expect((await readBoat(db, A)).setups[0]!.rods.map((r) => r.count)).toEqual([18]);
  });

  it("writes a device's setup only to an account that has none", async () => {
    await saveBoat(db, A, { ...emptyBoat(), default_port: "Pentwater" });
    expect(await saveBoat(db, A, full, { onlyIfEmpty: true })).toEqual({ written: false });
    expect((await readBoat(db, A)).default_port).toBe("Pentwater");
    expect(await saveBoat(db, B, full, { onlyIfEmpty: true })).toEqual({ written: true });
  });

  it("never takes another angler's setup id", async () => {
    await saveBoat(db, A, full);
    const theirs = (await readBoat(db, A)).setups[0]!;
    await saveBoat(db, B, { ...emptyBoat(), setups: [{ ...theirs, name: "Mine now" }] });
    expect((await readBoat(db, A)).setups[0]!.name).toBe("Full spread");
    expect((await readBoat(db, B)).setups.map((s) => s.id === theirs.id)).toEqual([false]);
  });

  it("a trip records the setup it used, and only the angler's own", async () => {
    await saveBoat(db, A, full);
    const setup = (await readBoat(db, A)).setups[1]!;
    const mine = randomUUID(), sneaky = randomUUID();
    const trip = (id: string, setup_id: string) => ({ type: "trip", id, port: "Ludington", started_at: "2026-10-14T10:00:00Z", ended_at: null, lines: ["Port rigger"], clarity: null, speed_source: "gps", setup_id });
    await applyOps(db, A, syncInput.parse({ ops: [trip(mine, setup.id!)] }).ops, new Date("2026-10-14T14:00:00Z"));
    await applyOps(db, B, syncInput.parse({ ops: [trip(sneaky, setup.id!)] }).ops, new Date("2026-10-14T14:00:00Z"));
    const rows = (await db.query("select id, setup_id from public.trips where id = any($1::uuid[])", [[mine, sneaky]])).rows;
    expect(Object.fromEntries(rows.map((r) => [r.id, r.setup_id]))).toEqual({ [mine]: setup.id, [sneaky]: null });
  });

  it("a home port set from a port page is the profile's default port too", async () => {
    await saveHomePort(db, A, "Manistee");
    expect((await readBoat(db, A)).default_port).toBe("Manistee");
  });

  it("row-level security: through the API an angler reads only their own setups and rods", async () => {
    await saveBoat(db, A, full);
    await db.query("begin");
    try {
      await db.query("select set_config('request.jwt.claim.sub', $1, true)", [B]);
      await db.query("set local role authenticated");
      expect((await db.query("select * from public.boat_setups")).rows).toEqual([]);
      expect((await db.query("select * from public.boat_rods")).rows).toEqual([]);
      expect((await db.query("select * from public.profiles")).rows).toEqual([]);
    } finally { await db.query("rollback"); }
    await db.query("begin");
    try {
      await db.query("set local role anon");
      await expect(db.query("select * from public.boat_setups")).rejects.toThrow(/permission denied/);
    } finally { await db.query("rollback"); }
  });

  it("keeps a walleye setup beside the salmon ones: its target, its board rods, and one default for each (lakes spec, section 6)", async () => {
    const boat: Boat = {
      ...emptyBoat(),
      setups: [
        { id: null, name: "Full spread", is_default: true, people_fishing: 3, rods: [...TYPICAL_BOAT] },
        { id: null, name: "Erie boards", is_default: false, people_fishing: 2, target: "walleye", rods: [
          ...TYPICAL_WALLEYE_BOAT, { ...rodWithDefaults("inline_board"), behind_board: "leadcore_segment", leadcore_colors: 3, side: "port" },
          { ...rodWithDefaults("mast_board"), behind_board: "jet_diver", side: "starboard" }, { ...rodWithDefaults("bottom_bouncer"), weight_oz: 2, count: 2 },
        ] },
        { id: null, name: "Bay bouncers", is_default: false, people_fishing: 2, target: "walleye", rods: [{ ...rodWithDefaults("bottom_bouncer"), weight_oz: 3 }] },
      ],
    };
    expect(await saveBoat(db, A, boat)).toEqual({ written: true });
    const back = await readBoat(db, A);
    const by = (name: string) => back.setups.find((s) => s.name === name)!;
    expect(back.setups.map((s) => [s.name, s.target, s.is_default]).sort()).toEqual([["Bay bouncers", "walleye", false], ["Erie boards", "walleye", true], ["Full spread", "salmon_trout", true]]);
    expect(by("Erie boards").rods).toEqual(boat.setups[1]!.rods.map((r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== null))));
    // The second walleye setup becomes that target's default; the salmon default is untouched.
    const next = { ...back, setups: back.setups.map((s) => ({ ...s, is_default: s.name !== "Erie boards" })) };
    await saveBoat(db, A, next);
    expect((await readBoat(db, A)).setups.map((s) => [s.name, s.is_default]).sort()).toEqual([["Bay bouncers", true], ["Erie boards", false], ["Full spread", true]]);
    // The database refuses a kind of rod it does not know.
    const setup = by("Full spread").id;
    await expect(db.query("insert into public.boat_rods (setup_id, rod_type, count, position) values ($1, 'planer', 1, 9)", [setup])).rejects.toThrow();
  });
});
