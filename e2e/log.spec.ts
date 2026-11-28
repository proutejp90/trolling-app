/**
 * Sign-in and the log's first screen. The app is built against a made-up Supabase project
 * (`npm run build:e2e`); its auth endpoints are answered here, and the tokens are signed with
 * the key pair global-setup made for this run.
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

/** A sign-in token as the project would issue it. It expires by the real clock, which is what the server reads. */
function tokenFor(user: { id: string; email: string }) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const body = `${b64({ alg: "ES256", kid: "e2e", typ: "JWT" })}.${b64({ iss: `${PROJECT}/auth/v1`, aud: "authenticated", role: "authenticated", sub: user.id, email: user.email, exp })}`;
  const sig = createSign("SHA256").update(body).sign({ key: readFileSync(join(KEY_DIR, "e2e-private.pem"), "utf8"), dsaEncoding: "ieee-p1363" });
  return { token: `${body}.${sig.toString("base64url")}`, exp };
}

/** Puts a session on the phone, as opening the emailed link would. */
async function signIn(page: Page, user: { id: string; email: string }) {
  const { token, exp } = tokenFor(user);
  const session = { access_token: token, refresh_token: "e2e-refresh", token_type: "bearer", expires_in: 3600, expires_at: exp, user: { id: user.id, email: user.email, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: NOW } };
  await page.addInitScript((s) => localStorage.setItem("sb-e2e-auth-token", JSON.stringify(s)), session);
  return token;
}

/** The form's own error line. Next.js keeps an empty announcer with the same role on every page. */
const alert = (page: Page) => page.locator("main").getByRole("alert");

test.describe.configure({ mode: "serial" });

