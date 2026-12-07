/**
 * The port picker with lake tabs (docs/LAKES-WALLEYE-SPEC.md, section 2, build step 3). A test lake is switched on for
 * admins only: everyone else keeps the picker the app has always had, and the owner sees the tabs. The test ports are
 * made up for this file (their names say so) and are removed when it ends.
 */
import { createSign, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { KEY_DIR } from "./global-setup";

const PROJECT = "https://e2e.supabase.test";
const NOW = "2026-10-14T14:00:00Z";
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
async function signIn(page: Page, user: { id: string; email: string }) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const body = `${b64({ alg: "ES256", kid: "e2e", typ: "JWT" })}.${b64({ iss: `${PROJECT}/auth/v1`, aud: "authenticated", role: "authenticated", sub: user.id, email: user.email, exp })}`;
  const sig = createSign("SHA256").update(body).sign({ key: readFileSync(join(KEY_DIR, "e2e-private.pem"), "utf8"), dsaEncoding: "ieee-p1363" });
  const session = { access_token: `${body}.${sig.toString("base64url")}`, refresh_token: "e2e-refresh", token_type: "bearer", expires_in: 3600, expires_at: exp, user: { id: user.id, email: user.email, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: NOW } };
  await page.addInitScript((s) => localStorage.setItem("sb-e2e-auth-token", JSON.stringify(s)), session);
}

test.describe.configure({ mode: "serial" });

