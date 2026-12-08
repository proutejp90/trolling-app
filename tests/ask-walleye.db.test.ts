/** Ask Waypoint on another lake (docs/LAKES-WALLEYE-SPEC.md, 12), against Postgres. No test reaches the network. */
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ask } from "../src/server/ask/ask";

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("Ask Waypoint on Lake Erie", () => {
  let db: pg.Client;
  // 14 October is inside the algae notice's season; 8 December is outside it.
  const now = new Date("2026-10-14T14:00:00Z"), winter = new Date("2026-12-08T14:00:00Z");
  const ADMIN = randomUUID(), ANGLER = randomUUID();
  const device = "device-ask-erie-0001";
  const clean = () => db.query("delete from public.ask_queries where device_id like 'device-ask-erie%' or user_id = any($1)", [[ADMIN, ANGLER]]);
  beforeAll(async () => {
    db = new pg.Client({ connectionString: url }); await db.connect();
    await db.query("update public.lakes set active = true, admin_only = true where id = 'erie'");
    await db.query("insert into auth.users (id, email) values ($1, 'ask-erie-admin@example.com'), ($2, 'ask-erie-angler@example.com')", [ADMIN, ANGLER]);
    await db.query("insert into public.app_admins (user_id) values ($1)", [ADMIN]);
  });
  afterAll(async () => {
    await clean();
    await db.query("delete from auth.users where id = any($1)", [[ADMIN, ANGLER]]);
    await db.query("update public.lakes set active = false, admin_only = false where id = 'erie'");
    await db.end();
  });
  beforeEach(async () => {
    vi.stubGlobal("fetch", () => { throw new Error("a test tried to reach the network"); });
    await clean();
    await db.query("delete from public.trips where user_id = any($1)", [[ADMIN, ANGLER]]);
    await db.query("delete from public.profiles where user_id = any($1)", [[ADMIN, ANGLER]]);
  });
  afterEach(() => vi.unstubAllGlobals());
  const admin = (over: Partial<Parameters<typeof ask>[1]> = {}) => ({ db, now, user: { id: ADMIN }, ...over });

  it("a lake in testing is a place for an admin only: anyone else is asked which port", async () => {
    expect(await ask({ question: "What's working on Lake Erie?", device_id: device }, { db, now, user: null })).toMatchObject({ needs_port: true });
    expect(await ask({ question: "What's working out of Luna Pier?" }, { db, now, user: { id: ANGLER } })).toMatchObject({ needs_port: true });
    expect((await ask({ question: "What's working on Lake Erie?", port: "Muskegon" }, { db, now, user: { id: ANGLER } })).port).toBe("Muskegon");
  });

  it("a lake answers for its last-used port, names it in the source line, and leaves the port on screen alone", async () => {
    await db.query("insert into public.profiles (user_id, last_port_by_lake) values ($1, $2::jsonb)", [ADMIN, JSON.stringify({ erie: "Bolles Harbor" })]);
    const a = await ask({ question: "What's working on Lake Erie?", port: "Muskegon" }, admin());
    expect(a).toMatchObject({ kind: "working", port: "Bolles Harbor" });
    expect(a.source_line).toMatch(/^For Bolles Harbor, Lake Erie\. From /);
    // The answer carries its own port; nothing tells the screen to move, and the next question is still Muskegon's.
    expect((await ask({ question: "Where's the break today?", port: "Muskegon" }, admin())).port).toBe("Muskegon");
  });

  it("with no last-used port, the lake's busiest by trips logged; a basin on its own takes the fast path", async () => {
    const sterling = (await db.query("select id from public.ports where name = 'Sterling State Park'")).rows[0].id;
    await db.query("insert into public.trips (user_id, port_id, started_at) values ($1, $2, $3), ($1, $2, $3)", [ANGLER, sterling, now.toISOString()]);
    expect((await ask({ question: "How's the water on Lake Erie today?", port: "Muskegon" }, admin())).port).toBe("Sterling State Park");
    const route = vi.fn();
    const b = await ask({ question: "Western Basin" }, admin({ route }));
    expect(b).toMatchObject({ fast: true, kind: "working", port: "Sterling State Park" });
    expect(b.source_line).toMatch(/^For Sterling State Park, Western Basin, Lake Erie\./);
    expect(route).not.toHaveBeenCalled();
  });

  it("the port decides the fish: a setup question waits on the sonar marks, and nothing speaks of a break", async () => {
    const a = await ask({ question: "What should I run out of Luna Pier today?" }, admin());
    expect(a.kind).toBe("setup");
    expect(a.missing).toContain("No setup for Luna Pier yet: the result screen needs where the fish are marking on your sonar first.");
    expect(a.missing.join(" ")).not.toMatch(/break/i);
    expect(a.followups.join(" ")).not.toMatch(/break/i);
    const c = await ask({ question: "How's the water off Luna Pier?" }, admin());
    expect(c.answer).not.toMatch(/break/i);
    expect(c.cards[0]!.numbers!.map((n) => n.label)).not.toContain("Break");
  });

  it("a salmon question at an Erie port is answered for walleye, says so first, and is not handed to the model", async () => {
    const route = vi.fn(async () => ({ calls: [{ lookup: "get_whats_working" as const, args: { port: "Luna Pier", species: "chinook" } }] })), write = vi.fn();
    const a = await ask({ question: "What salmon spoons are working out of Luna Pier?" }, admin({ route, write }));
    expect(a.answer).toMatch(/^Luna Pier is a walleye port, so this is for walleye\. Waypoint has no salmon or trout numbers there\./);
    expect(a.missing[0]).toMatch(/walleye port/);
    expect(write).not.toHaveBeenCalled();
    expect(a.answer.split(/\s+/).length).toBeLessThanOrEqual(60);
  });

  it("an Ontario limits question gets Ontario's own page and no rule, with no model", async () => {
    const route = vi.fn(), write = vi.fn();
    const a = await ask({ question: "What's the walleye limit in Ontario?", port: "Luna Pier" }, admin({ route, write }));
    expect(a).toMatchObject({ kind: "limits", port: "Luna Pier", check: "template" });
    expect(a.answer).toBe("Waypoint does not state limits, seasons or licence rules. Ontario sets them for its waters of Lake Erie: its own page is linked below.");
    expect(a.cards).toEqual([{ kind: "links", lookup: "get_port_links", title: "Check current limits", header: "Ontario · Lake Erie", link: { href: "https://www.ontario.ca/document/ontario-fishing-regulations-summary/fisheries-management-zone-19", label: "Ontario's page" } }]);
    expect(a.source_line).toBe("From Ontario's own page.");
    expect(route).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    // The port's own agency when none is named; a state with no page yet is said, not guessed.
    expect((await ask({ question: "What's the limit here?", port: "Luna Pier" }, admin())).cards[0]!.header).toBe("Michigan · Lake Erie");
    const ohio = await ask({ question: "What's the Ohio walleye limit?", port: "Luna Pier" }, admin());
    expect(ohio.answer).toBe("Waypoint does not state limits, seasons or licence rules. It has no page yet for Ohio on Lake Erie.");
    expect(ohio.cards).toEqual([]);
  });

  it("an algae question: the status line and the link in season, nothing showing out of season", async () => {
    const a = await ask({ question: "Is there an algae bloom off Luna Pier?" }, admin());
    expect(a.kind).toBe("notice");
    expect(a.answer).toBe("Algae bloom forecast active for Lake Erie. The forecast's own page, linked below, shows where. Waypoint does not say whether it reaches Luna Pier.");
    expect(a.cards.map((c) => [c.title, c.link.href])).toEqual([["Algae bloom forecast active", "https://coastalscience.noaa.gov/science-areas/habs/hab-forecasts/lake-erie/"]]);
    const b = await ask({ question: "Is there an algae bloom off Luna Pier?" }, admin({ now: winter }));
    expect(b.answer).toBe("No algae bloom forecast notice is showing for Luna Pier now.");
    expect(b.cards).toEqual([]);
  });

  it("Lake Michigan is as it was: a limits or algae question there is read as it always has been", async () => {
    const a = await ask({ question: "What's the chinook limit out of Muskegon?" }, admin());
    expect(a.kind).not.toBe("limits");
    expect(a.cards.every((c) => c.kind !== "links")).toBe(true);
    expect(a.source_line).not.toMatch(/^For /);
    expect((await ask({ question: "Any algae off Muskegon?" }, admin())).kind).not.toBe("notice");
  });
});
