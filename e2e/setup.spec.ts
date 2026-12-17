/**
 * First-time setup and My boat (docs/SETUP-FLOW-SPEC.md, Tests). Each test starts on a fresh device unless it says
 * otherwise. Sign-in is faked as in log.spec.ts: tokens signed with the run's key pair.
 */
import { createSign, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { KEY_DIR } from "./global-setup";
import { FRESH_DEVICE, SEEN_SETUP } from "./seen-setup";

const PROJECT = "https://e2e.supabase.test";
const NOW = "2026-10-14T14:00:00Z";
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
function tokenFor(user: { id: string; email: string }) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const body = `${b64({ alg: "ES256", kid: "e2e", typ: "JWT" })}.${b64({ iss: `${PROJECT}/auth/v1`, aud: "authenticated", role: "authenticated", sub: user.id, email: user.email, exp })}`;
  const sig = createSign("SHA256").update(body).sign({ key: readFileSync(join(KEY_DIR, "e2e-private.pem"), "utf8"), dsaEncoding: "ieee-p1363" });
  return { token: `${body}.${sig.toString("base64url")}`, exp };
}
async function signIn(page: Page, user: { id: string; email: string }) {
  const { token, exp } = tokenFor(user);
  const session = { access_token: token, refresh_token: "e2e-refresh", token_type: "bearer", expires_in: 3600, expires_at: exp, user: { id: user.id, email: user.email, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: NOW } };
  await page.addInitScript((s) => localStorage.setItem("sb-e2e-auth-token", JSON.stringify(s)), session);
  return token;
}

const flow = (page: Page) => page.locator("[data-setup-flow]");
const step = async (page: Page, n: number) => { await expect(flow(page)).toHaveAttribute("data-step", String(n)); await expect(page.getByText(`Step ${n} of 4`)).toBeVisible(); };
/** Answers whatever Home asks, so the recommendation shows. Which questions come up depends on the cache. */
async function answer(page: Page) {
  const answers: [string, string][] = [["Water clarity", "Clear"], ["Sky", "Bright"], ["Wind", "Breezy or more"], ["What you know", "I know the break"]];
  await expect(async () => {
    for (const [group, option] of answers) {
      const choice = page.getByRole("group", { name: group, exact: true }).getByRole("radio", { name: option, exact: true });
      if (await choice.count() && !(await choice.isChecked())) await choice.check({ force: true });
    }
    const depth = page.getByLabel("Break depth, in feet");
    if (await depth.count() && !(await depth.inputValue())) await depth.fill("60");
    await expect(page.locator("[data-answer-spread]")).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 20_000 });
}
const counter = (page: Page, row: string) => page.getByRole("group", { name: row, exact: true });
const more = (page: Page, row: string) => counter(page, row).getByRole("button", { name: `More: ${row}` });

