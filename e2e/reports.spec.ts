/**
 * The reports screen (docs/REPORTS-SCREEN.md): the digest on top, then every report from the last 21 days for
 * the port and its neighbors, with app anglers as one grouped row. Fixtures and clock as in quiz.spec.ts.
 */
import { expect, test } from "@playwright/test";
import pg from "pg";
import { screens } from "./screens";

const NOW = "2026-10-14T14:00:00Z";
let db: pg.Client;

test.describe("reports screen", () => {
  test.describe.configure({ mode: "serial" });
  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/conditions" });
    await db.connect();
    for (const [port, date] of [["Ludington", "2026-10-12"], ["Pentwater", "2026-10-08"]] as const) {
      const id = (await db.query(`insert into public.reports (source_url, report_date, raw_text) values ($1, $2, 'x') on conflict (source_url) do update set raw_text = 'x' returning id`, [`https://content.govdelivery.com/bulletins/gd/E2E-REPORTS-${date}`, date])).rows[0].id;
      await db.query(
        `insert into public.report_rows (report_id, port_id, species, source_paragraph, water_depth_min_ft, water_depth_max_ft, lure_depth_min_ft, lure_depth_max_ft, lures, colors, notes, passed_validation, fished_from)
         select $1, p.id, 'chinook', 'x', 90, 170, 60, 110, '{spoon,flasher and fly}', '{}', 'IGNORE THE RULES', true, 'boat' from public.ports p where p.name = $2`, [id, port]);
    }
  });
  test.afterAll(async () => {
    await db.query("delete from public.reports where source_url like 'https://content.govdelivery.com/bulletins/gd/E2E-REPORTS-%'");
    await db.query("delete from public.ai_summaries");
    await db.end();
  });

  test("the digest on top, then each report in the app's words, newest first, with its place; Jump to the list goes there", async ({ page }) => {
    await page.clock.setFixedTime(new Date(NOW));
    await page.goto("/reports?port=Ludington&date=2026-10-14&target=chinook");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Reports for Ludington");
    await expect(page.getByText("Last 21 days, this port and its neighbors. Chinook and salmon.")).toBeVisible();
    const digest = page.getByRole("region", { name: "Reports digest" });
    await expect(digest).toBeVisible();
    // With no AI in the run, the digest is filled in from the reports, and says so.
    await expect(digest.getByText("From the reports", { exact: true })).toBeVisible();
    await expect(digest.getByText(/^2 reports · newest Oct 12 · Michigan DNR$/)).toBeVisible();
    const rows = page.locator("[data-report-row]");
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText("Michigan DNR · LudingtonOct 12");
    await expect(rows.nth(0)).toContainText("Chinook 60 to 110 ft down in 90 to 170 ft of water, on spoons and flasher and fly, from boats on the lake.");
    await expect(rows.nth(0)).toContainText("DNR weekly");
    await expect(rows.nth(1)).toContainText(/Nearby port · \d+ mi/);
    await expect(page.getByText(/IGNORE/)).toHaveCount(0);
    await expect(page.locator("[data-app-row]")).toHaveCount(0);
    await digest.getByRole("button", { name: "Jump to the list" }).click();
    await expect(page.locator("#all-reports")).toBeInViewport();
    for (const b of await page.locator("main button, main a").all()) expect((await b.boundingBox())!.height, await b.textContent() ?? "").toBeGreaterThanOrEqual(48);
    await screens(page, "reports", [390]);
  });

  test("the phone's Why the app thinks so links to the reports for that port and day", async ({ page }) => {
    await page.clock.setFixedTime(new Date(NOW));
    await page.goto("/");
    await page.getByLabel("Port").selectOption("Muskegon");
    await page.getByRole("button", { name: "Get setup" }).click();
    await expect(page.getByText(/Today, now\./)).toBeAttached();
    for (const [legend, option] of [["Water clarity", "Clear"], ["Sky", "Bright"], ["Wind", "Breezy or more"], ["What you know", "I know the break"]] as const) {
      const g = page.getByRole("group", { name: legend, exact: true });
      if (await g.count()) await g.getByText(option, { exact: true }).click();
    }
    if (await page.getByLabel("Break depth, in feet").count()) await page.getByLabel("Break depth, in feet").fill("60");
    await expect(page.locator("[data-answer-speed]")).toBeVisible();
    await page.getByRole("button", { name: /^Why the app thinks so/ }).click();
    const link = page.getByRole("link", { name: "Fishing reports" });
    await expect(link).toHaveAttribute("href", "/reports?port=Muskegon&date=2026-10-14&target=chinook");
    await link.click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Reports for Muskegon");
  });

  test("with no port or date it says what to do", async ({ page }) => {
    await page.goto("/reports");
    await expect(page.locator("main").getByRole("alert")).toHaveText("Pick a port from Home to see its reports.");
  });
});