test.describe("the log", () => {
  let db: pg.Client;
  const angler = { id: randomUUID(), email: "e2e-angler@example.com" }, other = { id: randomUUID(), email: "e2e-other@example.com" };
  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/conditions" });
    await db.connect();
    await db.query("delete from auth.users where email like 'e2e-%'");
    await db.query("insert into auth.users (id, email) values ($1, $2), ($3, $4)", [angler.id, angler.email, other.id, other.email]);
  });
  test.afterAll(async () => { await db.query("delete from auth.users where email like 'e2e-%'"); await db.end(); });
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date(NOW));
    // Nothing in a test reaches a real Supabase project.
    await page.route(`${PROJECT}/**`, (route) => route.fulfill({ status: 500, body: "{}" }));
  });

  test("Home links to the log, which asks a signed-out angler to sign in", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Log" }).click();
    await expect(page).toHaveURL(/\/log$/);
    await expect(page.getByRole("heading", { name: "Sign in to log" })).toBeVisible();
    await expect(page.getByText("Setups work without one.")).toBeVisible();
    await page.getByRole("link", { name: "Setups" }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test("a bad address is caught on the phone; a good one sends the link and says where it went", async ({ page }) => {
    const sent: { email?: string }[] = [];
    await page.route(`${PROJECT}/auth/v1/otp**`, async (route) => { sent.push(route.request().postDataJSON()); await route.fulfill({ status: 200, contentType: "application/json", body: "{}" }); });
    await page.goto("/log");
    const send = page.getByRole("button", { name: "Email me a sign-in link" });
    await page.getByLabel("Email").fill("not an address");
    await send.click();
    await expect(alert(page)).toHaveText("Enter an email address like name@example.com.");
    expect(sent).toHaveLength(0);
    await page.getByLabel("Email").fill("  angler@example.com ");
    await expect(alert(page)).toHaveCount(0);
    await send.click();
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
    await expect(page.getByText("A sign-in link is on its way to angler@example.com.")).toBeVisible();
    expect(sent).toHaveLength(1);
    expect(sent[0]!.email).toBe("angler@example.com");
    await page.getByRole("button", { name: "Use a different email" }).click();
    await expect(page.getByLabel("Email")).toBeVisible();
  });

  test("too many emails, and a failed send, each say what to do", async ({ page }) => {
    let status = 429;
    await page.route(`${PROJECT}/auth/v1/otp**`, (route) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(status === 429 ? { code: 429, error_code: "over_email_send_rate_limit", msg: "email rate limit exceeded" } : { code: 500, msg: "boom" }) }));
    await page.goto("/log");
    await page.getByLabel("Email").fill("angler@example.com");
    await page.getByRole("button", { name: "Email me a sign-in link" }).click();
    await expect(alert(page)).toHaveText("Too many sign-in emails. Wait a few minutes and try again.");
    status = 500;
    await page.getByRole("button", { name: "Email me a sign-in link" }).click();
    await expect(alert(page)).toHaveText("Couldn't send the sign-in email. Try again.");
  });

  test("the log API refuses anyone who is not signed in", async ({ request }) => {
    expect((await request.get("/api/log/trips")).status()).toBe(401);
    expect((await request.post("/api/log/sync", { data: { ops: [] } })).status()).toBe(401);
    expect((await request.get("/api/log/trips", { headers: { authorization: "Bearer not-a-token" } })).status()).toBe(401);
    // A real-looking token signed by someone else.
    const forged = tokenFor(angler).token.replace(/\.[^.]+$/, `.${Buffer.alloc(64, 7).toString("base64url")}`);
    expect((await request.get("/api/log/trips", { headers: { authorization: `Bearer ${forged}` } })).status()).toBe(401);
  });

  test("a signed-in angler sees their own trips and nobody else's", async ({ page, request }) => {
    const token = await signIn(page, angler);
    await page.goto("/log");
    await expect(page.getByText("No trips logged yet.")).toBeVisible();
    await expect(page.getByText(`Signed in as ${angler.email}`)).toBeVisible();

    // The phone's queue sends a trip with two passes, twice over.
    const trip = { type: "trip", id: randomUUID(), port: "Ludington", started_at: "2026-10-14T11:00:00Z", lines: ["Port rigger"] };
    const passes = [
      { type: "pass", id: randomUUID(), trip_id: trip.id, line_name: "Port rigger", started_at: "2026-10-14T13:20:00Z", ended_at: "2026-10-14T13:45:00Z", lure_type: "spoon", lure_depth_ft: 60, speed_mph: 2.4, outcome: "no_hit" },
      { type: "pass", id: randomUUID(), trip_id: trip.id, line_name: "Port rigger", started_at: "2026-10-14T13:45:00Z", ended_at: "2026-10-14T13:58:00Z", lure_type: "spoon", lure_depth_ft: 70, speed_mph: 2.4, outcome: "landed", species: "chinook" },
    ];
    for (let i = 0; i < 2; i++) {
      const res = await request.post("/api/log/sync", { headers: { authorization: `Bearer ${token}` }, data: { ops: [trip, ...passes] } });
      expect(res.status()).toBe(200);
      expect(((await res.json()) as { results: { status: string }[] }).results.map((r) => r.status)).toEqual(["saved", "saved", "saved"]);
    }
    await page.reload();
    const row = page.getByRole("listitem").filter({ hasText: "Ludington" });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("Oct 14, 2026");
    await expect(row).toContainText("2 passes, 1 hit");
    // The pass that had just been fished carries the conditions in effect; the app's clock is 2 p.m. UTC.
    const stored = (await db.query("select conditions_snapshot from public.passes where id = $1", [passes[1]!.id])).rows[0].conditions_snapshot;
    expect(stored.temp_source_level).toBeDefined();
    expect(stored.taken_at).toBe(NOW.replace("Z", ".000Z"));

    // Another angler, signed in on another phone, sees none of it.
    const theirs = await request.get("/api/log/trips", { headers: { authorization: `Bearer ${tokenFor(other).token}` } });
    expect(((await theirs.json()) as { trips: unknown[] }).trips).toEqual([]);
    expect((await request.get(`/api/log/trips/${trip.id}`, { headers: { authorization: `Bearer ${tokenFor(other).token}` } })).status()).toBe(404);
    expect((await request.get(`/api/log/trips/${trip.id}`, { headers: { authorization: `Bearer ${token}` } })).status()).toBe(200);
  });

  test("signing out returns to the sign-in form", async ({ page }) => {
    await signIn(page, angler);
    await page.route(`${PROJECT}/auth/v1/logout**`, (route) => route.fulfill({ status: 204, body: "" }));
    await page.goto("/log");
    await expect(page.getByText(`Signed in as ${angler.email}`)).toBeVisible();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByRole("heading", { name: "Sign in to log" })).toBeVisible();
  });
});
