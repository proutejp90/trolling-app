import { describe, expect, it } from "vitest";
import { catalogStats, cleanDomain, parseCsv, probeStore, robotsDisallows, toCsv, USER_AGENT, type Got, type ProbeDeps } from "../src/server/prices/probe";

/** A made-up site: each URL answers from a list, one answer a call, the last one repeating. Nothing here touches the network. */
function site(answers: Record<string, Array<Partial<Got> | Error>>) {
  const calls: string[] = [];
  const sleeps: number[] = [];
  let now = 1_000_000;
  const deps: ProbeDeps = {
    get: async (url) => {
      calls.push(url);
      const list = answers[url];
      if (!list) return { status: 404, body: "", headers: {} };
      const a = list.length > 1 ? list.shift()! : list[0]!;
      if (a instanceof Error) throw a;
      return { status: 200, body: "", headers: {}, ...a };
    },
    sleep: async (ms) => { sleeps.push(ms); now += ms; },
    clock: () => now,
  };
  return { deps, calls, sleeps };
}

const SHOPIFY_ROBOTS = `# we use Shopify as our ecommerce platform
User-agent: *
Disallow: /admin
Disallow: /cart
Disallow: /collections/*sort_by*
Disallow: /collections/*+*
Disallow: /collections/*%2B*
Disallow: /*/collections/*sort_by*
Disallow: /search
Sitemap: https://shop.example/sitemap.xml

User-agent: Nutch
Disallow: /
`;

const product = (vendor: string, skus: Array<string | null>) => ({ title: "Spoon", vendor, variants: skus.map((sku) => ({ sku })) });
const json = (v: unknown): Partial<Got> => ({ status: 200, body: JSON.stringify(v) });

describe("cleanDomain", () => {
  it("lowercases a bare host and strips a scheme, a path and spaces", () => {
    expect(cleanDomain(" Shop.Example ")).toBe("shop.example");
    expect(cleanDomain("https://shop.example/collections/all")).toBe("shop.example");
  });
  it("is null for an empty cell and for anything that is not a host name", () => {
    expect(cleanDomain("")).toBeNull();
    expect(cleanDomain("   ")).toBeNull();
    expect(cleanDomain("not a domain")).toBeNull();
    expect(cleanDomain("shop.example:8443")).toBeNull();
    expect(cleanDomain("user@shop.example")).toBeNull();
  });
});

describe("parseCsv and toCsv", () => {
  it("reads quoted cells with commas, quotes and line breaks", () => {
    expect(parseCsv('name,domain\r\n"Chuck\'s, Inc.",capt.example\n"He said ""hi""",\n')).toEqual([
      ["name", "domain"], ["Chuck's, Inc.", "capt.example"], ['He said "hi"', ""],
    ]);
  });
  it("writes what it reads", () => {
    const rows = [["name", "notes"], ["A, B", 'say "x"\nnext']];
    expect(parseCsv(toCsv(rows))).toEqual(rows);
  });
});

describe("robotsDisallows", () => {
  it("lets Shopify's own robots.txt through: its collection rules are about sorted and combined pages", () => {
    expect(robotsDisallows(SHOPIFY_ROBOTS)).toBe(false);
  });
  it("is true when everything is closed to all agents", () => {
    expect(robotsDisallows("User-agent: *\nDisallow: /\n")).toBe(true);
  });
  it("is true for /products.json or /collections on their own", () => {
    expect(robotsDisallows("User-agent: *\nDisallow: /products.json\n")).toBe(true);
    expect(robotsDisallows("User-agent: *\nDisallow: /collections\n")).toBe(true);
    expect(robotsDisallows("User-agent: *\nDisallow: /*.json\n")).toBe(true);
  });
  it("ignores a rule written for some other robot", () => {
    expect(robotsDisallows("User-agent: Nutch\nDisallow: /\n\nUser-agent: *\nDisallow: /cart\n")).toBe(false);
  });
  it("obeys a group that names this robot", () => {
    expect(robotsDisallows("User-agent: *\nDisallow: /cart\n\nUser-agent: WaypointPriceBot\nDisallow: /\n")).toBe(true);
  });
  it("lets a longer Allow win over a shorter Disallow", () => {
    expect(robotsDisallows("User-agent: *\nDisallow: /\nAllow: /products.json\nAllow: /collections\n")).toBe(false);
  });
  it("is false for an empty file and an empty Disallow", () => {
    expect(robotsDisallows("")).toBe(false);
    expect(robotsDisallows("User-agent: *\nDisallow:\n")).toBe(false);
  });
});

