/** Who may call a job route: the shared secret, or GitHub's token for the named workflow. No network. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jobAllowed } from "../src/server/job-auth";

const ask = (auth?: string) => new Request("https://evanstism.netlify.app/api/jobs/reports", { method: "POST", headers: auth ? { authorization: auth } : {} });

describe("jobAllowed", () => {
  beforeEach(() => { process.env.CRON_SECRET = "the-secret"; vi.stubGlobal("fetch", () => { throw new Error("a test tried to reach the network"); }); });
  afterEach(() => { delete process.env.CRON_SECRET; vi.unstubAllGlobals(); });

  it("lets in the shared secret", async () => {
    expect(await jobAllowed(ask("Bearer the-secret"), "dnr-reports.yml")).toBe(true);
  });

  it("refuses no header, a wrong secret, and a token it cannot check", async () => {
    expect(await jobAllowed(ask(), "dnr-reports.yml")).toBe(false);
    expect(await jobAllowed(ask("Bearer not-it"), "dnr-reports.yml")).toBe(false);
    expect(await jobAllowed(ask("Bearer a.b.c"), "dnr-reports.yml")).toBe(false);
  });
});
