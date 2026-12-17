/**
 * The Weather screen and the top bar (docs/WEATHER-RADAR.md, 1 and 2, build step 1). Fixtures and clock as in
 * quiz.spec.ts: autumn, 2026-10-14 14:00 UTC. The Radar side has its own spec, radar-side.spec.ts.
 */
import { expect, test } from "@playwright/test";

const NOW = "2026-10-14T14:00:00Z";
test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date(NOW)); });

test("the tabs at the foot are Today, Map, Weather and Log, Map is current on the map, and the map keeps its list", async ({ page }) => {
  await page.goto("/map");
  const tabs = page.getByRole("navigation", { name: "Main" });
  await expect(tabs.getByRole("link")).toHaveText(["Today", "Map", "Weather", "Log"]);
  await expect(tabs.getByRole("link", { name: "Map" })).toHaveAttribute("aria-current", "page");
  // The top bar keeps the logo, the light and Settings; the places moved to the tabs (docs/HOME-NAV.md, 3).
  await expect(page.locator(".wl-topbar").getByRole("link", { name: "Weather" })).toHaveCount(0);
  await expect(page.locator(".wl-topbar").getByRole("button", { name: "Settings", exact: true })).toBeVisible();
  await page.goto("/map?view=list");
  await expect(page.getByRole("tab", { name: "List" })).toHaveAttribute("aria-selected", "true");
});

test("Weather opens with no questions answered, on the port looked at last, with the water now and the forecast open", async ({ page }) => {
  await page.goto("/port/grand-haven");
  await expect(page.getByRole("heading", { level: 1, name: "Grand Haven" })).toBeVisible();
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Weather" }).click();
  await expect(page).toHaveURL(/\/weather$/);
  await expect(page.getByRole("heading", { level: 1, name: "Weather" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Weather" })).toHaveAttribute("aria-current", "page");
  await expect(page.locator("[data-weather-where]")).toHaveText(/^Grand Haven · \d{1,2}:\d{2} (AM|PM)$/);
  // No questions on this screen: the water card and the forecast, straight away.
  await expect(page.getByRole("group", { name: "Water clarity" })).toHaveCount(0);
  for (const tile of ["wind", "waves", "water"]) await expect(page.locator(`[data-now-tile="${tile}"]`)).toBeVisible();
  await expect(page.locator("[data-water-now]").getByRole("button", { name: "Full conditions" })).toHaveCount(0);
  // The first time, the switch opens on Radar; Forecast is one tap away, and the phone remembers it.
  const tabs = page.getByRole("tablist", { name: "Weather view" });
  await expect(tabs.getByRole("tab", { name: "Radar" })).toHaveAttribute("aria-selected", "true");
  await tabs.getByRole("tab", { name: "Forecast" }).click();
  await expect(tabs.getByRole("tab", { name: "Forecast" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("[data-forecast-open]")).toBeVisible();
  await expect(page.locator("[data-weather-forecast]").getByRole("heading", { level: 2 }).first()).toHaveText("Forecast");
  // The longer reads open in place.
  const row = page.getByRole("button", { name: /^Wind, last 48 hours/ });
  await expect(row).toHaveAttribute("aria-expanded", "false");
  await row.click();
  await expect(row).toHaveAttribute("aria-expanded", "true");
  await page.reload();
  await expect(page.getByRole("tab", { name: "Forecast" })).toHaveAttribute("aria-selected", "true");
});

test("the Port button changes the port, and the address follows", async ({ page }) => {
  await page.goto("/weather?port=muskegon");
  await expect(page.locator("[data-weather-where]")).toHaveText(/^Muskegon · /);
  await page.locator("[data-weather-port]").click();
  await page.locator("[data-weather-port-sheet]").getByRole("button", { name: "St. Joseph" }).click();
  await expect(page).toHaveURL(/\/weather\?port=st-joseph/);
  await expect(page.locator("[data-weather-where]")).toHaveText(/^St\. Joseph · /);
  await expect(page.locator("[data-now-tile='wind']")).toBeVisible();
});

test("the port page's Full conditions opens Weather on Forecast, and Back returns to the port page", async ({ page }) => {
  await page.goto("/port/muskegon");
  await page.locator("[data-water-now]").getByRole("button", { name: "Full conditions" }).click();
  await expect(page).toHaveURL(/\/weather\?port=muskegon&side=forecast$/);
  await expect(page.locator("[data-weather-forecast]")).toBeVisible();
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Muskegon" })).toBeVisible();
});

test("an old Conditions address opens the Weather screen", async ({ page }) => {
  await page.goto("/?port=Muskegon&step=conditions");
  await expect(page).toHaveURL(/\/weather\?port=muskegon&side=forecast$/);
  await expect(page.getByRole("heading", { level: 1, name: "Weather" })).toBeVisible();
});
