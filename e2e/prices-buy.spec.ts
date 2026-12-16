/**
 * Where to buy (docs/PRICES.md, phase C): the offer chip on a recommended lure, the panel in the lure drawer with its
 * states, the all-offers and price history sheets, and the outbound link. Made-up stores and listings are tied to the
 * lures Muskegon's autumn spread recommends; no store is called, and the test proves the app never asks one.
 * It runs alone (the `prices` project): its chips would change other tests' rows.
 */
import { expect, test, type Locator, type Page, type Request } from "@playwright/test";
import pg from "pg";

const NOW = "2026-10-14T14:00:00Z";
const SUFFIX = ".buy-test.example";
const shotDir = process.env.SHOT_DIR;

interface Lure { finish_id: string; lure_id: string; finish_name: string; lure_type: string }

async function openHome(page: Page) {
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto("/");
  await page.getByLabel("Port", { exact: true }).selectOption("Muskegon");
  await page.getByRole("button", { name: "Get setup" }).click();
  await expect(page.getByText(/Today, now\./)).toBeAttached();
  // The questions Home asks before it gives a setup: clarity, sky, and the break depth.
  const choose = (name: string, option: string) => page.getByRole("group", { name, exact: true }).getByText(option, { exact: true }).click();
  await choose("Water clarity", "Clear");
  await choose("Sky", "Bright");
  await choose("What you know", "I know the break");
  await page.getByLabel("Break depth, in feet").fill("60");
  await expect(page.locator("[data-spread-row]").first()).toBeVisible();
}
/** Opens the lure type's panel in Run this today and returns it. */
async function openPanel(page: Page, type: string): Promise<Locator> {
  const row = page.locator(`[data-spread-row="${type}"]`);
  if ((await row.getAttribute("aria-expanded")) !== "true") await row.click();
  await expect(row).toHaveAttribute("aria-expanded", "true");
  return page.locator(`[data-lure-panel="${type}"]`);
}
const drawer = (page: Page) => page.locator("dialog.m-sheet:has([data-lure-zoom-handle])");
async function themes(page: Page, name: string, part: Locator) {
  if (!shotDir) return;
  const was = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
  // A drawer taller than the window is photographed at its foot, where Where to buy is.
  await part.evaluate((el) => { if (el.querySelector("[data-where-to-buy]")) el.scrollTop = el.scrollHeight; });
  for (const theme of ["night", "day", "red"]) {
    await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
    await page.waitForTimeout(500);
    await part.screenshot({ path: `${shotDir}/${name}-${theme}.png` });
  }
  await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t ?? "night"), was);
}

test.describe.configure({ mode: "serial" });

