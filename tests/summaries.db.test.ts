/** The conditions brief and the reports digest against Postgres: one call an hour, the template on failure, the three-angler floor, votes. */
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { castVote, summariesFor, type SummaryCall } from "../src/server/summaries/make";

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("AI summaries", () => {
  let db: pg.Client;
  const now = new Date("2026-08-20T14:00:00Z");
  const answers = { sky: "bright" as const, wind: "breezy" as const, mode: "offshore" as const };
  const ask = { port: "Muskegon", date: "2026-08-20", answers };
  const users = [1, 2, 3, 4, 5].map((n) => `7a1f0c4e-0000-4000-8000-00000000000${n}`);
  const clear = async () => {
    await db.query("truncate public.reports, public.observations, public.forecasts, public.recommendations, public.model_points, public.ai_summaries cascade");
    await db.query("delete from auth.users where email like 'summary-test-%'");
    await db.query("delete from public.shared_catches where port_id = (select id from public.ports where name = 'Muskegon')");
  };

  /** A model that answers with the given objects in turn, counting its calls. */
  function model(...answersInTurn: unknown[]) {
    const calls: string[] = [];
    const call: SummaryCall = async ({ kind }) => { calls.push(kind); const a = answersInTurn[Math.min(calls.length - 1, answersInTurn.length - 1)]; if (a instanceof Error) throw a; return a; };
    return { call, calls };
  }
  const brief = { headline: "A quiet day on the lake", brief: "No buoy near Muskegon is reporting right now, so there is little to go on.", what_changed: null, fishing_meaning: null, facts_used: [] };

  async function report(date: string, species: string, lure: [number, number]) {
    const id = (await db.query(
      `insert into public.reports (source_url, report_date, raw_text) values ($1, $2, 'x') on conflict (source_url) do update set raw_text = 'x' returning id`,
      [`https://content.govdelivery.com/bulletins/gd/SUMMARY-${date}`, date])).rows[0].id;
    await db.query(
      `insert into public.report_rows (report_id, port_id, species, source_paragraph, water_depth_min_ft, water_depth_max_ft, lure_depth_min_ft, lure_depth_max_ft, lures, colors, passed_validation, fished_from)
       select $1, p.id, $3, 'x', 90, 170, $4, $5, '{spoons}', '{}', true, 'boat' from public.ports p where p.name = $2`, [id, "Muskegon", species, lure[0], lure[1]]);
  }
  async function sharedCatch(user: string, i: number) {
    await db.query("insert into auth.users (id, email) values ($1, $2) on conflict do nothing", [user, `summary-test-${i}@example.com`]);
    // A shared catch as the log writes one (src/server/catches.ts): coarse terms and a hash, never the angler's id.
    const caught = new Date(now.getTime() - 2 * 86_400_000);
    await db.query(`insert into public.shared_catches (port_id, catch_date, time_window, species, depth_band, lure_type, reporter_hash, source_key, visible_at)
      select id, ($1::timestamptz at time zone 'America/Detroit')::date, 'morning', 'chinook', 60, 'spoon', md5($2), md5($2 || ':1'), $1::timestamptz + interval '24 hours'
      from public.ports where name = 'Muskegon'`, [caught, user]);
  }

  beforeAll(async () => { db = new pg.Client({ connectionString: url }); await db.connect(); });
  afterAll(async () => { await clear(); await db.end(); });
  beforeEach(clear);

  it("two anglers opening the same port in the same hour get the same stored brief, from one AI call", async () => {
    const m = model(brief);
    const a = await summariesFor({ ...ask, place: "home" }, { db, now, call: m.call, model: "test-model" });
    const b = await summariesFor({ ...ask, place: "home" }, { db, now: new Date(now.getTime() + 20 * 60_000), call: m.call, model: "test-model" });
    expect(m.calls).toEqual(["brief"]);
    expect(a.brief).toMatchObject({ source: "agent", headline: "A quiet day on the lake", fishing_meaning: null });
    expect(b.brief!.id).toBe(a.brief!.id);
    const stored = (await db.query("select kind, user_id, source, passed_checks, prompt_version, model, facts->>'port' as port from public.ai_summaries")).rows;
    expect(stored).toEqual([{ kind: "conditions", user_id: null, source: "agent", passed_checks: true, prompt_version: expect.any(String), model: "test-model", port: "Muskegon" }]);
  });

  it("an angler's own clarity answer on the setup makes the brief theirs: it is not shared", async () => {
    const m = model(brief);
    const a = await summariesFor({ ...ask, answers: { ...answers, clarity: "clear" }, place: "setup", device_id: "device-aaaa-1111" }, { db, now, call: m.call, model: "test-model" });
    const b = await summariesFor({ ...ask, answers: { ...answers, clarity: "clear" }, place: "setup", device_id: "device-bbbb-2222" }, { db, now, call: m.call, model: "test-model" });
    expect(m.calls).toHaveLength(2);
    expect(a.brief!.id).not.toBe(b.brief!.id);
  });

  it("a brief with a number the facts don't hold is rejected twice, and the template shows with no AI badge", async () => {
    const m = model({ ...brief, brief: "Surface is 61 °F today." });
    const r = await summariesFor({ ...ask, place: "home" }, { db, now, call: m.call, model: "test-model" });
    expect(m.calls).toHaveLength(2);
    expect(r.brief).toMatchObject({ source: "template", brief: null, headline: expect.any(String) });
    const stored = (await db.query("select source, passed_checks, rejections::text from public.ai_summaries")).rows[0];
    expect(stored).toMatchObject({ source: "template", passed_checks: false });
    expect(stored.rejections).toMatch(/states 61/);
  });

  it("with the AI call failing, the template is there at once", async () => {
    const m = model(new Error("down"));
    const started = Date.now();
    const r = await summariesFor({ ...ask, place: "home", want: ["brief", "digest"] }, { db, now, call: m.call, model: "test-model" });
    expect(Date.now() - started).toBeLessThan(3000);
    expect(r.brief!.source).toBe("template");
    // No report in 21 days: the digest says so, and the model is not asked.
    expect(r.digest).toMatchObject({ source: "empty", digest: null, report_count: 0 });
    expect(m.calls).toEqual(["brief"]);
  });

  it("shared catches from four anglers are left out; from five they join as one grouped row", async () => {
    await report("2026-08-18", "chinook", [60, 110]);
    const m = model({ digest: "Reports put Chinook 60 to 110 ft down, on spoons." });
    for (let i = 0; i < 4; i++) await sharedCatch(users[i]!, i);
    const two = await summariesFor({ ...ask, want: ["digest"] }, { db, now, call: m.call, model: "test-model" });
    expect(two.digest).toMatchObject({ source: "agent", sources: ["Michigan DNR"], report_count: 1 });
    await sharedCatch(users[4]!, 4);
    const three = await summariesFor({ ...ask, want: ["digest"] }, { db, now, call: m.call, model: "test-model" });
    expect(three.digest).toMatchObject({ sources: ["Michigan DNR", "Anglers on this app"], report_count: 2 });
    const facts = (await db.query("select facts from public.ai_summaries where kind = 'reports' order by created_at desc limit 1")).rows[0].facts;
    expect(facts.app).toMatchObject({ anglers: 5, catches: 5, species: ["chinook"] });
    expect(JSON.stringify(facts)).not.toMatch(/summary-test|7a1f0c4e/);
  });

  it("a vote is stored once per angler; the other thumb changes it; a template takes none", async () => {
    const m = model(brief);
    const r = await summariesFor({ ...ask, place: "home" }, { db, now, call: m.call, model: "test-model" });
    const id = r.brief!.id!;
    expect(await castVote(db, { summary_id: id, vote: "up", user_id: null, device_id: "device-cccc-3333" })).toBe(true);
    expect(await castVote(db, { summary_id: id, vote: "down", user_id: null, device_id: "device-cccc-3333" })).toBe(true);
    expect((await db.query("select vote from public.ai_summary_votes where summary_id = $1", [id])).rows).toEqual([{ vote: "down" }]);
    const fallback = await summariesFor({ ...ask, date: "2026-08-21", place: "home" }, { db, now, call: model(new Error("down")).call, model: "test-model" });
    expect(await castVote(db, { summary_id: fallback.brief!.id!, vote: "up", user_id: null, device_id: "device-cccc-3333" })).toBe(false);
  });
});

