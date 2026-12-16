/**
 * No page or route an angler can open reaches a store (docs/PRICES.md, A4). The modules that call stores are
 * the Shopify source, the sync job and the probe; only the scheduled job's route and the owner's Sync now (an admin route) may import them. This walks
 * the imports of everything under src/app and src/components and fails if one of them gets there.
 *
 * It names those three modules, not the fetcher: the fetcher also holds the test clock, which half the app reads.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "..");
const STORE_CALLERS = ["src/server/sources/shopify.ts", "src/server/jobs/prices.ts", "src/server/prices/probe.ts"];
// The scheduled job, and the owner's Sync now on the admin Stores screen, which runs that same job for one store.
const ALLOWED_ENTRIES = ["src/app/api/jobs/prices/route.ts", "src/app/api/admin/prices/stores/route.ts"];

const walk = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? walk(path) : /\.(ts|tsx|mts)$/.test(name) ? [path] : [];
});

const onDisk = (base: string): string | null => {
  for (const tail of ["", ".ts", ".tsx", ".mts", "/index.ts", "/index.tsx"]) {
    const path = base + tail;
    if (existsSync(path) && statSync(path).isFile()) return path;
  }
  return null;
};

/** The project files one file imports, by static or dynamic import. Packages are left out. */
const importsOf = (file: string): string[] => {
  const text = readFileSync(file, "utf8");
  const out: string[] = [];
  for (const m of text.matchAll(/(?:from\s+|import\s*\(\s*|import\s+|require\(\s*)["']([^"']+)["']/g)) {
    const spec = m[1]!;
    const base = spec.startsWith("@/") ? join(ROOT, "src", spec.slice(2)) : spec.startsWith(".") ? resolve(dirname(file), spec) : null;
    const found = base && onDisk(base);
    if (found) out.push(found);
  }
  return out;
};

/** The chain of imports from `entry` to one of the store callers, or null. */
const pathToStore = (entry: string): string[] | null => {
  const seen = new Set<string>([entry]);
  const queue: string[][] = [[entry]];
  while (queue.length) {
    const chain = queue.shift()!;
    const here = chain[chain.length - 1]!;
    if (STORE_CALLERS.includes(relative(ROOT, here))) return chain.map((f) => relative(ROOT, f));
    for (const next of importsOf(here)) if (!seen.has(next)) { seen.add(next); queue.push([...chain, next]); }
  }
  return null;
};

describe("stores are called by the price job and nothing an angler opens", () => {
  const entries = [...walk(join(ROOT, "src/app")), ...walk(join(ROOT, "src/components")), ...walk(join(ROOT, "src/lib"))];

  it("finds the modules it guards", () => {
    for (const f of STORE_CALLERS) expect(existsSync(join(ROOT, f)), f).toBe(true);
    expect(entries.length).toBeGreaterThan(100);
  });

  it("the walker does find the way from the job's own route", () => {
    for (const e of ALLOWED_ENTRIES) expect(pathToStore(join(ROOT, e))).toEqual([e, "src/server/jobs/prices.ts"]);
  });

  it("no other page, route, component or client module reaches a store caller", () => {
    const reached = entries.filter((f) => !ALLOWED_ENTRIES.includes(relative(ROOT, f))).map(pathToStore).filter((c): c is string[] => c !== null);
    expect(reached.map((c) => c.join(" -> "))).toEqual([]);
  });
});