test.describe("first-time setup", () => {
  test.use({ storageState: FRESH_DEVICE });
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date(NOW));
    await page.route(`${PROJECT}/**`, (route) => route.fulfill({ status: 500, body: "{}" }));
  });

  test("skipping every step lands on a Grand Haven recommendation with the default boat, labeled Default", async ({ page }) => {
    await page.goto("/");
    await step(page, 1);
    for (const n of [1, 2, 3]) { await step(page, n); await page.getByRole("button", { name: "Skip" }).click(); }
    await step(page, 4);
    await page.getByRole("button", { name: "Not now" }).click();
    await expect(flow(page)).toHaveCount(0);
    await expect(page.locator("[data-port-name]")).toHaveText("Grand Haven");
    await answer(page);
    // With no setups the line under Start a trip says so (docs/HOME-H1C.md, 4); the default spread still runs.
    await expect(page.locator("[data-boat-name]")).toHaveText("No rods set up yet");
    // Setup is offered once: reopening the app goes straight to Home, with the quiet line to save the setup.
    await page.reload();
    await expect(page.locator("[data-port-name]")).toHaveText("Grand Haven");
    await expect(flow(page)).toHaveCount(0);
    await expect(page.locator("[data-save-line]").getByRole("button", { name: "Save your setup", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Dismiss Save your setup" }).click();
    await expect(page.locator("[data-save-line]")).toHaveCount(0);
  });

  test("choosing Ludington in step 1 makes the home screen and the first recommendation use Ludington", async ({ page }) => {
    const asked: { port: string }[] = [];
    page.on("request", (r) => { if (r.url().endsWith("/api/recommend") && r.method() === "POST") asked.push(r.postDataJSON()); });
    await page.goto("/");
    await page.getByLabel("Home port").selectOption("Ludington");
    await page.getByRole("button", { name: "Next" }).click();
    for (const n of [2, 3]) { await step(page, n); await page.getByRole("button", { name: "Skip" }).click(); }
    await page.getByRole("button", { name: "Not now" }).click();
    await expect(page.locator("[data-port-name]")).toHaveText("Ludington");
    await expect.poll(() => asked.length).toBeGreaterThan(0);
    expect(asked.every((a) => a.port === "Ludington")).toBe(true);
    expect(await page.evaluate(() => localStorage.getItem("fathom.home-port"))).toBe("Ludington");
  });

  test("2 downriggers and 2 coppers make a spread of 4 rods, with no diver or lead core in it", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("Home port").selectOption("Ludington");
    await page.getByRole("button", { name: "Next" }).click();
    await step(page, 2);
    await expect(page.locator("[data-rods-total]")).toHaveText("0 rods");
    await more(page, "Downrigger").click();
    await more(page, "Downrigger").click();
    await more(page, "Copper").click();
    await more(page, "Copper, 300 ft").click();
    await expect(page.locator("[data-rods-total]")).toHaveText("4 rods");
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByRole("button", { name: "Skip" }).click();
    await page.getByRole("button", { name: "Not now" }).click();
    await answer(page);
    // The spread on the rods is in the My rods sheet, opened from the line under Start a trip (docs/HOME-H1C.md, 4).
    await expect(page.locator("[data-boat-name]")).toHaveText(/ · 4 lines$/);
    await page.locator("[data-boat-card]").getByRole("button").click();
    const spread = page.locator("[data-boat-spread] li");
    await expect(spread).toHaveCount(4);
    expect(new Set(await spread.evaluateAll((all) => all.map((li) => li.getAttribute("data-rod-type"))))).toEqual(new Set(["downrigger", "copper"]));
  });

  test("a 3-color and a 10-color lead core are two rows with their own counters, run at different depths", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Next" }).click();
    await more(page, "Lead core").click();
    await expect(counter(page, "Lead core, 10 color")).toContainText("1");
    await page.getByRole("button", { name: "Another length" }).click();
    await page.getByRole("group", { name: "Another lead core" }).getByRole("radio", { name: "3", exact: true }).check({ force: true });
    await page.getByRole("button", { name: "Add Lead core, 3 color" }).click();
    await more(page, "Lead core, 3 color").click();
    await expect(counter(page, "Lead core, 3 color").locator("output")).toHaveText("2");
    await expect(counter(page, "Lead core, 10 color").locator("output")).toHaveText("1");
    await counter(page, "Lead core, 3 color").getByRole("button", { name: "Fewer: Lead core, 3 color" }).click();
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByRole("button", { name: "Skip" }).click();
    await page.getByRole("button", { name: "Not now" }).click();
    await answer(page);
    await page.locator("[data-boat-card]").getByRole("button").click();
    await expect(page.locator("[data-boat-spread] li[data-rod-type='lead_core']")).toHaveCount(2);
    const depths = await page.locator("[data-boat-spread] li[data-rod-type='lead_core'] .font-data").allTextContents();
    expect(depths).toHaveLength(2);
    expect(depths[0]).not.toBe(depths[1]);
  });

  test("no thumper or weighted steel appears anywhere", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByRole("button", { name: "More", exact: true }).click();
    await expect(counter(page, "Secret weapon rig")).toBeVisible();
    await expect(page.locator("main")).not.toContainText(/thumper|weighted steel/i);
    await page.goto("/boat");
    await expect(page.locator("main")).not.toContainText(/thumper|weighted steel/i);
  });

  test("declining the location prompt leaves the port list in place and stores no position", async ({ page, context }) => {
    await context.clearPermissions();
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "geolocation", { value: { getCurrentPosition: (_ok: unknown, fail: (e: { code: number; PERMISSION_DENIED: number }) => void) => fail({ code: 1, PERMISSION_DENIED: 1 }) } });
    });
    await page.goto("/");
    await page.getByRole("button", { name: "Use my location" }).click();
    await expect(page.getByText("Location is off. Pick a port from the list.")).toBeVisible();
    await expect(page.getByLabel("Home port")).toBeVisible();
    const kept = await page.evaluate(() => JSON.stringify({ ...localStorage }));
    expect(kept).not.toMatch(/"lat"|"lon"|latitude|longitude/);
  });

  test("switching on only lake trout sends it as the preference; in the Chinook season the pre-picked fish is used", async ({ page }) => {
    const asked: Record<string, unknown>[] = [];
    page.on("request", (r) => { if (r.url().endsWith("/api/recommend") && r.method() === "POST") asked.push(r.postDataJSON()); });
    await page.goto("/");
    await page.getByRole("button", { name: "Skip" }).click();
    await page.getByRole("button", { name: "Skip" }).click();
    await step(page, 3);
    const toggles = page.getByRole("group", { name: "Targets" });
    for (const t of ["Salmon", "Steelhead", "Brown trout", "Lake trout"]) if ((await toggles.getByRole("button", { name: t }).getAttribute("aria-pressed")) === "true") await toggles.getByRole("button", { name: t }).click();
    await toggles.getByRole("button", { name: "Lake trout" }).click();
    await expect(toggles.getByRole("button", { pressed: true })).toHaveText(["Lake trout"]);
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByRole("button", { name: "Not now" }).click();
    await expect.poll(() => asked.length).toBeGreaterThan(0);
    expect(asked.at(-1)).toMatchObject({ preferred_targets: ["lake_trout"] });
    expect(asked.at(-1)).not.toHaveProperty("target");
    await answer(page);
    // October at Grand Haven is the Chinook season, which offers no lake trout, so the preference falls to the pre-picked
    // fish: lake trout, which Grand Haven's charter boats caught most in October. The picker shows the fish the server used.
    await expect(page.getByRole("radiogroup", { name: "Fishing for" }).getByRole("radio", { checked: true })).toHaveText("Lake trout");
  });

  test("the whole flow can be done with the keyboard, and every control has a label", async ({ page }) => {
    await page.goto("/");
    const unlabeled = () => page.locator("[data-setup-flow]").evaluate((root) => [...root.querySelectorAll("button, select, input, textarea, a[href]")]
      .filter((el) => {
        const name = (el.getAttribute("aria-label") ?? "").trim() || (el.textContent ?? "").trim() || (el.id && document.querySelector(`label[for="${el.id}"]`)?.textContent?.trim()) || el.closest("label")?.textContent?.trim();
        return !name;
      }).map((el) => el.outerHTML.slice(0, 80)));
    for (const n of [1, 2, 3, 4]) {
      await step(page, n);
      await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
      expect(await unlabeled(), `step ${n}`).toEqual([]);
      if (n === 4) break;
      // Tab to Next and press Enter.
      for (let i = 0; i < 80; i++) {
        await page.keyboard.press("Tab");
        if (await page.evaluate(() => document.activeElement?.textContent?.trim() === "Next")) break;
      }
      await page.keyboard.press("Enter");
    }
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      if (await page.evaluate(() => document.activeElement?.textContent?.trim() === "Not now")) break;
    }
    await page.keyboard.press("Enter");
    await expect(flow(page)).toHaveCount(0);
    await expect(page.locator("[data-port-name]")).toHaveText("Grand Haven");
  });
});

