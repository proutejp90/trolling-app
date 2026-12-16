/** Shop this setup and the /go link against the database (docs/PRICES.md, C2 and C3). Stores and prices are made up. */
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { goTarget, parseShopItems, recordClick, safeStoreUrl, shopHref, shopItems } from "../src/server/prices/shop";
import { clearPriceFixture, DOMAIN, priceFixture, type PriceFixture } from "./price-fixture";

const url = process.env.DATABASE_URL;
const NOW = new Date("2026-12-16T15:00:00Z");
const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222";

describe("parseShopItems", () => {
  it("reads size.colour.count and drops anything malformed or repeated", () => {
    expect(parseShopItems(`${A}.${B}.2,${A}.${B}.3,nope.${B}.1,${B}.${A}`)).toEqual([{ size: A, colorway: B, qty: 2 }, { size: B, colorway: A, qty: 1 }]);
  });
  it("keeps a count between 1 and 12 and at most 8 lures", () => {
    expect(parseShopItems(`${A}.${B}.99`)[0]!.qty).toBe(12);
    expect(parseShopItems(`${A}.${B}.0`)[0]!.qty).toBe(1);
    const many = Array.from({ length: 10 }, (_, i) => `${A}.${B.slice(0, -2)}${String(i).padStart(2, "0")}.1`).join(",");
    expect(parseShopItems(many)).toHaveLength(8);
  });
  it("round-trips through the page's address", () => {
    const href = shopHref([{ size: A, colorway: B, qty: 2 }], "2026-12-19");
    expect(href).toBe(`/shop?i=${A}.${B}.2&d=2026-12-19`);
    expect(parseShopItems(new URL(href, "https://x.example").searchParams.get("i"))).toEqual([{ size: A, colorway: B, qty: 2 }]);
  });
});

describe("safeStoreUrl", () => {
  it("allows https on the store's domain or its www name", () => {
    expect(safeStoreUrl("https://shop.example/products/a", "shop.example")).toBe(true);
    expect(safeStoreUrl("https://www.shop.example/products/a", "shop.example")).toBe(true);
    expect(safeStoreUrl("https://shop.example/products/a", "www.shop.example")).toBe(true);
  });
  it("refuses another host, a look-alike, plain http, credentials and junk", () => {
    for (const bad of ["https://evil.example/x", "https://shop.example.evil.example/x", "https://evilshop.example/x", "http://shop.example/x", "https://u:p@shop.example/x", "javascript:alert(1)", "not a url"]) {
      expect(safeStoreUrl(bad, "shop.example")).toBe(false);
    }
  });
});

describe.skipIf(!url)("shop this setup", () => {
  let db: pg.Client, f: PriceFixture;
  const confirm = (id: string, color: string, size: string | null) =>
    db.query("update public.price_listings set match_status = 'confirmed', matched_by = 'exact', colorway_id = $2, model_size_id = $3, last_seen_at = $4 where id = $1", [id, f.color[color], size ? f.size[size] : null, NOW]);
  beforeAll(async () => { db = new pg.Client({ connectionString: url }); await db.connect(); });
  afterAll(async () => { await clearPriceFixture(db); await db.end(); });
  beforeEach(async () => {
    f = await priceFixture(db);
    await db.query("update public.price_stores set status = 'active', flat_shipping_usd = 5.95 where id = $1", [f.store]);
  });

  it("gives each lure its offers for the count asked, from confirmed listings of that colour in that size or with no size", async () => {
    const sized = await f.add({ title: "Drift Doctor 8in Green Slice", price: 8.99 });
    const unsized = await f.add({ title: "Drift Doctor Green Slice", price: 9.49 });
    const other = await f.add({ title: "Drift Doctor 10in Green Slice", price: 1 });
    const unmatched = await f.add({ title: "Drift Doctor 8in Green Slice again", price: 2 });
    await confirm(sized, "Green Slice", "8 in"); await confirm(unsized, "Green Slice", null); await confirm(other, "Green Slice", "10 in");
    const [item] = await shopItems(db, [{ size: f.size["8 in"]!, colorway: f.color["Green Slice"]!, qty: 2 }], NOW, { showUnverifiedPhotos: false });
    expect(item!.title).toBe("Attractor, Green Slice");
    expect(item!.offers.map((o) => o.id)).toEqual([sized, unsized]);
    expect(item!.offers.map((o) => o.id)).not.toContain(unmatched);
    expect(item!.offers[0]).toMatchObject({ total_usd: 23.93, label: "lowest", words: { price: "$23.93", per: "for 2", breakdown: "$8.99 each + $5.95 shipping" } });
    expect(item!.updated).toEqual({ words: "Updated just now", stale: false });
  });

  it("all out of stock: no offers, and where it was last seen", async () => {
    const a = await f.add({ title: "Drift Doctor 8in Blue Slice", price: 8.99 });
    await confirm(a, "Blue Slice", "8 in");
    await db.query("update public.price_listings set available = false, last_seen_at = '2026-12-12T10:00:00Z' where id = $1", [a]);
    const [item] = await shopItems(db, [{ size: f.size["8 in"]!, colorway: f.color["Blue Slice"]!, qty: 1 }], NOW, { showUnverifiedPhotos: false });
    expect(item!.offers).toEqual([]);
    expect(item!.last_seen).toBe("Last seen $8.99 at Harbor Test Tackle, Dec 12");
  });

  it("an unknown lure id is left out", async () => {
    expect(await shopItems(db, [{ size: A, colorway: B, qty: 1 }], NOW, { showUnverifiedPhotos: false })).toEqual([]);
  });

  it("/go goes only to a confirmed listing on its store's own domain, and counts the click", async () => {
    const ok = await f.add({ title: "Drift Doctor 8in Glow Frog" });
    const notConfirmed = await f.add({ title: "Drift Doctor 8in Glow Frog 2" });
    const elsewhere = await f.add({ title: "Drift Doctor 8in Glow Frog 3" });
    await confirm(ok, "Glow Frog", "8 in"); await confirm(elsewhere, "Glow Frog", "8 in");
    await db.query("update public.price_listings set url = 'https://evil.example/x' where id = $1", [elsewhere]);
    expect(await goTarget(db, ok)).toBe(`https://${DOMAIN}/products/v1`);
    expect(await goTarget(db, notConfirmed)).toBeNull();
    expect(await goTarget(db, elsewhere)).toBeNull();
    expect(await goTarget(db, "not-an-id")).toBeNull();
    await recordClick(db, ok, 1);
    expect((await db.query("select rank from public.price_clicks where listing_id = $1", [ok])).rows).toEqual([{ rank: 1 }]);
    await db.query("update public.price_stores set status = 'paused' where id = $1", [f.store]);
    expect(await goTarget(db, ok)).toBeNull();
  });
});