describe.skipIf(!url)("a walleye port's brief and map headline (docs/LAKES-WALLEYE-SPEC.md, 12)", () => {
  let db: pg.Client;
  const now = new Date("2026-08-20T14:00:00Z");
  const PORT = "Brief Test Monroe";
  const clear = async () => {
    await db.query("delete from public.ai_summaries where port_id in (select id from public.ports where name = $1)", [PORT]);
    await db.query("delete from public.observations where station_id in (select id from public.stations where external_id = 'BRIEFT1')");
    await db.query("delete from public.port_stations where station_id in (select id from public.stations where external_id = 'BRIEFT1')");
    await db.query("delete from public.stations where external_id = 'BRIEFT1'");
    await db.query("delete from public.ports where name = $1", [PORT]);
  };
  const seen: { system: string; user: string }[] = [];
  const answer = { headline: "Lake Erie is muddy with a short chop", brief: "The Western Basin is muddy today. Surface is 72 °F. Waves are 2 ft at 3 seconds: short, steep chop.", what_changed: null, fishing_meaning: null, facts_used: ["walleye", "surface"] };
  const call: SummaryCall = async ({ system, user }) => { seen.push({ system, user }); return answer; };

  beforeAll(async () => {
    db = new pg.Client({ connectionString: url }); await db.connect();
    await clear();
    await db.query("update public.lakes set active = true, admin_only = true where id = 'erie'");
    const port = (await db.query(`insert into public.ports (name, state, lake, lat, lon, basin, jurisdiction, target_species, time_zone) values
      ($1, 'MI', 'erie', 41.90, -83.33, 'erie_west', 'MI', '{walleye}', 'America/Detroit') returning id`, [PORT])).rows[0].id;
    const station = (await db.query("insert into public.stations (source, external_id, name, lake, lat, lon) values ('ndbc', 'BRIEFT1', 'Brief test buoy', 'erie', 41.92, -83.30) returning id")).rows[0].id;
    await db.query("insert into public.port_stations (port_id, station_id, distance_mi, rank) values ($1, $2, 2, 1)", [port, station]);
    // 22 °C is 72 °F; 0.61 m is 2 ft, at 3 seconds: steep, and over the Western Basin's 1.5 ft.
    await db.query("insert into public.observations (station_id, observed_at, water_temp_c, wind_dir_deg, wind_speed_ms, wave_height_m, wave_period_s) values ($1, $2, 22, 225, 4.5, 0.61, 3)", [station, new Date(now.getTime() - 20 * 60_000)]);
  });
  afterAll(async () => {
    await clear();
    await db.query("update public.lakes set active = false, admin_only = false where id = 'erie'");
    await db.end();
  });

  it("is written from the walleye instructions and facts: the lake, the basin, Muddy, the measured chop and walleye alone", async () => {
    const r = await summariesFor({ port: PORT, date: "2026-08-20", place: "setup", answers: { clarity: "murky" }, device_id: "brief-test-device" }, { db, now, call, model: "test-model" });
    expect(r.brief).toMatchObject({ source: "agent", headline: "Lake Erie is muddy with a short chop" });
    expect(seen).toHaveLength(1);
    expect(seen[0]!.system).toMatch(/trolling for walleye/);
    expect(seen[0]!.system).not.toMatch(/Lake Michigan/);
    const facts = JSON.parse(seen[0]!.user.replace(/^Facts, as JSON:\n/, ""));
    expect(facts.walleye).toEqual({ lake: "Lake Erie", basin: "Western Basin", clarity: "Muddy", chop: { height_ft: 2, period_s: 3 } });
    expect(facts.season).toMatchObject({ targets: ["Walleye"], rules: "Walleye rules" });
    expect(facts.upwelling).toBeNull();
    expect(facts.surface).toMatchObject({ temp_f: 72, source: "measured" });
    // That brief is the angler's own. Home's shared one says nothing about clarity, so it cannot say "muddy".
    const home = await summariesFor({ port: PORT, date: "2026-08-20", place: "home", answers: { clarity: "murky" } }, { db, now, call, model: "test-model" });
    expect(JSON.parse(seen[1]!.user.replace(/^Facts, as JSON:\n/, "")).walleye.clarity).toBeNull();
    expect(home.brief).toMatchObject({ source: "template" });
    expect(home.brief!.headline).not.toMatch(/water/i);
  });

  it("when the model's words fail the checks twice, the line is the template's, starting with the lake and basin", async () => {
    await db.query("delete from public.ai_summaries where port_id in (select id from public.ports where name = $1)", [PORT]);
    const bad: SummaryCall = async () => ({ ...answer, headline: "A murky day for salmon" });
    const r = await summariesFor({ port: PORT, date: "2026-08-20", place: "home" }, { db, now, call: bad, model: "test-model" });
    expect(r.brief).toMatchObject({ source: "template", brief: null });
    expect(r.brief!.headline).toMatch(/^Lake Erie, Western Basin\. Surface 72 °F\./);
  });

  it("the lake map shows the port's headline, the same stored brief as Home", async () => {
    await db.query("delete from public.ai_summaries where port_id in (select id from public.ports where name = $1)", [PORT]);
    const { lakeOverview } = await import("../src/server/lake");
    const shared: SummaryCall = async () => ({ ...answer, headline: "Lake Erie has a short chop", brief: "The Western Basin has waves of 2 ft at 3 seconds: short, steep chop. Surface is 72 °F." });
    const map = await lakeOverview({ db, now, call: shared, model: "test-model" }, { lake: "erie", admin: true });
    const snap = map.ports.find((p) => p.name === PORT)!;
    expect(snap).toMatchObject({ headline: "Lake Erie has a short chop", brief_source: "agent", surface_f: 72 });
    const home = await summariesFor({ port: PORT, date: "2026-08-20", place: "home" }, { db, now, call: async () => { throw new Error("no second call"); }, model: "test-model" });
    expect(home.brief!.headline).toBe("Lake Erie has a short chop");
  });

  it("the lake map reads the rules and the catalog once for the whole lake, not once a port", async () => {
    const { lakeOverview } = await import("../src/server/lake");
    const texts: string[] = [];
    const counting = { query: ((text: string, params?: unknown[]) => { texts.push(String(text)); return db.query(text, params as unknown[]); }) as typeof db.query };
    const map = await lakeOverview({ db: counting, now, call: null, model: null }, { lake: "michigan" });
    expect(map.ports.length).toBeGreaterThan(1);
    expect(texts.filter((t) => /from public\.rules\b/.test(t)).length).toBe(1);
    expect(texts.filter((t) => /^select name, value, unit, is_owner_estimate, note from public\.thresholds/.test(t.trim())).length).toBe(1);
    expect(texts.filter((t) => /from public\.model_sizes s join/.test(t)).length).toBe(2);
  });

  it("Muskegon's brief is written from the instructions it always had, with no walleye part in its facts", async () => {
    const before = seen.length;
    await db.query("delete from public.ai_summaries where port_id in (select id from public.ports where name = 'Muskegon')");
    await summariesFor({ port: "Muskegon", date: "2026-08-20", place: "home" }, { db, now, call: async (a) => { seen.push(a); return { headline: "A quiet day on the lake", brief: "Little is reporting near Muskegon right now.", what_changed: null, fishing_meaning: null, facts_used: [] }; }, model: "test-model" });
    const mine = seen[before]!;
    expect(mine.system).toMatch(/anglers trolling Lake Michigan/);
    expect(mine.system).not.toMatch(/walleye/i);
    expect(mine.user).not.toMatch(/walleye/i);
    await db.query("delete from public.ai_summaries where port_id in (select id from public.ports where name = 'Muskegon')");
  });
});