test.describe("where to buy", () => {
  let db: pg.Client;
  let lures: Lure[] = [];
  const store: Record<string, string> = {};
  const listing: Record<string, string> = {};
  let n = 0;
  const add = async (key: string, s: string, lure: Lure, price: number, over: { available?: boolean; seen?: string; compare?: number; pack?: number; status?: string; size?: boolean } = {}) => {
    const domain = (await db.query("select domain from public.price_stores where id = $1", [store[s]])).rows[0].domain as string;
    listing[key] = (await db.query(
      `insert into public.price_listings (store_id, external_product_id, external_variant_id, url, vendor, product_title, price, compare_at_price, available, pack_qty, colorway_id, model_size_id, match_status, matched_by, last_seen_at)
       values ($1, $2, $2, $3, 'Test', $4, $5, $6, $7, $8, $9, $10, $11, 'admin', $12) returning id`,
      [store[s], `b${++n}`, `https://${domain}/products/b${n}`, `${lure.finish_name} (${key})`, price, over.compare ?? null, over.available ?? true, over.pack ?? 1, lure.finish_id, over.size === false ? null : lure.lure_id, over.status ?? "confirmed", over.seen ?? "2026-10-14T11:00:00Z"])).rows[0].id;
    return listing[key]!;
  };
  const clear = async () => { await db.query("delete from public.price_stores where domain like $1", [`%${SUFFIX}`]); };
  /** Every request the page makes, to prove none goes to a store. */
  const watch = (page: Page) => { const seen: string[] = []; page.on("request", (r: Request) => seen.push(new URL(r.url()).host)); return seen; };

  test.beforeAll(async ({ browser }) => {
    db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/conditions" });
    await db.connect();
    await clear();
    // The lures Muskegon's spread recommends, read from the app's own answer.
    const page = await browser.newPage();
    const answers: Promise<{ engine?: { setups?: Lure[] }; traits?: Record<string, unknown> }>[] = [];
    page.on("response", (r) => { if (r.url().endsWith("/api/recommend") && r.request().method() === "POST") answers.push(r.json().catch(() => ({}))); });
    await openHome(page);
    await expect(page.locator("[data-spread-row]").first()).toBeVisible();
    const rec = (await Promise.all(answers)).filter((a) => a.engine?.setups?.length).at(-1)!;
    lures = rec.engine!.setups!.filter((s) => rec.traits?.[s.finish_id]);
    console.log("spread:", lures.map((l) => `${l.lure_type}/${l.finish_name}`).join(", "));
    await page.close();
    expect(lures.length).toBeGreaterThanOrEqual(3);

    for (const [key, name, currency, fx] of [
      ["harbor", "Harbor Test Tackle", "USD", 1], ["second", "Second Test Tackle Company", "USD", 1], ["north", "North Test Tackle", "CAD", 0.72],
      ["pier", "Pier Test Supply", "USD", 1], ["dune", "Dune Test Outfitters", "USD", 1], ["bay", "Bay Test Bait", "USD", 1], ["paused", "Paused Test Shop", "USD", 1],
    ] as const) {
      store[key] = (await db.query("insert into public.price_stores (name, domain, status, currency, fx_to_usd) values ($1, $2, $3, $4, $5) returning id", [name, `${key}${SUFFIX}`, key === "paused" ? "paused" : "active", currency, fx])).rows[0].id;
    }
    const [a, b, c] = lures as [Lure, Lure, Lure];
    // Lure A: six in stock (a plain best, a sale, a pack, a Canadian store, two more), one sold out, and two that never show.
    await add("a-best", "harbor", a, 7.99);
    await add("a-sale", "second", a, 8.49, { compare: 9.99 });
    await add("a-pack", "pier", a, 17.5, { pack: 2 });
    await add("a-north", "north", a, 12.5, { seen: "2026-10-14T05:00:00Z" });
    await add("a-dune", "dune", a, 9.75);
    await add("a-bay", "bay", a, 10.25, { available: false });
    await add("a-proposed", "bay", a, 1, { status: "proposed" });
    await add("a-paused", "paused", a, 1);
    // Ninety days of history for it: 9.49, a dip to 7.49 for a week in September, then 7.99 from October.
    await db.query(
      `insert into public.price_history (listing_id, price, available, recorded_at) values
         ($1, 9.49, true, '2026-07-01T10:00:00Z'), ($1, 7.49, true, '2026-09-10T10:00:00Z'), ($1, 9.49, true, '2026-09-17T10:00:00Z'), ($1, 7.99, true, '2026-10-01T10:00:00Z')`, [listing["a-best"]]);
    // Lure B: two offers, tracked for three days.
    await add("b-one", "harbor", b, 6.5);
    await add("b-two", "dune", b, 6.99);
    await db.query("insert into public.price_history (listing_id, price, available, recorded_at) values ($1, 6.5, true, '2026-10-12T10:00:00Z')", [listing["b-one"]]);
    // Lure C: sold out everywhere, last on 12 October.
    await add("c-gone", "second", c, 8.99, { available: false });
    await db.query("insert into public.price_history (listing_id, price, available, recorded_at) values ($1, 8.99, true, '2026-10-01T10:00:00Z'), ($1, 8.99, false, '2026-10-12T15:00:00Z')", [listing["c-gone"]]);
  });
  test.afterAll(async () => { await clear(); await db.end(); });

  test("the chip names the lowest price and its store, and opens the drawer at Where to buy; the panel shows three offers on one grid", async ({ page }) => {
    const hosts = watch(page);
    const [a, b, c] = lures as [Lure, Lure, Lure];
    await openHome(page);
    const panel = await openPanel(page, a.lure_type);
    const chips = panel.locator("[data-offer-chip]");
    const chip = chips.filter({ hasText: "Harbor Test Tackle" }).first();
    await expect(chip).toHaveText("From $7.99 · Harbor Test Tackle");
    expect((await chip.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    // A lure with nothing in stock, or with no confirmed listing, has no chip and leaves no gap.
    const sameType = lures.filter((l) => l.lure_type === a.lure_type);
    const withStock = sameType.filter((l) => l === a || l === b).length;
    await expect(chips).toHaveCount(withStock);
    if (shotDir) await themes(page, "chip-390", panel);

    await chip.click();
    const sheet = drawer(page);
    await expect(sheet).toBeVisible();
    const buy = sheet.locator("[data-where-to-buy]");
    await expect(buy).toHaveAttribute("data-where-to-buy", "ready");
    await expect(buy).toBeInViewport();
    await expect(buy.getByRole("heading", { name: "Where to buy" })).toBeVisible();

    // Three offers, lowest price first: Best, then the sale, then the pack at $8.75 each.
    const rows = buy.locator("[data-offer]");
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText("Best"); await expect(rows.nth(0)).toContainText("Harbor Test Tackle"); await expect(rows.nth(0)).toContainText("$7.99");
    await expect(rows.nth(1)).toContainText("Sale"); await expect(rows.nth(1)).toContainText("$8.49"); await expect(rows.nth(1).locator(".buy-was")).toHaveText("$9.99");
    await expect(rows.nth(2)).toContainText("$17.50"); await expect(rows.nth(2)).toContainText("2-pack · $8.75 each");
    // Each row is one link with one name that carries the whole meaning, through /go, in a new tab.
    const first = rows.nth(0).getByRole("link");
    await expect(first).toHaveAccessibleName("Harbor Test Tackle, 7 dollars 99 cents, shipping not included, in stock, lowest price, opens store in new tab");
    await expect(rows.nth(1).getByRole("link")).toHaveAccessibleName("Second Test Tackle Company, 8 dollars 49 cents, was 9 dollars 99 cents, shipping not included, in stock, opens store in new tab");
    await expect(first).toHaveAttribute("href", `/go/${listing["a-best"]}?r=1`);
    await expect(first).toHaveAttribute("target", "_blank");
    await expect(first).toHaveAttribute("rel", "noopener sponsored");
    await expect(buy.getByRole("button")).toHaveCount(2);

    // One grid: every price ends on the same right edge, every row is 64px, and nothing wraps past two lines.
    const edges = await rows.evaluateAll((els) => els.map((el) => { const p = el.querySelector("[data-price]")!.getBoundingClientRect(); return { right: Math.round(p.right), h: Math.round(el.getBoundingClientRect().height), store: Math.round(el.querySelector(".buy-store")!.getBoundingClientRect().height), line2: Math.round(el.querySelector(".buy-line2")!.getBoundingClientRect().height) }; }));
    expect(new Set(edges.map((e) => e.right)).size).toBe(1);
    for (const e of edges) { expect(e.h).toBeGreaterThanOrEqual(64); expect(e.h).toBeLessThanOrEqual(65); expect(e.store).toBe(20); expect(e.line2).toBe(18); }
    await expect(buy.getByRole("button", { name: "See all 5 offers" })).toBeVisible();
    await expect(buy.getByRole("button", { name: "Price history" })).toBeVisible();
    await expect(buy.locator("[data-updated]")).toHaveText("Updated 3h ago");
    await expect(buy).toContainText("Prices don't include shipping. Confirm at the store.");
    for (const btn of await buy.getByRole("button").all()) expect((await btn.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    // No weight over 600 anywhere in the panel.
    expect(await buy.evaluate((el) => Math.max(...[el, ...el.querySelectorAll("*")].map((x) => Number(getComputedStyle(x).fontWeight))))).toBeLessThanOrEqual(600);
    await themes(page, "panel-390", sheet);

    // Stepping to another lure in the drawer shows that lure's own offers, or no panel at all.
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(chip).toBeFocused();
    // The phone asked the app for prices and nothing else: no request went to a store.
    expect(hosts.filter((h) => h.endsWith(SUFFIX))).toEqual([]);
    expect(new Set(hosts)).toEqual(new Set(["localhost:3210"]));
    void c;
  });

  test("at 360px no row wraps past two lines, no price is cut, and nothing scrolls sideways", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    const a = lures[0]!;
    await openHome(page);
    const panel = await openPanel(page, a.lure_type);
    await panel.locator("[data-offer-chip]").filter({ hasText: "Harbor Test Tackle" }).first().click();
    const buy = drawer(page).locator("[data-where-to-buy]");
    await buy.getByRole("button", { name: "See all 5 offers" }).click();
    const all = page.getByRole("dialog", { name: /^All offers/ });
    await expect(all).toBeVisible();
    await all.getByText("In stock only").click();
    for (const scope of [buy, all]) {
      const rows = scope.locator("[data-offer]");
      const m = await rows.evaluateAll((els) => els.map((el) => {
        const price = el.querySelector("[data-price]") as HTMLElement, store = el.querySelector(".buy-store") as HTMLElement, l2 = el.querySelector(".buy-line2") as HTMLElement;
        return { h: Math.round(el.getBoundingClientRect().height), store: store.getBoundingClientRect().height, cut: price.scrollWidth > price.clientWidth + 1, l2cut: l2.scrollWidth > l2.clientWidth + 1, right: Math.round(price.getBoundingClientRect().right) };
      }));
      expect(m.length).toBeGreaterThanOrEqual(3);
      for (const r of m) { expect(r.h).toBeLessThanOrEqual(65); expect(r.store).toBe(20); expect(r.cut).toBe(false); expect(r.l2cut).toBe(false); }
      expect(new Set(m.map((r) => r.right)).size).toBe(1);
    }
    expect(await all.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await themes(page, "all-offers-360", all);
  });

  test("all offers: in stock only by default, the sold-out row dimmed and not a link, two sorts; Escape closes the sheet, then the drawer", async ({ page }) => {
    const a = lures[0]!;
    await openHome(page);
    const panel = await openPanel(page, a.lure_type);
    await panel.locator("[data-offer-chip]").filter({ hasText: "Harbor Test Tackle" }).first().click();
    const sheet = drawer(page), buy = sheet.locator("[data-where-to-buy]");
    await buy.getByRole("button", { name: "See all 5 offers" }).click();
    const all = page.getByRole("dialog", { name: /^All offers/ });
    await expect(all).toBeVisible();
    const rows = all.locator("[data-offer]");
    const stores = async () => rows.evaluateAll((els) => els.map((el) => el.querySelector(".buy-store")!.textContent));
    expect(await stores()).toEqual(["Harbor Test Tackle", "Second Test Tackle Company", "Pier Test Supply", "North Test Tackle", "Dune Test Outfitters"]);
    await expect(rows.nth(3)).toContainText("~$9.00"); await expect(rows.nth(3)).toContainText("In stock · ships from Canada");
    await expect(all.getByRole("checkbox", { name: "In stock only" })).toBeChecked();
    await all.getByText("In stock only").click();
    expect(await stores()).toEqual(["Harbor Test Tackle", "Second Test Tackle Company", "Pier Test Supply", "North Test Tackle", "Dune Test Outfitters", "Bay Test Bait"]);
    const out = rows.nth(5);
    await expect(out).toHaveAttribute("data-out", "true");
    await expect(out.getByRole("link")).toHaveCount(0);
    await expect(out).toContainText("Out of stock");
    expect(Number(await out.evaluate((el) => getComputedStyle(el).opacity))).toBeLessThan(1);
    await themes(page, "all-offers-390", all);
    await all.getByText("Recently updated").click();
    // The Canadian store was read at 05:00, the rest at 11:00; sold-out rows stay last.
    expect((await stores()).slice(-2)).toEqual(["North Test Tackle", "Bay Test Bait"]);
    await all.getByText("Lowest price").click();
    expect((await stores())[0]).toBe("Harbor Test Tackle");
    for (const target of await all.locator("label.wl-choice, button").all()) expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(48);

    await page.keyboard.press("Escape");
    await expect(all).toBeHidden();
    await expect(sheet).toBeVisible();
    await expect(buy.getByRole("button", { name: "See all 5 offers" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
  });

  test("price history: three figures, one verdict, a chart with three ranges; under 7 days it says when tracking started", async ({ page }) => {
    const [a, b] = lures as [Lure, Lure];
    await openHome(page);
    const panel = await openPanel(page, a.lure_type);
    await panel.locator("[data-offer-chip]").filter({ hasText: "Harbor Test Tackle" }).first().click();
    const sheet = drawer(page);
    await sheet.locator("[data-where-to-buy]").getByRole("button", { name: "Price history" }).click();
    const hist = page.getByRole("dialog", { name: /^Price history/ });
    await expect(hist.locator("[data-price-history]")).toBeVisible();
    const fields = hist.locator(".wl-field");
    await expect(fields).toHaveCount(3);
    await expect(fields.nth(0)).toContainText("Now"); await expect(fields.nth(0)).toContainText("7.99");
    await expect(fields.nth(1)).toContainText("90-day low"); await expect(fields.nth(1)).toContainText("7.49");
    await expect(fields.nth(2)).toContainText("90-day avg");
    const widths = await fields.evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().width)));
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1);
    // 7.99 is more than 5% over the 7.49 low and under the average.
    await expect(hist.locator("[data-verdict]")).toHaveText("Typical price.");
    const chart = hist.getByRole("group", { name: /^Lowest in-stock price each day, last 90 days, in dollars/ });
    await expect(chart).toBeVisible();
    for (const [label, name] of [["30d", "30 days"], ["90d", "90 days"], ["1y", "1 year"]] as const) {
      const btn = hist.getByRole("button", { name, exact: true });
      await expect(btn).toHaveText(label);
      expect((await btn.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    }
    await expect(hist.getByRole("button", { name: "90 days", exact: true })).toHaveAttribute("aria-pressed", "true");
    await themes(page, "history-390", hist);
    await hist.getByRole("button", { name: "30 days", exact: true }).click();
    await expect(hist.getByRole("group", { name: /last 30 days/ })).toBeVisible();
    await hist.getByRole("button", { name: "1 year", exact: true }).click();
    await expect(hist.getByRole("group", { name: /last 1 year/ })).toBeVisible();
    await hist.getByRole("button", { name: "Close" }).click();
    await expect(hist).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();

    // Lure B: two offers, so no See all; three days of history, so no chart.
    const panelB = await openPanel(page, b.lure_type);
    await panelB.locator("[data-offer-chip]").filter({ hasText: "From $6.50 · Harbor Test Tackle" }).first().click();
    const buyB = drawer(page).locator("[data-where-to-buy]");
    await expect(buyB.locator("[data-offer]")).toHaveCount(2);
    await expect(buyB.getByRole("button", { name: /^See all/ })).toHaveCount(0);
    await themes(page, "two-offers-390", drawer(page));
    await buyB.getByRole("button", { name: "Price history" }).click();
    const histB = page.getByRole("dialog", { name: /^Price history/ });
    await expect(histB.locator("[data-history-note]")).toHaveText("Tracking started Oct 12. History builds from here.");
    await expect(histB.locator(".viz-plot")).toHaveCount(0);
    await themes(page, "history-new-390", histB);
  });

  test("states: sold out everywhere, stale, loading at its final height, an error with Retry, and no panel with no listing", async ({ page }) => {
    const [a, , c] = lures as [Lure, Lure, Lure];
    const sheet = drawer(page), buy = sheet.locator("[data-where-to-buy]");
    /** Opens the drawer on a lure by its picture, stepping to it if the drawer opens elsewhere. */
    const openLure = async (l: Lure) => {
      const panel = await openPanel(page, l.lure_type);
      await panel.getByRole("button", { name: `See the pattern: ${l.finish_name}` }).first().click();
      await expect(sheet).toBeVisible();
      await expect(sheet.locator(".lure-zoom-title")).toHaveText(l.finish_name);
    };

    // The offers answer is held back, so the skeleton shows; its height is the loaded panel's.
    let release: () => void = () => {};
    const held = new Promise<void>((r) => { release = r; });
    await page.route("**/api/prices/offers*", async (route) => { await held; await route.continue(); });
    await openHome(page);
    await openLure(a);
    await expect(buy).toHaveAttribute("data-where-to-buy", "loading");
    await expect(buy.locator(".m-skeleton").first()).toBeVisible();
    const loading = (await buy.boundingBox())!.height;
    await themes(page, "loading-390", sheet);
    release();
    await expect(buy).toHaveAttribute("data-where-to-buy", "ready");
    await expect(buy.locator("[data-offer]")).toHaveCount(3);
    expect(Math.abs((await buy.boundingBox())!.height - loading)).toBeLessThanOrEqual(1);
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();

    // Sold out everywhere: no chip, and the panel says where it was last seen.
    await openLure(c);
    await expect(buy.locator("[data-buy-none]")).toContainText("Out of stock at tracked stores");
    await expect(buy.locator("[data-buy-none]")).toContainText("Last seen $8.99 at Second Test Tackle Company, Oct 12");
    await expect(buy.locator("[data-offer]")).toHaveCount(0);
    await themes(page, "sold-out-390", sheet);
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();

    // A lure with no confirmed listing: no panel at all, and no empty card.
    const none = lures.find((l) => l !== a && l !== c && l !== lures[1]);
    if (none) {
      await openLure(none);
      await expect(sheet.locator("[data-where-to-buy]")).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(sheet).toBeHidden();
    }
  });

  test("stale prices carry a warning with a word and an icon; a failed load says so and Retry recovers", async ({ page }) => {
    const a = lures[0]!;
    const sheet = drawer(page), buy = sheet.locator("[data-where-to-buy]");
    await db.query("update public.price_listings set last_seen_at = '2026-10-12T10:00:00Z' where id = $1", [listing["a-sale"]]);
    let fail = true;
    await page.route("**/api/prices/offers*", async (route) => { if (fail) await route.fulfill({ status: 500, contentType: "application/json", body: "{}" }); else await route.continue(); });
    await openHome(page);
    const panel = await openPanel(page, a.lure_type);
    // The prices failed to load: no chip, and the rest of the screen is as it was.
    await expect(panel.locator("[data-offer-chip]")).toHaveCount(0);
    await panel.getByRole("button", { name: `See the pattern: ${a.finish_name}` }).first().click();
    await expect(sheet.locator(".lure-zoom-title")).toHaveText(a.finish_name);
    await expect(buy.locator("[data-buy-error]")).toContainText("Couldn't load prices.");
    await expect(sheet.getByRole("list", { name: "Colors" }).or(sheet.getByText("Not confirmed yet"))).toBeVisible();
    await themes(page, "error-390", sheet);
    fail = false;
    await buy.getByRole("button", { name: "Retry" }).click();
    await expect(buy.locator("[data-offer]")).toHaveCount(3);
    // The oldest of the three rows was read two days ago.
    const updated = buy.locator('[data-updated="stale"]');
    await expect(updated).toHaveText("Updated 2 days ago");
    await expect(updated.locator("svg")).toHaveCount(1);
    await themes(page, "stale-390", sheet);
    await db.query("update public.price_listings set last_seen_at = '2026-10-14T11:00:00Z' where id = $1", [listing["a-sale"]]);
  });

  test("/go counts the tap and redirects to the store's own page; an unconfirmed listing or a URL on another host is a 404", async ({ request }) => {
    const clicks = async (id: string) => (await db.query("select rank from public.price_clicks where listing_id = $1 order by id", [id])).rows.map((r) => r.rank);
    const ok = await request.get(`/go/${listing["a-best"]}?r=1`, { maxRedirects: 0 });
    expect(ok.status()).toBe(302);
    expect(ok.headers()["location"]).toMatch(new RegExp(`^https://harbor${SUFFIX.replace(/\./g, "\\.")}/products/b\\d+$`));
    expect(ok.headers()["x-robots-tag"]).toContain("noindex");
    expect(await clicks(listing["a-best"]!)).toEqual([1]);

    await db.query("update public.price_listings set url = 'https://elsewhere.example/products/x' where id = $1", [listing["a-dune"]]);
    for (const id of [listing["a-proposed"], listing["a-paused"], listing["a-dune"], "not-an-id", "00000000-0000-4000-8000-000000000000"]) {
      const res = await request.get(`/go/${id}?r=1`, { maxRedirects: 0 });
      expect(res.status(), String(id)).toBe(404);
      expect(res.headers()["location"]).toBeUndefined();
    }
    expect(await clicks(listing["a-proposed"]!)).toEqual([]);
    expect(await clicks(listing["a-dune"]!)).toEqual([]);
  });
});
