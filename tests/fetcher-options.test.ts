/** The fetcher's options for the price work: no redirects, any status returned, and a few headers kept. No network: fetch is a stand-in. */
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchText } from "../src/server/fetcher";

describe("fetchText options", () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  let answers: Response[] = [];
  let dir = "", cwd = "";
  beforeEach(() => {
    calls.length = 0;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => { calls.push({ url, init }); return answers.length > 1 ? answers.shift()! : answers[0]!; });
    vi.stubEnv("FIXTURES", "");
    cwd = process.cwd();
    dir = mkdtempSync(join(tmpdir(), "fetcher-"));
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); process.chdir(cwd); rmSync(dir, { recursive: true, force: true }); });

  it("follows redirects and keeps no headers unless asked", async () => {
    answers = [new Response("ok", { status: 200, headers: { "x-shopid": "1" } })];
    const got = await fetchText("https://a.example/one", { key: "t/one" });
    expect(calls[0]!.init.redirect).toBe("follow");
    expect(got).toEqual({ status: 200, body: "ok" });
  });

  it("can leave a redirect unfollowed and hand back where it points", async () => {
    answers = [new Response("", { status: 301, headers: { location: "https://b.example/", "set-cookie": "s=1" } })];
    const got = await fetchText("https://a.example/two", { key: "t/two", redirect: "manual", keepHeaders: ["location"] });
    expect(calls[0]!.init.redirect).toBe("manual");
    expect(got).toEqual({ status: 301, body: "", headers: { location: "https://b.example/" } });
  });

  it("retries a 429 by default, and returns it at once when any status is wanted", async () => {
    answers = [new Response("slow down", { status: 429 }), new Response("fine", { status: 200 })];
    expect((await fetchText("https://a.example/three", { key: "t/three" })).status).toBe(200);
    expect(calls).toHaveLength(2);
    calls.length = 0;
    answers = [new Response("slow down", { status: 429 })];
    expect((await fetchText("https://a.example/four", { key: "t/four", anyStatus: true, retries: 0 })).status).toBe(429);
    expect(calls).toHaveLength(1);
  });

  it("records the kept headers and replays them", async () => {
    process.chdir(dir);
    vi.stubEnv("FIXTURES", "record:t");
    answers = [new Response("{}", { status: 200, headers: { "x-shopid": "42", "set-cookie": "s=1" } })];
    await fetchText("https://a.example/five", { key: "five", keepHeaders: ["x-shopid", "location"] });
    const saved = JSON.parse(readFileSync(join(dir, "fixtures", "t", "five.json"), "utf8"));
    expect(saved.headers).toEqual({ "x-shopid": "42" });
    vi.stubEnv("FIXTURES", "replay:t");
    calls.length = 0;
    expect(await fetchText("https://a.example/five", { key: "five", keepHeaders: ["x-shopid"] })).toEqual({ status: 200, body: "{}", headers: { "x-shopid": "42" } });
    expect(calls).toHaveLength(0);
  });
});
