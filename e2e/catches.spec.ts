/**
 * Catch reports (docs/PORT-MAP-REPORTS.md, 5): you share, not sharing yet, turning on sharing, fewer than 5 anglers.
 * The server's clock is 2026-10-14 14:00 UTC (playwright.config.ts). Shared rows are written straight into the
 * table here, as the log would write them: coarse terms and a hash, never an angler's id.
 */
import { createHash, createSign, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { KEY_DIR } from "./global-setup";
import { screens } from "./screens";

const PROJECT = "https://e2e.supabase.test";
const NOW = "2026-10-14T14:00:00Z";
const CAVEAT = "These count catches only. A lure that more anglers run will catch more fish partly for that reason. Nobody is named, and no single trip is shown.";
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
async function signIn(page: Page, user: { id: string; email: string }) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const body = `${b64({ alg: "ES256", kid: "e2e", typ: "JWT" })}.${b64({ iss: `${PROJECT}/auth/v1`, aud: "authenticated", role: "authenticated", sub: user.id, email: user.email, exp })}`;
  const sig = createSign("SHA256").update(body).sign({ key: readFileSync(join(KEY_DIR, "e2e-private.pem"), "utf8"), dsaEncoding: "ieee-p1363" });
  const session = { access_token: `${body}.${sig.toString("base64url")}`, refresh_token: "e2e-refresh", token_type: "bearer", expires_in: 3600, expires_at: exp, user: { id: user.id, email: user.email, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: NOW } };
  await page.addInitScript((s) => localStorage.setItem("sb-e2e-auth-token", JSON.stringify(s)), session);
}
const sha = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");

test.describe.configure({ mode: "serial" });

