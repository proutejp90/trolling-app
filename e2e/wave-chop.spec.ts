/** Short, steep waves are described and never rated (docs/LAKES-WALLEYE-SPEC.md, section 8). */
import pg from "pg";
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date("2026-10-14T14:00:00Z")); });
const url = process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/conditions";


async function forecast(page: import("@playwright/test").Page) {
  await page.goto("/weather?port=st-joseph");
  await page.getByRole("tablist", { name: "Weather view" }).getByRole("tab", { name: "Forecast" }).click();
  await expect(page.getByText(/second period/).first()).toBeVisible();
}

test("the same measured wave is described where the port's water makes it matter, and nowhere is the day rated", async ({ page }) => {
  // The fixture's buoy off St. Joseph reads 1.6 ft at 3 seconds: steep, and under Lake Michigan's 2 ft.
  await forecast(page);
  await expect(page.locator("[data-wave-chop]")).toHaveCount(0);

  const db = new pg.Client({ connectionString: url });
  await db.connect();
  try {
    await db.query("insert into public.threshold_scopes (name, lake, value) values ('steep_wave_min_ft', 'michigan', '1.5')");
    await forecast(page);
    const line = page.locator("[data-wave-chop]").first();
    await expect(line).toHaveText("Measured 1.6 ft at 3 seconds: short, steep chop.");
    await expect(page.locator("main")).not.toContainText(/not fishable|caution/i);
    for (const theme of ["night", "day", "red"]) {
      await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
      await expect(line).toBeVisible();
    }
  } finally {
    await db.query("delete from public.threshold_scopes where name = 'steep_wave_min_ft' and lake = 'michigan'");
    await db.end();
  }
});