test.describe("port picker with lake tabs", () => {
  let db: pg.Client;
  const owner = { id: randomUUID(), email: "picker-owner@example.com" }, angler = { id: randomUUID(), email: "picker-angler@example.com" };
  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/conditions" });
    await db.connect();
    await db.query("delete from auth.users where email in ($1, $2)", [owner.email, angler.email]);
    await db.query("delete from public.ports where name like 'Test %'");
    await db.query("insert into auth.users (id, email) values ($1, $2), ($3, $4)", [owner.id, owner.email, angler.id, angler.email]);
    await db.query("insert into public.app_admins (user_id) values ($1)", [owner.id]);
    await db.query("update public.lakes set active = true, admin_only = true where id = 'erie'");
    await db.query(`insert into public.ports (name, state, lake, lat, lon, basin, jurisdiction, target_species, time_zone) values
      ('Test Monroe', 'MI', 'erie', 41.90, -83.33, 'erie_west', 'MI', '{walleye}', 'America/Detroit'),
      ('Test Toledo', 'OH', 'erie', 41.70, -83.42, 'erie_west', 'OH', '{walleye}', 'America/New_York'),
      ('Test Lorain', 'OH', 'erie', 41.47, -82.18, 'erie_central', 'OH', '{walleye}', 'America/New_York')`);
  });
  test.afterAll(async () => {
    await db.query("delete from public.ports where name like 'Test %'");
    await db.query("update public.lakes set active = false, admin_only = false where id = 'erie'");
    await db.query("delete from auth.users where email in ($1, $2)", [owner.email, angler.email]);
    await db.end();
  });
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date(NOW));
    await page.route(`${PROJECT}/**`, (route) => route.fulfill({ status: 500, body: "{}" }));
    // A returning angler: Home opens on the port used last.
    await page.addInitScript(() => { if (!localStorage.getItem("last-port")) localStorage.setItem("last-port", "Ludington"); });
  });

  const openSheet = async (page: Page) => {
    await page.goto("/");
    await expect(page.locator("[data-port-button]")).toBeVisible();
    await page.locator("[data-port-button]").click();
  };

  test("a lake in testing changes nothing for a visitor or a signed-in angler: the old picker, no tabs, no lake line", async ({ page, request }) => {
    const listed = (await (await request.get("/api/ports")).json()) as { ports: { name: string }[]; lakes: { id: string }[]; admin: boolean };
    expect(listed.admin).toBe(false);
    expect(listed.lakes.map((l) => l.id)).toEqual(["michigan"]);
    expect(listed.ports.some((p) => p.name.startsWith("Test "))).toBe(false);

    await signIn(page, angler);
    await openSheet(page);
    await expect(page.locator("[data-port-select]")).toBeVisible();
    await expect(page.locator("[data-port-picker]")).toHaveCount(0);
    await expect(page.locator("[data-lake-line]")).toHaveCount(0);
    expect(await page.locator("[data-port-select] option").allTextContents()).not.toContain("Test Monroe, MI");
  });

  test("the owner sees the tabs: the list opens on the current port's lake, a tab swaps the list only, and a port loads with its lake named and said once", async ({ page }) => {
    await signIn(page, owner);
    await openSheet(page);
    const picker = page.locator("[data-port-picker]");
    await expect(picker).toBeVisible();
    await expect(page.locator("[data-port-select]")).toHaveCount(0);
    const tabs = picker.getByRole("tablist", { name: "Lake" }).getByRole("tab");
    await expect(tabs).toHaveText(["Michigan", "Erie"]);
    await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");
    // Measured once the sheet has stopped moving.
    await expect.poll(async () => Math.min(...(await Promise.all((await tabs.all()).map(async (t) => (await t.boundingBox())!.height))))).toBeGreaterThanOrEqual(48);
    const current = (await page.locator("[data-port-name]").textContent())!;
    await expect(picker.locator("[data-port-row] [aria-current='true'] .pp-name")).toHaveText(current);
    await expect(picker.locator(`[data-port-row="${current}"] .pp-sub`)).toHaveText("Salmon and trout");

    // Erie: basin headings, north to south, each with its fish. The port on the page has not changed.
    await tabs.nth(1).click();
    await expect(picker.locator("[data-lake-ports='erie'] h3")).toHaveText(["Western Basin", "Central Basin"]);
    await expect(picker.locator("[data-lake-ports='erie'] .pp-name")).toHaveText(["Lake Erie Metropark", "Sterling State Park", "Bolles Harbor", "Luna Pier", "Test Monroe", "Test Toledo", "Test Lorain"]);
    await expect(picker.locator("[data-port-row='Test Monroe'] .pp-sub")).toHaveText("Walleye");
    await expect(page.locator("[data-port-name]")).toHaveText(current);
    await expect.poll(async () => Math.min(...(await Promise.all((await picker.locator(".pp-port, .pp-home").all()).map(async (b) => (await b.boundingBox())!.height))))).toBeGreaterThanOrEqual(48);

    if (process.env.PREVIEW_DIR) await page.screenshot({ path: `${process.env.PREVIEW_DIR}/picker-erie.png` });
    await picker.locator("[data-port-row='Test Monroe'] .pp-port").click();
    await expect(page.locator("[data-port-picker]")).toBeHidden();
    await expect(page.locator("[data-port-name]")).toHaveText("Test Monroe");
    await expect(page.locator("[data-lake-line]")).toHaveText("Lake Erie");
    await expect(page.locator("[data-lake-toast]")).toHaveText("Now showing Lake Erie, walleye.");
    if (process.env.PREVIEW_DIR) { await page.waitForTimeout(700); await page.screenshot({ path: `${process.env.PREVIEW_DIR}/home-erie.png` }); }

    // Back on Lake Michigan: no second announcement this visit, and Erie's tab marks the port last used there.
    await page.locator("[data-port-button]").click();
    await picker.getByRole("tab", { name: "Michigan" }).click();
    await picker.locator(`[data-port-row="${current}"] .pp-port`).click();
    await expect(page.locator("[data-lake-line]")).toHaveText("Lake Michigan");
    await expect(page.locator("[data-lake-toast]")).toHaveCount(0);
    await page.locator("[data-port-button]").click();
    await picker.getByRole("tab", { name: "Erie" }).click();
    await expect(picker.locator("[data-last-used]")).toHaveText("Last used");
    await expect(picker.locator("[data-port-row='Test Monroe'] [data-last-used]")).toBeVisible();
    expect(await db.query("select last_port_by_lake from public.profiles where user_id = $1", [owner.id]).then((r) => r.rows[0]?.last_port_by_lake)).toMatchObject({ erie: "Test Monroe", michigan: current });
  });

  test("search covers every lake and names each result's lake; a row's home button sets the home port; all three themes", async ({ page }) => {
    await signIn(page, owner);
    await openSheet(page);
    const picker = page.locator("[data-port-picker]");
    await picker.locator("[data-port-search]").fill("lor");
    await expect(picker.locator("[data-port-results] .pp-name")).toHaveText(["Test Lorain"]);
    await expect(picker.locator("[data-port-results] .pp-sub")).toHaveText("Lake Erie · Walleye");
    await picker.locator("[data-port-search]").fill("zzz");
    await expect(picker.getByRole("status")).toHaveText("No port by that name.");
    await picker.locator("[data-port-search]").fill("");
    await picker.getByRole("tab", { name: "Erie" }).click();
    const home = picker.locator("[data-port-row='Test Toledo'] [data-set-home]");
    await expect(home).toHaveAccessibleName("Set Test Toledo as home port");
    await home.click();
    await expect(home).toHaveAttribute("aria-pressed", "true");
    await expect(home).toHaveAccessibleName("Test Toledo is your home port");
    expect(await page.evaluate(() => localStorage.getItem("fathom.home-port"))).toBe("Test Toledo");
    for (const theme of ["night", "day", "red"]) {
      await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
      await expect(picker.getByRole("tab", { name: "Erie" })).toBeVisible();
    }
  });

  test("Weather uses the same picker and names the lake under the port", async ({ page }) => {
    await signIn(page, owner);
    await page.goto("/weather?port=ludington");
    await expect(page.locator("[data-lake-line]")).toHaveText("Lake Michigan");
    await page.locator("[data-weather-port]").click();
    const picker = page.locator("[data-weather-port-sheet] [data-port-picker]");
    await picker.getByRole("tab", { name: "Erie" }).click();
    await picker.locator("[data-port-row='Test Lorain'] .pp-port").click();
    await expect(page.locator("[data-weather-where]")).toContainText("Test Lorain");
    await expect(page.locator("[data-lake-line]")).toHaveText("Lake Erie");
    await expect(page.locator("[data-lake-toast]")).toHaveText("Now showing Lake Erie, walleye.");
  });

  test("My boat offers the walleye choice to the owner, who is offered a walleye port, and to nobody else; a typical walleye boat is kept on the account beside the salmon rods", async ({ page, browser }) => {
    const other = await browser.newPage();
    await signIn(other, angler);
    const asked = other.waitForResponse((r) => r.url().includes("/api/ports"));
    await other.goto("/boat");
    await expect(other.getByRole("heading", { level: 1, name: "My boat" })).toBeVisible();
    await asked;
    await expect(other.locator("[data-setup-target]")).toHaveCount(0);
    await other.close();

    await signIn(page, owner);
    await page.goto("/boat");
    const choice = page.locator("[data-setup-target]");
    await expect(choice).toBeVisible();
    await page.getByRole("button", { name: "Use a typical boat" }).click();
    await expect(page.locator("[data-rod-card]")).toHaveCount(5);
    await choice.getByRole("radio", { name: "Walleye" }).click();
    await expect(page.locator("[data-first-visit]")).toContainText("Add your walleye rods");
    await page.getByRole("button", { name: "Use a typical walleye boat" }).click();
    await expect(page.locator("[data-rod-card]")).toHaveCount(3);
    await expect(page.locator("[data-rods-on]")).toContainText("6");
    await expect(page.getByText("Saved.")).toBeVisible();
    const kept = (await db.query(
      `select s.name, s.target, s.is_default, (select coalesce(sum(r.count), 0)::int from public.boat_rods r where r.setup_id = s.id) as rods
       from public.boat_setups s where s.user_id = $1 order by s.target`, [owner.id])).rows;
    expect(kept).toEqual([{ name: "My rods", target: "salmon_trout", is_default: true, rods: 8 }, { name: "Walleye rods", target: "walleye", is_default: true, rods: 6 }]);
    await page.reload();
    await page.locator("[data-setup-target]").getByRole("radio", { name: "Walleye" }).click();
    await expect(page.locator("[data-rod-card^='inline_board']")).toHaveCount(2);
  });
});
