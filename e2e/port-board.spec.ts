/**
 * The port board, part A (docs/PORT-BOARD.md): an angler sends a landed fish with a photo that carries GPS, the
 * stored photo has none, My board entries shows it waiting and Delete removes it; the owner reviews 20 entries by
 * keyboard alone in under 90 seconds. Photos go to the e2e build's in-memory store (BOARD_STORE=memory).
 */
import { createSign, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import sharp from "sharp";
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
/** A made-up phone photo with GPS coordinates and a capture time in its Exif. */
const gpsPhoto = () => sharp({ create: { width: 2400, height: 1800, channels: 3, background: { r: 40, g: 90, b: 120 } } })
  .withExif({ IFD0: { Make: "TestPhone" }, IFD2: { DateTimeOriginal: "2026:10:13 07:41:00" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "44/1 3/1 0/1", GPSLongitudeRef: "W", GPSLongitude: "86/1 30/1 0/1" } })
  .jpeg().toBuffer();

test.describe.configure({ mode: "serial" });

test.describe("port board", () => {
  let db: pg.Client;
  let portId: string;
  const angler = { id: randomUUID(), email: "e2e-board-angler@example.com" }, owner = { id: randomUUID(), email: "e2e-board-owner@example.com" };
  const emails = [angler.email, owner.email];
  async function landed(user: string, at = "2026-10-13T11:40:00Z"): Promise<string> {
    const { rows: [t] } = await db.query("insert into public.trips (user_id, port_id, started_at, ended_at) values ($1, $2, $3, $3) returning id", [user, portId, at]);
    const { rows: [p] } = await db.query("insert into public.passes (trip_id, started_at, ended_at, lure_type, outcome, hit_at, species) values ($1, $2, $2, 'spoon', 'landed', $2, 'chinook') returning id", [t.id, at]);
    return p.id;
  }
  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/conditions" });
    await db.connect();
    await db.query("delete from auth.users where email = any($1)", [emails]);
    await db.query("insert into auth.users (id, email) values ($1, $2), ($3, $4)", [angler.id, angler.email, owner.id, owner.email]);
    await db.query("insert into public.app_admins (user_id) values ($1)", [owner.id]);
    await db.query("insert into public.angler_choices (user_id, improve_app, privacy_version_seen, answered_at) values ($1, 'no', 'test', now())", [angler.id]);
    portId = (await db.query("select id from public.ports where name = 'Ludington'")).rows[0].id;
  });
  test.afterAll(async () => { await db.query("delete from auth.users where email = any($1)", [emails]); await db.end(); });
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date(NOW));
    await page.route(`${PROJECT}/**`, (route) => route.fulfill({ status: 500, body: "{}" }));
  });

  test("an angler sends a fish; the stored photo carries no location; My board entries shows it waiting and Delete removes it", async ({ page, request }) => {
    const pass = await landed(angler.id);
    await signIn(page, angler);
    await page.goto(`/log/board/add?pass=${pass}`);
    await expect(page.locator("[data-board-fish]")).toContainText("Chinook · Ludington");
    await expect(page.locator("[data-board-next]")).toBeDisabled();
    await page.locator('[data-photo-input="fish"]').setInputFiles({ name: "fish.jpg", mimeType: "image/jpeg", buffer: await gpsPhoto() });
    await expect(page.locator("[data-board-crop]")).toBeVisible();
    await page.getByRole("radio", { name: "1:1" }).click();
    await page.getByRole("button", { name: "Done" }).click();
    await page.locator("[data-board-next]").click();

    // Weight limits answer as the angler types.
    const weight = page.locator("[data-board-weight]");
    await weight.fill("0.5");
    await expect(page.locator("#bf-weight-note")).toContainText("1.0");
    await weight.fill("48");
    await expect(page.locator("#bf-weight-note")).toContainText("Michigan state record");
    await weight.fill("36.4");
    await page.locator("[data-board-name]").fill("Evan P.");
    await expect(page.locator("[data-board-send]")).toBeDisabled();
    await page.locator("[data-board-consent]").check({ force: true });
    await page.locator("[data-board-send]").click();
    await expect(page.locator("[data-board-sent]")).toContainText("Sent for review");

    const { rows: [e] } = await db.query("select id, status, flags, weight_lb, fish_photo_path, photo_taken_at from public.board_entries where pass_id = $1", [pass]);
    expect(e.status).toBe("pending");
    expect(Number(e.weight_lb)).toBe(36.4);
    expect(e.flags).toEqual(["heavy"]);
    expect(e.photo_taken_at).not.toBeNull();
    const stored = await request.get(`/api/board/test-file?path=${encodeURIComponent(e.fish_photo_path)}`);
    expect(stored.ok()).toBe(true);
    const meta = await sharp(await stored.body()).metadata();
    expect(meta.exif).toBeUndefined();
    expect(Math.max(meta.width!, meta.height!)).toBeLessThanOrEqual(1600);
    expect(meta.width).toBe(meta.height);

    await page.goto("/log/board");
    const row = page.locator('[data-board-entry="pending"]');
    await expect(row).toContainText("Waiting for review");
    await expect(row).toContainText("36.4 lb");
    await row.getByRole("button", { name: "Delete" }).click();
    await page.locator("[data-board-delete]").click();
    await expect(page.locator("[data-board-entry]")).toHaveCount(0);
    expect((await db.query("select count(*)::int as n from public.board_entries where pass_id = $1", [pass])).rows[0].n).toBe(0);
    expect((await request.get(`/api/board/test-file?path=${encodeURIComponent(e.fish_photo_path)}`)).status()).toBe(404);
  });

  test("the owner reviews 20 entries by keyboard alone in under 90 seconds, flagged first, and Z undoes", async ({ page }) => {
    await db.query("delete from public.board_entries where user_id = $1", [angler.id]);
    const ids: string[] = [];
    for (let n = 0; n < 21; n++) {
      const pass = await landed(angler.id);
      const { rows: [r] } = await db.query(
        `insert into public.board_entries (user_id, pass_id, port_id, species, season, caught_on, weight_lb, released, board_name, fish_photo_path, consent_at, flags, created_at)
         values ($1, $2, $3, 'chinook', 2026, '2026-10-13', $4, false, 'Evan P.', $5, now(), $6, now() + ($7 || ' seconds')::interval) returning id`,
        [angler.id, pass, portId, n === 20 ? 36 : 14 + n / 10, `entries/${angler.id}/${randomUUID()}/fish.jpg`, n === 20 ? ["heavy"] : [], n]);
      ids.push(r.id);
    }
    await signIn(page, owner);
    await page.goto("/admin");
    await expect(page.getByRole("heading", { level: 1, name: "Rules" })).toBeVisible();
    await page.keyboard.press("Control+k");
    await page.keyboard.type("go to port board");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { level: 1, name: "Port board" })).toBeVisible();
    await expect(page.getByRole("combobox", { name: /Type a command/ })).toHaveCount(0);
    // Flagged first, though it was sent last.
    await expect(page.locator("[data-board-review]")).toHaveAttribute("data-board-review", ids[20]!);
    await expect(page.locator('[data-flag="heavy"]')).toBeVisible();

    const started = Date.now();
    await page.keyboard.press("r");
    await page.keyboard.press("4");
    for (let n = 0; n < 18; n++) {
      const before = await page.locator("[data-board-review]").getAttribute("data-board-review");
      await page.keyboard.press(n % 3 === 0 ? "w" : "a");
      await expect(page.locator("[data-board-review]")).not.toHaveAttribute("data-board-review", before!);
    }
    await page.keyboard.press("a");
    expect(Date.now() - started).toBeLessThan(90_000);
    await expect.poll(async () => (await db.query("select count(*)::int as n from public.board_entries where id = any($1) and status <> 'pending'", [ids])).rows[0].n).toBe(20);
    expect((await db.query("select status, reject_reason from public.board_entries where id = $1", [ids[20]])).rows[0]).toEqual({ status: "rejected", reject_reason: "weight" });

    await page.keyboard.press("z");
    await expect.poll(async () => (await db.query("select count(*)::int as n from public.board_entries where id = any($1) and status = 'pending'", [ids])).rows[0].n).toBe(2);
  });
});
