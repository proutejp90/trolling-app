/**
 * Shop this setup (docs/PRICES.md, C2 to C6): the page's states, the rows' grid, the /go link, the history sheet, and
 * that nothing on the angler's side calls a store. Made-up maker, stores and prices; no store is called.
 */
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { clearPriceFixture, DOMAIN, priceFixture, type PriceFixture } from "../tests/price-fixture";
import { answerHome } from "./answer-home";

const NOW = "2026-10-14T14:00:00Z";
const EXTRA = [
  { name: "Lakeside Test Outfitters", domain: "lakeside-test.example" },
  { name: "Pier Test Bait", domain: "pier-test.example" },
  { name: "Inland Test Supply", domain: "inland-test.example" },
] as const;
const STORE_HOSTS = [DOMAIN, ...EXTRA.map((s) => s.domain)];
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOT_DIR) return;
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage: true });
};

test.describe.configure({ mode: "serial" });

test.describe("shop this setup", () => {
  let db: pg.Client, f: PriceFixture, href = "";
  const lead: Record<string, string> = {};

  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/conditions" });
    await db.connect();
    await db.query("delete from public.price_stores where domain = any($1)", [EXTRA.map((s) => s.domain)]);
    f = await priceFixture(db);
    await db.query("update public.price_stores set status = 'active' where id = $1", [f.store]);
    const stores = [f.store];
    for (const s of EXTRA) stores.push((await db.query("insert into public.price_stores (name, domain) values ($1, $2) returning id", [s.name, s.domain])).rows[0].id);
    const listing = async (store: string, color: string, price: number, opts: { available?: boolean; was?: number; seen?: string } = {}) => (await db.query(
      `insert into public.price_listings (store_id, external_product_id, external_variant_id, url, product_title, price, compare_at_price, available, match_status, matched_by, colorway_id, model_size_id, last_seen_at)
       values ($1, $2, $2, $3, $4, $5, $6, $7, 'confirmed', 'exact', $8, $9, $10) returning id`,
      [store, `${color}-${price}-${store}`, `https://${STORE_HOSTS[stores.indexOf(store)]}/products/${color.replace(/ /g, "-").toLowerCase()}`, `Drift Doctor 8in ${color}`, price, opts.was ?? null, opts.available ?? true, f.color[color], f.size["8 in"], opts.seen ?? NOW])).rows[0].id as string;
    // Green Slice at four stores. Inland is the cheapest; Harbor has the price history.
    const harbor = await listing(stores[0]!, "Green Slice", 8.99);
    const lakeside = await listing(stores[1]!, "Green Slice", 10.49, { was: 12.99 });
    const pier = await listing(stores[2]!, "Green Slice", 7.99);
    lead.green = await listing(stores[3]!, "Green Slice", 6.99);
    // The other three were first seen on Oct 13, which is their first history row.
    for (const [id, price] of [[lakeside, 10.49], [pier, 7.99], [lead.green, 6.99]] as const) {
      await db.query("insert into public.price_history (listing_id, price, available, recorded_at) values ($1, $2, true, '2026-10-13T10:00:00Z')", [id, price]);
    }
    // Harbor's history from Oct 2: $7.49 for four days, then $8.99; from Oct 13 Inland's $6.99 is the low. By Oct 14
    // (the server's fixed day) that is 13 days averaging $8.22, and $6.99 is a good price.
    for (let d = 0; d < 12; d++) {
      await db.query("insert into public.price_history (listing_id, price, available, recorded_at) values ($1, $2, true, $3)", [harbor, d < 4 ? 7.49 : 8.99, `2026-10-${String(d + 2).padStart(2, "0")}T10:00:00Z`]);
    }
    // Glow Frog: out of stock everywhere. Blue Slice: no store at all.
    await listing(stores[0]!, "Glow Frog", 9.25, { available: false, seen: "2026-10-12T09:00:00Z" });
    href = `/shop?i=${f.size["8 in"]}.${f.color["Green Slice"]}.2,${f.size["8 in"]}.${f.color["Glow Frog"]}.2,${f.size["8 in"]}.${f.color["Blue Slice"]}.2&d=2026-10-17`;
  });
  test.afterAll(async () => {
    await db.query("delete from public.price_stores where domain = any($1)", [EXTRA.map((s) => s.domain)]);
    await clearPriceFixture(db);
    await db.end();
  });

  const open = async (page: Page, width = 390, theme = "night") => {
    await page.setViewportSize({ width, height: 844 });
    await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
    await page.clock.setFixedTime(new Date(NOW));
    await page.goto(href);
    await expect(page.locator("[data-shop-item]")).toHaveCount(3);
  };

  test("each lure's card: the lowest price leads, the rest open in place, and nothing is added across lures", async ({ page }) => {
    const hosts: string[] = [];
    page.on("request", (r) => hosts.push(new URL(r.url()).hostname));
    await open(page);
    await expect(page.getByRole("heading", { level: 1, name: "Shop this setup" })).toBeVisible();
    await expect(page.getByText("Sat, Oct 17 · 3 lures, 2 of each")).toBeVisible();
    const green = page.locator(`[data-shop-item="${f.color["Green Slice"]}"]`);
    const first = green.locator("[data-rank='1']");
    await expect(first).toHaveAttribute("href", `/go/${lead.green}?r=1`);
    await expect(first).toHaveAttribute("target", "_blank");
    await expect(first).toHaveAttribute("rel", "noopener sponsored");
    await expect(first).toHaveAttribute("aria-label", "Inland Test Supply, 13 dollars 98 cents for 2 before shipping, in stock, lowest price, opens store in new tab.");
    await expect(first.getByText("Lowest price")).toBeVisible();
    await expect(first.locator("[data-price]")).toHaveText("$13.98");
    // Three more stores, cheapest first. No row says anything about shipping.
    await green.getByRole("button", { name: "3 more stores" }).click();
    await expect(green.locator("[data-rank]")).toHaveCount(4);
    expect(await green.locator("[data-rank] [data-price]").allTextContents()).toEqual(["$13.98", "$15.98", "$17.98", "$20.98"]);
    await expect(green.locator("[data-rank]").filter({ hasText: /shipping/i })).toHaveCount(0);
    await expect(page.getByText(/don't include shipping/)).toBeVisible();
    // Every price in the card shares one right edge.
    const rights = await green.locator("[data-rank] [data-price]").evaluateAll((all) => all.map((el) => Math.round(el.getBoundingClientRect().right)));
    expect(new Set(rights).size).toBe(1);
    // Never a setup total.
    await expect(page.getByText(/setup total|for all \d+ lures/i)).toHaveCount(0);
    // States: out of stock everywhere, and no store tracked.
    await expect(page.locator(`[data-shop-item="${f.color["Glow Frog"]}"] [data-shop-none]`)).toHaveText(/Out of stock at tracked storesLast seen \$9\.25 at Harbor Test Tackle, Oct 12/);
    await expect(page.locator(`[data-shop-item="${f.color["Blue Slice"]}"] [data-shop-none]`)).toHaveText("No stores tracked for this lure yet.");
    await shot(page, "shop-night");
    // The page and its data come from this app alone: no request goes to a store.
    expect(hosts.filter((h) => STORE_HOSTS.some((s) => h === s || h.endsWith(`.${s}`)))).toEqual([]);
  });

  test("at 360 wide no offer row wraps past its lines and no price is cut off", async ({ page }) => {
    await open(page, 360);
    const green = page.locator(`[data-shop-item="${f.color["Green Slice"]}"]`);
    await green.getByRole("button", { name: /more stores/ }).click();
    for (const row of await green.locator("[data-rank]").all()) {
      const fits = await row.evaluate((el) => {
        const price = el.querySelector("[data-price]") as HTMLElement, store = el.querySelector(".shop-offer-store") as HTMLElement;
        return { price: price.scrollWidth <= price.clientWidth + 1, store: store.getBoundingClientRect().height <= 24 };
      });
      expect(fits).toEqual({ price: true, store: true });
    }
  });

  test("a card is as tall loading as loaded", async ({ page }) => {
    let release: () => void = () => {};
    const held = new Promise<void>((r) => { release = r; });
    await page.route("**/api/prices/shop**", async (route) => { await held; await route.continue(); });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(href);
    const skeleton = page.locator("[data-shop-skeleton]").first();
    await expect(skeleton).toBeVisible();
    const before = (await skeleton.boundingBox())!.height;
    release();
    const card = page.locator(`[data-shop-item="${f.color["Green Slice"]}"]`);
    await expect(card).toBeVisible();
    expect(Math.abs((await card.boundingBox())!.height - before)).toBeLessThanOrEqual(2);
  });

  test("an error says so with Retry, and Retry loads", async ({ page }) => {
    let fail = true;
    await page.route("**/api/prices/shop**", (route) => (fail ? route.fulfill({ status: 500, body: "{}" }) : route.continue()));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(href);
    await expect(page.locator("[data-shop-error]")).toContainText("Couldn't load prices.");
    fail = false;
    await page.getByRole("button", { name: "Retry" }).click();
    await expect(page.locator("[data-shop-item]")).toHaveCount(3);
  });

  test("the verdict opens the price history: three cells, one line, and the chart with its table", async ({ page }) => {
    await open(page);
    const green = page.locator(`[data-shop-item="${f.color["Green Slice"]}"]`);
    await green.getByRole("button", { name: /Good price\. See the price history/ }).click();
    const sheet = page.getByRole("dialog", { name: /Price history/ });
    await expect(sheet.getByText("Good price. Within 5% of the 90-day low.")).toBeVisible();
    await expect(sheet.locator("dd")).toHaveText(["$6.99", "$6.99", "$8.22"]);
    await expect(sheet.getByText("Show as a table")).toBeVisible();
    await shot(page, "shop-history-night");
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
  });

  test("/go counts the click and sends the angler to the store; a listing that isn't confirmed is a 404", async ({ request }) => {
    const before = Number((await db.query("select count(*) from public.price_clicks where listing_id = $1", [lead.green])).rows[0].count);
    const res = await request.get(`/go/${lead.green}?r=1`, { maxRedirects: 0 });
    expect(res.status()).toBe(302);
    expect(res.headers().location).toBe("https://inland-test.example/products/green-slice");
    expect(Number((await db.query("select count(*) from public.price_clicks where listing_id = $1", [lead.green])).rows[0].count)).toBe(before + 1);
    const pending = await f.add({ title: "Drift Doctor 8in Green Slice, not yet matched" });
    expect((await request.get(`/go/${pending}`, { maxRedirects: 0 })).status()).toBe(404);
  });

  for (const theme of ["day", "red"]) {
    test(`reads in ${theme}`, async ({ page }) => {
      await open(page, 390, theme);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await shot(page, `shop-${theme}`);
    });
  }

  test("a planned day on Home ends its answer card with Shop this setup; today does not", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.setFixedTime(new Date(NOW));
    await page.goto("/");
    await page.getByLabel("Port", { exact: true }).selectOption("Muskegon");
    await page.getByRole("button", { name: "Get setup" }).click();
    await answerHome(page);
    await expect(page.locator("[data-shop-row]")).toHaveCount(0);
    await page.locator("[data-port-button]").click();
    await page.getByRole("dialog", { name: "Port and day" }).getByRole("button", { name: "Tomorrow" }).click();
    await page.getByRole("dialog", { name: "Port and day" }).getByRole("button", { name: "Done" }).click();
    // Today's card is still on screen until tomorrow's answer arrives: wait for the day to change first.
    await expect(page.locator("[data-date-line]")).not.toHaveText(/^Today/);
    await answerHome(page);
    const row = page.locator("[data-shop-row]");
    await expect(row).toBeVisible({ timeout: 15_000 });
    await expect(row).toHaveAttribute("href", /^\/shop\?i=[0-9a-f-]{36}\.[0-9a-f-]{36}\.\d+/);
    await expect(row).toHaveAttribute("href", /&d=2026-10-15$/);
    await expect(row).not.toContainText("$");
    await shot(page, "home-planned-shop-row");
    await row.click();
    await expect(page.getByRole("heading", { level: 1, name: "Shop this setup" })).toBeVisible();
    await expect(page.getByText(/^Thu, Oct 15 · /)).toBeVisible();
  });
});