test.describe("setup and the account", () => {
  let db: pg.Client;
  const angler = { id: randomUUID(), email: "e2e-setup@example.com" }, old = { id: randomUUID(), email: "e2e-setup-old@example.com" };
  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/conditions" });
    await db.connect();
    await db.query("delete from auth.users where email like 'e2e-setup%'");
    await db.query("insert into auth.users (id, email) values ($1, $2), ($3, $4)", [angler.id, angler.email, old.id, old.email]);
    await db.query("insert into public.angler_choices (user_id, improve_app, privacy_version_seen, answered_at) values ($1, 'no', 'test', now()), ($2, 'no', 'test', now())", [angler.id, old.id]);
  });
  test.afterAll(async () => { await db.query("delete from auth.users where email like 'e2e-setup%'"); await db.end(); });

  test("a setup made before sign-in reaches the account when the emailed link is opened on another device", async ({ browser }) => {
    const phone = await browser.newContext({ storageState: FRESH_DEVICE });
    const a = await phone.newPage();
    await a.clock.setFixedTime(new Date(NOW));
    // The sign-in email: the link it would carry is caught here.
    let link = "";
    await a.route(`${PROJECT}/**`, async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.endsWith("/otp")) { link = url.searchParams.get("redirect_to") ?? (route.request().postDataJSON()?.options?.emailRedirectTo ?? ""); return route.fulfill({ status: 200, contentType: "application/json", body: "{}" }); }
      return route.fulfill({ status: 500, body: "{}" });
    });
    await a.goto("/");
    await a.getByLabel("Home port").selectOption("Ludington");
    await a.getByRole("button", { name: "Next" }).click();
    await a.getByRole("button", { name: "Use a typical boat" }).click();
    await a.getByRole("button", { name: "Next" }).click();
    await a.getByRole("button", { name: "Next" }).click();
    await a.getByLabel("Email").fill(angler.email);
    await a.getByRole("button", { name: "Send link" }).click();
    await expect(a.getByText(`A sign-in link is on its way to ${angler.email}.`, { exact: false })).toBeVisible();
    expect(link).toMatch(/\/\?setup=[A-Za-z0-9_-]+$/);
    await phone.close();

    // Another device: the link opened, signed in.
    const laptop = await browser.newContext({ storageState: FRESH_DEVICE });
    const b = await laptop.newPage();
    await b.clock.setFixedTime(new Date(NOW));
    await b.route(`${PROJECT}/**`, (route) => route.fulfill({ status: 500, body: "{}" }));
    await signIn(b, angler);
    await b.goto(new URL(link).pathname + new URL(link).search);
    await expect.poll(async () => (await db.query("select p.name from public.profiles f join public.ports p on p.id = f.default_port_id where f.user_id = $1", [angler.id])).rows[0]?.name ?? null, { timeout: 15_000 }).toBe("Ludington");
    const rods = (await db.query("select s.name, s.is_default, sum(r.count)::int as rods from public.boat_setups s join public.boat_rods r on r.setup_id = s.id where s.user_id = $1 group by 1, 2", [angler.id])).rows;
    expect(rods).toEqual([{ name: "My rods", is_default: true, rods: 8 }]);
    await expect(flow(b)).toHaveCount(0);
    await expect(b.locator("[data-port-name]")).toHaveText("Ludington");
    expect(new URL(b.url()).search).toBe("");
    await laptop.close();
  });

  test("Continue with Google at the last step keeps the setup on the phone and carries it in the return address", async ({ browser }) => {
    const phone = await browser.newContext({ storageState: FRESH_DEVICE });
    const a = await phone.newPage();
    await a.clock.setFixedTime(new Date(NOW));
    let asked = "";
    await a.route(`${PROJECT}/**`, (route) => {
      if (new URL(route.request().url()).pathname.endsWith("/authorize")) { asked = route.request().url(); return route.fulfill({ status: 200, contentType: "text/html", body: "<p>Google</p>" }); }
      return route.fulfill({ status: 500, body: "{}" });
    });
    await a.goto("/");
    await a.getByLabel("Home port").selectOption("Ludington");
    await a.getByRole("button", { name: "Next" }).click();
    await a.getByRole("button", { name: "Use a typical boat" }).click();
    await a.getByRole("button", { name: "Next" }).click();
    await a.getByRole("button", { name: "Next" }).click();
    await a.getByRole("button", { name: "Continue with Google" }).click();
    await expect.poll(() => asked).not.toBe("");
    const url = new URL(asked);
    expect(url.searchParams.get("provider")).toBe("google");
    const back = new URL(url.searchParams.get("redirect_to")!);
    expect(back.pathname).toBe("/");
    expect(back.search).toMatch(/^\?setup=[A-Za-z0-9_-]+$/);
    await phone.close();
  });

  test("an angler with an existing account never sees the flow", async ({ browser }) => {
    const device = await browser.newContext({ storageState: FRESH_DEVICE });
    const page = await device.newPage();
    await page.clock.setFixedTime(new Date(NOW));
    await page.route(`${PROJECT}/**`, (route) => route.fulfill({ status: 500, body: "{}" }));
    await signIn(page, old);
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Get a starting setup" })).toBeVisible();
    await expect(flow(page)).toHaveCount(0);
    await device.close();
  });

  test("a saved setup can be picked when starting a trip, and the trip stores which setup it used", async ({ browser, request }) => {
    const token = tokenFor(angler).token;
    const put = await request.put("/api/account/boat", { headers: { authorization: `Bearer ${token}` }, data: {
      default_port: "Ludington", preferred_targets: [], people_fishing: 2, setup_completed_at: null, setup_skipped_steps: [],
      setups: [
        { id: null, name: "Full spread", is_default: true, people_fishing: 3, rods: [{ rod_type: "downrigger", count: 2 }, { rod_type: "diver", count: 2, line_type: "wire", diver_size: "standard", diver_position: "low" }] },
        { id: null, name: "Solo, 2 rods", is_default: false, people_fishing: 1, rods: [{ rod_type: "downrigger", count: 1 }, { rod_type: "copper", count: 1, copper_ft: 300, on_board: true }] },
      ],
    } });
    expect(put.status()).toBe(200);
    const solo = ((await put.json()) as { boat: { setups: { id: string; name: string }[] } }).boat.setups.find((s) => s.name === "Solo, 2 rods")!;
    const device = await browser.newContext({ storageState: SEEN_SETUP });
    const page = await device.newPage();
    await page.clock.setFixedTime(new Date(NOW));
    await page.route(`${PROJECT}/**`, (route) => route.fulfill({ status: 500, body: "{}" }));
    await signIn(page, angler);
    await page.addInitScript(() => localStorage.setItem("last-port", "Ludington"));
    await page.goto("/log");
    await page.getByRole("button", { name: "Start a trip" }).click();
    const setup = page.getByRole("group", { name: "Setup", exact: true });
    await expect(setup.getByRole("radio", { name: "Full spread" })).toBeChecked();
    await expect(page.getByRole("group", { name: "Lines" }).getByRole("checkbox")).toHaveCount(4);
    await setup.getByText("Solo, 2 rods").click();
    await expect(page.getByRole("group", { name: "Lines" }).getByRole("checkbox")).toHaveCount(2);
    await expect(page.getByRole("group", { name: "Lines" })).toContainText("Copper 300");
    await page.getByRole("button", { name: "Start trip" }).click();
    await expect(page.getByRole("heading", { name: "Ludington" })).toBeVisible();
    await expect.poll(async () => (await db.query("select setup_id, lines from public.trips where user_id = $1", [angler.id])).rows[0] ?? null, { timeout: 15_000 })
      .toEqual({ setup_id: solo.id, lines: ["Rigger", "Copper 300"] });
    await device.close();
  });
});

