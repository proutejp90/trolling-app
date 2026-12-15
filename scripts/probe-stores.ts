/**
 * Step 1 of the price work: ask each store in data/candidate-stores.csv whether it shows a Shopify catalog to
 * the public, and write what it said to data/store-probe-results.csv. Stores that pass become the source list.
 *
 *   npx tsx scripts/probe-stores.ts
 *
 * It only reads. It says who it is, asks one thing a second of any one store, and takes a no as a no: a 401,
 * 403 or 404 is written down and never asked again another way. The output CSV is the only thing it writes.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const USER_AGENT = "WaypointPriceBot/1.0 (+https://waypointtrolling.com/bot)";
/** The name a robots.txt group would use for this robot. */
const ROBOT_TOKEN = "waypointpricebot";
const TIMEOUT_MS = 10_000;
const GAP_MS = 1_000;
const LIMIT_WAIT_MS = 30_000;
const MAX_HOPS = 4;
/** The paths robots.txt must leave open to all agents. */
const CATALOG_PATHS = ["/products.json", "/collections"];

export type Result = "pass" | "not_shopify" | "robots_disallow" | "blocked" | "error" | "no_domain";
export const COLUMNS = ["name", "domain", "result", "http_status", "is_shopify", "currency", "sample_product_count", "sku_fill_rate", "vendor_is_store_name", "checked_at", "notes"] as const;
export type Row = Record<(typeof COLUMNS)[number], string> & { result: Result };

export interface Got { status: number; body: string; headers: Record<string, string> }
export interface ProbeDeps {
  /** One GET that follows no redirect. Header names come back in lower case. */
  get: (url: string) => Promise<Got>;
  sleep: (ms: number) => Promise<void>;
  clock: () => number;
}

// ---- CSV -------------------------------------------------------------------------------------------------

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      rows.push(row); row = [];
    } else cell += ch;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c !== ""));
}

export function toCsv(rows: string[][]): string {
  const cell = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return rows.map((r) => r.map(cell).join(",")).join("\n") + "\n";
}

// ---- Small rules ------------------------------------------------------------------------------------------

/** The host name in a domain cell, or null when the cell is empty or is not a plain host name. */
export function cleanDomain(raw: string): string | null {
  const host = raw.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/[/?#].*$/, "");
  return /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(host) ? host : null;
}

const bare = (host: string) => host.toLowerCase().replace(/^www\./, "");
/** A store's bare name and its www name are one domain. Anything else is a different one. */
const sameSite = (a: string, b: string) => bare(a) === bare(b);

/** How much of a robots.txt rule matched, or -1. `*` is any run of characters and a closing `$` ends the path. */
function ruleMatch(rule: string, path: string): number {
  if (!rule) return -1;
  const end = rule.endsWith("$");
  const body = (end ? rule.slice(0, -1) : rule).split("*").map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*");
  return new RegExp(`^${body}${end ? "$" : ""}`).test(path) ? rule.length : -1;
}

/**
 * Whether robots.txt closes /products.json or /collections. It reads the group for all agents (`*`), or the
 * group that names this robot when there is one. The longest matching rule decides, and Allow wins a tie.
 */
export function robotsDisallows(text: string, paths: string[] = CATALOG_PATHS): boolean {
  const groups: Array<{ agents: string[]; rules: Array<{ allow: boolean; path: string }> }> = [];
  let group: (typeof groups)[number] | null = null, inAgents = false;
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*([A-Za-z-]+)\s*:\s*(.*?)\s*$/.exec(line.replace(/#.*$/, ""));
    if (!m) continue;
    const field = m[1]!.toLowerCase(), value = m[2]!;
    if (field === "user-agent") {
      if (!group || !inAgents) { group = { agents: [], rules: [] }; groups.push(group); }
      group.agents.push(value.toLowerCase());
      inAgents = true;
    } else if ((field === "allow" || field === "disallow") && group) {
      group.rules.push({ allow: field === "allow", path: value });
      inAgents = false;
    } else inAgents = false;
  }
  const named = groups.filter((g) => g.agents.includes(ROBOT_TOKEN));
  const rules = (named.length ? named : groups.filter((g) => g.agents.includes("*"))).flatMap((g) => g.rules);
  return paths.some((path) => {
    let best = -1, allowed = true;
    for (const r of rules) {
      const n = ruleMatch(r.path, path);
      if (n > best || (n === best && n >= 0 && r.allow)) { best = n; allowed = r.allow; }
    }
    return best >= 0 && !allowed;
  });
}

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
/** The names a store goes by: the whole cell, the part outside brackets, and the part inside ("Reel Michigan Anglers (RMA Tackle Co)"). */
const storeNames = (name: string): Set<string> => {
  const inside = [...name.matchAll(/\(([^)]*)\)/g)].map((m) => m[1]!);
  return new Set([name, name.replace(/\([^)]*\)/g, " "), ...inside].map(plain).filter(Boolean));
};