describe("catalogStats", () => {
  it("counts products, the share of variants with a SKU, and whether the vendor is the store", () => {
    const s = catalogStats([product("Capt. Chuck's", ["A1", null, ""]), product("capt chucks", ["B2"]), product("Moonshine", ["C3", "C4"])], "Capt Chucks");
    expect(s.sample_product_count).toBe("3");
    expect(s.sku_fill_rate).toBe("0.67");
    expect(s.vendor_is_store_name).toBe("true");
  });
  it("reads a name with a second name or a town in brackets as either name", () => {
    expect(catalogStats([product("RMA Tackle Co", ["a"])], "Reel Michigan Anglers (RMA Tackle Co)").vendor_is_store_name).toBe("true");
    expect(catalogStats([product("Captain Chuck's II", ["a"])], "Captain Chuck's II (Ludington MI)").vendor_is_store_name).toBe("true");
    expect(catalogStats([product("Ludington", ["a"])], "Moonshine (Ludington MI)").vendor_is_store_name).toBe("false");
  });
  it("says false when most vendors are brands, and leaves the rate empty with no variants", () => {
    expect(catalogStats([product("Moonshine", ["a"]), product("Dreamweaver", ["b"]), product("Shop", ["c"])], "Shop").vendor_is_store_name).toBe("false");
    expect(catalogStats([], "Shop")).toEqual({ sample_product_count: "0", sku_fill_rate: "", vendor_is_store_name: "" });
  });
});

