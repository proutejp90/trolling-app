/** The price sync job against the recorded store pages (fixtures/prices): docs/PRICES.md, A4. */
import { readFileSync } from "node:fs";
import pg from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { priceStores } from "../seed/price-stores";
import { fetchText, type Fetched } from "../src/server/fetcher";
import { PRICE_BOT_USER_AGENT, syncPrices, type PriceSyncDeps } from "../src/server/jobs/prices";

const url = process.env.DATABASE_URL;
const CHUCK = "capt-chuck.com", ANGLER = "lakemichiganangler.com";
const T0 = new Date("2026-12-15T12:00:00Z"), T1 = new Date("2026-12-15T14:00:00Z"), T2 = new Date("2026-12-15T16:00:00Z");

describe.skipIf(!url)("the price sync job", () => {
  let db: pg.Client;
  const sleeps: number[] = [];
  let clock = 0;
  /** Replays the recorded pages; no waiting. `over` answers for a URL in place of the recording. */
  const deps = (over: (u: string, key: string) => Fetched | Error | null = () => null, calls: string[] = []): PriceSyncDeps => ({
    get: async (u, key) => {
      calls.push(u);
      const mine = over(u, key);
      if (mine instanceof Error) throw mine;
      return mine ?? await fetchText(u, { key, keepHeaders: ["location"] });
    },
    sleep: async (ms) => { sleeps.push(ms); clock += ms; },
    clock: () => clock,
  });
  const only = async (...domains: string[]) => {
    await db.query("update public.price_stores set status = case when domain = any($1) then 'active' else 'paused' end, sync_cursor = null, sync_started_at = null, last_synced_at = null", [domains]);
  };
  const count = async (table: string, domain: string) => Number((await db.query(
    table === "price_history"
      ? "select count(*) from public.price_history h join public.price_listings l on l.id = h.listing_id join public.price_stores s on s.id = l.store_id where s.domain = $1"
      : "select count(*) from public.price_listings l join public.price_stores s on s.id = l.store_id where s.domain = $1", [domain])).rows[0].count);
  const store = async (domain: string) => (await db.query("select status, sync_cursor, last_synced_at, sync_started_at from public.price_stores where domain = $1", [domain])).rows[0];

  beforeAll(async () => { db = new pg.Client({ connectionString: url }); await db.connect(); });
  afterAll(async () => {
    await db.query("delete from public.price_listings");
    for (const s of priceStores) await db.query("update public.price_stores set status = $2, sync_cursor = null, sync_started_at = null, last_synced_at = null where domain = $1", [s.domain, s.status]);
    await db.end();
  });
  beforeEach(async () => {
    vi.stubEnv("FIXTURES", "replay:prices");
    sleeps.length = 0; clock = 0;
    await db.query("delete from public.price_listings");
    await only(CHUCK);
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it("reads a store's pages to the empty one, keeps the trolling tackle and writes one history row a listing", async () => {
    const calls: string[] = [];
    const run = await syncPrices(db, T0, { deps: deps(undefined, calls) });
    // robots.txt first (this store sends it from its www name), then the pages.
    expect(calls).toEqual([`https://${CHUCK}/robots.txt`, `https://www.${CHUCK}/robots.txt`, `https://${CHUCK}/products.json?limit=250&page=1`, `https://${CHUCK}/products.json?limit=250&page=2`]);
    expect(run).toMatchObject({ store: CHUCK, pages: 2, done: true, blocked: false, errors: [] });
    const rows = (await db.query("select product_title, variant_title, sku, price::float8, pack_qty, match_status, available, url from public.price_listings order by product_title, variant_title")).rows;
    // Two casting spoons in two sizes, a wobbler and a pack of trolling flies. The plier sheath is not trolling tackle and is not kept.
    expect(rows.map((r) => r.product_title).sort()).toEqual(["Kastmaster MS RV Flipper", "Kastmaster MS RV Flipper", "Kastmaster MS RV Yello Flounder", "Kastmaster MS RV Yello Flounder", "KO Wobbler MS Glow 3/4oz RV Bloody Mahi", "Zipper Fly McLovin 3pk"].sort());
    expect(rows.every((r) => r.match_status === "unmatched")).toBe(true);
    // The pass finished, so matching looked at every listing. This catalog has none of these makers.
    expect(run.matched).toBe(0);
    expect((await db.query("select distinct match_tried_version from public.price_listings")).rows).toEqual([{ match_tried_version: "none" }]);
    expect(rows.find((r) => r.product_title.startsWith("Zipper"))).toMatchObject({ pack_qty: 3, price: 13.99, sku: "YF 002", variant_title: null });
    expect(run.listings).toBe(rows.length);
    expect(run.history).toBe(rows.length);
    expect(await count("price_history", CHUCK)).toBe(rows.length);
    const s = await store(CHUCK);
    expect(s.sync_cursor).toBeNull();
    expect(new Date(s.last_synced_at).toISOString()).toBe(T0.toISOString());
  });

  it("writes no history on a second run over the same pages", async () => {
    await syncPrices(db, T0, { deps: deps() });
    const before = await count("price_history", CHUCK);
    const run = await syncPrices(db, T1, { deps: deps() });
    expect(run).toMatchObject({ done: true, history: 0 });
    expect(await count("price_history", CHUCK)).toBe(before);
    const seen = (await db.query("select distinct last_seen_at from public.price_listings")).rows;
    expect(seen).toHaveLength(1);
    expect(new Date(seen[0].last_seen_at).toISOString()).toBe(T1.toISOString());
  });

  it("writes exactly one history row when one price changes", async () => {
    await syncPrices(db, T0, { deps: deps() });
    const before = await count("price_history", CHUCK);
    const changed = deps((u, key) => {
      if (!u.endsWith("page=1")) return null;
      const body = JSON.parse(JSON.parse(readFileSync(`fixtures/prices/${key}.json`, "utf8")).body);
      body.products.find((p: { title: string }) => p.title.startsWith("Zipper")).variants[0].price = "11.99";
      return { status: 200, body: JSON.stringify(body) };
    });
    const run = await syncPrices(db, T1, { deps: changed });
    expect(run.history).toBe(1);
    expect(await count("price_history", CHUCK)).toBe(before + 1);
    const zipper = (await db.query("select l.price::float8, (select array_agg(h.price::float8 order by h.recorded_at) from public.price_history h where h.listing_id = l.id) as history from public.price_listings l where l.product_title like 'Zipper%'")).rows[0];
    expect(zipper).toEqual({ price: 11.99, history: [13.99, 11.99] });
  });

  it("marks a listing the store no longer lists as out of stock, with one history row", async () => {
    await syncPrices(db, T0, { deps: deps() });
    const without = deps((u, key) => {
      if (!u.endsWith("page=1")) return null;
      const body = JSON.parse(JSON.parse(readFileSync(`fixtures/prices/${key}.json`, "utf8")).body);
      body.products = body.products.filter((p: { title: string }) => !p.title.startsWith("Zipper"));
      return { status: 200, body: JSON.stringify(body) };
    });
    const run = await syncPrices(db, T1, { deps: without });
    expect(run.history).toBe(1);
    const zipper = (await db.query("select l.available, (select array_agg(h.available order by h.recorded_at) from public.price_history h where h.listing_id = l.id) as history from public.price_listings l where l.product_title like 'Zipper%'")).rows[0];
    expect(zipper).toEqual({ available: false, history: [true, false] });
    // Still gone on the next pass: nothing more is written.
    expect((await syncPrices(db, T2, { deps: without })).history).toBe(0);
  });

  it("stops when its time is up, keeps its place, and carries on from there next run", async () => {
    const calls: string[] = [];
    const first = await syncPrices(db, T0, { budgetMs: 0, deps: deps(undefined, calls) });
    expect(first).toMatchObject({ pages: 1, done: false });
    expect((await store(CHUCK)).sync_cursor).toBe(2);
    expect((await store(CHUCK)).last_synced_at).toBeNull();
    const second = await syncPrices(db, T1, { budgetMs: 0, deps: deps(undefined, calls) });
    expect(second).toMatchObject({ pages: 1, done: true });
    // robots.txt is read when a pass begins, not again when it carries on.
    expect(calls.map((c) => c.slice(-6))).toEqual(["ts.txt", "ts.txt", "page=1", "page=2"]);
    // The pass began at T0, so listings seen at T0 are not taken for gone at T1.
    expect((await db.query("select count(*) from public.price_listings where not available")).rows[0].count).toBe("0");
  });

  it("waits a second between pages of one store", async () => {
    await syncPrices(db, T0, { deps: deps() });
    expect(sleeps).toEqual([1000, 1000, 1000]);
  });

  it("reads the active store synced longest ago, and never a paused one", async () => {
    await only(CHUCK, ANGLER);
    await db.query("update public.price_stores set last_synced_at = case domain when $1 then '2026-12-15T10:00:00Z'::timestamptz when $2 then '2026-12-15T09:00:00Z'::timestamptz end where domain in ($1, $2)", [CHUCK, ANGLER]);
    expect((await syncPrices(db, T0, { deps: deps() })).store).toBe(ANGLER);
    expect((await syncPrices(db, T1, { deps: deps() })).store).toBe(CHUCK);
    await only();
    const calls: string[] = [];
    expect(await syncPrices(db, T2, { deps: deps(undefined, calls) })).toMatchObject({ store: null, pages: 0 });
    expect(calls).toEqual([]);
  });

  it("reads robots.txt when a pass begins and stays out of a store that closes its list", async () => {
    for (const rules of ["User-agent: WaypointPriceBot\nDisallow: /\n", "User-agent: *\nDisallow: /products.json\n"]) {
      await only(CHUCK);
      const calls: string[] = [];
      const run = await syncPrices(db, T0, { deps: deps((u) => (u.includes("robots") ? { status: 200, body: rules } : null), calls) });
      expect(run).toMatchObject({ store: CHUCK, blocked: true, pages: 0, done: false });
      expect(run.errors.join(" ")).toContain("robots.txt");
      expect(calls).toEqual([`https://${CHUCK}/robots.txt`]);
      expect((await store(CHUCK)).status).toBe("blocked");
    }
    expect(await count("price_listings", CHUCK)).toBe(0);
  });

  it("reads a store with no robots.txt, and waits for another run when robots.txt will not load", async () => {
    await only(CHUCK);
    expect(await syncPrices(db, T0, { deps: deps((u) => (u.includes("robots") ? { status: 404, body: "" } : null)) })).toMatchObject({ done: true, blocked: false });
    for (const answer of [{ status: 503, body: "" }, { status: 403, body: "" }, { status: 302, body: "", headers: { location: "https://other.example/robots.txt" } }]) {
      await only(CHUCK);
      const calls: string[] = [];
      const run = await syncPrices(db, T1, { deps: deps((u) => (u.includes("robots") ? answer : null), calls) });
      expect(run).toMatchObject({ pages: 0, done: false, blocked: answer.status === 403 });
      expect(run.errors).toHaveLength(1);
      expect(calls).toHaveLength(1);
      // Nothing was started, so the next run reads robots.txt again.
      expect((await store(CHUCK)).sync_cursor).toBeNull();
    }
  });

  it("marks a store blocked on a 401, 403 or 404 and asks nothing more", async () => {
    for (const status of [401, 403, 404]) {
      await only(CHUCK);
      const calls: string[] = [];
      const run = await syncPrices(db, T0, { deps: deps((u) => (u.includes("robots") ? null : { status, body: "" }), calls) });
      expect(run).toMatchObject({ store: CHUCK, blocked: true, done: false });
      expect(calls.filter((c) => c.includes("products.json"))).toHaveLength(1);
      expect((await store(CHUCK)).status).toBe("blocked");
    }
  });

  it("keeps its place when a page fails, and says why", async () => {
    const run = await syncPrices(db, T0, { deps: deps((u) => (u.endsWith("page=2") ? new Error("Fetch failed for x: HTTP 429") : null)) });
    expect(run).toMatchObject({ pages: 1, done: false, blocked: false });
    expect(run.errors.join(" ")).toContain("429");
    expect(await store(CHUCK)).toMatchObject({ status: "active", sync_cursor: 2 });
  });

  it("follows a redirect to the store's own www name and no other", async () => {
    const calls: string[] = [];
    const www = deps((u) => (u.includes("robots") ? null : u.startsWith(`https://${CHUCK}/`) ? { status: 301, body: "", headers: { location: u.replace(CHUCK, `www.${CHUCK}`) } } : u.includes("page=1") ? null : { status: 200, body: JSON.stringify({ products: [] }) }), calls);
    // The recording is under the bare name, so the www page is answered here from the same file.
    const viaWww: PriceSyncDeps = { ...www, get: async (u, key) => (u.startsWith(`https://www.${CHUCK}/`) && u.includes("page=1") ? fetchText(u, { key: `prices/sync/${CHUCK}/products-p1` }) : www.get(u, key)) };
    expect(await syncPrices(db, T0, { deps: viaWww })).toMatchObject({ done: true, errors: [] });
    expect(await count("price_listings", CHUCK)).toBeGreaterThan(0);

    await only(CHUCK);
    calls.length = 0;
    const away = await syncPrices(db, T1, { deps: deps((u) => (u.includes("robots") ? null : { status: 302, body: "", headers: { location: "https://other.example/products.json" } }), calls) });
    expect(away).toMatchObject({ done: false, blocked: false });
    expect(away.errors.join(" ")).toContain("other.example");
    expect(calls.filter((c) => c.includes("products.json"))).toHaveLength(1);
  });

  it("says a page is not a product list and keeps its place", async () => {
    const run = await syncPrices(db, T0, { deps: deps((u) => (u.includes("robots") ? null : { status: 200, body: "<html>Sale!</html>" })) });
    expect(run).toMatchObject({ done: false, pages: 0 });
    expect(run.errors.join(" ")).toContain("not a product list");
  });

  it("asks as WaypointPriceBot, through the fetcher, without following redirects", async () => {
    vi.stubEnv("FIXTURES", "");
    const seen: Array<{ url: string; init: RequestInit }> = [];
    vi.stubGlobal("fetch", async (u: string, init: RequestInit) => { seen.push({ url: u, init }); return new Response(String(u).includes("robots") ? "User-agent: *\nDisallow: /cart\n" : JSON.stringify({ products: [] }), { status: 200 }); });
    const run = await syncPrices(db, T0, { deps: { sleep: async () => {}, clock: () => 0 } });
    expect(run).toMatchObject({ store: CHUCK, done: true });
    expect(seen.map((x) => x.url)).toEqual([`https://${CHUCK}/robots.txt`, `https://${CHUCK}/products.json?limit=250&page=1`]);
    for (const x of seen) expect((x.init.headers as Record<string, string>)["User-Agent"]).toBe(PRICE_BOT_USER_AGENT);
    expect(PRICE_BOT_USER_AGENT).toBe("WaypointPriceBot/1.0 (+https://waypointtrolling.com/bot)");
    expect(seen[0]!.init.redirect).toBe("manual");
  });

  it("asks a busy store once and leaves the rest for the next run", async () => {
    vi.stubEnv("FIXTURES", "");
    for (const status of [429, 503]) {
      await only(CHUCK);
      const seen: string[] = [];
      vi.stubGlobal("fetch", async (u: string) => { seen.push(u); return new Response(String(u).includes("robots") ? "" : "busy", { status: String(u).includes("robots") ? 200 : status }); });
      const run = await syncPrices(db, T0, { deps: { sleep: async () => {}, clock: () => 0 } });
      expect(run).toMatchObject({ pages: 0, done: false, blocked: false });
      expect(run.errors.join(" ")).toContain(`HTTP ${status}`);
      expect(seen.filter((u) => u.includes("products.json"))).toHaveLength(1);
      expect(await store(CHUCK)).toMatchObject({ status: "active", sync_cursor: 1 });
    }
  });

  describe("row-level security", () => {
    const as = async <T,>(role: "anon" | "authenticated", fn: () => Promise<T>): Promise<T> => {
      await db.query("begin");
      try { await db.query(`set local role ${role}`); return await fn(); } finally { await db.query("rollback"); }
    };
    it("lets anyone read a confirmed listing and an active store, and nothing else", async () => {
      await syncPrices(db, T0, { deps: deps() });
      await db.query("update public.price_listings set match_status = 'confirmed' where product_title like 'Zipper%'");
      for (const role of ["anon", "authenticated"] as const) {
        const listings = await as(role, async () => (await db.query("select product_title, match_status from public.price_listings")).rows);
        expect(listings).toEqual([{ product_title: "Zipper Fly McLovin 3pk", match_status: "confirmed" }]);
        const stores = await as(role, async () => (await db.query("select domain from public.price_stores")).rows);
        expect(stores).toEqual([{ domain: CHUCK }]);
        expect(await as(role, async () => (await db.query("select count(*) from public.price_history")).rows[0].count)).toBe("0");
        expect(await as(role, async () => (await db.query("select count(*) from public.brand_aliases")).rows[0].count)).toBe("0");
      }
    });
    it("lets no API role write a listing, a store, a price or a click", async () => {
      await syncPrices(db, T0, { deps: deps() });
      const listing = (await db.query("select id, store_id from public.price_listings limit 1")).rows[0];
      for (const role of ["anon", "authenticated"] as const) {
        await expect(as(role, () => db.query("insert into public.price_clicks (listing_id) values ($1)", [listing.id]))).rejects.toThrow(/row-level security|permission denied/);
        await expect(as(role, () => db.query("insert into public.price_history (listing_id, price, available) values ($1, 1, true)", [listing.id]))).rejects.toThrow(/row-level security|permission denied/);
        expect((await as(role, () => db.query("update public.price_listings set price = 0"))).rowCount).toBe(0);
        expect((await as(role, () => db.query("update public.price_stores set status = 'paused'"))).rowCount).toBe(0);
      }
      expect((await db.query("select count(*) from public.price_listings where price = 0")).rows[0].count).toBe("0");
    });
  });
});
