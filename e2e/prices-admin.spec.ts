/**
 * The owner's price screens (docs/PRICES.md, B3 and B4): the review queue by keyboard, Undo, the states, and Stores.
 * A made-up maker, store and listings; no store and no model is called.
 */
import { createSign, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { clearPriceFixture, DOMAIN, priceFixture, type PriceFixture } from "../tests/price-fixture";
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
// A change of theme fades over a moment; a picture waits for it to finish.
const shot = async (page: Page, name: string) => { if (process.env.SHOT_DIR) await page.waitForTimeout(500); if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }); };

test.describe.configure({ mode: "serial" });

test.describe("admin prices", () => {
  let db: pg.Client, f: PriceFixture;
  const owner = { id: randomUUID(), email: "price-owner@example.com" }, angler = { id: randomUUID(), email: "price-not-owner@example.com" };
  const ids: string[] = [];
  const status = async (id: string) => (await db.query("select match_status, matched_by, colorway_id from public.price_listings where id = $1", [id])).rows[0] as { match_status: string; matched_by: string | null; colorway_id: string | null };
  const aliases = async (name: string) => (await db.query("select store_aliases from public.colorways where id = $1", [f.color[name]])).rows[0].store_aliases as string[];
  /** Opens a screen the way the owner does without a mouse: the command menu. */
  const open = async (page: Page, screen: string) => {
    await signIn(page, owner);
    await page.goto("/admin");
    await expect(page.getByRole("heading", { level: 1, name: "Rules" })).toBeVisible();
    await page.keyboard.press("Control+k");
    await page.keyboard.type(`go to ${screen}`);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { level: 1, name: new RegExp(`^${screen}$`, "i") })).toBeVisible();
  };

  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/conditions" });
    await db.connect();
    await db.query("delete from auth.users where email in ($1, $2)", [owner.email, angler.email]);
    await db.query("insert into auth.users (id, email) values ($1, $2), ($3, $4)", [owner.id, owner.email, angler.id, angler.email]);
    await db.query("insert into public.app_admins (user_id) values ($1)", [owner.id]);
    // Whatever else is in the price tables (another test's listings) would sit in the queue too.
    await db.query("delete from public.price_listings");
    f = await priceFixture(db);
    // 24 proposals for 24 colours, each worded a little differently by the store, most sure first.
    for (let i = 1; i <= 24; i++) {
      const id = await f.add({ title: `Northpoint Drift Doctor 8" Harbour Shade No. ${i}`, price: 10 + i });
      await db.query("update public.price_listings set match_status = 'proposed', colorway_id = $2, model_size_id = $3, match_confidence = $4, match_tried_version = 'price-match-v1' where id = $1", [id, f.color[`Harbor Shade ${i}`], f.size["8 in"], (89 - i) / 100]);
      ids.push(id);
    }
  });
  test.afterAll(async () => {
    await clearPriceFixture(db);
    await db.query("delete from auth.users where email in ($1, $2)", [owner.email, angler.email]);
    await db.end();
  });
  test.beforeEach(async ({ page }) => { await page.route(`${PROJECT}/**`, (route) => route.fulfill({ status: 500, body: "{}" })); });

  test("a signed-out visitor and another angler get nothing from the price routes", async ({ request }) => {
    const asAngler = { authorization: `Bearer ${tokenFor(angler).token}` };
    for (const path of ["/api/admin/prices", "/api/admin/prices?tab=unmatched", "/api/admin/prices/stores", "/api/admin/prices/catalog?q=northpoint"]) {
      const out = await request.get(path), theirs = await request.get(path, { headers: asAngler });
      expect(out.status(), path).toBe(401); expect(theirs.status(), path).toBe(403);
      for (const r of [out, theirs]) expect(Object.keys(await r.json())).toEqual(["error"]);
    }
    for (const [path, data] of [["/api/admin/prices", { action: "confirm", id: ids[0] }], ["/api/admin/prices", { action: "ignore", ids }], ["/api/admin/prices/stores", { id: f.store, status: "active" }], ["/api/admin/prices/stores", { id: f.store, sync: true }]] as const) {
      expect((await request.post(path, { data })).status()).toBe(401);
      expect((await request.post(path, { headers: asAngler, data })).status()).toBe(403);
    }
    expect((await status(ids[0]!)).match_status).toBe("proposed");
    expect((await db.query("select status from public.price_stores where id = $1", [f.store])).rows[0].status).toBe("paused");
  });

  test("the owner confirms 20 matches in under a minute with the keyboard alone, and Undo restores the listing and the alias", async ({ page }) => {
    await open(page, "price matches");
    const review = page.locator("[data-review]");
    await expect(review).toHaveAttribute("data-review", ids[0]!); // highest confidence first
    await expect(page.locator("[data-position]")).toContainText("1 of 24");
    // The two sides share their lines, and a field that differs says so on both sides, in words.
    const left = page.locator('[data-field="finish"] .adm-match-left'), right = page.locator('[data-field="finish"] .adm-match-right');
    expect(Math.abs((await left.boundingBox())!.y - (await right.boundingBox())!.y)).toBeLessThan(1);
    expect((await left.boundingBox())!.height).toBe(36);
    await expect(left).toContainText("harbour shade no 1"); await expect(right).toContainText("Harbor Shade 1");
    await expect(left.getByText("Differs")).toBeVisible(); await expect(right.getByText("Differs")).toBeVisible();
    await expect(page.locator('[data-field="size"] .mr-badge')).toHaveCount(0);
    await expect(page.locator(".mr-btn-primary")).toHaveCount(1); // one filled button: Confirm
    expect((await page.getByRole("button", { name: /^Confirm/ }).boundingBox())!.height).toBe(28);
    await shot(page, "queue-dark");

    const started = Date.now();
    for (let i = 0; i < 20; i++) {
      await expect(review).toHaveAttribute("data-review", ids[i]!);
      await page.keyboard.press("Enter");
    }
    await expect(review).toHaveAttribute("data-review", ids[20]!); // the next one, with no reload
    await expect.poll(async () => (await db.query("select count(*)::int as n from public.price_listings where match_status = 'confirmed' and matched_by = 'admin' and id = any($1)", [ids])).rows[0].n).toBe(20);
    const seconds = (Date.now() - started) / 1000;
    expect(seconds).toBeLessThan(60);
    test.info().annotations.push({ type: "20 confirms", description: `${seconds.toFixed(1)} s` });
    await expect(page.locator('[data-count="proposed"]')).toHaveText("4");
    await expect(page.locator('[data-count="confirmed"]')).toHaveText("20");
    expect(await aliases("Harbor Shade 20")).toEqual(["harbour shade no 20"]);

    // Z takes back the last one: the listing is proposed again and the colour forgets the wording.
    await page.keyboard.press("z");
    await expect(page.getByRole("status")).toContainText("Undone: 1 listing put back");
    await expect.poll(async () => (await status(ids[19]!)).match_status).toBe("proposed");
    expect(await aliases("Harbor Shade 20")).toEqual([]);
    expect(await aliases("Harbor Shade 19")).toEqual(["harbour shade no 19"]);
    await expect(page.locator('[data-count="proposed"]')).toHaveText("5");
  });

  test("reject, not in catalog, pick another and ignore, by key and from the command menu; then the queue is clear", async ({ page }) => {
    await open(page, "price matches");
    const review = page.locator("[data-review]");
    // Five wait: 20 (put back by Undo), 21, 22, 23, 24. K and J move without deciding.
    await expect(review).toHaveAttribute("data-review", ids[19]!);
    await page.keyboard.press("j"); await expect(review).toHaveAttribute("data-review", ids[20]!);
    await page.keyboard.press("k"); await expect(review).toHaveAttribute("data-review", ids[19]!);
    await page.keyboard.press("r");
    await expect.poll(async () => (await db.query("select match_status, rejected_pairs from public.price_listings where id = $1", [ids[19]])).rows[0]).toEqual({ match_status: "unmatched", rejected_pairs: [`${f.color["Harbor Shade 20"]}:${f.size["8 in"]}`] });
    await expect(review).toHaveAttribute("data-review", ids[20]!);
    await page.keyboard.press("n");
    await expect.poll(async () => (await db.query("select match_status, match_note from public.price_listings where id = $1", [ids[20]])).rows[0]).toEqual({ match_status: "rejected", match_note: "not_in_catalog" });
    // Pick other: the search starts from the listing's brand; arrows and Enter choose.
    await expect(review).toHaveAttribute("data-review", ids[21]!);
    await page.keyboard.press("p");
    const search = page.getByRole("combobox", { name: "Search the catalog" });
    await expect(search).toBeFocused(); await expect(search).toHaveValue("Northpoint Lures ");
    await page.keyboard.type("glow frog 10");
    await expect(page.getByRole("option")).toHaveCount(1);
    await shot(page, "queue-pick-dark");
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await db.query("select match_status, matched_by, colorway_id, model_size_id from public.price_listings where id = $1", [ids[21]])).rows[0]).toEqual({ match_status: "confirmed", matched_by: "admin", colorway_id: f.color["Glow Frog"], model_size_id: f.size["10 in"] });
    // Every action is in the command menu too.
    await expect(review).toHaveAttribute("data-review", ids[22]!);
    await page.keyboard.press("Control+k");
    for (const label of ["Confirm this match", "Pick another lure for this listing", "Reject this match", "Mark this listing as not in the catalog", "Ignore this listing", "Next listing", "Previous listing", "Undo the last price match action"]) {
      await page.getByRole("combobox", { name: /Type a command/ }).fill(label);
      await expect(page.getByRole("option", { name: new RegExp(`^${label}`) })).toBeVisible();
    }
    await page.getByRole("combobox", { name: /Type a command/ }).fill("Ignore this listing");
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await status(ids[22]!)).match_status).toBe("ignored");

    // The last one's lure is deleted from the catalog: the right pane says so and Confirm is off.
    await db.query("update public.price_listings set colorway_id = null where id = $1", [ids[23]]);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "Rules" })).toBeVisible();
    await page.keyboard.press("Control+k"); await page.keyboard.type("go to price matches"); await page.keyboard.press("Enter");
    await expect(review).toHaveAttribute("data-review", ids[23]!);
    await expect(page.getByText("This lure was deleted from the catalog since it was proposed.")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Confirm/ })).toBeDisabled();
    await page.keyboard.press("Enter");
    await expect(review).toHaveAttribute("data-review", ids[23]!);
    await shot(page, "queue-gone-dark");
    await page.keyboard.press("i");
    await expect(page.locator("[data-queue-clear]")).toContainText("Queue clear");
    await expect(page.locator("[data-queue-clear]")).toContainText("20 confirmed today"); // 19 by Enter and one picked
    await shot(page, "queue-clear-dark");

    // Catalog gaps by brand, and the unmatched table with one Ignore for everything selected.
    await page.getByRole("tab", { name: /Catalog gaps/ }).click();
    await expect(page.locator('[data-gap="Northpoint Lures"]')).toContainText("1 listing");
    await page.getByRole("tab", { name: /Unmatched/ }).click();
    const rows = page.locator("[data-unmatched] tbody tr");
    await expect(rows).toHaveCount(1);
    expect((await rows.first().boundingBox())!.height).toBe(36);
    await page.getByRole("checkbox", { name: "Select every listing shown" }).check();
    await shot(page, "unmatched-dark");
    await page.getByRole("button", { name: /^Ignore selected/ }).click();
    await expect.poll(async () => (await status(ids[19]!)).match_status).toBe("ignored");
    await expect(page.getByRole("heading", { name: "Nothing unmatched" })).toBeVisible();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect.poll(async () => (await status(ids[19]!)).match_status).toBe("unmatched");
  });

  test("both themes: the queue and the stores screen", async ({ page }) => {
    await db.query("update public.price_listings set match_status = 'proposed', colorway_id = $2, model_size_id = $3, match_confidence = 0.8 where id = $1", [ids[19], f.color["Harbor Shade 20"], f.size["10 in"]]);
    await open(page, "price matches");
    await expect(page.locator("[data-review]")).toHaveAttribute("data-review", ids[19]!);
    // The listing says 8 inch and the proposal is the 10: the size differs, on both sides.
    await expect(page.locator('[data-field="size"]').getByText("Differs")).toHaveCount(2);
    await page.getByRole("button", { name: "Light theme" }).click();
    await expect(page.locator(".mr")).toHaveAttribute("data-mr-theme", "light");
    await expect(page.locator(".mr-btn-primary")).toHaveCount(1);
    await shot(page, "queue-light");
    await page.keyboard.press("Control+k"); await page.keyboard.type("go to stores"); await page.keyboard.press("Enter");
    const row = page.locator(`[data-store="${DOMAIN}"]`);
    await expect(row).toBeVisible();
    await shot(page, "stores-light");
    await page.getByRole("button", { name: "Dark theme" }).click();
    await expect(row.locator("[data-status]")).toHaveText("Paused");
    await shot(page, "stores-dark");
  });

  test("stores: status, counts, shipping not set and its filter, the ships-to-US switch, edit, pause and resume", async ({ page }) => {
    await db.query("update public.price_stores set last_synced_at = '2026-10-12T00:00:00Z' where id = $1", [f.store]);
    await open(page, "stores");
    const row = page.locator(`[data-store="${DOMAIN}"]`);
    await expect(row).toContainText("Harbor Test Tackle");
    await expect(row.locator("[data-matched]")).toHaveText("20 of 24 matched");
    await expect(row.locator("[data-shipping]")).toHaveText("Shipping not set");
    await expect(row.getByRole("button", { name: "Sync now" })).toBeDisabled(); // a paused store is not read
    expect((await row.getByRole("button", { name: "Edit Harbor Test Tackle" }).boundingBox())!.height).toBe(24);
    // Resume: now it is active and its last sync, 62 hours ago, is late, in a word and a colour.
    await row.getByRole("button", { name: "Resume Harbor Test Tackle" }).click();
    await expect(row.locator("[data-status]")).toHaveText("Active");
    await expect(row.locator("[data-sync]")).toHaveText("Late: synced 3 days ago");
    await row.getByRole("button", { name: "Pause Harbor Test Tackle" }).click();
    await expect(row.locator("[data-status]")).toHaveText("Paused");
    await expect.poll(async () => (await db.query("select status from public.price_stores where id = $1", [f.store])).rows[0].status).toBe("paused");

    const sw = row.getByRole("switch", { name: "Harbor Test Tackle ships to the US" });
    await expect(sw).toHaveAttribute("aria-checked", "true");
    await sw.click();
    await expect(sw).toHaveAttribute("aria-checked", "false");
    await expect(sw).toContainText("Ships to US: No");

    await page.getByRole("checkbox", { name: "Shipping not set" }).check();
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: "Edit Harbor Test Tackle" }).click();
    const panel = page.getByRole("complementary", { name: "Edit Harbor Test Tackle" });
    expect((await panel.boundingBox())!.width).toBe(360);
    await panel.getByLabel("Flat shipping, US dollars").fill("abc");
    await panel.getByRole("button", { name: "Save store" }).click();
    await expect(panel.getByRole("alert")).toContainText("Flat shipping is a dollar amount, or empty.");
    await panel.getByLabel("Flat shipping, US dollars").fill("5.95");
    await panel.getByLabel("Free shipping from, US dollars").fill("75");
    await panel.getByRole("combobox").selectOption("CAD");
    await panel.getByLabel("One unit of its currency in US dollars").fill("0.73");
    await panel.getByLabel("House store (your own shop)").check();
    await shot(page, "store-edit-dark");
    await panel.getByRole("button", { name: "Save store" }).click();
    await expect(panel).toHaveCount(0);
    // It has shipping now, so the filter no longer shows it.
    await expect(row).toHaveCount(0);
    await page.getByRole("checkbox", { name: "Shipping not set" }).uncheck();
    await expect(row.locator("[data-shipping]")).toHaveText("$5.95 flat, Free over $75");
    await expect(row).toContainText("CAD"); await expect(row).toContainText("House store");
    expect((await db.query("select flat_shipping_usd::float8 as flat, free_shipping_min_usd::float8 as free, currency, fx_to_usd::float8 as fx, is_house_store, ships_to_us from public.price_stores where id = $1", [f.store])).rows[0])
      .toEqual({ flat: 5.95, free: 75, currency: "CAD", fx: 0.73, is_house_store: true, ships_to_us: false });
  });
});
