import { describe, expect, it } from "vitest";
import { fetchAhead } from "../src/server/fetch-ahead";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("asking a source for several things at once", () => {
  it("gives each key its own answer, whatever order they came back in", async () => {
    const got = await fetchAhead(["a", "b", "c"], async (k) => { await wait(k === "a" ? 20 : 1); return k.toUpperCase(); }, 3);
    expect([got.take("a"), got.take("b"), got.take("c")]).toEqual(["A", "B", "C"]);
  });
  it("asks for a repeated key once", async () => {
    let calls = 0;
    const got = await fetchAhead(["a", "a", "b", "a"], async (k) => { calls++; return k; }, 2);
    expect(calls).toBe(2);
    expect(got.take("a")).toBe("a");
  });
  it("never has more requests out than the limit", async () => {
    let out = 0, most = 0;
    await fetchAhead(Array.from({ length: 12 }, (_, i) => `k${i}`), async () => { out++; most = Math.max(most, out); await wait(5); out--; return 1; }, 4);
    expect(most).toBe(4);
  });
  it("one failure costs that key alone, and its own error comes back when it is taken", async () => {
    const got = await fetchAhead(["good", "bad"], async (k) => { if (k === "bad") throw new Error("Fetch failed for bad: HTTP 503"); return 1; }, 2);
    expect(got.take("good")).toBe(1);
    expect(() => got.take("bad")).toThrow("Fetch failed for bad: HTTP 503");
  });
  it("a key that was never asked for is an error, not an empty answer", async () => {
    const got = await fetchAhead(["a"], async () => 1, 2);
    expect(() => got.take("z")).toThrow(/never asked/);
  });
  it("takes a little longer than its slowest request, not the sum of them", async () => {
    const start = Date.now();
    await fetchAhead(["a", "b", "c", "d", "e", "f"], async () => { await wait(40); return 1; }, 6);
    expect(Date.now() - start).toBeLessThan(160);
  });
});