test.describe("catch reports", () => {
  let db: pg.Client;
  const sharer = { id: randomUUID(), email: "catch-e2e-sharer@example.com" }, newcomer = { id: randomUUID(), email: "catch-e2e-new@example.com" };
  let pattern: { id: string; name: string; colorway: string };
  /** One shared catch at a port, two days old: visible, in the window. */
  const shareRow = (port: string, reporter: string, extra: { depth?: number; speed?: number; lure?: string; pattern?: string | null } = {}) => db.query(
    `insert into public.shared_catches (port_id, zone, catch_date, time_window, species, depth_band, lure_type, pattern_id, colorway_id, speed_band, reporter_hash, source_key, visible_at)
     select id, 'mid', '2026-10-12', 'morning', 'chinook', $3, $4, $5, $6, $7, $2, $8, '2026-10-13T13:00:00Z' from public.ports where name = $1`,
    [port, reporter, extra.depth ?? 60, extra.lure ?? "spoon", extra.pattern === undefined ? pattern.id : extra.pattern, extra.pattern === null ? null : pattern.colorway, extra.speed ?? 2.4, randomUUID()]);

  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/conditions" });
    await db.connect();
    await db.query("delete from public.shared_catches where port_id in (select id from public.ports where name in ('Ludington', 'Muskegon'))");
    await db.query("delete from auth.users where email like 'catch-e2e-%'");
    await db.query("insert into auth.users (id, email) values ($1, $2), ($3, $4)", [sharer.id, sharer.email, newcomer.id, newcomer.email]);
    const key = (await db.query("insert into public.angler_choices (user_id, shared_reports, shared_since, improve_app) values ($1, 'yes', '2026-10-01', 'no') returning share_key::text as k", [sharer.id])).rows[0].k;
    await db.query("insert into public.angler_choices (user_id, improve_app) values ($1, 'no')", [newcomer.id]);
    pattern = (await db.query("select p.id, p.canonical_name as name, c.id as colorway from public.patterns p join public.colorways c on c.pattern_id = p.id where c.approved and p.base_color is not null limit 1")).rows[0];
    // Ludington: five anglers, the sharer among them. Muskegon: three, under the floor.
    await shareRow("Ludington", sha(key), { depth: 40, speed: 2.6 });
    for (let i = 0; i < 4; i++) await shareRow("Ludington", sha(`other-${i}`), { depth: i < 3 ? 60 : 80, lure: i === 3 ? "flasher_fly" : "spoon" });
    for (let i = 0; i < 3; i++) await shareRow("Muskegon", sha(`musk-${i}`));
  });
  test.afterAll(async () => {
    await db.query("delete from public.shared_catches where port_id in (select id from public.ports where name in ('Ludington', 'Muskegon'))");
    await db.query("delete from auth.users where email like 'catch-e2e-%'");
    await db.end();
  });

  async function go(page: Page, slug: string) {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.clock.setFixedTime(new Date(NOW));
    await page.goto(`/port/${slug}/catches`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Working at /);
  }
  const lumes = (page: Page) => page.locator("main .wl-btn-primary:visible");

  test("not sharing yet: tiles, depth and lure types; patterns and speeds locked with no names; one lume button", async ({ page }) => {
    await go(page, "ludington");
    await expect(page.getByText("Catches · last 7 days")).toBeVisible();
    const tiles = page.locator("[data-tiles] .home-now-tile");
    await expect(tiles).toHaveCount(3);
    await expect(tiles.nth(0)).toContainText("Anglers5Shared a catch");
    await expect(tiles.nth(1)).toContainText("Catches5From logged fish");
    await expect(tiles.nth(2)).toContainText("NewestOct 12Shown 24 h later");
    await expect(page.getByRole("list", { name: "Species" })).toContainText("Chinook 5");
    const depth = page.locator("[data-chart='depth'] .catch-row");
    await expect(depth).toHaveText(["40–60 ft1 of 5", "60–80 ft3 of 5", "80–100 ft1 of 5"]);
    // The busiest band reads first: its bar is the most opaque.
    const opacity = await depth.locator(".catch-bar > span").evaluateAll((all) => all.map((el) => Number(getComputedStyle(el).opacity)));
    expect(opacity[1]).toBeGreaterThan(opacity[0]!);
    await expect(page.locator("[data-chart='lures'] .catch-row")).toHaveText(["Spoon4 of 5", "Flasher and fly1 of 5"]);
    await expect(page.locator("[data-locked]")).toHaveText(["PatternsFor anglers who share", "Speed at the lureFor anglers who share"]);
    await expect(page.locator("[data-chart='patterns'], [data-chart='speeds']")).toHaveCount(0);
    expect(await page.locator("main").textContent()).not.toContain(pattern.name);
    await expect(page.locator("[data-invitation]")).toContainText("See patterns and speeds");
    await expect(lumes(page)).toHaveText(["Turn on sharing"]);
    await expect(page.locator("[data-caveat]")).toHaveText(CAVEAT);
    // Each chart card has its numbers as a table.
    await page.locator("[data-chart='depth']").getByText("Show as a table").click();
    await expect(page.locator("[data-chart='depth'] table tbody tr")).toHaveCount(3);
    await screens(page, "catches-not-sharing", [390]);
  });

  test("turning on sharing: the table in plain words, three rules, Not now and Share my catches; then patterns and speeds appear", async ({ page }) => {
    await signIn(page, newcomer);
    await go(page, "ludington");
    await page.getByRole("button", { name: "What is shared" }).click();
    const sheet = page.locator("[data-share-explainer]");
    await expect(sheet.getByRole("heading", { name: "Share your catches" })).toBeFocused();
    await expect(sheet.locator("thead th")).toHaveText(["Shared", "Never shared"]);
    await expect(sheet.locator("tbody tr")).toHaveCount(6);
    await expect(sheet).toContainText("GPS position or track");
    await expect(sheet.locator(".share-rules li")).toHaveText([
      "Catches show 24 hours after you log them.",
      "A port shows catches only once 5 or more anglers shared there in 7 days.",
      "You can stop sharing or delete what you shared at any time.",
    ]);
    await expect(lumes(page)).toHaveText(["Share my catches"]);
    const card = page.locator("[data-sharing-card]");
    await expect(card.getByRole("switch", { name: /Share my catches/ })).not.toBeChecked();
    await expect(card).toContainText("Off stops new shares at once.");
    await screens(page, "catches-turning-on", [390]);
    await sheet.getByRole("button", { name: "Not now" }).click();
    await expect(sheet).toHaveCount(0);

    await page.getByRole("button", { name: "Turn on sharing" }).click();
    await page.getByRole("button", { name: "Share my catches" }).click();
    await expect(page.locator("[data-chart='patterns'] .catch-row")).toHaveText([`${pattern.name}5 of 5`]);
    await expect(page.locator("[data-chart='patterns'] .catch-swatch")).toHaveCSS("width", "20px");
    await expect(page.locator("[data-chart='speeds']")).toContainText("Speed at the lure");
    await expect(page.locator("[data-locked], [data-invitation]")).toHaveCount(0);
    await expect(page.locator("[data-sharing-card]").getByRole("switch")).toBeChecked();
    expect((await db.query("select shared_reports from public.angler_choices where user_id = $1", [newcomer.id])).rows[0].shared_reports).toBe("yes");
    // Off again from the card: the patterns lock straight away.
    await page.locator("[data-sharing-card]").getByRole("switch").click();
    await expect(page.locator("[data-locked]")).toHaveCount(2);
  });

  test("you share: everything shows; deleting what you shared confirms first and drops the port under the floor", async ({ page }) => {
    await signIn(page, sharer);
    await go(page, "ludington");
    await expect(page.locator("[data-chart='speeds'] text").filter({ hasText: /^2\.\d$/ })).toHaveText(["2.4", "2.6"]);
    await expect(lumes(page)).toHaveCount(0);
    await screens(page, "catches-you-share", [390]);
    const card = page.locator("[data-sharing-card]");
    await expect(card).toContainText("You have shared 1 catch.");
    await card.getByRole("button", { name: "Delete what I shared before" }).click();
    await expect(card).toContainText("This can't be undone.");
    await card.getByRole("button", { name: "Keep them" }).click();
    await card.getByRole("button", { name: "Delete what I shared before" }).click();
    await card.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(card).toContainText("Your shared catches are deleted.");
    await expect(page.locator("[data-few]")).toContainText("4 of the 5 anglers needed have shared here this week");
  });

  test("fewer than 5 anglers: a neutral progress bar, what the DNR's reports say (docs/CATCHES-DNR.md), and the invitation", async ({ page }) => {
    // Two Muskegon boat reports, in the DNR's phrasing: the newest 9 days before the test's clock.
    const seeded: string[] = [];
    for (const [date, text, down, water] of [
      ["2026-09-23", "E2E Muskegon: Chinook 35 to 90 feet down in 100 to 170 feet of water on orange spoons.", [35, 90], [100, 170]],
      ["2026-10-05", "E2E Muskegon: immature Chinook in 50 to 110 feet of water, the top 50 feet, green spoons.", [0, 50], [50, 110]],
    ] as const) {
      const id = (await db.query(`insert into public.reports (source_url, report_date, raw_text) values ($1, $2, 'x') on conflict (source_url) do update set raw_text = 'x' returning id`, [`https://content.govdelivery.com/bulletins/gd/E2E-CATCH-${date}`, date])).rows[0].id;
      seeded.push(id);
      await db.query(
        `insert into public.report_rows (report_id, port_id, species, source_paragraph, water_depth_min_ft, water_depth_max_ft, lure_depth_min_ft, lure_depth_max_ft, lures, colors, passed_validation, fished_from)
         select $1, p.id, 'chinook', $2, $5, $6, $3, $4, '{spoon}', $7, true, 'boat' from public.ports p where p.name = 'Muskegon'`,
        [id, text, down[0], down[1], water[0], water[1], date === "2026-09-23" ? ["orange"] : ["green"]]);
    }
    try {
      await go(page, "muskegon");
      const few = page.locator("[data-few]");
      await expect(few).toContainText("3 of the 5 anglers needed have shared here this week");
      await expect(few).toContainText("Anglers' catches show once 5 different anglers have shared at Muskegon in 7 days. Until then, the figures above come from the DNR's weekly reports.");
      await expect(few.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "3");
      // The last reports in the window, each figure with how many reports gave it.
      const recent = page.locator("[data-dnr-recent]");
      await expect(recent).toContainText("The last DNR report");
      await expect(recent).toContainText("Spoon");
      await expect(recent).toContainText("0–50 ft");
      await expect(recent).toContainText("50–110 ft");
      // The season: a bar a report, tap one for the DNR's own words; a table view with the same numbers.
      const season = page.locator("[data-dnr-season]");
      await expect(season.locator("[data-report]")).toHaveCount(2);
      await season.locator("[data-report='2026-09-23']").click();
      await expect(season.locator("[data-dnr-quote]")).toContainText("35 to 90 feet down in 100 to 170 feet of water");
      await expect(season.locator("[data-report='2026-09-23']")).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator("[data-dnr-off]")).toHaveCount(0);
      await expect(page.locator("[data-tiles], [data-chart]")).toHaveCount(0);
      await expect(page.locator("[data-invitation]")).toBeVisible();
      await screens(page, "catches-few", [390]);
    } finally {
      await db.query("delete from public.reports where id = any($1)", [seeded]);
    }
  });

  test("the screen sits on the grid: 48px targets, three corner sizes, no sideways scroll, and it is reached from the port page", async ({ page }) => {
    await signIn(page, newcomer);
    await go(page, "ludington");
    await page.getByRole("button", { name: "Turn on sharing" }).click();
    for (const b of await page.locator("main a:visible, main button:visible, main [role='switch']:visible").all()) {
      const box = (await b.boundingBox())!;
      if ((await b.getAttribute("role")) === "switch") continue;
      expect(box.height, (await b.textContent()) ?? "").toBeGreaterThanOrEqual(48);
    }
    const odd = await page.locator("main *").evaluateAll((all) => all.flatMap((el) => {
      const b = el.getBoundingClientRect();
      if (b.width < 1 || b.height < 1) return [];
      const r = parseFloat(getComputedStyle(el).borderTopLeftRadius);
      return !r || [16, 12, 8, 2].includes(r) || (b.width <= 12 && b.height <= 12) ? [] : [`${el.tagName}.${el.className}: ${r}`];
    }));
    expect(odd).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.goto("/port/ludington");
    await page.locator("[data-catches-link]").click();
    await expect(page).toHaveURL(/\/port\/ludington\/catches$/);
  });
});

