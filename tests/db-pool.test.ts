/** The app's database pool: few connections per server, and a full pooler is waited out, not passed on (DECISIONS, "The database connection limit"). */
import { describe, expect, it } from "vitest";
import { POOL_OPTIONS, poolerFull, retryWhenFull } from "../src/server/db";

const full = () => Object.assign(new Error("(EMAXCONNSESSION) max clients reached in session mode - max clients are limited to pool_size: 15"), { code: "XX000" });

describe("the database pool", () => {
  it("holds at most two connections a server and lets an idle one go after five seconds", () => {
    expect(POOL_OPTIONS).toMatchObject({ max: 2, idleTimeoutMillis: 5_000, connectionTimeoutMillis: 10_000 });
  });

  it("knows the pooler's refusal from any other error", () => {
    expect(poolerFull(full())).toBe(true);
    expect(poolerFull(new Error("sorry, too many clients already"))).toBe(true);
    expect(poolerFull(new Error('relation "public.nope" does not exist'))).toBe(false);
    expect(poolerFull(null)).toBe(false);
  });

  it("tries again after a short wait when the pooler is full, and returns the answer", async () => {
    const waits: number[] = [];
    let calls = 0;
    const out = await retryWhenFull(async () => { if (++calls < 3) throw full(); return "rows"; }, async (ms) => { waits.push(ms); });
    expect(out).toBe("rows");
    expect(calls).toBe(3);
    expect(waits).toEqual([150, 400]);
  });

  it("gives up after three waits and passes the refusal on", async () => {
    const waits: number[] = [];
    let calls = 0;
    await expect(retryWhenFull(async () => { calls++; throw full(); }, async (ms) => { waits.push(ms); })).rejects.toThrow(/max clients/);
    expect(calls).toBe(4);
    expect(waits).toEqual([150, 400, 1000]);
  });

  it("never repeats a statement that failed for any other reason", async () => {
    let calls = 0;
    await expect(retryWhenFull(async () => { calls++; throw new Error("duplicate key value"); }, async () => {})).rejects.toThrow(/duplicate key/);
    expect(calls).toBe(1);
  });
});
