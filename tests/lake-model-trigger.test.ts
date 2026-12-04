/** The Netlify schedule that starts the GitHub lake-model job (GitHub's own schedule skips most runs). */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { LAKE_MODEL_SCHEDULE, startLakeModel } from "../src/server/jobs/lake-model-trigger";

describe("starting the lake model job from Netlify", () => {
  it("runs at the same four times as the workflow's own schedule, 3 h 35 min after each NOAA run", () => {
    expect(LAKE_MODEL_SCHEDULE).toBe("35 3,9,15,21 * * *");
    expect(readFileSync(".github/workflows/lake-model.yml", "utf8")).toContain(`cron: "${LAKE_MODEL_SCHEDULE}"`);
    // Netlify reads the schedule from the function's source, so it is written out there, not imported.
    expect(readFileSync("netlify/functions/lake-model.mts", "utf8")).toContain(`schedule: "${LAKE_MODEL_SCHEDULE}"`);
  });
  it("asks GitHub to run the workflow on main, with the token in the header and nothing else sent", async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 204 }));
    const r = await startLakeModel({ GITHUB_DISPATCH_TOKEN: "t0k" }, fetch);
    // GitHub answers 204 (no body). The function answers 200 with its message: a 204 cannot carry one, and building that
    // Response threw, so Netlify counted a failure and started the job twice more (Dec 4 2026).
    expect(r).toEqual({ ok: true, status: 200, message: "Lake model job started on GitHub." });
    expect(() => new Response(r.message, { status: r.status })).not.toThrow();
    expect(fetch).toHaveBeenCalledWith("https://api.github.com/repos/proutejp90/trolling-app/actions/workflows/lake-model.yml/dispatches", expect.objectContaining({
      method: "POST", body: JSON.stringify({ ref: "main" }),
      headers: expect.objectContaining({ authorization: "Bearer t0k", accept: "application/vnd.github+json" }),
    }));
  });
  it("says so without calling GitHub when the token is not set", async () => {
    const fetch = vi.fn();
    expect(await startLakeModel({}, fetch)).toEqual({ ok: false, status: 500, message: "GITHUB_DISPATCH_TOKEN is not set." });
    expect(fetch).not.toHaveBeenCalled();
  });
  it("passes GitHub's refusal on, without echoing the token", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ message: "Resource not accessible by personal access token" }), { status: 403 }));
    const r = await startLakeModel({ GITHUB_DISPATCH_TOKEN: "secret-token" }, fetch);
    expect(r).toMatchObject({ ok: false, status: 403 });
    expect(r.message).toMatch(/GitHub refused \(403\): Resource not accessible/);
    expect(r.message).not.toMatch(/secret-token/);
  });
  it("can be pointed at another repository", async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 204 }));
    await startLakeModel({ GITHUB_DISPATCH_TOKEN: "t", GITHUB_REPOSITORY: "someone/fork" }, fetch);
    expect((fetch.mock.calls[0] as unknown[])[0]).toBe("https://api.github.com/repos/someone/fork/actions/workflows/lake-model.yml/dispatches");
  });
});