test.describe("My boat", () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date(NOW));
    await page.route(`${PROJECT}/**`, (route) => route.fulfill({ status: 500, body: "{}" }));
  });
  test("is reached from the menu, keeps home port, rods, people and targets on the device, and runs setup again", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("menuitem", { name: "My boat" }).click();
    await expect(page.getByRole("heading", { name: "My boat", level: 1 })).toBeVisible();
    await page.getByRole("combobox", { name: "Home port" }).selectOption("Pentwater");
    await page.getByRole("button", { name: "Add rods one at a time" }).click();
    await page.getByRole("group", { name: "Rod types" }).getByRole("button", { name: /Downrigger/ }).click();
    await page.getByRole("button", { name: "Save rod" }).click();
    await expect(page.locator('[data-rod-card="downrigger"]')).toBeVisible();
    await page.locator("[data-people]").click();
    await page.locator("[data-people-sheet]").getByRole("button", { name: "More: People fishing" }).click();
    await page.locator("[data-people-sheet]").getByRole("button", { name: "Done" }).click();
    await expect(page.locator("[data-people]")).toContainText("6 rods allowed");
    await page.getByRole("group", { name: "Targets" }).getByRole("button", { name: "Brown trout" }).click();
    await page.reload();
    await expect(page.getByRole("combobox", { name: "Home port" })).toHaveValue("Pentwater");
    await expect(page.locator('[data-rod-card="downrigger"] [data-tile]')).toHaveCount(1);
    await expect(page.locator("[data-people]")).toContainText("6 rods allowed");
    await expect(page.getByRole("group", { name: "Targets" }).getByRole("button", { name: "Brown trout" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("link", { name: /^My data/ })).toHaveAttribute("href", "/log#my-data");
    await page.getByRole("link", { name: /^Run setup again/ }).click();
    await expect(flow(page)).toBeVisible();
    await expect(page.getByLabel("Home port")).toHaveValue("Pentwater");
  });
});
