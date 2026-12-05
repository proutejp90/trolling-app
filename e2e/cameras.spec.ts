/**
 * Look at the lake (docs/PORT-CAMERAS.md, steps 1 and 2): a port with cameras shows the card, closed, with link
 * entries that open the operator's page in a new tab and load nothing until then; a port with none shows no card;
 * offline says the cameras need a connection. Clock as in quiz.spec.ts.
 */
import { expect, test } from "@playwright/test";

const NOW = "2026-10-14T14:00:00Z";
test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date(NOW)); });

test("Muskegon's Today shows Look at the lake, closed, with link entries that open in a new tab and nothing embedded", async ({ page }) => {
  const outside: string[] = [];
  // The radar card below loads its own still from the radar host (docs/WEATHER-RADAR.md, 6); the cameras load nothing.
  page.on("request", (r) => { if (!r.url().startsWith("http://localhost:3210") && !r.url().startsWith("https://radar.e2e.test/")) outside.push(r.url()); });
  await page.goto("/port/muskegon");
  const card = page.locator("[data-look-at-lake]");
  await expect(card).toBeVisible();
  const toggle = card.getByRole("button", { name: /Look at the lake/ });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(card.locator("[data-cam]").first()).toBeHidden();
  await toggle.click();
  const entries = card.locator("[data-cam]");
  await expect(entries).toHaveCount(2);
  await expect(entries.first()).toContainText("NOAA");
  for (const e of await entries.all()) await expect(e).toHaveAttribute("data-cam", "link");
  const open = card.getByRole("link", { name: /Open camera/ }).first();
  await expect(open).toHaveAttribute("target", "_blank");
  await expect(open).toHaveAttribute("rel", /noopener/);
  expect(await open.evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(48);
  await expect(card.locator("img, iframe, video")).toHaveCount(0);
  expect(outside).toEqual([]);
});

test("a port with no camera shows no card", async ({ page }) => {
  await page.goto("/port/pentwater");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator("main")).toContainText(/./);
  await page.waitForResponse((r) => r.url().includes("/api/webcams")).catch(() => undefined);
  await expect(page.locator("[data-look-at-lake]")).toHaveCount(0);
});

test("offline, the card says the cameras need a connection", async ({ page, context }) => {
  await page.goto("/port/grand-haven");
  const card = page.locator("[data-look-at-lake]");
  await expect(card).toBeVisible();
  await context.setOffline(true);
  await card.getByRole("button", { name: /Look at the lake/ }).click();
  await expect(card.getByRole("status")).toHaveText("Cameras need a connection.");
  await expect(card.getByRole("link", { name: /Open camera/ })).toHaveCount(0);
  await context.setOffline(false);
  await expect(card.getByRole("link", { name: /Open camera/ })).toHaveCount(1);
});