/** What one page of products says: how many, the share of variants with a SKU, and whether the vendor is the store on most of them. */
export function catalogStats(products: unknown[], storeName: string): Pick<Row, "sample_product_count" | "sku_fill_rate" | "vendor_is_store_name"> {
  let variants = 0, withSku = 0, vendorIsStore = 0;
  const names = storeNames(storeName);
  for (const p of products) {
    const prod = (p ?? {}) as { vendor?: unknown; variants?: unknown };
    if (typeof prod.vendor === "string" && names.has(plain(prod.vendor))) vendorIsStore++;
    for (const v of Array.isArray(prod.variants) ? prod.variants : []) {
      variants++;
      const sku = (v as { sku?: unknown } | null)?.sku;
      if (typeof sku === "string" && sku.trim() !== "") withSku++;
    }
  }
  return {
    sample_product_count: String(products.length),
    sku_fill_rate: variants ? (withSku / variants).toFixed(2) : "",
    vendor_is_store_name: products.length ? String(vendorIsStore > products.length / 2) : "",
  };
}

const productsIn = (body: string): unknown[] | null => {
  try {
    const parsed = JSON.parse(body) as { products?: unknown } | null;
    return parsed && Array.isArray(parsed.products) ? parsed.products : null;
  } catch { return null; }
};

const shopifyHeaders = (h: Record<string, string>) =>
  "x-shopid" in h || "x-shopify-stage" in h || "x-sorting-hat-shopid" in h || /shopify/i.test(h["powered-by"] ?? "");

// ---- One store --------------------------------------------------------------------------------------------

export async function probeStore(store: { name: string; domain: string }, deps: ProbeDeps): Promise<Row> {
  const row: Row = {
    name: store.name, domain: store.domain.trim(), result: "error", http_status: "", is_shopify: "", currency: "",
    sample_product_count: "", sku_fill_rate: "", vendor_is_store_name: "", checked_at: new Date(deps.clock()).toISOString(), notes: "",
  };
  const notes: string[] = [];
  const done = (result: Result, status?: number) => {
    row.result = result;
    if (status !== undefined) row.http_status = String(status);
    if (result === "pass" || sawShopify) row.is_shopify = "true";
    else if (result === "not_shopify") row.is_shopify = "false";
    row.notes = notes.join("; ");
    return row;
  };
  let sawShopify = false;

  if (store.domain.trim() === "") return done("no_domain");
  const domain = cleanDomain(store.domain);
  if (!domain) { notes.push("domain is not a host name"); return done("error"); }
  row.domain = domain;

  let last: number | null = null;
  /** One answer from the store: a second apart, one more try 30 seconds after a 429 or 430, and no leaving the domain. */
  const ask = async (path: string): Promise<Got & { away?: string }> => {
    let url = `https://${domain}${path}`, retried = false;
    for (let hop = 0; ; hop++) {
      if (last !== null && deps.clock() - last < GAP_MS) await deps.sleep(GAP_MS - (deps.clock() - last));
      last = deps.clock();
      const got = await deps.get(url);
      if (shopifyHeaders(got.headers)) sawShopify = true;
      if ((got.status === 429 || got.status === 430) && !retried) { retried = true; await deps.sleep(LIMIT_WAIT_MS); continue; }
      const to = got.status >= 300 && got.status < 400 ? got.headers.location : undefined;
      if (!to) return got;
      let target: URL;
      try { target = new URL(to, url); } catch { return { ...got, away: to }; }
      if (target.protocol !== "https:" || target.port !== "" || !sameSite(target.hostname, domain) || hop >= MAX_HOPS) return { ...got, away: target.href };
      url = target.href;
    }
  };
  const limited = (s: number) => s === 429 || s === 430;

  try {
    const robots = await ask("/robots.txt");
    if (robots.away) { notes.push(`robots.txt redirects to ${robots.away}`); return done("error", robots.status); }
    if (robots.status === 401 || robots.status === 403) { notes.push("robots.txt refused"); return done("blocked", robots.status); }
    if (limited(robots.status)) { notes.push("robots.txt rate limited twice"); return done("error", robots.status); }
    if (robots.status >= 500) { notes.push("robots.txt server error"); return done("error", robots.status); }
    if (robots.status === 200 && robotsDisallows(robots.body)) return done("robots_disallow", robots.status);

    const first = await ask("/products.json?limit=1");
    if (first.away) { notes.push(`redirects to ${first.away}`); return done("error", first.status); }
    if (first.status === 401 || first.status === 403) return done("blocked", first.status);
    if (first.status === 404) return done("not_shopify", first.status);
    if (limited(first.status)) { notes.push("rate limited twice"); return done("error", first.status); }
    if (first.status !== 200) { notes.push(`unexpected HTTP ${first.status}`); return done("error", first.status); }
    if (!productsIn(first.body)) { notes.push("products.json is not a product list"); return done("not_shopify", first.status); }
  } catch (e) {
    notes.push(e instanceof Error ? e.message : String(e));
    return done("error");
  }

  // A pass from here on. The two extra reads fill in columns and cannot take the pass away.
  try {
    const meta = await ask("/meta.json");
    if (meta.status === 200 && !meta.away) {
      try {
        const currency = (JSON.parse(meta.body) as { currency?: unknown } | null)?.currency;
        if (typeof currency === "string") row.currency = currency;
      } catch { notes.push("meta.json is not JSON"); }
    } else notes.push(`no meta.json (HTTP ${meta.status})`);
  } catch (e) { notes.push(`meta.json: ${e instanceof Error ? e.message : String(e)}`); }
  try {
    const page = await ask("/products.json?limit=250");
    const products = page.status === 200 && !page.away ? productsIn(page.body) : null;
    if (products) Object.assign(row, catalogStats(products, store.name));
    else notes.push(`sample fetch failed (HTTP ${page.status})`);
  } catch (e) { notes.push(`sample fetch: ${e instanceof Error ? e.message : String(e)}`); }
  return done("pass", 200);
}