/** Usually, by month, from the DNR's charter logs as seeded (docs/CHARTER-MONTHS.md). The clock is mid-October. */
test.describe("usually, by month", () => {
  test("Ludington: this month's line, a month-by-fish grid with its table, the DNR credit, and the Sources page", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.clock.setFixedTime(new Date("2026-10-14T14:00:00Z"));
    await page.goto("/port/ludington/catches");
    const card = page.locator("[data-charter-usual]");
    await expect(card).toContainText("Usually, by month");
    await expect(card).toContainText("Charter logs · 2016–2025");
    await expect(card.locator("[data-charter-now]")).toHaveText("In October, charter boats here caught about 17 Chinook and 9.4 steelhead per 100 angler hours.");
    // Months with too few hours get no column, and the card says which.
    const grid = card.getByRole("table", { name: "Charter fish per 100 angler hours at Ludington, by month" });
    await expect(grid.getByRole("columnheader")).toHaveText(["Fish", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct"]);
    await expect(card).toContainText("Mar, Nov: too few charter hours to give a rate.");
    // Every rate is printed, not shown by colour alone; a tap says what it counts.
    const aug = grid.getByRole("button", { name: /^Ludington, August: 20 Chinook per 100 angler hours/ });
    await expect(aug).toHaveText("20");
    await aug.click();
    await expect(card).toContainText("Ludington, August: 20 Chinook per 100 angler hours (14,220 fish in 72,854 hours, 10 years)");
    await expect(card).toContainText("Data derived from the Michigan Department of Natural Resources · charter logs 2016–2025. The rates are Waypoint's calculation");
    await card.getByText("Show as a table").click();
    await expect(card.locator("table tbody tr").filter({ hasText: "August" })).toContainText("72,854");
    await card.locator("[data-sources-link]").click();
    await expect(page).toHaveURL(/\/sources$/);
    await expect(page.locator("[data-dnr-credit]")).toHaveText("Data derived from the Michigan Department of Natural Resources.");
    await expect(page.locator("[data-dnr-statement]")).toContainText("Waypoint is solely responsible for how it selects, summarizes, interprets, combines, updates, and displays that information");
    await expect(page.locator("[data-dnr-statement]")).toContainText("Depth and contour information is for trip planning only and is not for navigation.");
  });

  test("Muskegon in October has too few hours for a rate and says so; Sources is in every page's footer", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.clock.setFixedTime(new Date("2026-10-14T14:00:00Z"));
    await page.goto("/port/muskegon/catches");
    const card = page.locator("[data-charter-usual]");
    await expect(card.locator("[data-charter-now]")).toHaveText("In October, too few charter hours here to give a rate.");
    await expect(card).toContainText("Mar, Oct, Nov: too few charter hours to give a rate.");
    for (const b of await card.locator("a:visible, button:visible").all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await screens(page, "catches-charter", [390]);
    await page.goto("/");
    await page.getByRole("contentinfo").getByRole("link", { name: "Sources" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sources");
  });
});
