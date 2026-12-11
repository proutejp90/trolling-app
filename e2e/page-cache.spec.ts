/**
 * Home and Weather are built ahead and kept for a few minutes (DECISIONS, "Home and Weather ready in advance"), so a
 * visitor gets them from the cache instead of waiting for the server to wake and read the port list. The port in the
 * address is still read on the phone.
 */
import { expect, test } from "@playwright/test";

const cached = (cc: string | undefined) => /s-maxage=\d+/.test(cc ?? "") && !/no-store/.test(cc ?? "");

test("Home and Weather come from the page cache, whatever port the address names", async ({ request }) => {
  for (const path of ["/", "/?port=Ludington", "/weather", "/weather?port=muskegon&side=forecast"]) {
    await request.get(path);
    const res = await request.get(path);
    expect(res.status(), path).toBe(200);
    expect(cached(res.headers()["cache-control"]), `${path}: ${res.headers()["cache-control"]}`).toBe(true);
  }
});

test("Weather still opens the port and side the address names", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/weather?port=muskegon&side=forecast");
  await expect(page.locator("[data-weather-where]")).toHaveText(/^Muskegon · /);
  await expect(page.locator("[data-weather-forecast]")).toBeVisible();
  // Another port in the address gets that port, though the page is the same cached copy.
  await page.goto("/weather?port=ludington");
  await expect(page.locator("[data-weather-where]")).toHaveText(/^Ludington · /);
});
