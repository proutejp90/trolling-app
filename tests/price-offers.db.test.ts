/** Prices, phase C (docs/PRICES.md): a lure's offers, its price history and the outbound link, against the database. */
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { lureKey } from "../src/lib/prices";
import { goTarget, historyFor, offersFor, storeNames } from "../src/server/prices/offers-data";
import { clearPriceFixture, DOMAIN, priceFixture, STORE, type PriceFixture } from "./price-fixture";

const url = process.env.DATABASE_URL;
const NOW = new Date("2026-12-16T15:00:00Z");
const OTHER = "second-test-tackle.example";

describe.skipIf(!url)("a lure's offers", () => {
  let db: pg.Client, f: PriceFixture, second: string;
  const confirm = async (id: string, color: string, size: string | null, over: { available?: boolean; seen?: string; store?: string; pack?: number; compare?: number } = {}) =>
    db.query(
      `update public.price_listings set match_status = 'confirmed', matched_by = 'admin', colorway_id = $2, model_size_id = $3, available = $4, last_seen_at = $5,
         store_id = coalesce($6, store_id), url = case when $6::uuid is null then url else replace(url, $9, $10) end, pack_qty = $7, compare_at_price = $8 where id = $1`,
      [id, f.color[color], size ? f.size[size] : null, over.available ?? true, over.seen ?? "2026-12-16T12:00:00Z", over.store ?? null, over.pack ?? 1, over.compare ?? null, DOMAIN, OTHER]);

  beforeAll(async () => { db = new pg.Client({ connectionString: url }); await db.connect(); });
  afterAll(async () => { await clearPriceFixture(db); await db.query("delete from public.price_stores where domain = $1", [OTHER]); await db.end(); });
  beforeEach(async () => {
    f = await priceFixture(db);
    await db.query("update public.price_stores set status = 'active' where id = $1", [f.store]);
    await db.query("delete from public.price_stores where domain = $1", [OTHER]);
    second = (await db.query("insert into public.price_stores (name, domain, status, currency, fx_to_usd) values ('Second Test Tackle', $1, 'active', 'CAD', 0.72) returning id", [OTHER])).rows[0].id;
  });

  it("returns each asked lure's confirmed listings ranked, from active stores that ship to the US", async () => {
    const key = lureKey(f.color["Green Slice"]!, f.size["8 in"]!);
    const a = await f.add({ title: "Green Slice 8", price: 9.49 }), b = await f.add({ title: "Green Slice 8 at the second store", price: 12 });
    const ten = await f.add({ title: "Green Slice 10", price: 5 }), proposed = await f.add({ title: "Green Slice 8, proposed", price: 1, status: "proposed" });
    await confirm(a, "Green Slice", "8 in"); await confirm(b, "Green Slice", "8 in", { store: second }); await confirm(ten, "Green Slice", "10 in");
    await db.query("update public.price_listings set colorway_id = $2, model_size_id = $3 where id = $1", [proposed, f.color["Green Slice"], f.size["8 in"]]);
    const got = await offersFor(db, [key, lureKey(f.color["Blue Slice"]!, f.size["8 in"]!)]);
    expect(Object.keys(got)).toEqual([key]);
    expect(got[key]!.offers.map((o) => [o.listing_id, o.store, o.usd, o.badge, o.canada])).toEqual([[b, "Second Test Tackle", 8.64, "best", true], [a, STORE, 9.49, null, false]]);
    expect(got[key]!.last_seen).toBeNull();

    // A store that is paused, or does not ship to the US, drops out.
    await db.query("update public.price_stores set ships_to_us = false where id = $1", [second]);
    expect((await offersFor(db, [key]))[key]!.offers.map((o) => o.listing_id)).toEqual([a]);
    await db.query("update public.price_stores set status = 'paused' where id = $1", [f.store]);
    expect(await offersFor(db, [key])).toEqual({});
  });

  it("a listing matched to the colour alone is an offer for every size of it", async () => {
    const any = await f.add({ title: "Glow Frog, no size said", price: 7 });
    await confirm(any, "Glow Frog", null);
    for (const size of ["8 in", "10 in"]) {
      const key = lureKey(f.color["Glow Frog"]!, f.size[size]!);
      expect((await offersFor(db, [key]))[key]!.offers.map((o) => o.listing_id)).toEqual([any]);
    }
  });

  it("with nothing in stock, says where it was last seen and when it sold out", async () => {
    const key = lureKey(f.color["Blue Slice"]!, f.size["8 in"]!);
    const a = await f.add({ title: "Blue Slice 8", price: 8.99 });
    await confirm(a, "Blue Slice", "8 in", { available: false });
    await db.query("insert into public.price_history (listing_id, price, available, recorded_at) values ($1, 8.99, true, '2026-12-01T10:00:00Z'), ($1, 8.99, false, '2026-12-12T10:00:00Z')", [a]);
    const got = (await offersFor(db, [key]))[key]!;
    expect(got.offers.map((o) => [o.available, o.badge])).toEqual([[false, null]]);
    expect(got.last_seen).toEqual({ store: STORE, each: 8.99, canada: false, at: "2026-12-12T10:00:00.000Z" });
  });

  it("ignores a key that is not two ids, and asks for at most 40 lures", async () => {
    expect(await offersFor(db, ["nonsense", "'; drop table public.price_listings; --:"])).toEqual({});
    const key = lureKey(f.color["Green Slice"]!, f.size["8 in"]!);
    const a = await f.add({ title: "Green Slice 8" });
    await confirm(a, "Green Slice", "8 in");
    const many = [...Array.from({ length: 40 }, (_, i) => lureKey(`00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, null)), key];
    expect(await offersFor(db, many)).toEqual({});
  });

  it("price history: each day's lowest in-stock price over the last year, from the changes recorded", async () => {
    const key = lureKey(f.color["Green Slice"]!, f.size["8 in"]!);
    const a = await f.add({ title: "Green Slice 8", price: 7.5 }), b = await f.add({ title: "Green Slice 8 second", price: 12 });
    await confirm(a, "Green Slice", "8 in"); await confirm(b, "Green Slice", "8 in", { store: second });
    await db.query(
      `insert into public.price_history (listing_id, price, available, recorded_at) values
         ($1, 9, true, '2026-12-13T08:00:00Z'), ($1, 7.5, true, '2026-12-15T08:00:00Z'), ($2, 12, true, '2026-12-14T08:00:00Z')`, [a, b]);
    const days = await historyFor(db, key, NOW);
    expect(days).toHaveLength(365);
    expect(days.slice(-5)).toEqual([
      { day: "2026-12-12", low: null }, { day: "2026-12-13", low: 9 }, { day: "2026-12-14", low: 8.64 }, { day: "2026-12-15", low: 7.5 }, { day: "2026-12-16", low: 7.5 },
    ]);
    expect(await historyFor(db, "nonsense", NOW)).toEqual([]);
  });

  it("the outbound link: a confirmed listing's own store URL, counted; anything else is refused", async () => {
    const a = await f.add({ title: "Green Slice 8" }), unconfirmed = await f.add({ title: "Unmatched" }), elsewhere = await f.add({ title: "Points elsewhere" }), plain = await f.add({ title: "Not https" });
    await confirm(a, "Green Slice", "8 in"); await confirm(elsewhere, "Green Slice", "8 in"); await confirm(plain, "Green Slice", "8 in");
    await db.query("update public.price_listings set url = 'https://evil.example/products/v1' where id = $1", [elsewhere]);
    await db.query("update public.price_listings set url = $2 where id = $1", [plain, `http://${DOMAIN}/products/v1`]);
    const clicks = async (id: string) => (await db.query("select rank from public.price_clicks where listing_id = $1 order by id", [id])).rows.map((r) => r.rank);

    expect(await goTarget(db, a, 2, NOW)).toBe(`https://${DOMAIN}/products/v1`);
    expect(await goTarget(db, a, null, NOW)).toBe(`https://${DOMAIN}/products/v1`);
    expect(await clicks(a)).toEqual([2, null]);
    for (const id of [unconfirmed, elsewhere, plain, "not-an-id", "00000000-0000-4000-8000-000000000000"]) expect(await goTarget(db, id, 1, NOW)).toBeNull();
    expect(await clicks(unconfirmed)).toEqual([]); expect(await clicks(elsewhere)).toEqual([]);
    // A paused store's listing is refused too.
    await db.query("update public.price_stores set status = 'paused' where id = $1", [f.store]);
    expect(await goTarget(db, a, 1, NOW)).toBeNull();
  });

  it("names the stores, for the explaining agent's check", async () => {
    expect(await storeNames(db)).toEqual(expect.arrayContaining([STORE, "Second Test Tackle"]));
  });
});
