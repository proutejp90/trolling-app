/**
 * The Weather screen and the top bar's Weather icon (docs/WEATHER-RADAR.md, 1 and 2). Fixtures and clock as in
 * quiz.spec.ts: autumn, 2026-10-14 14:00 UTC.
 */
import { expect, test, type Page } from "@playwright/test";

const NOW = "2026-10-14T14:00:00Z";
async function go(page: Page, path: string, width = 390) {
  await page.setViewportSize({ width, height: 900 });
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto(path);
}

test.describe("Weather", () => {
  test("the top bar's Weather icon opens Weather with no questions answered, marked as where you are", async ({ page }) => {
    await go(page, "/");
    const icon = page.locator(".wl-topbar").getByRole("link", { name: "Weather" });
    await expect(icon).toHaveAttribute("href", "/weather");
    await expect(icon).not.toHaveAttribute("aria-current", "page");
    await icon.click();
    await expect(page.getByRole("heading", { level: 1, name: "Weather" })).toBeVisible();
    await expect(page.locator(".wl-topbar").getByRole("link", { name: "Weather" })).toHaveAttribute("aria-current", "page");
    // With nothing remembered it opens on the first port in the list, and loads its water and forecast.
    await expect(page.locator("[data-weather-sub]")).toContainText("Now,");
    await expect(page.locator("[data-weather-water]")).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: /^Forecast/ })).toBeVisible();
    // The list is still on the lake map.
    await expect(page.locator(".wl-topbar").getByRole("link", { name: "Lake list" })).toHaveCount(0);
  });

  test("it opens on the port in the address, shows its readings, and the Port button changes it", async ({ page }) => {
    await go(page, "/weather?port=muskegon&view=forecast");
    await expect(page.locator("[data-weather-sub]")).toContainText("Muskegon · Now, 10:00 AM");
    await expect(page.locator("[data-weather-water] [data-now-tile='water']")).toContainText("60");
    // Forecast and Temperature at depth start open, as on Conditions; the longer reads are closed rows that open in place.
    await expect(page.getByRole("button", { name: /^Forecast/ })).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("button", { name: /^Temperature at depth/ })).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("button", { name: /^Wind, last 48 hours/ })).toHaveAttribute("aria-expanded", "false");
    const port = page.getByLabel("Port", { exact: true });
    expect((await page.locator(".weather-port").boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await port.selectOption("Ludington");
    await expect(page).toHaveURL(/\/weather\?port=ludington$/);
    await expect(page.locator("[data-weather-sub]")).toContainText("Ludington");
    // The port last looked at is where Weather opens next time.
    await go(page, "/weather");
    await expect(page.locator("[data-weather-sub]")).toContainText("Ludington");
  });

  test("an unknown port in the address falls back to a listed one", async ({ page }) => {
    await go(page, "/weather?port=atlantis");
    await expect(page.getByRole("heading", { level: 1, name: "Weather" })).toBeVisible();
    await expect(page.locator("[data-weather-water]")).toBeVisible();
  });

  for (const theme of ["night", "day", "red"] as const) {
    test(`fits at 360px in ${theme}, with 48px targets`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
      await go(page, "/weather?port=muskegon", 360);
      await expect(page.locator("[data-weather-water]")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      for (const l of [page.locator(".weather-port"), page.getByRole("button", { name: /^Forecast/ })]) expect((await l.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    });
  }
});