// ---- The run ----------------------------------------------------------------------------------------------

const liveDeps: ProbeDeps = {
  get: async (url) => {
    const res = await fetch(url, { method: "GET", redirect: "manual", headers: { "User-Agent": USER_AGENT, Accept: "*/*" }, signal: AbortSignal.timeout(TIMEOUT_MS) }).catch((e: unknown) => {
      // Node says only "fetch failed"; the reason (no such host, refused, a bad certificate) is in the cause.
      const cause = e instanceof Error && e.cause instanceof Error ? (e.cause as Error & { code?: unknown }) : null;
      const why = cause ? (typeof cause.code === "string" ? cause.code : cause.message) : "";
      throw new Error(`${e instanceof Error ? e.message : String(e)}${why ? `: ${why}` : ""}`);
    });
    const headers: Record<string, string> = {};
    res.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });
    return { status: res.status, body: await res.text(), headers };
  },
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  clock: () => Date.now(),
};

export async function main(root = process.cwd()): Promise<void> {
  const input = join(root, "data", "candidate-stores.csv");
  const output = join(root, "data", "store-probe-results.csv");
  if (!existsSync(input)) throw new Error(`No ${input}. Nothing was fetched.`);
  const [head, ...lines] = parseCsv(readFileSync(input, "utf8"));
  const col = (name: string) => (head ?? []).findIndex((h) => h.trim().toLowerCase() === name);
  const nameAt = col("name"), domainAt = col("domain");
  if (nameAt < 0 || domainAt < 0) throw new Error("candidate-stores.csv needs name and domain columns. Nothing was fetched.");

  const rows: Row[] = [];
  const write = () => writeFileSync(output, toCsv([[...COLUMNS], ...rows.map((r) => COLUMNS.map((c) => r[c]))]));
  for (const line of lines) {
    const store = { name: (line[nameAt] ?? "").trim(), domain: line[domainAt] ?? "" };
    const row = await probeStore(store, liveDeps);
    rows.push(row);
    write();
    console.log(`${row.result.padEnd(16)}${row.domain || "(no domain)"}  ${row.name}${row.notes ? `  [${row.notes}]` : ""}`);
  }
  write();

  const order: Result[] = ["pass", "not_shopify", "robots_disallow", "blocked", "error", "no_domain"];
  console.log(`\n${rows.length} stores checked. Results in data/store-probe-results.csv`);
  for (const r of order) console.log(`  ${r.padEnd(16)}${rows.filter((x) => x.result === r).length}`);
  const passing = rows.filter((x) => x.result === "pass").map((x) => x.domain);
  console.log(`\nPassing domains (${passing.length}):`);
  for (const d of passing) console.log(`  ${d}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
}
