/**
 * The pre-picked fish from the charter logs on the server (DECISIONS, Charter target fish, Dec 2026):
 * "auto" picks from the logs in March to May and October; summer keeps Chinook with a hint; no target named, nothing read.
 */
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { recommend } from "../src/server/recommend";

const url = process.env.DATABASE_URL;
const now = new Date("2026-03-20T14:00:00Z");

describe.skipIf(!url)("the charter logs pick the fish", () => {
  let db: pg.Client;
  beforeAll(async () => { db = new pg.Client({ connectionString: url }); await db.connect(); });
  afterAll(async () => { await db.end(); });
  const run = (port: string, date: string, target?: "auto" | "chinook", extra: object = {}) =>
    recommend({ port, date, ...(target ? { target } : {}), answers: {}, ...extra }, { db, now, store: false, user: null });

  it("Holland in April: lake trout, which the boats caught most, with the line saying why", async () => {
    const r = await run("Holland", "2026-04-15", "auto");
    expect(r.engine.target).toBe("lake_trout");
    expect(r.target_line).toMatch(/^In April, charter boats here caught more lake trout than Chinook: about [\d.]+ vs [\d.]+ per 100 angler hours\.$/);
  });

  it("Muskegon in May: Chinook, where the month rule says lake trout", async () => {
    const r = await run("Muskegon", "2026-05-15", "auto");
    expect(r.engine.target).toBe("chinook");
    expect(r.target_line).toMatch(/more Chinook than lake trout/);
  });

  it("Holland in July keeps Chinook, and the line names the lake trout it does not switch to", async () => {
    const r = await run("Holland", "2026-07-15", "auto");
    expect(r.engine.target).toBe("chinook");
    expect(r.target_line).toMatch(/^In July, charter boats here caught more lake trout than Chinook/);
  });

  it("the angler's own pick stands, with the line still there", async () => {
    const r = await run("Holland", "2026-04-15", "chinook");
    expect(r.engine.target).toBe("chinook");
    expect(r.target_line).toMatch(/more lake trout than Chinook/);
  });

  it("December has no charter trips: the month's fish, no line", async () => {
    const r = await run("Holland", "2026-12-15", "auto");
    expect(r.engine.target).toBe("brown_trout");
    expect(r.target_line).toBeNull();
  });

  it("no target named (the lake map's own requests): Chinook as before, and the logs are not read", async () => {
    const r = await run("Holland", "2026-04-15");
    expect(r.engine.target).toBe("chinook");
    expect(r.target_line).toBeNull();
  });
});
