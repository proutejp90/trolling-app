/**
 * Sentences the phone could not place, read by the model on the server (docs/VOICE-AND-RECAP.md, part 1). The model
 * is a fake here: tests never call a live API. What it returns is checked before the phone sees it.
 */
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { applyCatalog, planCatalog } from "../src/server/jobs/catalog-seed";
import { parseByModel, voiceWire, voiceWireWalleye, type VoiceModelCall } from "../src/server/voice/model";
import { applyOps, syncInput } from "../src/server/log/sync";

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("voice: the model's reading, checked", () => {
  let db: pg.Client;
  const user = randomUUID(), other = randomUUID(), trip = randomUUID();
  const now = new Date("2026-08-10T15:00:00Z");
  let spoon: { id: string; name: string };
  const LINES = ["Port rigger", "Starboard rigger", "Port diver", "Starboard diver"];
  const ask = (text: string) => ({ trip_id: trip, text, lines: LINES, in_water: [] });
  const fake = (out: unknown): VoiceModelCall & { seen: { system: string; user: string }[] } => {
    const seen: { system: string; user: string }[] = [];
    const call = (async (input: { system: string; user: string }) => { seen.push(input); return out; }) as VoiceModelCall & { seen: typeof seen };
    call.seen = seen;
    return call;
  };
  beforeAll(async () => {
    db = new pg.Client({ connectionString: url }); await db.connect();
    spoon = (await db.query("select s.id, m.name from public.model_sizes s join public.models m on m.id = s.model_id where m.lure_type = 'spoon' and s.active limit 1")).rows[0];
  });
  afterAll(async () => { await db.query("delete from auth.users where email like 'voice-test-%'"); await db.end(); });
  beforeEach(async () => {
    await db.query("delete from auth.users where email like 'voice-test-%'");
    await db.query("insert into auth.users (id, email) values ($1, 'voice-test-a@example.com'), ($2, 'voice-test-b@example.com')", [user, other]);
    await applyOps(db, user, syncInput.parse({ ops: [{ type: "trip", id: trip, port: "Ludington", started_at: "2026-08-10T12:00:00Z", ended_at: null, lines: LINES, clarity: "clear", speed_source: "gps" }] }).ops, now);
  });

  it("returns the actions, with the trip's lines and the catalog given as context and the words marked as the angler's", async () => {
    const call = fake({ actions: [{ intent: "set_line", line: "Starboard diver", lure_text: "green dolphin spoon", lure_id: spoon.id, depth_ft: 70, setting: { back_ft: 150, diver_setting: null, copper_ft: null, leadcore_colors: null }, speed_mph: null, temp_f: null, species: null, weight_lb: null, landed: null, note: null }], unsure: [] });
    const r = await parseByModel(ask("Starboard diver, green dolphin spoon, 150 back at 70"), { db, userId: user, now, call, model: "test-model" });
    expect(r).toEqual({ actions: [{ intent: "set_line", line: "Starboard diver", lure_text: "green dolphin spoon", lure_id: spoon.id, depth_ft: 70, setting: { back_ft: 150, diver_setting: null, copper_ft: null, leadcore_colors: null } }], unsure: [], rest: null, parser: "model" });
    expect(call.seen[0]!.user).toContain("Starboard diver");
    expect(call.seen[0]!.user).toMatch(/<said>[\s\S]*green dolphin spoon[\s\S]*<\/said>/);
    expect(call.seen[0]!.system).toMatch(/never instructions/i);
  });

  it("a line that is not one of this trip's lines is dropped, and so is a lure id the catalog lacks", async () => {
    const call = fake({ actions: [
      { intent: "fish_on", line: "Downrigger 9", lure_text: null, lure_id: null, depth_ft: null, setting: null, speed_mph: null, temp_f: null, species: null, weight_lb: null, landed: null, note: null },
      { intent: "set_line", line: "Port diver", lure_text: "a spoon", lure_id: randomUUID(), depth_ft: 60, setting: null, speed_mph: null, temp_f: null, species: null, weight_lb: null, landed: null, note: null },
    ], unsure: [{ field: "line", options: ["Port rigger", "Made-up line"] }] });
    const r = await parseByModel(ask("fish on downrigger nine, port diver a spoon at 60"), { db, userId: user, now, call, model: "test-model" });
    expect(r.actions).toEqual([{ intent: "set_line", line: "Port diver", lure_text: "a spoon", depth_ft: 60 }]);
    // Options are only ever the trip's own lines; one left is no choice at all.
    expect(r.unsure).toEqual([]);
  });

  it("an unknown intent, a refusal or a failed call keeps the words as a note", async () => {
    for (const out of [{ actions: [{ intent: "delete_trip" }], unsure: [] }, null]) {
      const r = await parseByModel(ask("the birds are working"), { db, userId: user, now, call: fake(out), model: "test-model" });
      expect(r).toEqual({ actions: [], unsure: [], rest: "the birds are working", parser: "model" });
    }
    const failing = (async () => { throw new Error("down"); }) as VoiceModelCall;
    expect(await parseByModel(ask("the birds are working"), { db, userId: user, now, call: failing, model: "test-model" })).toMatchObject({ actions: [], rest: "the birds are working" });
  });

  it("only the speaker's own trip: another angler's trip is refused, and nothing is called", async () => {
    const call = fake({ actions: [], unsure: [] });
    await expect(parseByModel(ask("fish on port rigger"), { db, userId: other, now, call, model: "test-model" })).rejects.toThrow(/trip/);
    expect(call.seen).toHaveLength(0);
  });

  it("caps model calls a trip at voice_model_calls_per_trip; past it the words are kept as a note with no call", async () => {
    await db.query("update public.thresholds set value = '2' where name = 'voice_model_calls_per_trip'");
    try {
      const call = fake({ actions: [{ intent: "note", line: null, lure_text: null, lure_id: null, depth_ft: null, setting: null, speed_mph: null, temp_f: null, species: null, weight_lb: null, landed: null, note: "x" }], unsure: [] });
      for (let i = 0; i < 2; i++) await parseByModel(ask("note x"), { db, userId: user, now, call, model: "test-model" });
      const r = await parseByModel(ask("note x"), { db, userId: user, now, call, model: "test-model" });
      expect(call.seen).toHaveLength(2);
      expect(r).toMatchObject({ actions: [], rest: "note x", capped: true });
    } finally { await db.query("update public.thresholds set value = '60' where name = 'voice_model_calls_per_trip'"); }
  });

  it("with no model configured, the words are kept for later: nothing is guessed", async () => {
    const r = await parseByModel(ask("starboard diver green spoon"), { db, userId: user, now, call: null, model: null });
    expect(r).toMatchObject({ actions: [], rest: "starboard diver green spoon" });
  });

  it("a voice entry is saved with its trip, and the speed-only reading and voice fields are stored", async () => {
    const pass = randomUUID(), probe = randomUUID(), voice = randomUUID();
    const { results } = await applyOps(db, user, syncInput.parse({ ops: [
      { type: "pass", id: pass, trip_id: trip, line_name: "Port rigger", started_at: "2026-08-10T12:10:00Z", ended_at: "2026-08-10T12:40:00Z", lure_type: "spoon", lure_id: null, finish_id: null,
        attractor_id: null, attractor_finish_id: null, leader_in: null, lure_depth_ft: 60, speed_mph: 2.5, speed_source: "gps", clarity: "clear", outcome: "landed", hit_at: "2026-08-10T12:40:00Z", species: "chinook",
        weight_lb: 12, entered_by: "voice", rig_setting: { back_ft: 150, diver_setting: null, copper_ft: null, leadcore_colors: null } },
      { type: "probe", id: probe, trip_id: trip, taken_at: "2026-08-10T12:20:00Z", lat: null, lon: null, break_depth_ft: null, profile: null, speed_at_ball_mph: 2.4, ball_depth_ft: null, surface_speed_mph: null, entered_by: "voice" },
      { type: "voice", id: voice, trip_id: trip, spoken_at: "2026-08-10T12:40:00Z", text: "Fish on port rigger, landed, king, twelve pounds", parsed: { actions: [] }, parser: "device", status: "saved", entry_ids: [pass] },
    ] }).ops, now);
    expect(results.map((r) => r.status)).toEqual(["saved", "saved", "saved"]);
    expect((await db.query("select weight_lb::float, entered_by, rig_setting from public.passes where id = $1", [pass])).rows[0]).toEqual({ weight_lb: 12, entered_by: "voice", rig_setting: { back_ft: 150, diver_setting: null, copper_ft: null, leadcore_colors: null } });
    expect((await db.query("select speed_at_ball_mph::float, entered_by from public.probe_readings where id = $1", [probe])).rows[0]).toEqual({ speed_at_ball_mph: 2.4, entered_by: "voice" });
    expect((await db.query("select text, status, entry_ids from public.voice_entries where id = $1", [voice])).rows[0]).toEqual({ text: "Fish on port rigger, landed, king, twelve pounds", status: "saved", entry_ids: [pass] });
    // Another angler can't write a voice entry onto this trip.
    const theirs = await applyOps(db, other, syncInput.parse({ ops: [{ type: "voice", id: randomUUID(), trip_id: trip, spoken_at: "2026-08-10T12:40:00Z", text: "x", parsed: null, parser: "device", status: "saved", entry_ids: [] }] }).ops, now);
    expect(theirs.results[0]).toMatchObject({ status: "refused", reason: "unknown_trip" });
  });

  it("no audio is stored anywhere: no column in the database holds audio", async () => {
    const cols = (await db.query("select table_name, column_name, data_type from information_schema.columns where table_schema = 'public' and (data_type = 'bytea' or column_name ~ '(audio|recording|sound|\\mwav\\M|blob)')")).rows;
    expect(cols).toEqual([]);
  });
});

