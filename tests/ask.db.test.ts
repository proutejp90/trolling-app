/** /api/ask against Postgres and the recorded fixtures (docs/ASK-TERN.md, 2, 5 and 8). No test reaches the network. */
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ask, askFeedback } from "../src/server/ask/ask";
import { askOverview } from "../src/server/ask/admin";
import { refreshConditions } from "../src/server/jobs/refresh";

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("Ask Waypoint", () => {
  let db: pg.Client;
  const now = new Date("2026-10-14T14:00:00Z");
  const A = randomUUID();
  const device = "device-ask-test-0001";
  beforeAll(async () => {
    db = new pg.Client({ connectionString: url }); await db.connect();
    vi.stubGlobal("fetch", () => { throw new Error("a test tried to reach the network"); });
    process.env.FIXTURES = "replay:autumn";
    await db.query("truncate public.observations, public.forecasts, public.marine_forecasts, public.recommendations cascade");
    await refreshConditions(db, now);
    delete process.env.FIXTURES;
    vi.unstubAllGlobals();
  });
  afterAll(async () => { await db.query("delete from public.ask_queries where device_id like 'device-ask-test%' or user_id = $1", [A]); await db.query("delete from auth.users where id = $1", [A]); await db.end(); });
  beforeEach(async () => {
    vi.stubGlobal("fetch", () => { throw new Error("a test tried to reach the network"); });
    await db.query("delete from public.ask_queries where device_id like 'device-ask-test%' or user_id = $1", [A]);
    await db.query("delete from auth.users where id = $1", [A]);
    await db.query("insert into auth.users (id, email) values ($1, 'ask-test@example.com')", [A]);
  });
  afterEach(() => vi.unstubAllGlobals());
  const deps = (over: Partial<Parameters<typeof ask>[1]> = {}) => ({ db, now, user: null, ...over });

  it("answers a conditions question from the lookups, with its card and source, and stores it", async () => {
    const a = await ask({ question: "Where's the break off Muskegon today?", device_id: device }, deps());
    expect(a).toMatchObject({ kind: "conditions", port: "Muskegon", fast: false, check: "template" });
    expect(a.answer.length).toBeGreaterThan(10);
    expect(a.cards.map((c) => c.kind)).toEqual(["conditions"]);
    expect(a.source_line).toMatch(/^From .+\.$/);
    const row = (await db.query("select kind, lookups_used, check_status, fast_path, device_id, user_id from public.ask_queries where id = $1", [a.id])).rows[0];
    expect(row).toEqual({ kind: "conditions", lookups_used: ["get_conditions"], check_status: "template", fast_path: false, device_id: device, user_id: null });
  });

  it("what's working: three cards, and the footer when shared catches are below the floor", async () => {
    const a = await ask({ question: "What's working out of Ludington right now?", device_id: device }, deps());
    // Ludington's fixture day needs a break depth before the rules give a setup, so the setup card waits and says so.
    expect(a.cards.map((c) => c.kind)).toEqual(["working", "conditions"]);
    expect(a.missing).toContain("No setup for Ludington yet: the result screen needs the break depth first.");
    expect(a.footer).toBe("No shared catches here this week: fewer than 5 anglers have shared.");
  });

  it("a port on its own takes the fast path: no model, and it does not count toward the limit", async () => {
    const route = vi.fn(), write = vi.fn();
    const a = await ask({ question: "Ludington", device_id: device }, deps({ route, write }));
    expect(a).toMatchObject({ fast: true, kind: "working", port: "Ludington" });
    expect(route).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    expect((await db.query("select fast_path from public.ask_queries where id = $1", [a.id])).rows[0].fast_path).toBe(true);
  });

  it("a log question while signed out never runs the log, and asks for a sign-in", async () => {
    const route = vi.fn(async () => ({ calls: [{ lookup: "get_my_log" as const, args: {} }] }));
    const a = await ask({ question: "What worked for me in August around 80 feet?", device_id: device }, deps({ route }));
    expect(a).toMatchObject({ sign_in: true, answer: "Sign in to search your log." });
    expect(a.cards).toEqual([]);
    expect(route).not.toHaveBeenCalled();
  });

  it("a signed-in log question reads only that angler's log", async () => {
    const a = await ask({ question: "What worked for me in August around 80 feet?" }, deps({ user: { id: A } }));
    expect(a.kind).toBe("log");
    expect(a.cards.map((c) => c.kind)).toEqual(["log"]);
    expect(a.answer).toBe("No passes in your log for August 2026, 70 to 90 ft.");
  });

  it("keeps the model to the lookups: a made-up depth is retried, then the template is shown", async () => {
    const write = vi.fn(async () => ({ answer: "Run spoons at 140 ft.", emphasis: ["140 ft"], missing: [], followups: [] }));
    const a = await ask({ question: "Where's the break off Muskegon today?", device_id: `${device}-2` }, deps({ write }));
    expect(write).toHaveBeenCalledTimes(2);
    expect(a.check).toBe("template");
    expect(a.answer).not.toMatch(/140/);
    const row = (await db.query("select check_problems from public.ask_queries where id = $1", [a.id])).rows[0];
    expect(row.check_problems.join(" ")).toMatch(/140/);
  });

  it("an answer that passes the check is shown as written", async () => {
    const write = vi.fn(async () => ({ answer: "Muskegon readings are in the card below.", emphasis: [], missing: [], followups: ["What's working out of Muskegon?"] }));
    const a = await ask({ question: "How is the water off Muskegon?", device_id: `${device}-3` }, deps({ write, model: "test-model" }));
    expect(a).toMatchObject({ check: "passed", answer: "Muskegon readings are in the card below.", followups: ["What's working out of Muskegon?"] });
  });

  it("reuses an answer for the same question, port and hour, and stops at the daily limit", async () => {
    const d = `${device}-4`;
    await ask({ question: "Is it fishable Saturday out of Muskegon?", device_id: d }, deps());
    expect((await ask({ question: "is it fishable saturday out of muskegon", device_id: d }, deps())).cached).toBe(true);
    for (const q of ["Where's the break off Pentwater today?", "How's the water off Manistee?", "Where's the break off Ludington?", "Where's the break off Holland?"]) await ask({ question: q, device_id: d }, deps());
    expect((await ask({ question: "Where's the break off Grand Haven?", device_id: d }, deps())).limited).toBe(true);
    // A port or lure search still works.
    expect((await ask({ question: "Muskegon", device_id: d }, deps())).fast).toBe(true);
  });

  it("with no port named and none on screen, asks which port", async () => {
    expect(await ask({ question: "Where's the break today?", device_id: `${device}-5` }, deps())).toMatchObject({ needs_port: true });
  });

  it("thumbs go on the angler's own answers only", async () => {
    const a = await ask({ question: "Where's the break off Muskegon today?", device_id: `${device}-6` }, deps());
    expect(await askFeedback(db, { id: a.id!, feedback: "down", user_id: null, device_id: "device-ask-test-other" })).toBe(false);
    expect(await askFeedback(db, { id: a.id!, feedback: "down", user_id: null, device_id: `${device}-6` })).toBe(true);
    expect((await db.query("select feedback from public.ask_queries where id = $1", [a.id])).rows[0].feedback).toBe("down");
  });

  it("the admin tab's figures: per day, the fast path's share, and the questions that found no data with their notes", async () => {
    await ask({ question: "Ludington", device_id: `${device}-7` }, deps());
    const a = await ask({ question: "What's working out of Muskegon?", device_id: `${device}-7` }, deps());
    await askFeedback(db, { id: a.id!, feedback: "down", user_id: null, device_id: `${device}-7` });
    const o = await askOverview(db, now);
    expect(o.days[0]).toMatchObject({ day: "2026-10-14" });
    expect(o.fast_share).toBeGreaterThan(0);
    expect(o.thumbs_down.find((x) => x.id === a.id)?.lookups).toContain("get_whats_working");
    expect(o.no_data.find((x) => x.question === "what's working out of muskegon")?.missing).toContain("No reports from Muskegon in the last 21 days.");
  });

  it("records why the model's plan was not used: an error, no calls, or calls the lookups' schemas turned down", async () => {
    const plan = async (id: string | null) => (await db.query("select plan from public.ask_queries where id = $1", [id])).rows[0].plan;
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const thrown = await ask({ question: "How is the water off Holland?", device_id: `${device}-8` }, deps({ route: async () => { throw new Error("400 bad request: output_config"); } }));
    expect((await plan(thrown.id)).route).toEqual({ status: "error", error: "400 bad request: output_config", dropped: [] });
    expect(err).toHaveBeenCalledWith(expect.stringMatching(/ask: the route failed/), expect.anything());
    err.mockRestore();
    const empty = await ask({ question: "How is the water off Pentwater?", device_id: `${device}-8` }, deps({ route: async () => ({ calls: [] }) }));
    expect((await plan(empty.id)).route).toEqual({ status: "empty", dropped: [] });
    const bad = await ask({ question: "How is the water off Manistee?", device_id: `${device}-8` }, deps({ route: async () => ({ calls: [{ lookup: "get_conditions" as const, args: { port: "Manistee", date: "today" } }] }) }));
    const r = (await plan(bad.id)).route;
    expect(r.status).toBe("all_dropped");
    expect(r.dropped[0]).toMatchObject({ lookup: "get_conditions", args: { port: "Manistee", date: "today" } });
    expect(r.dropped[0].problem).toMatch(/date/);
    expect((await plan(bad.id)).routed_by).toBe("keywords");
    const good = await ask({ question: "How is the water off Leland?", device_id: `${device}-8` }, deps({ route: async () => ({ calls: [{ lookup: "get_conditions" as const, args: { port: "Leland", date: "2026-10-14" } }] }) }));
    expect(await plan(good.id)).toMatchObject({ routed_by: "model", route: { status: "ok", dropped: [] } });
    const routes = (await askOverview(db, now)).routes;
    expect(routes.find((x) => x.status === "error")).toMatchObject({ example: "400 bad request: output_config" });
    expect(routes.find((x) => x.status === "all_dropped")?.example).toMatch(/date/);
  });

  it("tells the model today's date, not the question's; and a day the words name wins over the model's date", async () => {
    const seen: string[] = [];
    // The model is told today (2026-10-14) even though the question means tomorrow; it then plans the day after tomorrow.
    const route = vi.fn(async (a: { today: string }) => { seen.push(a.today); return { calls: [{ lookup: "get_conditions" as const, args: { port: "Holland", date: "2026-10-16", part_of_day: "morning" } }] }; });
    const a = await ask({ question: "How is the water off Holland tomorrow morning?", device_id: `${device}-9` }, deps({ route }));
    expect(seen).toEqual(["2026-10-14"]);
    const plan = (await db.query("select plan from public.ask_queries where id = $1", [a.id])).rows[0].plan;
    expect(plan.calls).toEqual([{ lookup: "get_conditions", args: { port: "Holland", date: "2026-10-15", part_of_day: "morning" } }]);
    expect(plan.route.corrected).toEqual([{ lookup: "get_conditions", from: "2026-10-16", to: "2026-10-15" }]);
    expect(a.date).toBe("2026-10-15");
    // With no day in the words, the model's date stands.
    const b = await ask({ question: "How is the water off Pentwater on the weekend?", device_id: `${device}-9` }, deps({ route: async () => ({ calls: [{ lookup: "get_conditions" as const, args: { port: "Pentwater", date: "2026-10-17" } }] }) }));
    expect((await db.query("select plan from public.ask_queries where id = $1", [b.id])).rows[0].plan.calls[0].args.date).toBe("2026-10-17");
  });
});
