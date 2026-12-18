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
import { applyCatalog, planCatalog } from "../src/server/jobs/catalog-seed";
import { answerHome } from "./answer-home";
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
    // Walleye lures for the test ports: the local catalog has none of its own.
    await dropLures();
    await applyCatalog(db, planCatalog({
      approved: { by: "Owner", on: "2026-12-07" }, patterns: [],
      makers: [{ name: E2E_MAKER, models: [
        { name: "E2E Deep Crank", lure_type: "crankbait", body_style: "deep_diver", lip: "deep", max_dive_ft: 27, target: "walleye", sizes: [{ label: "4-3/4 in", length_in: 4.75 }], colorways: [{ name: "Purple", base_color: "purple" }, { name: "Chartreuse", base_color: "chartreuse" }] },
        { name: "E2E Harness", lure_type: "crawler_harness", is_generic: true, blade_style: "colorado", blade_size: "#6", hooks: 2, bait: "crawler", sizes: [{ label: "One size" }], colorways: [{ name: "Red blade", base_color: "red" }, { name: "Gold blade", base_color: "gold" }] },
        { name: "E2E Streak", lure_type: "spoon", sizes: [{ label: "Jr.", length_in: 2.25, target: "walleye" }], colorways: [{ name: "Green", base_color: "green" }] },
      ] }],
    }));
    await db.query(`insert into public.ports (name, state, lake, lat, lon, basin, jurisdiction, target_species, time_zone) values
      ('Test Monroe', 'MI', 'erie', 41.90, -83.33, 'erie_west', 'MI', '{walleye}', 'America/Detroit'),
      ('Test Toledo', 'OH', 'erie', 41.70, -83.42, 'erie_west', 'OH', '{walleye}', 'America/New_York'),
      ('Test Lorain', 'OH', 'erie', 41.47, -82.18, 'erie_central', 'OH', '{walleye}', 'America/New_York')`);
  });
  const E2E_MAKER = "E2E Walleye Co.";
  const dropLures = async () => {
    await db.query("delete from public.colorways where model_id in (select m.id from public.models m join public.makers k on k.id = m.maker_id where k.name = $1)", [E2E_MAKER]);
    await db.query("delete from public.models where maker_id in (select id from public.makers where name = $1)", [E2E_MAKER]);
    await db.query("delete from public.makers where name = $1", [E2E_MAKER]);
  };
  test.afterAll(async () => {
    await dropLures();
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
    await expect(page.locator("[data-lake-rows]")).toHaveCount(0);
    expect(await page.locator("[data-port-select] option").allTextContents()).not.toContain("Test Monroe, MI");
  });

  test("the owner sees the tabs: the list opens on the current port's lake, a tab swaps the list only, and a port loads with its lake named and said once", async ({ page }) => {
    await signIn(page, owner);
    await openSheet(page);
    const picker = page.locator("[data-port-picker]");
    await expect(picker).toBeVisible();
    await expect(page.locator("[data-port-select]")).toHaveCount(0);
    const tabs = picker.getByRole("tablist", { name: "Lake" }).getByRole("tab");
    // On Home the lakes are segments above one plain list (docs/PORT-PICKER-CALM.md).
    await expect(tabs).toHaveCount(2);
    await expect(tabs.nth(0)).toHaveAccessibleName("Lake Michigan");
    await expect(tabs.nth(1)).toHaveAccessibleName("Lake Erie");
    await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");
    // Measured once the sheet has stopped moving.
    await expect.poll(async () => Math.min(...(await Promise.all((await tabs.all()).map(async (t) => (await t.boundingBox())!.height))))).toBeGreaterThanOrEqual(48);
    const current = (await page.locator("[data-port-name]").textContent())!;
    await expect(picker.locator("[data-port-row] [aria-current='true'] .pp-name")).toHaveText(current);
    // Every Lake Michigan port has the same fish, so no row repeats it; and there are no home buttons on the rows.
    await expect(picker.locator(`[data-port-row="${current}"] .pp-sub`)).toHaveCount(0);
    await expect(picker.locator(".pp-home")).toHaveCount(0);

    // Erie: basin headings, north to south, each with its fish. The port on the page has not changed.
    await tabs.nth(1).click();
    await expect(picker.locator("[data-lake-ports='erie'] h3")).toHaveText(["Western Basin", "Central Basin"]);
    await expect(picker.locator("[data-lake-ports='erie'] .pp-name")).toHaveText(["Lake Erie Metropark", "Sterling State Park", "Bolles Harbor", "Luna Pier", "Test Monroe", "Test Toledo", "Test Lorain"]);
    await expect(page.locator("[data-port-name]")).toHaveText(current);
    await expect.poll(async () => Math.min(...(await Promise.all((await picker.locator(".pp-port, .pp-home").all()).map(async (b) => (await b.boundingBox())!.height))))).toBeGreaterThanOrEqual(48);

    if (process.env.PREVIEW_DIR) await page.screenshot({ path: `${process.env.PREVIEW_DIR}/picker-erie.png` });
    await picker.locator("[data-port-row='Test Monroe'] .pp-port").click();
    await expect(page.locator("[data-port-picker]")).toBeHidden();
    await expect(page.locator("[data-port-name]")).toHaveText("Test Monroe");
    await expect(page.locator("[data-trip-card] [data-lake-line]")).toHaveText("Lake Erie");
    await expect(page.locator("[data-lake-toast]")).toHaveText("Now showing Lake Erie, walleye.");
    if (process.env.PREVIEW_DIR) { await page.waitForTimeout(700); await page.screenshot({ path: `${process.env.PREVIEW_DIR}/home-erie.png` }); }

    // Back on Lake Michigan: no second announcement this visit, and Erie's tab marks the port last used there.
    await page.locator("[data-port-button]").click();
    await picker.getByRole("tab", { name: "Michigan" }).click();
    await picker.locator(`[data-port-row="${current}"] .pp-port`).click();
    await expect(page.locator("[data-trip-card] [data-lake-line]")).toHaveText("Lake Michigan");
    await expect(page.locator("[data-lake-toast]")).toHaveCount(0);
    await page.locator("[data-port-button]").click();
    await picker.getByRole("tab", { name: "Erie" }).click();
    await expect(picker.locator("[data-last-used]")).toHaveText("Last used");
    await expect(picker.locator("[data-port-row='Test Monroe'] [data-last-used]")).toBeVisible();
    // The account's copy is saved after the screen changes, so wait for it.
    await expect.poll(() => db.query("select last_port_by_lake from public.profiles where user_id = $1", [owner.id]).then((r) => r.rows[0]?.last_port_by_lake)).toMatchObject({ erie: "Test Monroe", michigan: current });
  });

  test("Port and day: the day first, Done at the top and focused (no keyboard), lake segments with the last port, one list", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("waypoint.last-port-by-lake", JSON.stringify({ erie: "Test Monroe" })));
    await signIn(page, owner);
    await page.goto("/");
    // No lake button on Home: the lake is words on the date line.
    await expect(page.locator("[data-trip-card] [data-lake-line]")).toHaveText("Lake Michigan");
    await expect(page.locator("[data-trip-card] [data-lake-chip]")).toHaveCount(0);
    const current = (await page.locator("[data-port-name]").textContent())!;

    await page.locator("[data-port-button]").click();
    const sheet = page.getByRole("dialog", { name: "Port and day" });
    // Done is at the top and takes the focus, so the search box does not open the keyboard.
    await expect(sheet.locator("[data-sheet-done]")).toBeFocused();
    await expect(sheet.locator("[data-port-search]")).not.toBeFocused();
    // The day strip comes before the port: read in one go, so a sheet still sliding up can't split the two readings.
    expect(await sheet.evaluate((el) => {
      const strip = el.querySelector("[data-strip]")!, picker = el.querySelector("[data-port-picker]")!;
      return Boolean(strip.compareDocumentPosition(picker) & Node.DOCUMENT_POSITION_FOLLOWING) && strip.getBoundingClientRect().top < picker.getBoundingClientRect().top;
    })).toBe(true);
    const seg = page.locator("[data-lake-rows]");
    await expect(seg.locator("[data-lake-row='michigan'] [data-lake-last]")).toHaveCount(0);
    await expect(seg.locator("[data-lake-row='erie'] [data-lake-last]")).toHaveText("last: Test Monroe");
    await expect(page.getByRole("heading", { name: /^Ports on/ })).toHaveCount(0);
    await expect.poll(async () => Math.min(...(await Promise.all((await seg.getByRole("tab").all()).map(async (b) => (await b.boundingBox())!.height))))).toBeGreaterThanOrEqual(48);
    // The current port is checked.
    await expect(page.locator(`[data-port-row="${current}"] .pp-port`)).toHaveAttribute("aria-current", "true");
    for (const theme of ["night", "day", "red"]) {
      await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
      if (process.env.PREVIEW_DIR) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.PREVIEW_DIR}/port-and-day-${theme}.png` }); }
    }
    await page.evaluate(() => document.documentElement.setAttribute("data-theme", "night"));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

    // A segment swaps the list only; a port goes there.
    await seg.getByRole("tab", { name: "Lake Erie" }).click();
    await expect(page.locator("[data-lake-ports='erie']")).toBeVisible();
    await expect(page.locator("[data-port-name]")).toHaveText(current);
    await page.locator("[data-port-row='Test Monroe'] .pp-port").click();
    await expect(page.locator("[data-port-picker]")).toBeHidden();
    await expect(page.locator("[data-port-name]")).toHaveText("Test Monroe");
    await expect(page.locator("[data-trip-card] [data-lake-line]")).toHaveText("Lake Erie");
    await expect(page.locator("[data-lake-toast]")).toHaveText("Now showing Lake Erie, walleye.");
  });

  test("search covers every lake and names each result's lake; one line under the list sets the home port; all three themes", async ({ page }) => {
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
    await picker.locator("[data-port-row='Test Toledo'] .pp-port").click();
    await page.locator("[data-port-button]").click();
    // The port picked isn't the home port: one line under the list offers to make it home; the house moves to its row.
    const make = picker.locator("[data-make-home]");
    await expect(make).toHaveText("Make Test Toledo my home port");
    await make.click();
    await expect(make).toHaveCount(0);
    await expect(picker.locator("[data-port-row='Test Toledo'] [data-home-mark]")).toBeVisible();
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

  test("My depths on the walleye side: the owner adds a depth by hand, sees it labeled, and removes it; every control is 48px tall", async ({ page }) => {
    await db.query("delete from public.model_sizes where model_id in (select m.id from public.models m join public.makers k on k.id = m.maker_id where k.name = 'Test Depth Maker')");
      await db.query("delete from public.models where maker_id in (select id from public.makers where name = 'Test Depth Maker')");
      await db.query("delete from public.makers where name = 'Test Depth Maker'");
    const maker = (await db.query("insert into public.makers (name) values ('Test Depth Maker') returning id")).rows[0].id;
    const model = (await db.query("insert into public.models (maker_id, name, lure_type, body_style) values ($1, 'Test Deep Crank', 'crankbait', 'deep_diver') returning id", [maker])).rows[0].id;
    await db.query("insert into public.model_sizes (model_id, size_label, target) values ($1, '4-3/4 in', 'walleye')", [model]);
    await db.query("delete from public.dive_observations where user_id = $1", [owner.id]);
    try {
      await signIn(page, owner);
      await page.goto("/boat");
      // The salmon and trout side has no depths card, and asks the server for none.
      await expect(page.locator("[data-setup-target]")).toBeVisible();
      await expect(page.locator("[data-my-depths]")).toHaveCount(0);
      await page.locator("[data-setup-target]").getByRole("radio", { name: "Walleye" }).click();
      const card = page.locator("[data-my-depths]");
      await expect(card.locator("[data-depths-empty]")).toContainText("None yet.");
      await card.getByRole("button", { name: "Add a depth" }).click();

      const form = page.locator("[data-add-depth]");
      await expect(form.getByRole("heading", { level: 1, name: "Add a depth" })).toBeFocused();
      // Save with nothing set says what is missing and keeps the form.
      await form.getByRole("button", { name: "Save depth" }).click();
      await expect(form.getByRole("alert")).toHaveText("Set the feet out and the depth.");
      await form.getByLabel("Lure").selectOption({ label: "Test Depth Maker Test Deep Crank" });
      await form.getByLabel("What took it down").fill("2 oz snap weight");
      await form.getByLabel("Line", { exact: true }).selectOption("mono");
      await form.getByRole("button", { name: "More line test" }).click();
      await form.getByRole("button", { name: "More feet out" }).click();
      await form.getByRole("button", { name: "More speed" }).click();
      await form.getByRole("button", { name: "More depth it ran" }).click();
      await form.getByRole("button", { name: "More depth it ran" }).click();
      for (const el of await page.locator("main :is(button, a, select, input):visible").all()) expect((await el.boundingBox())!.height, await el.getAttribute("aria-label") ?? await el.innerText()).toBeGreaterThanOrEqual(48);
      await form.getByRole("button", { name: "Save depth" }).click();

      const row = card.locator("[data-depth-row]");
      await expect(row).toHaveCount(1);
      await expect(row.locator("[data-depth-what]")).toHaveText("Test Depth Maker Test Deep Crank, 2 oz snap weight");
      await expect(row.locator("[data-depth-line]")).toHaveText("80 ft back at 2 mph: 16 ft down");
      await expect(row.locator("[data-depth-how]")).toHaveText("10 lb mono · Typed in");
      expect((await db.query("select method, feet_out::float, depth_ft::float, device_id from public.dive_observations where user_id = $1", [owner.id])).rows)
        .toEqual([{ method: "typed", feet_out: 80, depth_ft: 16, device_id: "2 oz snap weight" }]);
      for (const el of await page.locator("main :is(button, a, select):visible").all()) expect((await el.boundingBox())!.height, await el.getAttribute("aria-label") ?? await el.innerText()).toBeGreaterThanOrEqual(48);

      // It is still there after a reload, and Remove asks first.
      await page.reload();
      await page.locator("[data-setup-target]").getByRole("radio", { name: "Walleye" }).click();
      await expect(row).toHaveCount(1);
      await row.getByRole("button", { name: /^Remove: 80 ft back/ }).click();
      await row.getByRole("group", { name: "Remove this depth" }).getByRole("button", { name: "Keep" }).click();
      await expect(row).toHaveCount(1);
      await row.getByRole("button", { name: /^Remove: 80 ft back/ }).click();
      await row.getByRole("group", { name: "Remove this depth" }).getByRole("button", { name: "Remove" }).click();
      await expect(card.locator("[data-depths-empty]")).toBeVisible();
      expect((await db.query("select count(*)::int as n from public.dive_observations where user_id = $1", [owner.id])).rows[0].n).toBe(0);
    } finally {
      await db.query("delete from public.dive_observations where user_id = $1", [owner.id]);
      await db.query("delete from public.model_sizes where model_id in (select m.id from public.models m join public.makers k on k.id = m.maker_id where k.name = 'Test Depth Maker')");
      await db.query("delete from public.models where maker_id in (select id from public.makers where name = 'Test Depth Maker')");
      await db.query("delete from public.makers where name = 'Test Depth Maker'");
    }
  });

  test("a new walleye port's catches screen says which level it is showing and asks for a trip; a Lake Michigan port says neither", async ({ page }) => {
    await page.goto("/port/test-monroe/catches");
    const label = page.locator("[data-fallback-label]"), prompt = page.locator("[data-fallback-prompt]");
    await expect(label).toHaveText("Starting pattern. No catches logged here yet.");
    await expect(label).toHaveAttribute("data-fallback-label", "pattern");
    await expect(prompt).toHaveText("Log a trip to start this port's numbers.");
    for (const theme of ["night", "day", "red"]) {
      await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
      await expect(label).toBeVisible();
      await expect(prompt).toBeVisible();
    }
    await page.goto("/port/ludington/catches");
    await expect(page.getByRole("tab", { name: "This port" })).toBeVisible();
    await expect(page.getByRole("tabpanel", { name: "This port" })).toBeVisible();
    await expect(page.locator("[data-fallback-label]")).toHaveCount(0);
    await expect(page.locator("[data-fallback-prompt]")).toHaveCount(0);
  });

  test("the lake map: no chip for a visitor; the owner's chip opens the lakes, reframes the map to Lake Erie with its own ports and layers, and a tap on a pin makes it the current port", async ({ page }) => {
    // Lake Erie's own grid, an hour and a half old. Lake Michigan has none here, so a legend can only be Lake Erie's.
    await db.query("delete from public.lake_surface where lake_id = 'erie'");
    await db.query(`insert into public.lake_surface (lake_id, run_at, valid_at, cell_deg, cells) values ('erie', '2026-10-14T12:00:00Z', '2026-10-14T12:00:00Z', 0.05, $1::jsonb)`,
      [JSON.stringify([[41.875, -83.225, 14, null, 0.2], [41.875, -83.175, 15, null, 0.2], [41.925, -83.225, 15.5, null, 0.1], [41.925, -83.175, 16, null, 0.1]])]);
    try {
      // A visitor: one lake, no chip, Lake Michigan's map.
      await page.goto("/map");
      await expect(page.locator("[data-lake-map]")).toHaveAttribute("data-lake", "michigan");
      await expect(page.locator("[data-lake-chip]")).toHaveCount(0);
      await expect(page.locator("[data-viewing-bar]")).toHaveCount(0);
      await expect(page.locator("[data-lake-map] [data-port='Test Monroe']")).toHaveCount(0);

      // The owner, whose current port is Ludington: the map opens on Lake Michigan, with the chip.
      await signIn(page, owner);
      await page.goto("/map");
      const chip = page.locator("[data-lake-chip]");
      await expect(chip).toHaveText("Lake Michigan");
      await expect(page.locator("[data-lake-map]")).toHaveAttribute("data-lake", "michigan");
      await expect(page.locator("[data-viewing-bar]")).toHaveCount(0);
      const michiganCard = (await page.locator("[data-lake-map]").boundingBox())!;
      await chip.click();
      const items = page.locator("#lake-menu [data-lake]");
      await expect(items).toHaveText(["Lake Michigan", "Lake Erie"]);
      await expect(items.first()).toHaveAttribute("aria-pressed", "true");
      for (const el of [chip, items.first(), items.last()]) expect((await el.boundingBox())!.height).toBeGreaterThanOrEqual(48);

      // Lake Erie: its ports and no Lake Michigan port, its grid's legend with the run's time, and the bar.
      await items.last().click();
      const map = page.locator("[data-lake-map][data-lake='erie']");
      await expect(map).toBeVisible();
      // Every lake's map is the same size as Lake Michigan's.
      const erieCard = (await map.boundingBox())!;
      expect(Math.abs(erieCard.height - michiganCard.height)).toBeLessThan(1);
      expect(Math.abs(erieCard.width - michiganCard.width)).toBeLessThan(1);
      await expect(chip).toHaveText("Lake Erie");
      await expect(chip).toHaveAttribute("aria-expanded", "false");
      await expect(map.locator("[data-port='Test Monroe']")).toBeVisible();
      await expect(map.locator("[data-port='Ludington']")).toHaveCount(0);
      await expect(map).toHaveAttribute("data-surface-cells", "4");
      const legend = page.locator("[data-surface-legend]");
      await expect(legend).toContainText("Surface temperature, °F");
      await expect(legend).toContainText("Modeled · run 8:00 AM");
      // No water in this grid has a break, so the break layer is not offered: only layers with data are listed.
      await expect(legend.getByRole("button", { name: "Break depth" })).toHaveCount(0);
      const bar = page.locator("[data-viewing-bar]");
      await expect(bar).toHaveText("Viewing Lake Erie. Tap a port to switch.");
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/erie-map.png`, fullPage: true });
      expect(await page.evaluate(() => localStorage.getItem("last-port"))).toBe("Ludington");
      for (const theme of ["night", "day", "red"]) {
        await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
        await expect(bar).toBeVisible();
        await expect(chip).toBeVisible();
      }

      // A tap on a pin switches to it: it is the current port, and the bar goes.
      // The ports here sit close together, so each one's tap area is its own label row.
      await map.locator("[data-port='Test Monroe'] text").click();
      await expect(bar).toHaveCount(0);
      await expect(page.locator("[data-port-sheet]")).toContainText("Test Monroe");
      expect(await page.evaluate(() => localStorage.getItem("last-port"))).toBe("Test Monroe");
      // Its headline is the walleye brief's: it starts with the lake and basin (no AI key here, so the template's line).
      await expect(page.locator("[data-port-sheet] [data-headline]")).toContainText("Lake Erie, Western Basin.");

      // Back on Lake Michigan the map is Lake Michigan's again, and now it is the lake being visited.
      await chip.click();
      await items.first().click();
      await expect(page.locator("[data-lake-map]")).toHaveAttribute("data-lake", "michigan");
      await expect(page.locator("[data-lake-map] [data-port='Ludington']")).toBeVisible();
      await expect(page.locator("[data-surface-legend]")).toHaveCount(0);
      await expect(page.locator("[data-viewing-bar]")).toHaveText("Viewing Lake Michigan. Tap a port to switch.");

      // Opened again, the map starts on the current port's lake.
      await page.goto("/map");
      await expect(page.locator("[data-lake-map]")).toHaveAttribute("data-lake", "erie");
      await expect(page.locator("[data-viewing-bar]")).toHaveCount(0);
    } finally {
      await db.query("delete from public.lake_surface where lake_id = 'erie'");
    }
  });

  test("water clarity is asked as Clear, Stained, Muddy on a walleye port and in Lake Michigan's own words on a Lake Michigan port; the answer is kept for the port", async ({ page }) => {
    // Lake Michigan, as a visitor: the words it has always used.
    await page.goto("/?port=Ludington");
    const group = page.getByRole("group", { name: "Water clarity", exact: true });
    await expect(group.getByRole("radio")).toHaveCount(4);
    await expect(group.locator("label")).toHaveText(["Clear", "Stained", "Murky", "Not sure"]);

    // A walleye port, as the owner: Muddy, and every choice 48px tall.
    await signIn(page, owner);
    await page.goto("/?port=Test%20Monroe");
    await expect(page.locator("[data-port-name]")).toHaveText("Test Monroe");
    await expect(group.locator("label")).toHaveText(["Clear", "Stained", "Muddy", "Not sure"]);
    for (const label of await group.locator("label").all()) expect((await label.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    for (const theme of ["night", "day", "red"]) {
      await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
      await expect(group.getByText("Muddy", { exact: true })).toBeVisible();
    }
    // One tap. The value kept is the rules' own word, with the time it was given.
    await group.getByText("Muddy", { exact: true }).click();
    const kept = await page.evaluate(() => JSON.parse(localStorage.getItem("clarity:Test Monroe") ?? "null") as { value: string; at: string } | null);
    expect(kept?.value).toBe("murky");
    expect(Number.isNaN(Date.parse(kept!.at))).toBe(false);
    // Lake Michigan's answer is its own: nothing was kept for Ludington.
    expect(await page.evaluate(() => localStorage.getItem("clarity:Ludington"))).toBeNull();
  });

  test("limits link, lake notice, and the Ontario line at a walleye port; none of them at a Lake Michigan port", async ({ page, request }) => {
    // The fixed date is in October: Lake Erie's algae notice is in season for a Western Basin port.
    const monroe = await (await request.get("/api/ports/limits?port=Test%20Monroe")).json();
    expect(monroe.link).toEqual({ url: "https://www.michigan.gov/dnrdigests", jurisdiction: "MI" });
    expect(monroe.notices.map((n: { text: string }) => n.text)).toEqual(["Algae bloom forecast active"]);
    expect(monroe.border.miles).toBe(2);
    expect(await (await request.get("/api/ports/limits?port=Ludington")).json()).toEqual({ link: null, notices: [], border: null });

    // Lake Michigan's Home: no link, no notice.
    await page.goto("/");
    await answerHome(page);
    await expect(page.locator("[data-row='reports']")).toBeVisible();
    await expect(page.locator("[data-row='limits']")).toHaveCount(0);
    await expect(page.locator("[data-row^='notice-']")).toHaveCount(0);

    // The owner at a walleye port: the agency's page and NOAA's forecast, each a link that opens in a new tab.
    await signIn(page, owner);
    await page.goto("/?port=Test%20Monroe");
    await expect(page.locator("[data-port-name]")).toHaveText("Test Monroe");
    // A walleye port's one depth question, then the rest as on any Home.
    await page.locator("[data-marks-depth] input").fill("24");
    await answerHome(page);
    const limits = page.locator("[data-row='limits'] a"), algae = page.locator("[data-row='notice-algae'] a");
    await expect(limits).toContainText("Check current limits");
    await expect(limits).toHaveAttribute("href", "https://www.michigan.gov/dnrdigests");
    await expect(limits).toHaveAttribute("target", "_blank");
    await expect(algae).toContainText("Algae bloom forecast active");
    await expect(algae).toHaveAttribute("href", "https://coastalscience.noaa.gov/science-areas/habs/hab-forecasts/lake-erie/");
    await expect(page.locator("[data-row='notice-low_oxygen']")).toHaveCount(0);
    for (const theme of ["night", "day", "red"]) {
      await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
      for (const el of [limits, algae]) { await expect(el).toBeVisible(); expect((await el.boundingBox())!.height).toBeGreaterThanOrEqual(48); }
    }

    // The map: Lake Erie has the dashed line with its one word. Lake Michigan has none.
    await page.evaluate(() => localStorage.setItem("last-port", "Test Monroe"));
    await page.goto("/map");
    await expect(page.locator("[data-lake-map][data-lake='erie']")).toBeVisible();
    await expect(page.locator("[data-ontario-line] text")).toHaveText("Ontario");
    await expect(page.locator("[data-ontario-line] path")).toHaveCount(1);
  });

  test("Ask Waypoint at a walleye port: an Ontario limits question gets Ontario's page and no rule; a question about another lake names its port and leaves this one on screen", async ({ page }) => {
    await signIn(page, owner);
    await page.goto("/?port=Test%20Monroe");
    await expect(page.locator("[data-port-name]")).toHaveText("Test Monroe");
    await page.locator(".bottom-ask").click();
    const sheet = page.getByRole("dialog", { name: "Ask Waypoint" });
    await sheet.getByLabel("Your question").fill("What's the walleye limit in Ontario?");
    await sheet.getByRole("button", { name: "Ask", exact: true }).click();
    const answer = sheet.locator("[data-ask-answer]");
    await expect(answer.locator(".ask-text")).toHaveText("Waypoint does not state limits, seasons or licence rules. Ontario sets them for its waters of Lake Erie: its own page is linked below.");
    await expect(answer.locator(".ask-source")).toHaveText("From Ontario's own page.");
    const link = answer.locator("[data-ask-card='links'] a.ask-card-head");
    await expect(link).toHaveCount(1);
    await expect(link).toHaveAttribute("href", "https://www.ontario.ca/document/ontario-fishing-regulations-summary/fisheries-management-zone-19");
    await expect(link).toHaveAttribute("target", "_blank");
    for (const theme of ["night", "day", "red"]) {
      await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
      await expect(link).toBeVisible();
      expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    }

    // Another lake by name: answered for one of its ports, which the source line names. The port on screen stays.
    await sheet.getByLabel("Your question").fill("How's the water on Lake Michigan today?");
    await sheet.getByRole("button", { name: "Ask", exact: true }).click();
    await expect(answer.locator(".ask-source")).toHaveText(/^For .+, Lake Michigan\. From /);
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(page.locator("[data-port-name]")).toHaveText("Test Monroe");
  });

  test("a walleye port asks for the depth of marks on sonar and answers with walleye lures at and above them; Lake Michigan asks what it always did", async ({ page }) => {
    // Lake Michigan, as a visitor: no marks question, and the fish picker is there.
    await page.goto("/?port=Ludington");
    await expect(page.getByRole("group", { name: "Water clarity", exact: true })).toBeVisible();
    await expect(page.locator("[data-marks-depth]")).toHaveCount(0);
    await expect(page.locator("[data-target-picker]")).toHaveCount(1);

    await signIn(page, owner);
    await page.goto("/?port=Test%20Monroe");
    await expect(page.locator("[data-port-name]")).toHaveText("Test Monroe");
    await expect(page.locator("[data-target-picker]")).toHaveCount(0);
    const marks = page.locator("[data-marks-depth] input");
    await expect(marks).toBeVisible();
    expect((await marks.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    // No break or lure depth is asked here: the marks are the one depth question.
    await expect(page.getByRole("group", { name: "What you know", exact: true })).toHaveCount(0);
    for (const theme of ["night", "day", "red"]) {
      await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
      await expect(page.locator("[data-marks-depth]")).toContainText("Depth of marks on sonar");
    }
    for (const [legend, option] of [["Water clarity", "Stained"], ["Sky", "Bright"], ["Wind", "Breezy or more"]] as const) {
      const group = page.getByRole("group", { name: legend, exact: true });
      if (await group.count()) await group.getByText(option, { exact: true }).click();
    }
    await marks.fill("24");
    await marks.blur();
    await expect(page.locator("[data-answer-speed]")).toBeVisible({ timeout: 15_000 });
    const answer = page.locator("[data-answer]");
    await expect(answer).toContainText("19–24 ft");
    await expect(answer).toContainText("depth comes from the marks on your sonar");
    await expect(answer).toContainText("Crankbait");
    await expect(page.locator("[data-you-said]")).toContainText("24 ft");
    await expect(page.locator("body")).toContainText(/E2E Deep Crank|E2E Harness|E2E Streak/);
    await expect(page.locator("body")).not.toContainText("Flasher");
    // The brief names the lake and basin (the template's line here: the run has no AI key).
    await expect(page.locator("[data-brief]").first()).toContainText("Lake Erie, Western Basin.");
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/walleye-home.png`, fullPage: true });
  });

  test("the port in the address opens every time, though the owner's home port is on another port of the lake in testing", async ({ page }) => {
    // The home port set earlier in this file is on the account: a new visit reads it back onto the phone.
    await signIn(page, owner);
    await page.goto("/?port=Test%20Monroe");
    await expect(page.locator("[data-port-name]")).toHaveText("Test Monroe");
    await expect.poll(() => page.evaluate(() => localStorage.getItem("fathom.home-port"))).toBe("Test Toledo");
    await page.locator("[data-marks-depth] input").fill("24");
    await answerHome(page);

    // The same address again. Neither the port asked for nor the home port is in the list the page arrives with:
    // both appear when the owner's lakes in testing do, and the address comes first.
    for (let visit = 0; visit < 2; visit++) {
      await page.goto("/?port=Test%20Monroe");
      await expect(page.locator("[data-port-name]")).toHaveText("Test Monroe");
      await page.waitForLoadState("networkidle");
      await expect(page.locator("[data-port-name]")).toHaveText("Test Monroe");
    }
    // Without a port in the address, Home opens on the home port as before.
    await page.goto("/");
    await expect(page.locator("[data-port-name]")).toHaveText("Test Toledo");
  });

  test("a walleye spread shows how each rod gets the lure down, and a board view of each side from the outside in; a lead comes only from the angler's own depths", async ({ page }) => {
    await signIn(page, owner);
    // The owner's walleye rods: a typical walleye boat, unless an earlier test already saved one.
    await page.goto("/boat");
    await page.locator("[data-setup-target]").getByRole("radio", { name: "Walleye" }).click();
    const typical = page.getByRole("button", { name: "Use a typical walleye boat" });
    await expect(typical.or(page.locator("[data-rod-card]").first())).toBeVisible();
    if (await typical.count()) { await typical.click(); await expect(page.getByText("Saved.")).toBeVisible(); }
    // The angler's own depths for these lures on a flat line only: the flat lines get their feet out, the snap weights and divers do not.
    await db.query("delete from public.dive_observations where user_id = $1", [owner.id]);
    await db.query(
      `insert into public.dive_observations (user_id, lure_model_id, device_id, feet_out, depth_ft, method)
       select $1, m.id, null, 70, depth.ft, 'typed' from public.models m join public.makers k on k.id = m.maker_id
       cross join generate_series(19, 24) as depth(ft) where k.name = 'E2E Walleye Co.'`, [owner.id]);

    const answer = async () => {
      await page.goto("/?port=Test%20Monroe");
      await expect(page.locator("[data-port-name]")).toHaveText("Test Monroe");
      const marks = page.locator("[data-marks-depth] input");
      await expect(marks).toBeVisible();
      for (const [legend, option] of [["Water clarity", "Stained"], ["Sky", "Bright"], ["Wind", "Breezy or more"]] as const) {
        const group = page.getByRole("group", { name: legend, exact: true });
        if (await group.count()) await group.getByText(option, { exact: true }).click();
      }
      await marks.fill("24");
      await marks.blur();
      await expect(page.locator("[data-answer-speed]")).toBeVisible({ timeout: 15_000 });
      await page.locator("[data-boat-card]").getByRole("button").click();
      await expect(page.locator("[data-walleye-spread]")).toBeVisible();
    };
    await answer();
    const spread = page.locator("[data-walleye-spread]");
    // The rod view: every line says how it gets down. A lead the angler has not measured is unknown, said once in the spec's words.
    const rows = spread.locator("[data-boat-spread] li");
    expect(await rows.count()).toBeGreaterThan(0);
    for (const li of await rows.all()) await expect(li.locator("[data-line-delivery]")).toHaveText(/Snap weight|Flat line|Diver/);
    await expect(spread.locator("[data-boat-spread] li[data-side] [data-line-delivery]").first()).toContainText(/(Port|Starboard) side/);
    await expect(spread.locator("li[data-rod-type='diver'] [data-line-delivery]").first()).toContainText("Feet out not known yet");
    await expect(spread.locator("li[data-side] [data-line-delivery]").filter({ hasText: "Snap weight" }).first()).toContainText("Feet out not known yet");
    await expect(spread.locator("li[data-side] [data-line-delivery]").filter({ hasText: "Flat line" }).first()).toContainText(/70 ft out ran \d+ ft, from your depths/);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/walleye-rods.png` });
    await expect(spread.locator("[data-lead-unknown]")).toHaveText("Start 60 to 80 ft back. Depth unknown; tick bottom once and Waypoint will remember it.");
    await expect(spread).not.toContainText("Tern");

    // The two views are buttons 48px tall; the one in use says so without colour.
    const rodsView = spread.locator("[data-view='rods']"), boardsView = spread.locator("[data-view='boards']");
    for (const b of [rodsView, boardsView]) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await expect(rodsView).toHaveAttribute("aria-pressed", "true");
    await boardsView.click();
    await expect(boardsView).toHaveAttribute("aria-pressed", "true");
    const view = spread.locator("[data-board-view]");
    for (const theme of ["night", "day", "red"]) {
      await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
      await expect(view.locator("[data-board-side='port'] h3")).toHaveText("Port side");
      await expect(view.locator("[data-board-side='starboard'] h3")).toHaveText("Starboard side");
      if (process.env.SHOTS) { await page.waitForTimeout(700); await page.screenshot({ path: `${process.env.SHOTS}/walleye-boards-${theme}.png` }); }
    }
    // Each side reads from the outside board in, shallowest first.
    for (const side of ["port", "starboard"]) {
      const lines = view.locator(`[data-board-side='${side}'] li`);
      const places = await lines.evaluateAll((all) => all.map((li) => li.getAttribute("data-place")));
      expect(places[0]).toBe("outside");
      expect(places[places.length - 1]).toBe("inside");
      const depths = (await lines.locator(".font-data").allTextContents()).map((t) => parseInt(t, 10));
      expect(depths).toEqual([...depths].sort((x, y) => x - y));
    }
    await expect(view.locator("[data-board-side='boat'] li").first()).toContainText("Diver");

    await db.query("delete from public.dive_observations where user_id = $1", [owner.id]);

    // Lake Michigan's rods sheet is what it was: no views, no delivery lines.
    await page.goto("/?port=Ludington");
    await expect(page.locator("[data-walleye-spread]")).toHaveCount(0);
  });

  test("a walleye trip: Muddy at the start, walleye lures, how the line gets down, ticked bottom and a walleye landed; a Lake Michigan port and another angler get the trip they always had", async ({ page, browser }) => {
    await db.query(
      `insert into public.angler_choices (user_id, improve_app, privacy_version_seen, answered_at) values ($1, 'no', 'test', now()), ($2, 'no', 'test', now())
       on conflict (user_id) do update set improve_app = 'no', privacy_version_seen = 'test', answered_at = now()`, [owner.id, angler.id]);
    // Another angler: the lake is in testing, so the walleye port is not offered.
    const other = await browser.newPage();
    await other.clock.setFixedTime(new Date(NOW));
    await other.route(`${PROJECT}/**`, (route) => route.fulfill({ status: 500, body: "{}" }));
    await signIn(other, angler);
    await other.goto("/log");
    await other.getByRole("button", { name: "Start a trip" }).click();
    await expect(other.getByLabel("Port", { exact: true }).locator("option", { hasText: "Ludington" })).toHaveCount(1);
    await expect(other.getByLabel("Port", { exact: true }).locator("option", { hasText: "Test Monroe" })).toHaveCount(0);
    await other.close();

    await signIn(page, owner);
    // A fake speech engine, so the test says exactly what the angler said (as in e2e/voice.spec.ts).
    await page.addInitScript(() => {
      const w = window as unknown as Record<string, unknown>;
      const live: { on: boolean; opts: { onText: (t: string) => void; onEnd: () => void } }[] = [];
      w.__fathomSpeech = { onDevice: "available", create: (opts: never) => { const r = { on: false, opts, start() { r.on = true; live.push(r); }, stop() { r.on = false; setTimeout(() => (opts as { onEnd: () => void }).onEnd(), 10); }, abort() { r.on = false; } }; return r; } };
      w.__say = (text: string) => { const r = [...live].reverse().find((x) => x.on); if (!r) throw new Error("nothing is listening"); r.opts.onText(text); };
      window.speechSynthesis.speak = () => {};
      localStorage.setItem("fathom-hands-free", "off");
    });
    await page.goto("/log");
    await page.getByRole("button", { name: "Start a trip" }).click();
    const port = page.getByLabel("Port", { exact: true }), clarity = page.getByRole("group", { name: "Water clarity" });
    // A Lake Michigan port asks in Lake Michigan's words.
    await port.selectOption("Ludington");
    await expect(clarity.locator("label")).toHaveText(["Clear", "Stained", "Murky", "Not sure"]);
    await port.selectOption("Test Monroe");
    await expect(clarity.locator("label")).toHaveText(["Clear", "Stained", "Muddy", "Not sure"]);
    // The lines are picked one by one here, whatever rods an earlier test saved.
    const setup = page.getByRole("group", { name: "Setup" });
    if (await setup.count()) { await expect(setup).not.toContainText("My rods"); await setup.getByText("Pick lines one by one").click(); }
    await clarity.getByText("Muddy", { exact: true }).click();
    await page.getByRole("button", { name: "Start trip" }).click();
    await expect(page.getByRole("heading", { name: "Test Monroe" })).toBeVisible();
    await expect(page.locator(".lg-head")).toContainText("Muddy water");

    // The first rod: a walleye crankbait behind a 2 oz snap weight, 40 ft out, on the outside inline board.
    await page.getByRole("button", { name: /^(Set|Down), Port rigger$/ }).click();
    const rod = page.locator("section").filter({ has: page.getByRole("heading", { name: "Port rigger", exact: true }) });
    await expect(rod.getByRole("group", { name: "Lure type" }).locator("label")).toHaveText(["Crankbait", "Crawler harness", "Spoon"]);
    const lure = rod.getByLabel("Lure", { exact: true });
    await expect(lure.locator("option", { hasText: "E2E Deep Crank" })).toHaveCount(1);
    await expect(lure.locator("option", { hasText: "Magnum spoon" })).toHaveCount(0);
    await lure.selectOption({ label: (await lure.locator("option", { hasText: "E2E Deep Crank" }).textContent())! });
    await rod.getByLabel("Finish").selectOption({ label: "Purple" });
    await expect(rod.getByRole("button", { name: /Break depth/ })).toHaveCount(0);
    const delivery = rod.locator("[data-delivery]");
    await delivery.getByLabel("How it gets down").selectOption({ label: "Snap weight" });
    await delivery.getByLabel("Weight", { exact: true }).fill("2");
    await delivery.getByLabel("Feet out").fill("40");
    await delivery.getByRole("group", { name: "Board" }).getByText("Inline board", { exact: true }).click();
    await delivery.getByRole("group", { name: "Place on its side" }).getByText("Outside", { exact: true }).click();
    // Every field is 48px tall, in each theme.
    for (const theme of ["night", "day", "red"]) {
      await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
      for (const field of await delivery.locator("input[type=number], select").all()) expect((await field.boundingBox())!.height).toBeGreaterThanOrEqual(48);
      if (process.env.SHOTS) { await page.waitForTimeout(600); await page.screenshot({ path: `${process.env.SHOTS}/walleye-line-${theme}.png`, fullPage: true }); }
    }
    // The depth is typed: the app has none to start from.
    await expect(rod.getByRole("button", { name: "Type the depth" })).toBeDisabled();
    await delivery.getByLabel("Depth", { exact: true }).fill("22");
    await delivery.getByLabel("Water depth", { exact: true }).fill("30");
    await rod.getByRole("button", { name: "Line down" }).click();
    await expect(rod.locator("[data-line-delivery]")).toHaveText("2 oz snap weight, 40 ft out, inline board, outside");
    await page.getByRole("button", { name: /^Port rigger, \d+ minutes down$/ }).click();
    await expect(rod.locator('[data-tile="depth"]')).toContainText("22 ft");

    // Ticked bottom: the water depth then is how deep the lure ran.
    const tick = rod.locator("[data-tick-bottom]");
    expect((await tick.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await tick.click();
    const form = rod.locator("[data-tick-form]");
    await expect(form.getByLabel("Feet out")).toHaveValue("40");
    await form.getByLabel("Water depth now").fill("23");
    await form.getByRole("button", { name: "Save ticked bottom" }).click();
    await expect(rod.locator("[data-line-delivery]")).toContainText("ticked bottom");
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/walleye-trip.png`, fullPage: true });

    // A fish: the choices are a walleye trip's.
    await page.getByRole("button", { name: "Fish on, Port rigger" }).click();
    const fishSheet = page.getByRole("dialog", { name: "Fish on" });
    await expect(fishSheet.getByRole("radio")).toHaveCount(2);
    await expect(fishSheet.getByRole("group", { name: "What is it?" })).toContainText("Walleye");
    await fishSheet.getByRole("button", { name: "Landed" }).click();
    await fishSheet.getByRole("button", { name: "Leave it up" }).click();
    await expect(page.getByText("Synced", { exact: true })).toBeVisible();
    const kept = (await db.query(
      `select x.lure_type, x.delivery_method, x.weight_oz::float, x.lead_ft::float, x.board, x.board_position, x.ticked_bottom, x.water_depth_ft::float, x.lure_depth_ft::float, x.species, x.outcome, x.clarity, p.name as port, x.lure_id is not null as lure
       from public.passes x join public.trips t on t.id = x.trip_id join public.ports p on p.id = t.port_id where t.user_id = $1`, [owner.id])).rows;
    expect(kept).toEqual([{ lure_type: "crankbait", delivery_method: "snap_weight", weight_oz: 2, lead_ft: 40, board: "inline", board_position: "outside", ticked_bottom: true, water_depth_ft: 23, lure_depth_ft: 22, species: "walleye", outcome: "landed", clarity: "murky", port: "Test Monroe", lure: true }]);
    // The measured depth is in My depths.
    expect((await db.query("select feet_out::float, depth_ft::float, method, device_id from public.dive_observations where user_id = $1 and method = 'ticked_bottom'", [owner.id])).rows)
      .toEqual([{ feet_out: 40, depth_ft: 23, method: "ticked_bottom", device_id: "2 oz snap weight" }]);

    // Said, not tapped: "60 back" lets the line out again with the same lure and weight, and a walleye is landed by voice.
    const talk = async (words: string) => {
      const button = page.locator("[data-talk]");
      await button.dispatchEvent("pointerdown");
      await expect(button).toHaveAttribute("aria-pressed", "true");
      await page.evaluate((w) => (window as unknown as { __say: (t: string) => void }).__say(w), words);
      await button.dispatchEvent("pointerup");
    };
    await talk("port rigger sixty back");
    await expect(rod.locator("[data-line-delivery]")).toHaveText("2 oz snap weight, 60 ft out, inline board, outside");
    await talk("fish on, port rigger");
    await expect(rod.getByText(/^Fish on at /)).toBeVisible();
    await talk("landed, walleye, five pounds");
    await expect.poll(async () => (await db.query(
      `select x.delivery_method, x.weight_oz::float, x.lead_ft::float, x.lure_depth_ft::float, x.species, x.outcome, x.weight_lb::float, x.entered_by, x.ticked_bottom, x.rig_setting
       from public.passes x join public.trips t on t.id = x.trip_id where t.user_id = $1 and x.lead_ft = 60`, [owner.id])).rows)
      .toEqual([{ delivery_method: "snap_weight", weight_oz: 2, lead_ft: 60, lure_depth_ft: 22, species: "walleye", outcome: "landed", weight_lb: 5, entered_by: "voice", ticked_bottom: false, rig_setting: null }]);
    await db.query("delete from public.trips where user_id = $1", [owner.id]);
    await db.query("delete from public.dive_observations where user_id = $1", [owner.id]);
  });
});
