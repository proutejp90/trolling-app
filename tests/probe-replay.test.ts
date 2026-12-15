/** The probe over what the stores answered on 15 Dec 2026 (fixtures/prices), with no network (docs/PRICES.md, A1). */
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { liveDeps, parseCsv, probeAll, type ProbeDeps } from "../src/server/prices/probe";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("the store probe, replayed", () => {
  it("passes the eight stores, skips the BigCommerce two without a request, and writes the results file", async () => {
    vi.stubEnv("FIXTURES", "replay:prices");
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (u: string) => { throw new Error(`the network was called: ${u}`); });
    const root = mkdtempSync(join(tmpdir(), "probe-"));
    mkdirSync(join(root, "data"));
    copyFileSync(join(__dirname, "..", "data", "candidate-stores.csv"), join(root, "data", "candidate-stores.csv"));
    let clock = 0;
    const deps: ProbeDeps = { get: async (u) => { asked.push(u); return liveDeps.get(u); }, sleep: async (ms) => { clock += ms; }, clock: () => clock };

    const rows = await probeAll(root, deps);
    const passing = rows.filter((r) => r.result === "pass").map((r) => r.domain).sort();
    expect(passing).toEqual(["anglingsports.ca", "capt-chuck.com", "discounttackle.com", "fishertacklecompany.com", "fishingworld.ca", "lakemichiganangler.com", "reelmichigananglers.com", "tangledtacklecompany.com"]);
    for (const domain of ["fishusa.com", "fish307.com"]) {
      expect(rows.find((r) => r.domain === domain)).toMatchObject({ result: "not_shopify", http_status: "", notes: "not fetched: the list says bigcommerce" });
      expect(asked.some((u) => u.includes(domain))).toBe(false);
    }
    expect(rows.filter((r) => r.result === "pass").every((r) => r.currency === "USD" || r.currency === "CAD")).toBe(true);
    const written = parseCsv(readFileSync(join(root, "data", "store-probe-results.csv"), "utf8"));
    expect(written).toHaveLength(rows.length + 1);
    expect(written[0]).not.toContain("is_shopify");
  });
});
