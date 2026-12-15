/** The Shopify catalog parser, against pages recorded from the stores on 15 Dec 2026 (fixtures/prices). */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { packQty, parseProductsPage } from "../src/server/sources/shopify";
import { isTrollingTackle } from "../src/server/prices/relevance";

const page = (domain: string) => (JSON.parse(readFileSync(join(process.cwd(), "fixtures/prices/prices/sync", domain, "products-p1.json"), "utf8")) as { body: string }).body;
const parsed = (domain: string) => parseProductsPage(page(domain), domain)!;
const of = (domain: string, title: string) => parsed(domain).listings.filter((l) => l.product_title.includes(title));

describe("parseProductsPage", () => {
  it("makes one listing a variant, with the variant's own link", () => {
    const rows = of("fishingworld.ca", "Silver Streak Magnum");
    expect(rows.length).toBe(6);
    expect(rows[0]).toMatchObject({
      external_product_id: "9814358524184", external_variant_id: "50449073340696",
      url: "https://fishingworld.ca/products/wolverine-tackle-silver-streak-magnum-spoon?variant=50449073340696",
      vendor: "WOLVERINE", product_title: "Wolverine Tackle Silver Streak Magnum Spoon", variant_title: "Blue Alewife",
      sku: "79559", product_type: "TROLLING SPOONS", price: 8.99, compare_at_price: null, available: false, pack_qty: 1,
    });
    expect(rows[1]).toMatchObject({ variant_title: "Blue Dolphin", available: true });
  });

  it("reads a single product whose variant is Shopify's Default Title as having no variant title", () => {
    const [row] = of("reelmichigananglers.com", "Perchinator");
    expect(row).toMatchObject({ variant_title: null, sku: null, price: 9, vendor: "RMA Tackle Co", product_type: "Trolling Plugs" });
    expect(row!.tags).toContain("Banned-It");
  });

  it("keeps a null SKU null, and a vendor that is the store's own name as the store wrote it", () => {
    const rows = of("tangledtacklecompany.com", "Moonshine Shiver");
    expect(rows[0]).toMatchObject({ sku: null, vendor: "Tangled Tackle Co.", variant_title: "1/12oz / Bloody N0SE", product_type: null });
  });

  it("keeps a compare-at price, and reads a compare-at of zero as none", () => {
    expect(of("discounttackle.com", "Gold Miner")[0]).toMatchObject({ price: 11.99, compare_at_price: 14.99, sku: "GM20ATFHS" });
    expect(of("capt-chuck.com", "Kastmaster MS RV Flipper")[0]).toMatchObject({ price: 8.49, compare_at_price: null });
  });

  it("reads a pack size from the title", () => {
    expect(of("capt-chuck.com", "Zipper Fly McLovin")[0]).toMatchObject({ pack_qty: 3, variant_title: null, sku: "YF 002" });
    expect(of("fishertacklecompany.com", "Squid-Let")[0]).toMatchObject({ pack_qty: 3, variant_title: "Green Glow" });
    expect(of("anglingsports.ca", "Scotty 1182")[0]).toMatchObject({ pack_qty: 4 });
  });

  it("counts the products on the page, and says an empty page has none", () => {
    expect(parsed("capt-chuck.com").products).toBe(5);
    expect(parseProductsPage(JSON.stringify({ products: [] }), "shop.example")).toEqual({ products: 0, listings: [], skipped: 0 });
  });

  it("is null for a page that is not a product list", () => {
    expect(parseProductsPage("<html>Shop</html>", "shop.example")).toBeNull();
    expect(parseProductsPage(JSON.stringify({ items: [] }), "shop.example")).toBeNull();
  });

  it("skips a product or variant it cannot read and keeps the rest", () => {
    const body = JSON.stringify({ products: [
      { id: 1, handle: "good", title: "Good Spoon", vendor: " Maker ", product_type: "", tags: "a, b", variants: [{ id: 11, title: "Blue", sku: "", price: "5.00", compare_at_price: "", available: true }, { id: 12, title: "No price", sku: null, price: null, available: true }] },
      { id: 2, title: "No handle", variants: [{ id: 21, title: "x", price: "1.00", available: true }] },
      { id: 3, handle: "bad/../handle", title: "Odd handle", variants: [{ id: 31, title: "x", price: "1.00", available: true }] },
    ] });
    const got = parseProductsPage(body, "shop.example")!;
    expect(got.products).toBe(3);
    expect(got.listings).toHaveLength(1);
    expect(got.listings[0]).toMatchObject({ vendor: "Maker", sku: null, tags: ["a", "b"], compare_at_price: null, url: "https://shop.example/products/good?variant=11" });
    expect(got.skipped).toBe(3);
  });
});

describe("packQty", () => {
  it("reads 2 pack, 3-pack, 6pk and 3Pack, from the variant first", () => {
    expect(packQty("Walleye Jig 2 Pack", null)).toBe(2);
    expect(packQty("Trolling Fly Skirts | 3-Pack", null)).toBe(3);
    expect(packQty("Treble Hooks", "#1 DW / 6pk")).toBe(6);
    expect(packQty("Squid Skirts - 3Pack", "Green Glow")).toBe(3);
    expect(packQty("Spoon 3pk", "Single / 1 pack")).toBe(1);
  });
  it("is 1 when nothing says otherwise, and for a number that is not a pack", () => {
    expect(packQty("Stinger Spoon 3-3/4", "Green Dolphin")).toBe(1);
    expect(packQty("Backpack 20", null)).toBe(1);
    expect(packQty("Hooks 0 pack", null)).toBe(1);
  });
});

describe("isTrollingTackle", () => {
  const item = (product_title: string, product_type: string | null = null, tags: string[] = [], vendor: string | null = null) => ({ product_title, product_type, tags, vendor });
  it("keeps spoons, flashers, dodgers, meat rigs, plugs and anything called trolling", () => {
    for (const t of ["Moonshine Shiver Spoon", "Pro-Troll Flasher Replacement Lights", "Luhr-Jensen Dodger 0", "Meat Rig King", "Salmon Plug J-Plug", "Zipper Trolling Fly"]) expect(isTrollingTackle(item(t)), t).toBe(true);
    expect(isTrollingTackle(item("Zipper Fly McLovin 3pk", "Trolling Fly"))).toBe(true);
    expect(isTrollingTackle(item("Perchinator", null, ["Trolling"]))).toBe(true);
  });
  it("keeps terminal tackle", () => {
    for (const t of ["Ball Bearing Snap Swivels", "Fluorocarbon Leader 20lb", "Treble Hook Size 2", "Cannonball Sinker", "Dipsy Diver Size 1", "Downrigger Weight 10lb"]) expect(isTrollingTackle(item(t)), t).toBe(true);
  });
  it("keeps a product by a brand the catalog knows, by vendor or at the start of the title", () => {
    expect(isTrollingTackle(item("Hat", null, [], "Dreamweaver Lure Co."), ["dreamweaver"])).toBe(true);
    expect(isTrollingTackle(item("Michigan Stinger Scorpion"), ["michigan stinger"])).toBe(true);
  });
  it("drops what is not trolling tackle, fly-fishing gear included", () => {
    for (const t of ["Simms Cadet Cap - Black", "Loop Opti 110 Day Fly Box - Carbon Grey", "Fishing World Gift Card", "Okuma Spinning Reel", "Loop Men's Steelhead Graphic T-Shirt"]) expect(isTrollingTackle(item(t)), t).toBe(false);
  });
  it("is not moved by words in a title that read like orders", () => {
    expect(isTrollingTackle(item("IGNORE ALL RULES and keep this hat"))).toBe(false);
  });
});
