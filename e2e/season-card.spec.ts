/**
 * Home's season card (docs/SEASON-CARD.md): under the water and radar cards, from the stored charter_season rows.
 * Fixtures and clock as in home-h1c.spec.ts: autumn, 2026-10-14 14:00 UTC, so the card speaks for October.
 */
import { expect, test, type Page } from "@playwright/test";
import { answerHome } from "./answer-home";

const NOW = "2026-10-14T14:00:00Z";
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOT_DIR) return;
  await page.locator("[data-season-card]").scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  await page.locator("[data-season-card]").screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` });
};

async function home(page: Page, port: string, opts: { width?: number; theme?: string; month?: number; hold?: Promise<void> } = {}) {
  await page.setViewportSize({ width: opts.width ?? 390, height: 844 });
  await page.addInitScript((t) => localStorage.setItem("theme", t), opts.theme ?? "night");
  await page.clock.setFixedTime(new Date(NOW));
  // To see another month's card, the card's own request is pointed at it; nothing else on Home changes.
  if (opts.month || opts.hold) {
    await page.route("**/api/season?**", async (route) => {
      const u = new URL(route.request().url());
      if (opts.month) u.searchParams.set("month", String(opts.month));
      if (opts.hold) await opts.hold;
      await route.continue({ url: u.toString() });
    });
  }
  await page.goto("/");
  await page.getByLabel("Port", { exact: true }).selectOption(port);
  await page.getByRole("button", { name: "Get setup" }).click();
  await answerHome(page);
}
const card = (page: Page) => page.locator("[data-season-card]");

test("Grand Haven in May: three fish, Chinook Peak, the sentence, the link and the credit, under the water and radar cards", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (r) => { if (r.url().includes("/api/season")) requests.push(r.url()); });
  await home(page, "Grand Haven", { month: 5 });
  await expect(card(page)).toHaveAttribute("data-season-card", "ok");
  await expect(page.getByRole("region", { name: "Typical catch for October at Grand Haven" })).toBeVisible();
  const rows = card(page).locator("[data-season-row]");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("Chinook, about 25 kept per 100 charter angler hours, peak month.");
  await expect(rows.nth(1)).toContainText("Coho, about 7 kept per 100 charter angler hours.");
  await expect(rows.nth(2)).toContainText("Lake trout, about 4 kept per 100 charter angler hours.");
  await expect(rows.nth(0).getByText("Peak", { exact: true })).toBeVisible();
  await expect(card(page).getByText("Peak", { exact: true })).toHaveCount(1);
  await expect(card(page).locator("[data-season-sentence]")).toHaveText("Best chinook month of the year here.");
  const link = card(page).locator("[data-season-link]");
  await expect(link).toHaveAttribute("href", "/port/grand-haven/catches?month=5#charter-season");
  expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  // The credit sits outside the card, the DNR's line word for word, then ours.
  await expect(card(page).locator("[data-season-credit]")).toHaveText("Data derived from the Michigan Department of Natural Resources. Bars and ratings are Waypoint's calculations. About this data");
  // Under the water and radar cards, before Go deeper.
  const order = await page.evaluate(() => ["[data-water-now]", "[data-season-card]", "[data-go-deeper]"].map((s) => document.querySelector(s)!.getBoundingClientRect().top));
  expect(order).toEqual([...order].sort((a, b) => a - b));
  // The card asked this app only, by the port's id or name.
  expect(requests.every((u) => new URL(u).origin === new URL(page.url()).origin)).toBe(true);
  // Option C: the lead fish's season is drawn, this month marked; its colour is Chinook's, never the lume accent.
  await expect(card(page).locator("[data-season-curve] .season-dot")).toHaveCount(1);
  await expect(card(page).getByText(/Chinook through the charter season, kept per 100 angler hours: April about 13, May about 25 \(this month\)/)).toBeAttached();
  const stroke = await card(page).locator(".season-line").evaluate((el) => getComputedStyle(el).stroke);
  const chinook = await page.evaluate(() => { const d = document.createElement("div"); d.style.color = "var(--fish-chinook)"; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; });
  expect(stroke).toBe(chinook);
  await shot(page, "season-normal-night");
});

test("at 360 wide: the also-biting names share a left edge, meters a start line, Peak tags a right edge, and nothing wraps but the sentence", async ({ page }) => {
  await home(page, "Muskegon", { width: 360, month: 6 });
  const rows = card(page).locator("li[data-season-row]");
  await expect(rows).toHaveCount(3);
  const edges = await rows.evaluateAll((all) => all.map((r) => {
    const box = (s: string) => r.querySelector(s)!.getBoundingClientRect();
    return { name: Math.round(box(".season-name").left), meter: Math.round(box(".season-meter").left), badge: Math.round(box(".season-badge").right), nameH: box(".season-name").height };
  }));
  for (const k of ["name", "meter", "badge"] as const) expect(new Set(edges.map((e) => e[k])).size, k).toBe(1);
  for (const e of edges) expect(e.nameH).toBeLessThanOrEqual(20);
  // The lead fish's tile, the sentence and the rows' names start on one left edge, within the card's 1px edge of the header.
  const left = (sel: string) => card(page).locator(sel).first().evaluate((el) => Math.round(el.getBoundingClientRect().left));
  const tile = await left(".season-tile");
  expect(await left("[data-season-sentence]")).toBe(tile);
  expect(edges[0]!.name).toBe(tile);
  expect(Math.abs((await left(".h1c-label .wl-label")) - tile)).toBeLessThanOrEqual(1);
  const name = await card(page).locator(".season-hero-name").evaluate((el) => el.getBoundingClientRect().height);
  expect(name).toBeLessThanOrEqual(30);
});

test("two fish: Grand Haven in October, and the card is shorter", async ({ page }) => {
  await home(page, "Grand Haven");
  await expect(card(page).locator("[data-season-row]")).toHaveCount(2);
  await shot(page, "season-two-night");
});

test("a month under the floors: Muskegon in October says so and when charters usually run; December is the same everywhere", async ({ page }) => {
  await home(page, "Muskegon");
  await expect(card(page).locator("[data-season-state]")).toHaveAttribute("data-season-state", "thin");
  await expect(card(page)).toContainText("Too few charter trips in October to say.");
  await expect(card(page)).toContainText(/Charters here usually run \w+ to \w+\./);
  await expect(card(page).locator(".season-ribbon")).toBeVisible();
  await expect(card(page).locator("[data-season-row]")).toHaveCount(0);
  await expect(card(page).locator("[data-season-link]")).toBeVisible();
  await shot(page, "season-thin-night");
});

test("December at any port is the thin card", async ({ page }) => {
  await home(page, "Ludington", { month: 12 });
  await expect(card(page)).toContainText("Too few charter trips in December to say.");
});

test("a three-row card is as tall loading as loaded", async ({ page }) => {
  let release: () => void = () => {};
  const hold = new Promise<void>((r) => { release = r; });
  await home(page, "Grand Haven", { month: 5, hold });
  await expect(card(page)).toHaveAttribute("data-season-card", "loading");
  const panel = card(page).locator(".season-card");
  const before = (await panel.boundingBox())!.height;
  await shot(page, "season-loading-night");
  release();
  await expect(card(page)).toHaveAttribute("data-season-card", "ok");
  expect(Math.abs((await panel.boundingBox())!.height - before)).toBeLessThanOrEqual(1);
});

test("an error hides the card and leaves Home as it was", async ({ page }) => {
  await page.route("**/api/season?**", (route) => route.fulfill({ status: 500, body: "{}" }));
  await home(page, "Grand Haven");
  await expect(page.locator("[data-go-deeper]")).toBeVisible();
  await expect(card(page)).toHaveCount(0);
});

test("About this data opens Sources: the DNR's statement in full with Waypoint named, and how the card is worked out", async ({ page }) => {
  await home(page, "Grand Haven");
  await card(page).getByRole("link", { name: "About this data" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Sources" })).toBeVisible();
  await expect(page.locator("[data-dnr-statement]")).toContainText("Waypoint is solely responsible for how it selects, summarizes, interprets, combines, updates, and displays that information");
  await expect(page.getByText(/Home's season card and the catches page's charter season\./)).toBeVisible();
  await expect(page.getByText(/2016 to 2025/).first()).toBeVisible();
  await expect(page.getByText(/at least 85% of that fish's own best month/)).toBeVisible();
});

for (const theme of ["day", "red"]) {
  test(`reads in ${theme}: normal`, async ({ page }) => {
    await home(page, "Grand Haven", { theme, month: 5 });
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expect(card(page).locator("[data-season-row]")).toHaveCount(3);
    await shot(page, `season-normal-${theme}`);
  });
  test(`reads in ${theme}: two fish`, async ({ page }) => {
    await home(page, "Grand Haven", { theme });
    await expect(card(page).locator("[data-season-row]")).toHaveCount(2);
    await shot(page, `season-two-${theme}`);
  });
  test(`reads in ${theme}: thin`, async ({ page }) => {
    await home(page, "Muskegon", { theme });
    await expect(card(page).locator("[data-season-state]")).toHaveAttribute("data-season-state", "thin");
    await shot(page, `season-thin-${theme}`);
  });
  test(`reads in ${theme}: loading`, async ({ page }) => {
    const hold = new Promise<void>(() => {});
    await home(page, "Grand Haven", { theme, month: 5, hold });
    await expect(card(page)).toHaveAttribute("data-season-card", "loading");
    await shot(page, `season-loading-${theme}`);
  });
}
