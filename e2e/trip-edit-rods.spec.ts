/**
 * Edit rods mid-trip (docs/TRIP-EDIT-RODS.md): More → Edit rods, the Rods on this trip sheet, Done pulling a rod with no
 * hit and opening Set a rod for each rod turned on, and the trip keeping every rod it had.
 */
import { createSign, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { KEY_DIR } from "./global-setup";
import { contrastOver } from "./look";
import { screens } from "./screens";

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
}

/** The boat: two riggers, two wire divers and two coppers. The trip starts with the four that aren't copper. */
const BOAT = {
  default_port: "Ludington", preferred_targets: [], people_fishing: 3, setup_completed_at: null, setup_skipped_steps: [],
  setups: [{ id: null, name: "Full spread", is_default: true, people_fishing: 3, rods: [
    { rod_type: "downrigger", count: 2 }, { rod_type: "diver", count: 2, line_type: "wire", diver_size: "standard", diver_position: "low" }, { rod_type: "copper", count: 2, copper_ft: 300, on_board: true },
  ] }],
};
const ROD_NAMES = ["Port rigger", "Starboard rigger", "Port diver", "Starboard diver", "Port copper 300", "Starboard copper 300"];
/** Today's recommendation as the phone keeps it: one setup a rod, the first copper running a spoon at 60 ft and the first diver a fly at 45 ft. */
const setup = (rank: number, type: string, min: number, max: number) => ({
  rank, lure_type: type, lure_id: null, lure_name: "", body_style: null, finish_id: null, finish_name: "", attractor_id: null, attractor_name: null, attractor_finish_id: null, attractor_finish_name: null,
  leader_in: type === "flasher_fly" ? 24 : null, depth_ft: { min, max }, speed_mph: { min: 2.2, max: 2.6 }, position: null, rule_codes: [],
});
const REC = {
  port: "Ludington", date: "2026-10-14", saved_at: NOW,
  rec: {
    status: "ok", recommendation_id: null, day: { is_today: true },
    engine: { setups: [setup(1, "flasher_fly", 80, 100), setup(2, "spoon", 50, 70)], spread_speed_mph: { min: 2.3, max: 2.5 } },
    spread: [{ rod: "Downrigger", rod_type: "downrigger", setup_rank: 1, depth_ft: 90, fixed: false, note: null }, { rod: "Low wire diver", rod_type: "diver", setup_rank: 1, depth_ft: 45, fixed: false, note: null }, { rod: "Copper, 300 ft", rod_type: "copper", setup_rank: 2, depth_ft: 60, fixed: true, note: null }],
  },
};

test.describe.configure({ mode: "serial" });

