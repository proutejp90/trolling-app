/**
 * The owner's admin screens (Phase 6, part one): only the owner gets in; a rule turned off
 * changes the next recommendation with no deploy; thresholds save; conflicts are listed.
 */
import { createSign, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { SEEN_SETUP } from "./seen-setup";
import pg from "pg";
import { KEY_DIR } from "./global-setup";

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

test.describe.configure({ mode: "serial" });

test.describe("admin", () => {
  let db: pg.Client;
  const owner = { id: randomUUID(), email: "adm-owner@example.com" }, angler = { id: randomUUID(), email: "adm-not-owner@example.com" };
  const ask = { port: "Muskegon", date: "2026-10-14", answers: { clarity: "clear", sky: "bright", break_depth_ft: 60 } };
  let saved: { rules: Record<string, unknown>[]; lines: unknown };
  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/conditions" });
    await db.connect();
    await db.query("delete from auth.users where email in ($1, $2)", [owner.email, angler.email]);
    await db.query("insert into auth.users (id, email) values ($1, $2), ($3, $4)", [owner.id, owner.email, angler.id, angler.email]);
    await db.query("insert into public.app_admins (user_id) values ($1)", [owner.id]);
    saved = { rules: (await db.query(`select code, priority, "when", recommend, tags, source_note, enabled, version from public.rules`)).rows, lines: (await db.query("select value from public.thresholds where name = 'default_lines'")).rows[0].value };
    const port = (await db.query("select id from public.ports where name = 'Muskegon'")).rows[0].id;
    const finish = (await db.query("select id from public.colorways order by created_at limit 1")).rows[0].id;
    await db.query("insert into public.rule_conflicts (rule_code, finish_id, finish_name, user_id, port_id, hits, passes) values ('R11', $1, 'Plain red', $2, $3, 3, 6)", [finish, angler.id, port]);
  });
  test.afterAll(async () => {
    await db.query("delete from public.rule_versions");
    // Every rule goes back exactly as it was found, contents included, even when a test stopped half way.
    for (const r of saved.rules) await db.query(`update public.rules set priority = $2, "when" = $3::jsonb, recommend = $4::jsonb, tags = $5, source_note = $6, enabled = $7, version = $8 where code = $1`, [r.code, r.priority, JSON.stringify(r.when), JSON.stringify(r.recommend), r.tags, r.source_note, r.enabled, r.version]);
    await db.query("delete from public.rule_conflicts where user_id = $1", [angler.id]);
    await db.query("update public.thresholds set value = $1::jsonb where name = 'default_lines'", [JSON.stringify(saved.lines)]);
    await db.query("delete from auth.users where email in ($1, $2)", [owner.email, angler.email]);
    await db.end();
  });
  test.beforeEach(async ({ page }) => { await page.route(`${PROJECT}/**`, (route) => route.fulfill({ status: 500, body: "{}" })); });

  test("only the owner gets in: signed out is sent to sign in, another angler is told it is not theirs, and the API refuses both", async ({ page, request, browser }) => {
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "Sign in first" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Go to sign-in" })).toHaveAttribute("href", "/log");
    const other = await browser.newContext({ storageState: SEEN_SETUP }), theirs = await other.newPage();
    await theirs.route(`${PROJECT}/**`, (route) => route.fulfill({ status: 500, body: "{}" }));
    await signIn(theirs, angler);
    await theirs.goto("/admin");
    await expect(theirs.getByRole("heading", { name: "This area is for the owner" })).toBeVisible();
    await expect(theirs.getByText(/R11|default_lines/)).toHaveCount(0);
    await other.close();
    const asAngler = { authorization: `Bearer ${tokenFor(angler).token}` };
    for (const path of ["/api/admin/overview"]) { expect((await request.get(path)).status()).toBe(401); expect((await request.get(path, { headers: asAngler })).status()).toBe(403); }
    expect((await request.patch("/api/admin/rules/R11", { data: { enabled: false } })).status()).toBe(401);
    expect((await request.patch("/api/admin/rules/R11", { headers: asAngler, data: { enabled: false } })).status()).toBe(403);
    expect((await request.patch("/api/admin/thresholds/default_lines", { headers: asAngler, data: { value: 9 } })).status()).toBe(403);
    expect((await db.query("select enabled from public.rules where code = 'R11'")).rows[0].enabled).toBe(true);
  });

  test("the owner turns a rule off and the next recommendation changes, with no deploy; Undo turns it back on", async ({ page, request }) => {
    const fired = async () => ((await (await request.post("/api/recommend", { data: ask })).json()) as { engine: { fired: { code: string; stage: string }[] } }).engine.fired;
    const target = (await fired()).find((f) => f.stage === "color")!.code;
    await signIn(page, owner);
    await page.goto("/admin");
    await expect(page.getByRole("heading", { level: 1, name: "Rules" })).toBeVisible();
    // The shell is Meridian's: a 240px sidebar, 36px rows, and its own colours kept inside it.
    expect((await page.getByRole("navigation", { name: "Admin" }).boundingBox())!.width).toBe(240);
    const row = page.locator(`[data-row="${target}"]`);
    expect((await row.boundingBox())!.height).toBe(36);
    await expect(row).toContainText("On");
    // By keyboard: J moves down the rows, Enter opens the one in focus, Esc closes it.
    await page.locator("[data-row]").first().focus();
    await page.keyboard.press("j");
    await expect(page.locator("[data-row]").nth(1)).toBeFocused();
    await page.keyboard.press("k");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("complementary")).toBeVisible();
    expect((await page.getByRole("complementary").boundingBox())!.width).toBe(360);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("complementary")).toHaveCount(0);

    await row.click();
    const panel = page.getByRole("complementary", { name: `Rule ${target}` });
    await expect(panel.getByText("When", { exact: true })).toBeVisible();
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/rules-dark.png` });
    await panel.getByRole("button", { name: /^Disable rule/ }).click();
    await expect(row).toContainText("Off");
    await expect(page.getByRole("status")).toContainText(`${target} disabled. The next recommendation uses it.`);
    await expect.poll(async () => (await db.query("select enabled from public.rules where code = $1", [target])).rows[0].enabled).toBe(false);
    expect((await fired()).map((f) => f.code)).not.toContain(target); // the acceptance: no deploy
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(row).toContainText("On");
    await expect.poll(async () => (await db.query("select enabled from public.rules where code = $1", [target])).rows[0].enabled).toBe(true);
    expect((await fired()).map((f) => f.code)).toContain(target);
    // The filter narrows the list; / reaches it from the keyboard.
    await page.keyboard.press("Escape");
    await page.locator("body").press("/");
    await expect(page.getByRole("searchbox", { name: "Filter rules" })).toBeFocused();
    await page.keyboard.type(target);
    await expect(page.locator("[data-row]").first()).toHaveAttribute("data-row", target);
  });

  test("the owner edits a rule, tests the draft before saving, reads its history and puts an older version back", async ({ page, request }) => {
    const fired = async () => ((await (await request.post("/api/recommend", { data: ask })).json()) as { engine: { fired: { code: string; stage: string }[] } }).engine.fired;
    const target = (await fired()).find((f) => f.stage === "color")!.code;
    await db.query("delete from public.rule_versions"); // the test before this one turned the same rule off and on
    const was = (await db.query(`select priority, version, "when" from public.rules where code = $1`, [target])).rows[0];
    await signIn(page, owner);
    await page.goto("/admin");
    await page.locator(`[data-row="${target}"]`).click();
    const panel = page.getByRole("complementary", { name: `Rule ${target}` });

    // Test: a sample typed in, run through the saved rules. Nothing is saved.
    await panel.getByRole("tab", { name: "Test" }).click();
    await panel.getByLabel("Date").fill("2026-10-14");
    await panel.getByLabel("Break depth, ft").fill("60");
    await panel.getByRole("button", { name: "Run sample" }).click();
    const result = panel.getByRole("region", { name: "Result" });
    await expect(result.getByText(`${target} fired`)).toBeVisible();
    await expect(result).toContainText("60 to 80 ft");

    // Edit: broken JSON is caught in words, and nothing is sent.
    await panel.getByRole("tab", { name: /^Edit/ }).click();
    await panel.getByLabel("When (JSON)").fill("{ not json");
    await panel.getByRole("button", { name: "Save as new version" }).click();
    await expect(panel.getByRole("alert")).toHaveText("When: this is not valid JSON. Check the braces, quotes and commas.");
    // A condition the engine cannot read is refused by the server, in words.
    await panel.getByLabel("When (JSON)").fill('{ "field": "sky", "op": "is", "value": "bright" }');
    await panel.getByRole("button", { name: "Save as new version" }).click();
    await expect(panel.getByRole("alert")).toContainText("When: that is not a condition the engine can read.");
    expect((await db.query("select version from public.rules where code = $1", [target])).rows[0].version).toBe(was.version);

    // A draft that can never be met, tested before it is saved: it stops firing in the draft run only.
    await panel.getByLabel("When (JSON)").fill('{ "field": "sky", "op": "eq", "value": "never" }');
    await panel.getByRole("button", { name: "Test this draft" }).click();
    await panel.getByLabel("Date").fill("2026-10-14");
    await panel.getByLabel("Break depth, ft").fill("60");
    await panel.getByRole("button", { name: "Run sample" }).click();
    await expect(panel.getByRole("region", { name: "With the saved rules" }).getByText(`${target} fired`)).toBeVisible();
    await expect(panel.getByRole("region", { name: "With your draft" })).toContainText(`${target} did not fire condition not met`);
    await expect(panel.getByText(/^Your draft (changes the spread|gives the same spread) for this sample\.$/)).toBeVisible();
    expect((await fired()).map((f) => f.code)).toContain(target); // still the saved rule out in the app
    // Nothing in the panel runs off its edge.
    const edge = (await panel.boundingBox())!;
    for (const field of await panel.locator("input, select, textarea, button").all()) { const b = await field.boundingBox(); if (b) expect(b.x + b.width).toBeLessThanOrEqual(edge.x + edge.width); }
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/rule-test-dark.png` });

    // Save it: a new version, and the next recommendation no longer fires the rule.
    await panel.getByRole("tab", { name: /^Edit/ }).click();
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/rule-edit-dark.png` });
    await panel.getByLabel("Priority (higher wins within a stage)").fill(String(was.priority + 1));
    await panel.getByRole("button", { name: "Save as new version" }).click();
    await expect(page.getByRole("status").filter({ hasText: "saved as version" })).toContainText(`${target} saved as version ${was.version + 1}. The next recommendation uses it.`);
    expect((await fired()).map((f) => f.code)).not.toContain(target);

    // History: the new version, and the rule as it was before, which can be put back.
    await panel.getByRole("tab", { name: "History" }).click();
    const versions = panel.getByRole("list", { name: `Versions of ${target}` }).getByRole("listitem");
    await expect(versions).toHaveCount(2);
    await expect(versions.first()).toContainText(`Version ${was.version + 1}`);
    await expect(versions.first()).toContainText("Edited");
    await expect(versions.first()).toContainText("Current");
    await expect(versions.first()).toContainText(owner.email);
    await expect(versions.nth(1)).toContainText("As it was before");
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/rule-history-dark.png` });
    await versions.nth(1).getByRole("button", { name: `Restore version ${was.version}` }).click();
    await expect(page.getByRole("status").filter({ hasText: "put back" })).toContainText(`${target}: version ${was.version} put back, as version ${was.version + 2}.`);
    await expect(versions).toHaveCount(3);
    const now = (await db.query(`select priority, version, "when" from public.rules where code = $1`, [target])).rows[0];
    expect(now).toEqual({ priority: was.priority, version: was.version + 2, when: was.when });
    expect((await fired()).map((f) => f.code)).toContain(target);
    // The API refuses an angler here too.
    const asAngler = { authorization: `Bearer ${tokenFor(angler).token}` };
    expect((await request.get(`/api/admin/rules/${target}/history`, { headers: asAngler })).status()).toBe(403);
    expect((await request.post("/api/admin/test", { headers: asAngler, data: { sample: { date: "2026-07-10" } } })).status()).toBe(403);
    expect((await request.patch(`/api/admin/rules/${target}`, { headers: asAngler, data: { restore: 1 } })).status()).toBe(403);
  });

  test("the owner saves a threshold and the next recommendation reads it; a bad value is refused in words", async ({ page, request }) => {
    await signIn(page, owner);
    await page.goto("/admin");
    // The keys work once the screens have loaded.
    await expect(page.getByRole("heading", { level: 1, name: "Rules" })).toBeVisible();
    // The command palette goes there from the keyboard.
    await page.keyboard.press("Control+k");
    const palette = page.getByRole("dialog", { name: "Search and go" });
    await palette.getByRole("combobox").fill("thresh");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { level: 1, name: "Thresholds" })).toBeVisible();
    // The two placeholders the spec names are marked as the owner's estimates, in words.
    for (const name of ["murky_factor", "upwelling_wind_hours"]) await expect(page.locator(`[data-row="${name}"]`)).toContainText("Owner estimate");
    await page.locator('[data-row="default_lines"]').click();
    const panel = page.getByRole("complementary", { name: "Threshold default_lines" });
    await panel.getByLabel("Value, lines").fill("six");
    await panel.getByRole("button", { name: "Save value" }).click();
    await expect(panel.getByRole("alert")).toHaveText("Enter a number.");
    await panel.getByLabel("Value, lines").fill("6");
    await panel.getByRole("button", { name: "Save value" }).click();
    await expect(page.locator('[data-row="default_lines"]')).toContainText("6");
    const rec = (await (await request.post("/api/recommend", { data: ask })).json()) as { engine: { lines: number } };
    expect(rec.engine.lines).toBe(6);
    // A range keeps its two ends.
    await page.locator('[data-row="temp_band_f"]').click();
    const band = page.getByRole("complementary", { name: "Threshold temp_band_f" });
    await expect(band.getByLabel(/^Low, /)).toBeVisible();
    await band.getByLabel(/^Low, /).fill("70");
    await band.getByRole("button", { name: "Save value" }).click();
    await expect(band.getByRole("alert")).toHaveText("The low end must not be above the high end.");
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/thresholds-dark.png` });
  });

  test("rule conflicts are listed with their counts and never say whose log; Meridian's colours stay out of the angler screens", async ({ page }) => {
    await signIn(page, owner);
    await page.goto("/admin");
    await page.getByRole("navigation", { name: "Admin" }).getByRole("button", { name: /^Rule conflicts/ }).click();
    const row = page.getByRole("list", { name: "Rule conflicts" }).getByRole("listitem");
    await expect(row).toHaveText(/R11.*Plain red at Muskegon.*3 hits in 6 passes.*1 angler/);
    await expect(page.locator("body")).not.toContainText(angler.email);
    // Light theme by the sidebar switch, remembered.
    await page.getByRole("button", { name: "Light theme" }).click();
    await expect(page.locator(".mr")).toHaveAttribute("data-mr-theme", "light");
    if (process.env.SHOT_DIR) {
      await page.screenshot({ path: `${process.env.SHOT_DIR}/conflicts-light.png` });
      await page.getByRole("navigation", { name: "Admin" }).getByRole("button", { name: /^Rules/ }).click();
      await page.keyboard.press("Control+k");
      await page.getByRole("combobox").fill("R1");
      await page.screenshot({ path: `${process.env.SHOT_DIR}/palette-light.png` });
      await page.keyboard.press("Escape");
    }
    // Inside the admin shell the accent is Meridian's; on an angler screen that token does not exist at all.
    expect((await page.locator(".mr").evaluate((el) => getComputedStyle(el).getPropertyValue("--accent"))).trim()).not.toBe("");
    await page.getByRole("link", { name: "Back to the app" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Get a starting setup" })).toBeVisible();
    expect((await page.evaluate(() => getComputedStyle(document.body).getPropertyValue("--accent"))).trim()).toBe("");
    expect(await page.locator(".mr").count()).toBe(0);
  });
  test("the rule audit lists where the combined figures disagree with a rule, with the numbers and no angler named; with none it says so", async ({ page }) => {
    await db.query("delete from public.rule_audit");
    await signIn(page, owner);
    await page.goto("/admin");
    await page.getByRole("navigation", { name: "Admin" }).getByRole("button", { name: /^Rule audit/ }).click();
    await expect(page.getByRole("heading", { name: "Nothing to review" })).toBeVisible();
    await db.query(`insert into public.rule_audit (rule_code, conditions, expected, observed, passes, anglers, built_at)
      values ('R11', '{"lure_type": "plug", "month": 7, "depth_band_ft": "60 to 80"}', 'Rule R11 keeps Plain red out of plugs here.',
              'App anglers: 30 hits in 100 passes (30%) from 6 anglers on Plain red. The best pattern the rules allow, Green glow: 8 hits in 100 passes (8%) from 6 anglers.', 100, 6, '2026-10-14T08:20:00Z')`);
    try {
      await page.reload();
      await page.getByRole("navigation", { name: "Admin" }).getByRole("button", { name: /^Rule audit/ }).click();
      const row = page.getByRole("list", { name: "Rule audit" }).getByRole("listitem");
      await expect(row).toHaveCount(1);
      await expect(row).toContainText("R11");
      await expect(row).toContainText("Rule R11 keeps Plain red out of plugs here.");
      await expect(row).toContainText("30 hits in 100 passes (30%) from 6 anglers");
      await expect(row).toContainText("Plugs · July · 60 to 80 ft");
      await expect(page.locator("body")).not.toContainText(angler.email);
      if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/rule-audit.png` });
    } finally { await db.query("delete from public.rule_audit"); }
  });
  test("the Ask tab lists questions per day, the fast path's share, thumbs down with their lookups and questions with no data", async ({ page }) => {
    const port = (await db.query("select id from public.ports where name = 'Muskegon'")).rows[0].id;
    await db.query("delete from public.ask_queries where device_id like 'device-admin-ask%'");
    await db.query(`insert into public.ask_queries (device_id, question, normalized, port_id, kind, plan, lookups_used, answer, fast_path, check_status, check_problems, missing, feedback, created_at) values
      ('device-admin-ask-1', 'Muskegon', 'muskegon', $1, 'working', '[]', '{get_whats_working}', 'Fish at 60 ft.', true, 'template', '{}', '{}', null, '2026-10-12T12:00:00Z'),
      ('device-admin-ask-1', 'What''s working out of Muskegon?', 'what''s working out of muskegon', $1, 'working', '[]', '{get_whats_working,get_conditions}', 'No reports from Muskegon in the last 21 days.', false, 'template', '{}', '{"No reports from Muskegon in the last 21 days."}', 'down', '2026-10-12T13:00:00Z'),
      ('device-admin-ask-1', 'Where''s the break off Muskegon?', 'where''s the break off muskegon', $1, 'conditions', '[]', '{get_conditions}', 'The break is unknown.', false, 'template', '{"states 140, which no lookup returned"}', '{}', null, '2026-10-12T13:30:00Z')`, [port]);
    try {
      await signIn(page, owner);
      await page.goto("/admin");
      await page.getByRole("navigation", { name: "Admin" }).getByRole("button", { name: /^Ask/ }).click();
      // A day of its own, two days back, so questions other tests ask on the clock's day do not change its row.
      await expect(page.locator("[data-admin-ask]")).toContainText(/Last 30 days: \d+ questions, \d+% answered by the fast path/);
      const day = page.getByRole("list", { name: "Questions per day" }).getByRole("listitem").filter({ hasText: "2026-10-12" });
      await expect(day).toContainText("3 questions");
      await expect(day).toContainText("1 fast path");
      await expect(day).toContainText("1 thumbs down");
      await expect(page.getByRole("list", { name: "Thumbs down" })).toContainText("get_whats_working");
      await expect(page.getByRole("list", { name: "Questions with no data" })).toContainText("No reports from Muskegon in the last 21 days.");
      await expect(page.getByRole("list", { name: "Check failures" })).toContainText("states 140");
      await expect(page.locator("body")).not.toContainText("device-admin-ask");
    } finally { await db.query("delete from public.ask_queries where device_id like 'device-admin-ask%'"); }
  });
  test("the Cameras tab lists each port's cameras; the owner adds one, is told what is wrong, and retires and brings one back", async ({ page }) => {
    await db.query("delete from public.port_webcams where name = 'E2E harbor cam'");
    try {
      await signIn(page, owner);
      await page.goto("/admin");
      await page.getByRole("navigation", { name: "Admin" }).getByRole("button", { name: /^Cameras/ }).click();
      const tab = page.locator("[data-admin-cameras]");
      await expect(tab.getByRole("region", { name: "Muskegon" })).toContainText("NOAA Muskegon webcams");
      await tab.getByRole("button", { name: "Add a camera" }).click();
      const form = page.getByRole("form", { name: "Add a camera" });
      await form.getByLabel("Port").selectOption("Pentwater");
      await form.getByLabel("Name").fill("E2E harbor cam");
      await form.getByLabel("Who runs it").fill("Village of Pentwater");
      await form.getByLabel("What it shows").fill("The channel");
      await form.getByLabel("The camera's page (https)").fill("http://example.com/cam");
      await form.getByRole("button", { name: "Save" }).click();
      await expect(form.getByRole("alert")).toContainText("The camera's page must start with https://.");
      await form.getByLabel("Shows as").selectOption("youtube");
      await form.getByLabel("The camera's page (https)").fill("https://example.com/cam");
      await form.getByLabel("YouTube channel or video id").fill("abc123");
      await form.getByRole("button", { name: "Save" }).click();
      await expect(form.getByRole("alert")).toContainText("written permission");
      await form.getByLabel("Shows as").selectOption("link");
      await form.getByRole("button", { name: "Save" }).click();
      await expect(tab.getByRole("status")).toHaveText("Saved E2E harbor cam.");
      const row = tab.getByRole("region", { name: "Pentwater" }).locator("[data-cam-row='E2E harbor cam']");
      await expect(row).toContainText("On the card");
      await row.getByRole("button", { name: "Retire" }).click();
      await expect(row).toContainText("Retired");
      expect((await db.query("select active from public.port_webcams where name = 'E2E harbor cam'")).rows[0].active).toBe(false);
      await row.getByRole("button", { name: "Bring back" }).click();
      await expect(row).toContainText("On the card");
    } finally { await db.query("delete from public.port_webcams where name = 'E2E harbor cam'"); }
  });
  test("the Lakes tab: the owner puts Lake Erie in testing, turns it on only after saying so twice, and turns it off; Lake Michigan stays on", async ({ page }) => {
    const before = (await db.query("select id, active, admin_only from public.lakes")).rows;
    try {
      await db.query("update public.lakes set active = (id = 'michigan'), admin_only = false");
      await signIn(page, owner);
      await page.goto("/admin");
      await page.getByRole("navigation", { name: "Admin" }).getByRole("button", { name: /^Lakes/ }).click();
      const tab = page.locator("[data-admin-lakes]");
      const erie = tab.locator("[data-lake-row='erie']"), michigan = tab.locator("[data-lake-row='michigan']");
      await expect(erie).toContainText("Lake Erie");
      await expect(erie).toContainText("4 ports");
      await expect(erie.locator("[data-lake-state]")).toHaveText("Off");
      await expect(michigan.locator("[data-lake-state]")).toHaveText("On for everyone");
      await expect(michigan.getByRole("button", { name: "Lake Michigan: On" })).toBeDisabled();

      await erie.getByRole("button", { name: "Lake Erie: Testing" }).click();
      await expect(tab.getByRole("status")).toHaveText("Lake Erie is in testing: admins only.");
      await expect(erie.locator("[data-lake-state]")).toHaveText("Testing: admins only");
      expect((await db.query("select active, admin_only from public.lakes where id = 'erie'")).rows[0]).toEqual({ active: true, admin_only: true });

      // On for everyone asks once more, and Cancel changes nothing.
      await erie.getByRole("button", { name: "Lake Erie: On" }).click();
      const sure = erie.getByRole("group", { name: "Turn Lake Erie on for everyone?" });
      await expect(sure).toContainText("Every angler will see Lake Erie.");
      await sure.getByRole("button", { name: "Cancel" }).click();
      expect((await db.query("select admin_only from public.lakes where id = 'erie'")).rows[0].admin_only).toBe(true);
      await erie.getByRole("button", { name: "Lake Erie: On" }).click();
      await erie.getByRole("button", { name: "Turn on" }).click();
      await expect(tab.getByRole("status")).toHaveText("Lake Erie is on for everyone.");
      expect((await db.query("select active, admin_only from public.lakes where id = 'erie'")).rows[0]).toEqual({ active: true, admin_only: false });
      // Home is kept ready in advance; the switch refreshes it, so a visitor sees the lake at once.
      const home = async () => (await page.request.get("/", { headers: { authorization: "" } })).text();
      await expect.poll(home).toContain("Lake Erie");

      await erie.getByRole("button", { name: "Lake Erie: Off" }).click();
      await expect(erie.locator("[data-lake-state]")).toHaveText("Off");
      await expect.poll(home).not.toContain("Lake Erie");
      await michigan.getByRole("button", { name: "Lake Michigan: Off" }).click();
      await expect(tab.getByRole("alert")).toHaveText("Lake Michigan stays on.");
      await expect(michigan.locator("[data-lake-state]")).toHaveText("On for everyone");

      // Not the owner: the switch is refused.
      const r = await page.request.post("/api/admin/lakes", { data: { id: "erie", state: "on" }, headers: { authorization: `Bearer ${tokenFor(angler).token}` } });
      expect(r.status()).toBe(403);
      expect((await page.request.post("/api/admin/lakes", { data: { id: "erie", state: "on" } })).status()).toBe(401);
      expect((await db.query("select active from public.lakes where id = 'erie'")).rows[0].active).toBe(false);
    } finally { for (const l of before) await db.query("update public.lakes set active = $2, admin_only = $3 where id = $1", [l.id, l.active, l.admin_only]); }
  });
  test("the lure queue lists lures anglers typed, most anglers first, and the owner approves, merges or rejects each", async ({ page }) => {
    await db.query("delete from public.catalog_submissions");
    await db.query(`insert into public.catalog_submissions (key, raw_name, lure_type, size_text, color_text, times_logged, anglers, built_at) values
      ('spoon|northern king nk28||blue dolphin', 'Northern King NK28', 'spoon', null, 'Blue Dolphin', 9, 4, now()),
      ('plug|mystery plug||', 'Mystery Plug', 'plug', null, null, 2, 1, now())`);
    try {
      await signIn(page, owner);
      await page.goto("/admin");
      await expect(page.getByRole("heading", { level: 1, name: "Rules" })).toBeVisible();
      await page.getByRole("navigation", { name: "Admin" }).getByRole("button", { name: /^Lure queue/ }).click();
      const rows = page.getByRole("list", { name: "Lure queue" }).getByRole("listitem");
      await expect(rows).toHaveCount(2);
      await expect(rows.first()).toContainText("Northern King NK28");
      await expect(rows.first()).toContainText("Spoon · Blue Dolphin · 4 anglers, 9 passes");
      await expect(page.locator("body")).not.toContainText(angler.email);
      // Merge needs a catalog lure picked first.
      const first = rows.first();
      await expect(first.getByRole("button", { name: "Merge" })).toBeDisabled();
      await first.getByRole("button", { name: "Approve" }).click();
      await expect(first.locator(".mr-badge").first()).toHaveText("Approved");
      await expect.poll(async () => (await db.query("select status from public.catalog_submissions where raw_name = 'Northern King NK28'")).rows[0].status).toBe("approved");
      await rows.nth(1).getByRole("button", { name: "Reject" }).click();
      await expect.poll(async () => (await db.query("select status from public.catalog_submissions where raw_name = 'Mystery Plug'")).rows[0].status).toBe("rejected");
      await first.getByRole("button", { name: "Reopen" }).click();
      await expect.poll(async () => (await db.query("select status from public.catalog_submissions where raw_name = 'Northern King NK28'")).rows[0].status).toBe("new");
    } finally { await db.query("delete from public.catalog_submissions"); }
  });
});