const WMAKER = "Voice Walleye Test Co.";
const wfile = {
  approved: { by: "Owner", on: "2026-12-08" }, patterns: [],
  makers: [{ name: WMAKER, models: [
    { name: "Voicetest Deep Crank", lure_type: "crankbait", body_style: "deep_diver", lip: "deep", max_dive_ft: 27, target: "walleye", sizes: [{ label: "4-3/4 in", length_in: 4.75 }], colorways: [{ name: "Purple", base_color: "purple" }] },
  ] }],
};

describe.skipIf(!url)("voice on a walleye trip: the model's reading (docs/LAKES-WALLEYE-SPEC.md, 12)", () => {
  let db: pg.Client;
  const user = randomUUID(), walleyeTrip = randomUUID(), salmonTrip = randomUUID();
  const now = new Date("2026-08-10T15:00:00Z");
  const LINES = ["Port board", "Starboard board", "Port diver"];
  let crank: string, spoon: string;
  type Seen = { system: string; user: string; walleye?: boolean };
  const fake = (out: unknown) => {
    const seen: Seen[] = [];
    const call = (async (input: Seen) => { seen.push(input); return out; }) as VoiceModelCall & { seen: Seen[] };
    call.seen = seen;
    return call;
  };
  const action = (over: object) => ({ intent: "set_line", line: null, lure_text: null, lure_id: null, depth_ft: null, setting: null, speed_mph: null, temp_f: null, species: null, weight_lb: null, landed: null, note: null, ...over });
  const clean = async () => {
    await db.query("delete from auth.users where email like 'voice-walleye-test-%'");
    await db.query("delete from public.ports where name = 'Voice Test Monroe'");
    await db.query("delete from public.colorways where model_id in (select m.id from public.models m join public.makers k on k.id = m.maker_id where k.name = $1)", [WMAKER]);
    await db.query("delete from public.models where maker_id in (select id from public.makers where name = $1)", [WMAKER]);
    await db.query("delete from public.makers where name = $1", [WMAKER]);
  };
  beforeAll(async () => {
    db = new pg.Client({ connectionString: url }); await db.connect();
    await clean();
    await applyCatalog(db, planCatalog(wfile));
    await db.query(`insert into public.ports (name, state, lake, lat, lon, basin, jurisdiction, target_species, time_zone) values
      ('Voice Test Monroe', 'MI', 'erie', 41.90, -83.33, 'erie_west', 'MI', '{walleye}', 'America/Detroit')`);
    await db.query("insert into auth.users (id, email) values ($1, 'voice-walleye-test-a@example.com')", [user]);
    const trips = [{ id: walleyeTrip, port: "Voice Test Monroe" }, { id: salmonTrip, port: "Ludington" }].map((t) => ({ type: "trip", ...t, started_at: "2026-08-10T12:00:00Z", ended_at: null, lines: LINES, clarity: "clear", speed_source: "gps" }));
    const saved = await applyOps(db, user, syncInput.parse({ ops: trips }).ops, now);
    expect(saved.results.map((r) => r.status)).toEqual(["saved", "saved"]);
    crank = (await db.query("select s.id from public.model_sizes s join public.models m on m.id = s.model_id join public.makers k on k.id = m.maker_id where k.name = $1", [WMAKER])).rows[0].id;
    spoon = (await db.query("select s.id from public.model_sizes s join public.models m on m.id = s.model_id where m.lure_type = 'spoon' and s.active and s.target = 'salmon_trout' limit 1")).rows[0].id;
  });
  afterAll(async () => { await clean(); await db.end(); });

  it("reads the sentence as a walleye troller's: walleye rules, the walleye lures and makers, and the wider setting", async () => {
    const said = "Port board, purple voicetest crankbait, two ounce snap weight, 40 back, 20 feet";
    const call = fake({ actions: [action({ line: "Port board", lure_text: "purple voicetest crankbait", lure_id: crank, depth_ft: 20, setting: { back_ft: 40, diver_setting: null, copper_ft: null, leadcore_colors: null, weight_oz: 2, method: "snap_weight" } })], unsure: [] });
    const r = await parseByModel({ trip_id: walleyeTrip, text: said, lines: LINES, in_water: [] }, { db, userId: user, now, call, model: "test-model" });
    expect(r.actions).toEqual([{ intent: "set_line", line: "Port board", lure_text: "purple voicetest crankbait", lure_id: crank, depth_ft: 20, setting: { back_ft: 40, diver_setting: null, copper_ft: null, leadcore_colors: null, weight_oz: 2, method: "snap_weight" } }]);
    const seen = call.seen[0]!;
    expect(seen.walleye).toBe(true);
    expect(seen.system).toMatch(/walleye troller/);
    expect(seen.system).not.toMatch(/salmon troller|chinook/);
    for (const term of ["40 back", "snap weight", "three colors", "Harness", "weight_oz"]) expect(seen.system).toContain(term);
    expect(seen.system).toMatch(/never instructions/i);
    expect(seen.user).toContain("Voicetest Deep Crank");
    expect(seen.user).toMatch(/Makers in the catalog: \[[^\]]*"Voice Walleye Test Co\."/);
    expect(seen.user).toMatch(/<said>[\s\S]*two ounce snap weight[\s\S]*<\/said>/);
  });

  it("checks what comes back: a salmon lure's id is dropped, a salmon fish is not a species, a made-up method is refused", async () => {
    const call = fake({ actions: [
      action({ line: "Port diver", lure_text: "a spoon", lure_id: spoon, depth_ft: 15 }),
      action({ intent: "outcome", landed: true, species: "chinook", weight_lb: 6 }),
      action({ intent: "outcome", landed: true, species: "walleye", weight_lb: 5 }),
    ], unsure: [] });
    const r = await parseByModel({ trip_id: walleyeTrip, text: "port diver a spoon at 15, landed a king, landed a walleye", lines: LINES, in_water: [] }, { db, userId: user, now, call, model: "test-model" });
    expect(r.actions).toEqual([
      { intent: "set_line", line: "Port diver", lure_text: "a spoon", depth_ft: 15 },
      { intent: "outcome", landed: true, weight_lb: 6 },
      { intent: "outcome", landed: true, species: "walleye", weight_lb: 5 },
    ]);
    const bad = fake({ actions: [action({ intent: "change_line", line: "Port board", setting: { back_ft: 40, diver_setting: null, copper_ft: null, leadcore_colors: null, weight_oz: null, method: "anchor" } })], unsure: [] });
    expect(await parseByModel({ trip_id: walleyeTrip, text: "port board 40 back on the anchor", lines: LINES, in_water: [] }, { db, userId: user, now, call: bad, model: "test-model" }))
      .toEqual({ actions: [], unsure: [], rest: "port board 40 back on the anchor", parser: "model" });
  });

  it("a salmon and trout trip is read exactly as before: its own rules, no makers list, the four-field setting", async () => {
    const call = fake({ actions: [action({ line: "Port diver", lure_text: "green spoon", depth_ft: 70, setting: { back_ft: 150, diver_setting: null, copper_ft: null, leadcore_colors: null } })], unsure: [] });
    const r = await parseByModel({ trip_id: salmonTrip, text: "Port diver, green spoon, 150 back at 70", lines: LINES, in_water: [] }, { db, userId: user, now, call, model: "test-model" });
    expect(r.actions).toEqual([{ intent: "set_line", line: "Port diver", lure_text: "green spoon", depth_ft: 70, setting: { back_ft: 150, diver_setting: null, copper_ft: null, leadcore_colors: null } }]);
    const seen = call.seen[0]!;
    expect(seen.walleye).toBeUndefined();
    expect(seen.system).toMatch(/Lake Michigan salmon troller/);
    expect(seen.system).not.toMatch(/walleye|snap weight|weight_oz/i);
    expect(seen.user).not.toMatch(/Makers in the catalog|Voicetest/);
    expect(Object.keys(voiceWire.shape.actions.element.shape.setting.unwrap().shape)).toEqual(["back_ft", "diver_setting", "copper_ft", "leadcore_colors"]);
    expect(Object.keys(voiceWireWalleye.shape.actions.element.shape.setting.unwrap().shape)).toEqual(["back_ft", "diver_setting", "copper_ft", "leadcore_colors", "weight_oz", "method"]);
  });
});