describe("probeStore", () => {
  const store = { name: "Shop", domain: "shop.example" };
  const u = (path: string) => `https://shop.example${path}`;

  it("writes no_domain for an empty domain and fetches nothing", async () => {
    const s = site({});
    const row = await probeStore({ name: "Shop", domain: " " }, s.deps);
    expect(row.result).toBe("no_domain");
    expect(s.calls).toEqual([]);
  });

  it("stops at robots.txt when it closes the catalog", async () => {
    const s = site({ [u("/robots.txt")]: [{ body: "User-agent: *\nDisallow: /\n" }] });
    const row = await probeStore(store, s.deps);
    expect(row.result).toBe("robots_disallow");
    expect(s.calls).toEqual([u("/robots.txt")]);
  });

  it("passes a Shopify store and reads its currency, counts and vendor", async () => {
    const s = site({
      [u("/robots.txt")]: [{ body: SHOPIFY_ROBOTS }],
      [u("/products.json?limit=1")]: [json({ products: [product("Shop", ["x"])] })],
      [u("/meta.json")]: [json({ name: "Shop", currency: "USD" })],
      [u("/products.json?limit=250")]: [json({ products: [product("Shop", ["a", "b"]), product("Shop", [null, "c"])] })],
    });
    const row = await probeStore(store, s.deps);
    expect(row).toMatchObject({
      name: "Shop", domain: "shop.example", result: "pass", http_status: "200", currency: "USD",
      sample_product_count: "2", sku_fill_rate: "0.75", vendor_is_store_name: "true",
    });
    expect(row.checked_at).toMatch(/^\d{4}-\d\d-\d\dT/);
    expect(s.calls).toEqual([u("/robots.txt"), u("/products.json?limit=1"), u("/meta.json"), u("/products.json?limit=250")]);
  });

  it("waits a second between requests to one domain", async () => {
    const s = site({
      [u("/robots.txt")]: [{ body: "" }],
      [u("/products.json?limit=1")]: [json({ products: [] })],
      [u("/meta.json")]: [json({})],
      [u("/products.json?limit=250")]: [json({ products: [] })],
    });
    await probeStore(store, s.deps);
    expect(s.sleeps).toEqual([1000, 1000, 1000]);
  });

  it("carries on without robots.txt when the site has none", async () => {
    const s = site({ [u("/products.json?limit=1")]: [json({ products: [] })] });
    expect((await probeStore(store, s.deps)).result).toBe("pass");
  });

  it("is not_shopify on a 404, and on a page that is not a product list", async () => {
    const a = site({ [u("/robots.txt")]: [{ body: "" }] });
    const row = await probeStore(store, a.deps);
    expect(row).toMatchObject({ result: "not_shopify", http_status: "404" });
    const b = site({ [u("/robots.txt")]: [{ body: "" }], [u("/products.json?limit=1")]: [{ body: "<html>Shop</html>" }] });
    expect((await probeStore(store, b.deps)).result).toBe("not_shopify");
    const c = site({ [u("/robots.txt")]: [{ body: "" }], [u("/products.json?limit=1")]: [json({ items: [] })] });
    expect((await probeStore(store, c.deps)).result).toBe("not_shopify");
  });

  it("is blocked on a 401 or 403 and asks only once", async () => {
    for (const status of [401, 403]) {
      const s = site({ [u("/robots.txt")]: [{ body: "" }], [u("/products.json?limit=1")]: [{ status }] });
      const row = await probeStore(store, s.deps);
      expect(row).toMatchObject({ result: "blocked", http_status: String(status) });
      expect(s.calls).toEqual([u("/robots.txt"), u("/products.json?limit=1")]);
    }
  });

  it("is blocked when robots.txt itself is refused, and goes no further", async () => {
    const s = site({ [u("/robots.txt")]: [{ status: 403 }] });
    expect((await probeStore(store, s.deps)).result).toBe("blocked");
    expect(s.calls).toEqual([u("/robots.txt")]);
  });

  it("waits 30 seconds after a 429 or 430 and tries once more", async () => {
    for (const status of [429, 430]) {
      const s = site({ [u("/robots.txt")]: [{ body: "" }], [u("/products.json?limit=1")]: [{ status }, json({ products: [] })] });
      expect((await probeStore(store, s.deps)).result).toBe("pass");
      expect(s.sleeps).toContain(30_000);
      expect(s.calls.filter((c) => c === u("/products.json?limit=1"))).toHaveLength(2);
    }
  });

  it("is an error when the second try is limited too", async () => {
    const s = site({ [u("/robots.txt")]: [{ body: "" }], [u("/products.json?limit=1")]: [{ status: 429 }] });
    const row = await probeStore(store, s.deps);
    expect(row).toMatchObject({ result: "error", http_status: "429" });
    expect(s.calls.filter((c) => c === u("/products.json?limit=1"))).toHaveLength(2);
  });

  it("does not follow a redirect to another domain: an error, with the target in notes", async () => {
    const s = site({ [u("/robots.txt")]: [{ body: "" }], [u("/products.json?limit=1")]: [{ status: 301, headers: { location: "https://other.example/products.json?limit=1" } }] });
    const row = await probeStore(store, s.deps);
    expect(row.result).toBe("error");
    expect(row.notes).toContain("other.example");
    expect(s.calls.some((c) => c.includes("other.example"))).toBe(false);
  });

  it("follows a redirect between the bare domain and its www name", async () => {
    const s = site({
      [u("/robots.txt")]: [{ status: 301, headers: { location: "https://www.shop.example/robots.txt" } }],
      "https://www.shop.example/robots.txt": [{ body: "" }],
      [u("/products.json?limit=1")]: [{ status: 302, headers: { location: "/products.json?limit=1&x=1" } }],
      [u("/products.json?limit=1&x=1")]: [json({ products: [] })],
    });
    expect((await probeStore(store, s.deps)).result).toBe("pass");
  });

  it("is an error when the site does not answer", async () => {
    const s = site({ [u("/robots.txt")]: [new Error("The operation was aborted due to timeout")] });
    const row = await probeStore(store, s.deps);
    expect(row.result).toBe("error");
    expect(row.notes).toContain("timeout");
  });

  it("still passes when the 250-product sample fails, and says so", async () => {
    const s = site({
      [u("/robots.txt")]: [{ body: "" }],
      [u("/products.json?limit=1")]: [json({ products: [] })],
      [u("/products.json?limit=250")]: [{ status: 500 }],
    });
    const row = await probeStore(store, s.deps);
    expect(row.result).toBe("pass");
    expect(row.sample_product_count).toBe("");
    expect(row.notes).toContain("500");
  });

  it("notes a store that answers with Shopify's headers and is blocked all the same", async () => {
    const s = site({ [u("/robots.txt")]: [{ body: "", headers: { "x-shopid": "123" } }], [u("/products.json?limit=1")]: [{ status: 403 }] });
    const row = await probeStore(store, s.deps);
    expect(row.result).toBe("blocked");
    expect(row.notes).toContain("Shopify's headers");
    expect(row).not.toHaveProperty("is_shopify");
  });

  it("does not fetch a store the list already calls BigCommerce or custom", async () => {
    for (const platform of ["bigcommerce", "custom", " BigCommerce "]) {
      const s = site({ [u("/products.json?limit=1")]: [json({ products: [] })] });
      const row = await probeStore({ ...store, platform }, s.deps);
      expect(row.result).toBe("not_shopify");
      expect(row.notes).toContain("not fetched");
      expect(s.calls).toEqual([]);
    }
  });

  it("probes a store the list calls shopify or unknown", async () => {
    for (const platform of ["shopify", "unknown", ""]) {
      const s = site({ [u("/products.json?limit=1")]: [json({ products: [] })] });
      expect((await probeStore({ ...store, platform }, s.deps)).result).toBe("pass");
    }
  });
});

describe("the robot's name", () => {
  it("is the one the owner gave", () => {
    expect(USER_AGENT).toBe("WaypointPriceBot/1.0 (+https://waypointtrolling.com/bot)");
  });
});