test.describe("edit rods mid-trip", () => {
  let db: pg.Client;
  const angler = { id: randomUUID(), email: "e2e-editrods@example.com" };
  test.beforeAll(async ({ request }) => {
    db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/conditions" });
    await db.connect();
    await db.query("delete from auth.users where email = $1", [angler.email]);
    await db.query("insert into auth.users (id, email) values ($1, $2)", [angler.id, angler.email]);
    await db.query("insert into public.angler_choices (user_id, improve_app, privacy_version_seen, answered_at) values ($1, 'no', 'test', now()) on conflict (user_id) do nothing", [angler.id]);
    const put = await request.put("/api/account/boat", { headers: { authorization: `Bearer ${tokenFor(angler).token}` }, data: BOAT });
    expect(put.status()).toBe(200);
  });
  test.afterAll(async () => { await db.query("delete from auth.users where email = $1", [angler.email]); await db.end(); });
  // Every trip starts at the same pinned time: each test starts from no trips, so "the trip" is this test's.
  test.beforeEach(async () => { await db.query("delete from public.trips where user_id = $1", [angler.id]); });

  const sheet = (page: Page) => page.getByRole("dialog", { name: "Rods on this trip" });
  const row = (page: Page, name: string) => sheet(page).locator(`[data-rod="${name}"]`);
  const more = async (page: Page) => { await page.locator("[data-trip-more]").getByRole("button", { name: "More" }).click(); };
  const openRods = async (page: Page) => { await more(page); await page.getByRole("menuitem", { name: "Edit rods" }).click(); await expect(sheet(page)).toBeVisible(); await expect(sheet(page).locator("[data-sheet-handle]")).toBeInViewport(); };
  const closed = async (page: Page) => { await expect(page.locator("dialog[open]")).toHaveCount(0); };
  const card = (page: Page, line: string) => page.locator("section").filter({ has: page.getByRole("heading", { name: line, exact: true }) });
  const openRod = async (page: Page, line: string) => {
    const r = page.getByRole("button", { name: new RegExp(`^${line}, \\d+ minutes down$`) });
    if ((await r.getAttribute("aria-expanded")) !== "true") await r.click();
  };

  async function startTrip(page: Page) {
    await page.clock.setFixedTime(new Date(NOW));
    await page.route(`${PROJECT}/**`, (route) => route.fulfill({ status: 500, body: "{}" }));
    await signIn(page, angler);
    await page.addInitScript((rec) => { localStorage.setItem("last-port", "Ludington"); localStorage.setItem("last-recommendation", JSON.stringify(rec)); }, REC);
    await page.goto("/log");
    await page.getByRole("button", { name: "Start a trip" }).click();
    const lines = page.getByRole("group", { name: "Lines" });
    await expect(lines.getByRole("checkbox")).toHaveCount(6);
    await lines.getByText("Port copper 300").click();
    await lines.getByText("Starboard copper 300").click();
    await page.getByRole("button", { name: "Start trip" }).click();
    await expect(page.getByRole("heading", { name: "Ludington" })).toBeVisible();
    await expect(page.getByRole("button", { name: /^All \d down now$/ })).toBeVisible();
    await screens(page, "trip-lines-in", [390]);
    // Port rigger and Port diver go down, each with one tap on today's setup.
    for (const name of ["Port rigger", "Port diver"]) {
      await page.getByRole("button", { name: `Down, ${name}` }).click();
      await expect(page.getByRole("button", { name: `Fish on, ${name}` })).toBeVisible();
    }
  }

  test("More lists Edit rods first; the sheet lists every boat rod, and nothing changes until Done", async ({ page }) => {
    await startTrip(page);
    await more(page);
    await expect(page.getByRole("menuitem")).toHaveText(["Edit rods", "Edit trip", "End trip"]);
    await page.getByRole("menuitem", { name: "Edit rods" }).click();
    await expect(sheet(page)).toBeVisible();

    await expect(sheet(page).locator("[data-rod]")).toHaveCount(6);
    expect(await sheet(page).locator("[data-rod]").evaluateAll((els) => els.map((e) => e.getAttribute("data-rod")))).toEqual(ROD_NAMES);
    await expect(sheet(page).locator("[data-rods-count]")).toHaveText("4");
    await expect(sheet(page)).toContainText("4 of 6 on");
    await expect(row(page, "Port rigger").locator("[data-status]")).toHaveText(/Down · \d+ min/);
    await expect(row(page, "Starboard rigger").locator("[data-status]")).toHaveText("Up");
    await expect(row(page, "Port copper 300").locator("[data-status]")).toHaveText("Off this trip");
    // Every switch is named for its rod; the sheet's one lume button is Done.
    for (const name of ROD_NAMES) await expect(sheet(page).getByRole("switch", { name, exact: true })).toBeVisible();
    expect(await page.locator(".wl-btn-primary:visible").allTextContents()).toEqual(["Done"]);
    // Ember only on your boat and the My boat link.
    expect(await sheet(page).locator(".text-ember-text").allTextContents()).toEqual(["your boat", "My boat"]);
    await expect(sheet(page).getByRole("link", { name: "My boat" })).toHaveAttribute("href", "/boat");

    // Turning Port diver off warns, and the count and bar follow; Cancel drops it.
    await sheet(page).getByRole("switch", { name: "Port diver" }).click();
    await expect(row(page, "Port diver").locator("[data-status]")).toHaveText("Comes up with no hit at Done");
    await expect(sheet(page).locator("[data-rods-count]")).toHaveText("3");
    await expect(sheet(page).locator(".er-bar i.on")).toHaveCount(3);
    await sheet(page).getByRole("button", { name: "Cancel" }).click();
    await closed(page);
    await expect(page.getByRole("button", { name: "Fish on, Port diver" })).toBeVisible();

    // Escape drops the changes too, and focus returns to More.
    await openRods(page);
    await expect(sheet(page).getByRole("switch", { name: "Port diver" })).toBeChecked();
    await sheet(page).getByRole("switch", { name: "Port copper 300" }).click();
    await page.keyboard.press("Escape");
    await closed(page);
    await expect(page.locator("[data-trip-more]").getByRole("button", { name: "More" })).toBeFocused();
    await expect(page.locator("[data-new-rod]")).toHaveCount(0);
  });

  test("a trip with nothing logged for 4 hours asks Still out?, and End it ends the trip at the last thing logged", async ({ page }) => {
    await startTrip(page);
    await expect(page.locator("[data-still-out]")).toHaveCount(0);
    await page.clock.setFixedTime(new Date(Date.parse(NOW) + 3 * 3_600_000 + 59 * 60_000));
    await expect(page.locator("[data-still-out]")).toHaveCount(0);
    await page.clock.setFixedTime(new Date(Date.parse(NOW) + 4 * 3_600_000 + 60_000));
    const card = page.locator("[data-still-out]");
    await expect(card.getByRole("heading")).toHaveText("Still out?");
    await expect(card).toContainText(/Nothing logged since \d+:\d\d [AP]M\./);
    await screens(page, "trip-still-out", [390]);
    // I'm still out hides it until another 4 hours pass.
    await card.getByRole("button", { name: "I'm still out" }).click();
    await expect(card).toHaveCount(0);
    await page.clock.setFixedTime(new Date(Date.parse(NOW) + 8 * 3_600_000 + 2 * 60_000));
    await expect(card).toBeVisible();
    await card.getByRole("button", { name: /^End it at / }).click();
    await expect(page.getByRole("heading", { name: "Trip ended" })).toBeVisible();
    await expect.poll(async () => (await db.query("select ended_at from public.trips where user_id = $1 order by started_at desc limit 1", [angler.id])).rows[0]?.ended_at?.toISOString() ?? null, { timeout: 15_000 })
      .toBe(new Date(NOW).toISOString());
  });

  test("Done pulls a rod with no hit and opens Set a rod for each rod turned on, in turn; the trip keeps every rod", async ({ page }) => {
    await startTrip(page);
    await openRods(page);
    await sheet(page).getByRole("switch", { name: "Port diver" }).click();
    await sheet(page).getByRole("switch", { name: "Port copper 300" }).click();
    await sheet(page).getByRole("switch", { name: "Starboard copper 300" }).click();
    await expect(row(page, "Port copper 300").locator("[data-status]")).toHaveText("You'll set its bait next");
    await sheet(page).getByRole("button", { name: "Done" }).click();
    await closed(page);

    // The quiet line, and Port diver gone from the rods, Rods up and the pads.
    await expect(page.locator("[data-came-up]")).toHaveText("Port diver came up, no hit. Its passes are saved.");
    await expect(page.getByRole("button", { name: "Fish on, Port diver" })).toHaveCount(0);
    await expect(card(page, "Port diver")).toHaveCount(0);
    await expect(page.locator('[data-cell="rods"]')).toContainText("1/5");

    // Port copper 300's form first, filled from today's setup: the spoon at 60 ft on the copper.
    const first = page.locator('[data-new-rod="Port copper 300"]');
    await expect(first).toBeVisible();
    await expect(first).toContainText("New on this trip");
    await expect(first.locator("[data-from-today]")).toHaveText("· from today's setup");
    await expect(first.getByRole("group", { name: "Lure type" }).getByRole("radio", { name: "Spoon" })).toBeChecked();
    await expect(first.getByText("60 ft")).toBeVisible();
    await first.getByRole("button", { name: "Line down" }).click();

    // Then Starboard copper 300's. Not now leaves it up, with Down on its row.
    const second = page.locator('[data-new-rod="Starboard copper 300"]');
    await expect(second).toBeVisible();
    await second.getByRole("button", { name: "Not now" }).click();
    await expect(page.locator("[data-new-rod]")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^(Down|Set), Starboard copper 300$/ })).toBeVisible();

    // The new rod takes its place in set order (docs/TRIP-LINES-FIRST.md, 3a): after the riggers and divers, with its pad.
    await expect(page.locator("section.lg-row[data-down]").getByRole("heading", { level: 3 })).toHaveText(["Port rigger", "Port copper 300"]);
    await openRod(page, "Port copper 300");
    await expect(card(page, "Port copper 300").locator("[data-just-down]")).toHaveText("Just down");
    expect(await page.locator(".lg-pad").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")))).toEqual(["Fish on, Port rigger", "Fish on, Port copper 300"]);
    await expect(page.locator("[data-rods-on]")).toHaveText("2 down · 3 up");
    await screens(page, "trip-in-the-water", [390]);
    // Any tap clears the quiet line.
    await page.locator("[data-info-bar]").click();
    await expect(page.locator("[data-came-up]")).toHaveCount(0);

    // The server has Port diver's pass, no hit, and every rod the trip had.
    await expect.poll(async () => (await db.query("select t.lines from public.trips t where t.user_id = $1 order by t.started_at desc limit 1", [angler.id])).rows[0]?.lines ?? null, { timeout: 15_000 })
      .toEqual(["Port rigger", "Starboard rigger", "Port diver", "Starboard diver", "Port copper 300", "Starboard copper 300"]);
    await expect.poll(async () => (await db.query("select p.outcome from public.passes p join public.trips t on t.id = p.trip_id where t.user_id = $1 and p.line_name = 'Port diver' order by t.started_at desc limit 1", [angler.id])).rows[0]?.outcome ?? null, { timeout: 15_000 })
      .toBe("no_hit");

    // A rod with a waiting hit can't be turned off.
    // Fish on opens its sheet (docs/FISH-ON-SHEET.md); closed mid-fight, the hit stays open on the fighting pad.
    await page.getByRole("button", { name: "Fish on, Port rigger" }).click();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Fish on" })).toBeHidden();
    await expect(page.locator("[data-fighting-pad]")).toBeVisible();
    await openRods(page);
    await expect(sheet(page).getByRole("switch", { name: "Port rigger" })).toBeDisabled();
    await expect(row(page, "Port rigger").locator("[data-status]")).toHaveText("Finish the hit first");
    // Port diver can come back: turned on, it starts from today's setup (the fly at 45 ft), labelled so.
    await sheet(page).getByRole("switch", { name: "Port diver" }).click();
    await sheet(page).getByRole("button", { name: "Done" }).click();
    const back = page.locator('[data-new-rod="Port diver"]');
    await expect(back).toBeVisible();
    await expect(back.locator("[data-from-today]")).toHaveText("· from today's setup");
    await expect(back.getByRole("group", { name: "Lure type" }).getByRole("radio", { name: "Flasher and fly" })).toBeChecked();
    await expect(back.getByText("45 ft")).toBeVisible();
    await back.getByRole("button", { name: "Line down" }).click();
    // Set order: Port rigger (its hit waiting), Port diver, then Port copper 300; the pads follow it, Port rigger's as the fighting pad (docs/FISH-ON-SHEET.md).
    await expect(page.locator("section.lg-row").filter({ has: page.locator("[data-row-sub]") }).first().getByRole("heading")).toHaveText("Port rigger");
    expect(await page.locator(".lg-pad").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")))).toEqual(["Finish the fish, Port rigger", "Fish on, Port diver", "Fish on, Port copper 300"]);

    // The My boat link opens /boat, and the trip is as it was on the way back.
    await openRods(page);
    await sheet(page).getByRole("link", { name: "My boat" }).click();
    await expect(page).toHaveURL(/\/boat$/);
    await page.goto("/log");
    await expect(page.getByRole("button", { name: "Fish on, Port copper 300" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Fish on, Port diver" })).toBeVisible();
  });

  test("at 150% zoom (a 390px phone at 260px) nothing in the sheet or the new rod's card spills sideways", async ({ page }) => {
    await page.setViewportSize({ width: 260, height: 700 });
    await startTrip(page);
    await openRods(page);
    await sheet(page).getByRole("switch", { name: "Port copper 300" }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(260);
    expect(await sheet(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await sheet(page).getByRole("button", { name: "Done" }).click();
    await expect(page.locator('[data-new-rod="Port copper 300"]')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(260);
  });

  for (const [theme, width] of [["night", 390], ["day", 360], ["red", 390], ["night", 360]] as const) {
    test(`the sheet sits on its grid and reads in ${theme} at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
      await startTrip(page);
      await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
      await openRods(page);
      await sheet(page).getByRole("switch", { name: "Port diver" }).click();
      await sheet(page).getByRole("switch", { name: "Port copper 300" }).click();
      const box = (await sheet(page).boundingBox())!;
      expect(Math.round(box.x)).toBe(12);
      expect(Math.round(width - box.x - box.width)).toBe(12);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      // Rows are 56px; every switch's target is at least 48px.
      for (const name of ROD_NAMES) expect(Math.round((await row(page, name).boundingBox())!.height)).toBeGreaterThanOrEqual(56);
      for (const label of await sheet(page).locator(".er-switch").all()) expect((await label.boundingBox())!.height).toBeGreaterThanOrEqual(48);
      // AA: the warn and lume status lines, the count, Cancel and the ember mark against the sheet.
      for (const sel of ['[data-rod="Port diver"] [data-status]', '[data-rod="Port copper 300"] [data-status]', "[data-rods-count]", ".er-cancel", ".er-yours", ".er-boat"]) {
        const line = sheet(page).locator(sel).first();
        const ink = await line.evaluate((el) => getComputedStyle(el).color);
        expect(await contrastOver(line, ink), `${sel} in ${theme}`).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});
