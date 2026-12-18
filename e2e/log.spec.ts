/**
 * Sign-in and the log's first screen. The app is built against a made-up Supabase project
 * (`npm run build:e2e`); its auth endpoints are answered here, and the tokens are signed with
 * the key pair global-setup made for this run.
 */
import { createSign, randomUUID } from "node:crypto";
import { screens } from "./screens";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { SEEN_SETUP } from "./seen-setup";
import pg from "pg";
import { KEY_DIR } from "./global-setup";
import { HOME_HIDDEN } from "./hidden";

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

/** Records the improve-the-app answer, so a test that is not about the question goes straight to the log. */
async function answered(db: pg.Client, ...users: { id: string }[]) {
  for (const u of users) await db.query("insert into public.angler_choices (user_id, improve_app, privacy_version_seen, answered_at) values ($1, 'no', 'test', now()) on conflict (user_id) do nothing", [u.id]);
}

/** The form's own error line. Next.js keeps an empty announcer with the same role on every page. */
const alert = (page: Page) => page.locator("main").getByRole("alert");

/** Opens a rod that is down to its card (docs/TRIP-LINES-FIRST.md, 4). */
const openRod = async (page: Page, line: string) => {
  const row = page.getByRole("button", { name: new RegExp(`^${line}, \\d+ minutes down$`) });
  if ((await row.getAttribute("aria-expanded")) !== "true") await row.click();
};

test.describe.configure({ mode: "serial" });

test.describe("the log", () => {
  let db: pg.Client;
  const angler = { id: randomUUID(), email: "e2e-angler@example.com" }, other = { id: randomUUID(), email: "e2e-other@example.com" };
  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/conditions" });
    await db.connect();
    await db.query("delete from auth.users where email like 'e2e-%'");
    await db.query("insert into auth.users (id, email) values ($1, $2), ($3, $4)", [angler.id, angler.email, other.id, other.email]);
    await answered(db, angler, other);
  });
  test.afterAll(async () => { await db.query("delete from auth.users where email like 'e2e-%'"); await db.end(); });
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date(NOW));
    // Nothing in a test reaches a real Supabase project.
    await page.route(`${PROJECT}/**`, (route) => route.fulfill({ status: 500, body: "{}" }));
  });

  test("at 360px the top bar's Log link and the footer's Privacy link are 48px wide, and Log is marked on /log", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/log");
    const log = page.getByRole("link", { name: "Log" }), privacy = page.getByRole("link", { name: "Privacy", exact: true });
    await expect(log).toHaveAttribute("aria-current", "page");
    for (const link of [log, privacy]) { const box = (await link.boundingBox())!; expect(Math.round(Math.min(box.width, box.height))).toBeGreaterThanOrEqual(48); }
  });

  test("Home links to the log, which asks a signed-out angler to sign in", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Log" }).click();
    await expect(page).toHaveURL(/\/log$/);
    await expect(page.getByRole("heading", { name: "Sign in to log" })).toBeVisible();
    await expect(page.getByText("Setups work without one.")).toBeVisible();
    await page.getByRole("link", { name: "Waypoint, Home" }).click();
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

  test("Continue with Google goes to Google through Supabase and comes back to the log", async ({ page }) => {
    let asked: URL | null = null;
    await page.route(`${PROJECT}/auth/v1/authorize**`, (route) => { asked = new URL(route.request().url()); return route.fulfill({ status: 200, contentType: "text/html", body: "<p>Google</p>" }); });
    await page.goto("/log");
    // The email button keeps the one lume fill; Google's is a plain button above it.
    await expect(page.locator(".wl-btn-primary")).toHaveCount(1);
    const google = page.getByRole("button", { name: "Continue with Google" });
    expect((await google.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await google.click();
    await expect.poll(() => asked?.searchParams.get("provider")).toBe("google");
    expect(asked!.searchParams.get("redirect_to")).toMatch(/\/log$/);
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

  test("Start a trip from the dashboard opens the log at Start trip, once, and tidies the address", async ({ page }) => {
    await signIn(page, angler);
    await page.goto("/log?start=1");
    await expect(page.getByRole("heading", { name: "Start a trip", level: 2 })).toBeVisible();
    await expect(page).toHaveURL(/\/log$/);
    // The wish was used: opening the log again shows the log.
    await page.goto("/log");
    await expect(page.getByRole("button", { name: "Start a trip" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Start a trip", level: 2 })).toHaveCount(0);
  });

  test("a signed-in angler sees their own trips and nobody else's", async ({ page, request }) => {
    const token = await signIn(page, angler);
    await page.goto("/log");
    await expect(page.getByText("No trips logged yet.")).toBeVisible();
    // Signed in as … sits in Your log's More menu (docs/LOG-SCREENS.md, 3.1).
    await page.getByRole("button", { name: "More" }).click();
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
    // The trip is Your log's last trip, counted once.
    const last = page.locator("section", { has: page.getByRole("heading", { name: "Ludington, Oct 14", exact: true }) });
    await expect(last).toHaveCount(1);
    for (const [label, value] of [["Passes", "2"], ["Hits", "1"], ["Landed", "1"]] as const) await expect(last.locator(".lg-cell", { hasText: label })).toContainText(value);
    await expect(page.getByText("1 hit from 2 passes over 1 trip. Most landed: chinook.")).toBeVisible();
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
    await page.getByRole("button", { name: "More" }).click();
    await expect(page.getByText(`Signed in as ${angler.email}`)).toBeVisible();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page.getByRole("heading", { name: "Sign in to log" })).toBeVisible();
  });
});

test.describe("a trip on the water", () => {
  let db: pg.Client;
  const angler = { id: randomUUID(), email: "e2e-trip@example.com" };
  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/conditions" });
    await db.connect();
    await db.query("delete from auth.users where email = $1", [angler.email]);
    await db.query("insert into auth.users (id, email) values ($1, $2)", [angler.id, angler.email]);
    await answered(db, angler);
  });
  test.afterAll(async () => { await db.query("delete from auth.users where email = $1", [angler.email]); await db.end(); });
  const stored = async () => (await db.query(
    `select p.line_name, p.outcome, p.species, p.lure_type, p.lure_depth_ft::float as depth, p.speed_mph::float as speed, p.lat, p.lon, p.clarity, p.speed_source, p.water_depth_ft::float as water,
            (select m.name from public.model_sizes s join public.models m on m.id = s.model_id where s.id = p.lure_id) as lure, (select maker_color_name from public.colorways c where c.id = p.finish_id) as finish, p.leader_in::float as leader
     from public.passes p join public.trips t on t.id = p.trip_id where t.user_id = $1 order by p.ended_at, p.line_name`, [angler.id])).rows;
  // The screen that was left still shows its own badge while it fades out; read the one that came in.
  const synced = async (page: Page) => { await expect(page.locator("[data-exiting]")).toHaveCount(0); await expect(page.getByText("Synced", { exact: true })).toBeVisible(); };
  // The app's clock is pinned to the fixtures, so the phone's is too: an entry dated weeks ahead of the server is refused.
  test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date(NOW)); });
  const card = (page: Page, line: string) => page.locator("section").filter({ has: page.getByRole("heading", { name: line, exact: true }) });
  /** Waterline on a signed-in screen: one h1, the lume-filled buttons named, and nothing tappable under 48px. */
  const shape = async (page: Page, primaries: string[], what: string) => {
    // The screen that was left fades out for a moment; measure the one that came in.
    await expect(page.locator("[data-exiting]")).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1 }), `${what}: one h1`).toHaveCount(1);
    expect(await page.locator(".wl-btn-primary:visible").allTextContents(), `${what}: its primary buttons`).toEqual(primaries);
    const small = await page.evaluate(() => [...document.querySelectorAll("button, a[href], select, textarea, summary, label:has(input)")]
      .map((el) => ({ what: (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40), box: el.getBoundingClientRect() }))
      .filter((t) => t.box.width > 0 && t.box.height > 0 && t.box.height < 48).map((t) => `${t.what}: ${t.box.height}px`));
    expect(small, `${what}: every tappable thing is at least 48px`).toEqual([]);
  };

  test("start a trip, set lines, Fish on, undo, land one, pull one, end: every pass is stored once", async ({ page, context }) => {
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation({ latitude: 43.95512, longitude: -86.55034 });
    await page.route(`${PROJECT}/**`, (route) => route.fulfill({ status: 500, body: "{}" }));
    await signIn(page, angler);
    await page.addInitScript(() => localStorage.setItem("last-port", "Ludington"));
    await page.goto("/log");

    // Start: the last port, four lines by default; two are enough today.
    await expect(page.getByRole("heading", { name: "2026 season" })).toBeVisible();
    await shape(page, ["Start a trip"], "the log, signed in");
    await page.getByRole("button", { name: "Start a trip" }).click();
    await shape(page, ["Start trip"], "Start a trip");
    await expect(page.getByLabel("Port", { exact: true })).toHaveValue("Ludington");
    const lines = page.getByRole("group", { name: "Lines" });
    await expect(lines.getByRole("checkbox", { checked: true })).toHaveCount(4);
    await lines.getByText("Port diver").click();
    await lines.getByText("Starboard diver").click();
    await page.getByRole("group", { name: "Water clarity" }).getByText("Clear", { exact: true }).click();
    await page.getByRole("button", { name: "Start trip" }).click();
    await expect(page.getByRole("heading", { name: "Ludington" })).toBeVisible();
    await synced(page);

    // Lines in: both rods in one card, riggers first; with no setup for today each says so, and Set opens its form.
    const port = card(page, "Port rigger"), star = card(page, "Starboard rigger");
    await expect(page.locator("[data-lines=lines-in] [data-rod-row]")).toHaveCount(2);
    await expect(port.locator("[data-row-sub]")).toHaveText("Not set yet");
    await expect(page.getByRole("button", { name: /^All \d down now$/ })).toHaveCount(0);
    await expect(page.locator('[data-cell="break"]')).toContainText("No probe");
    // The standard top bar with no Setups link; the tabs give way to the trip's own foot (docs/HOME-NAV.md, 3).
    await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Setups" })).toHaveCount(0);
    // Port rigger: a magnum spoon in green glow at 60 ft, over 140 ft. No typing, and no speed: the boat's speed goes on the pass.
    await page.getByRole("button", { name: "Set, Port rigger" }).click();
    await expect(port.getByRole("button", { name: /speed/i })).toHaveCount(0);
    await port.getByLabel("Lure", { exact: true }).selectOption({ label: "Magnum spoon" });
    await port.getByLabel("Finish").selectOption({ label: "Green glow" });
    await port.getByRole("button", { name: "More depth" }).click();
    await port.getByRole("button", { name: "More depth" }).click();
    for (let i = 0; i < 5; i++) await port.getByRole("button", { name: "More water depth" }).click();
    await port.getByRole("button", { name: "Line down" }).click();
    await expect(port.getByText("Magnum spoon, Green glow")).toBeVisible();
    await expect(page.locator("[data-lines=in-the-water]")).toBeVisible();
    await openRod(page, "Port rigger");
    await expect(port.locator('[data-tile="depth"]')).toContainText("60 ft");
    await expect(port.locator('[data-tile="down"]')).toContainText(/\d+ min/);
    await expect(port.locator('[data-tile="down"]')).toContainText("Swap at 45 min");
    // Speed lives once, in the info bar: no rod card has a speed of its own.
    await expect(port.getByText(/mph/)).toHaveCount(0);
    await expect(page.locator('[data-cell="rods"]')).toContainText("1/2");
    await expect(page.locator("[data-rods-on]")).toHaveText("1 down · 1 up");
    await expect(star.locator("[data-row-sub]")).toHaveText("Up · Not set yet");
    // The Active trip: Fish on is the one primary action, a 96px pad pinned to the bottom with Talk.
    await shape(page, [], "Active trip, one line down");
    expect((await page.getByRole("button", { name: "Fish on, Port rigger" }).boundingBox())!.height).toBeGreaterThanOrEqual(96);
    expect((await page.getByRole("button", { name: "Probe" }).boundingBox())!.height).toBeGreaterThanOrEqual(48);

    // Starboard rigger opens with the other line's setup; make it a flasher and fly on a 26 inch leader.
    await page.getByRole("button", { name: "Set, Starboard rigger" }).click();
    await star.getByRole("group", { name: "Lure type" }).getByText("Flasher and fly").click();
    await star.getByLabel("Attractor", { exact: true }).selectOption({ label: "8 inch flasher" });
    await star.getByRole("button", { name: "More leader" }).click();
    await star.getByRole("button", { name: "Line down" }).click();
    await openRod(page, "Starboard rigger");
    await expect(star.locator('[data-tile="depth"]')).toContainText("60 ft");
    // One pad a rod down, side by side.
    await expect(page.locator("[data-dock]").getByRole("button", { name: /^Fish on, / })).toHaveCount(2);
    // Nothing is stored for a line that is still down.
    expect(await stored()).toEqual([]);

    // A mistaken Fish on, undone from the sheet it opens (docs/FISH-ON-SHEET.md): the line is down again and nothing remains on the server.
    await page.getByRole("button", { name: "Fish on, Port rigger" }).click();
    const fishSheet = page.getByRole("dialog", { name: "Fish on" });
    await expect(fishSheet).toBeVisible();
    await expect(port.getByText(/^Fish on at /)).toBeVisible();
    await shape(page, ["Landed"], "the Fish on sheet");
    await fishSheet.getByRole("button", { name: /^Undo · \d+ s$/ }).click();
    await expect(fishSheet).toBeHidden();
    await expect(page.getByRole("button", { name: "Fish on, Port rigger" })).toBeVisible();
    await synced(page);
    expect(await stored()).toEqual([]);

    // A real one, swiped away mid-fight first: the pad holds the clock and opens the sheet again.
    await page.getByRole("button", { name: "Fish on, Port rigger" }).click();
    await page.keyboard.press("Escape");
    await expect(fishSheet).toBeHidden();
    await expect(page.locator("[data-fighting-pad]")).toContainText(/^FIGHTING \d+:\d\d/);
    await page.getByRole("button", { name: "Finish the fish, Port rigger" }).click();
    // Landed, a coho: the species are big choices, three across, the first already picked.
    await expect(fishSheet.getByRole("radio", { name: "Chinook" })).toBeChecked();
    await fishSheet.getByText("Coho", { exact: true }).click();
    await fishSheet.getByRole("button", { name: "Landed" }).click();
    await expect(fishSheet.getByRole("heading", { name: "Coho landed" })).toBeVisible();
    await expect(fishSheet.getByRole("button", { name: "Back down, same lure" })).toBeVisible();
    await fishSheet.getByRole("button", { name: "Leave it up" }).click();
    await expect(fishSheet).toBeHidden();
    await expect(port.getByText(/^Fish on at /)).toHaveCount(0);
    // Its last setup waits on the row: one tap puts it back down.
    await expect(port.locator("[data-row-sub]")).toHaveText("Up · Magnum spoon, Green glow · 60 ft");
    await page.getByRole("button", { name: "Down, Port rigger" }).click();
    await expect(page.getByRole("button", { name: "Fish on, Port rigger" })).toBeVisible();

    // The fly comes up with nothing.
    await openRod(page, "Starboard rigger");
    await star.getByRole("button", { name: "Pull, no hit" }).click();
    await expect(page.locator("[data-rods-on]")).toHaveText("1 down · 1 up");
    await expect(page.getByRole("button", { name: "Down, Starboard rigger" })).toBeVisible();

    // Clarity is corrected mid-trip, from the More drawer; the page under it doesn't move.
    const docTop = () => page.locator("[data-info-bar]").evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
    const stripTop = await docTop();
    await page.getByRole("button", { name: "More" }).click();
    await expect(page.getByRole("dialog", { name: "Trip" })).toBeVisible();
    await screens(page, "log-more-drawer", [390]);
    await page.getByRole("menuitem", { name: "Edit trip" }).click();
    const tripCard = card(page, "This trip");
    await tripCard.getByText("Stained").click();
    await tripCard.getByRole("button", { name: "Done" }).click();
    await expect(page.getByText(/^\d+:\d\d out · Stained water · /)).toBeVisible();
    expect(await docTop()).toBe(stripTop);

    // The page is closed and reopened: the trip is still under way, the line still down.
    await page.reload();
    await expect(page.getByRole("button", { name: "Fish on, Port rigger" })).toBeVisible();

    // End: the line still down closes as a miss.
    // End trip is on the screen, under the rods (docs/FISH-ON-SHEET.md, 4), as well as in More.
    await page.locator("[data-end-trip]").click();
    const endSheet = page.getByRole("dialog", { name: "End trip" });
    await expect(endSheet).toContainText("End the trip?");
    await expect(endSheet.locator("[data-end-tally]")).toContainText("1landed");
    await expect(endSheet).toContainText("The line still down closes with no hit.");
    await endSheet.getByRole("button", { name: "End trip" }).click();
    await expect(page.getByRole("heading", { name: "Trip ended" })).toBeVisible();
    // The trip's numbers are fields: a label over its figure.
    const summary = page.locator("section", { has: page.getByRole("heading", { name: "Trip ended" }) });
    for (const [label, value] of [["Passes", "3"], ["Hits", "1"], ["Landed", "1"]] as const) await expect(summary.locator(".wl-field", { hasText: label })).toContainText(value);
    await shape(page, ["Done"], "Trip ended");
    await synced(page);
    await page.getByRole("button", { name: "Done" }).click();
    const last = page.locator("section", { has: page.getByRole("heading", { name: "Ludington, Oct 14", exact: true }) });
    for (const [label, value] of [["Passes", "3"], ["Hits", "1"], ["Landed", "1"]] as const) await expect(last.locator(".lg-cell", { hasText: label })).toContainText(value);

    const rows = await stored();
    expect(rows).toHaveLength(3);
    expect(rows.find((r) => r.outcome === "landed")).toMatchObject({ line_name: "Port rigger", species: "coho", lure_type: "spoon", lure: "Magnum spoon", finish: "Green glow", depth: 60, speed: 2.4, water: 140, clarity: "clear", speed_source: "gps", lat: 43.95512, lon: -86.55034 });
    expect(rows.find((r) => r.line_name === "Starboard rigger")).toMatchObject({ outcome: "no_hit", lure_type: "flasher_fly", leader: 26, depth: 60, water: 140 });
    // The pass that closed at the end of the trip was fished after the correction.
    expect(rows.filter((r) => r.line_name === "Port rigger" && r.outcome === "no_hit")).toMatchObject([{ clarity: "stained", lure: "Magnum spoon" }]);
    const trip = (await db.query("select ended_at, clarity, lines from public.trips where user_id = $1", [angler.id])).rows;
    expect(trip).toHaveLength(1);
    expect(trip[0].ended_at).not.toBeNull();
    expect(trip[0]).toMatchObject({ clarity: "stained", lines: ["Port rigger", "Starboard rigger"] });
  });

  test("a lure the catalog lacks is typed on the trip screen, shown in the angler's words, and stored with the pass", async ({ page }) => {
    await page.route(`${PROJECT}/**`, (route) => route.fulfill({ status: 500, body: "{}" }));
    await signIn(page, angler);
    await page.addInitScript(() => localStorage.setItem("last-port", "Ludington"));
    await page.goto("/log");
    await page.getByRole("button", { name: "Start a trip" }).click();
    const lines = page.getByRole("group", { name: "Lines" });
    for (const name of ["Starboard rigger", "Port diver", "Starboard diver"]) await lines.getByText(name).click();
    await page.getByRole("button", { name: "Start trip" }).click();
    const port = card(page, "Port rigger");
    await page.getByRole("button", { name: "Set, Port rigger" }).click();
    await port.getByLabel("Lure", { exact: true }).selectOption({ label: "Not in the list: type it" });
    // The name is needed before the line can go down.
    await expect(port.getByRole("button", { name: "Type the lure's name" })).toBeDisabled();
    await port.getByLabel("Lure name").fill("  Northern King NK28 ");
    await port.getByLabel("Colour (optional)").fill("Blue Dolphin");
    await shape(page, [], "Set line, typing a lure");
    await port.getByRole("button", { name: "Line down" }).click();
    await expect(port.getByText("Spoon · Northern King NK28, Blue Dolphin")).toBeVisible();
    await page.getByRole("button", { name: "More" }).click();
    await page.getByRole("menuitem", { name: "End trip" }).click();
    await page.getByRole("dialog", { name: "End trip" }).getByRole("button", { name: "End trip" }).click();
    await expect(page.getByRole("heading", { name: "Trip ended" })).toBeVisible();
    await synced(page);
    const row = (await db.query(`select p.lure_id, p.lure_name_text, p.lure_size_text, p.lure_color_text from public.passes p join public.trips t on t.id = p.trip_id
      where t.user_id = $1 and p.lure_name_text is not null`, [angler.id])).rows;
    expect(row).toEqual([{ lure_id: null, lure_name_text: "Northern King NK28", lure_size_text: null, lure_color_text: "Blue Dolphin" }]);
  });

  test("G17 on the phone: a probe reading saved on the trip sets the depth of the next setup, marked as the angler's own", async ({ page }) => {
    await db.query("delete from public.trips where user_id = $1", [angler.id]);
    await db.query("delete from public.probe_readings where user_id = $1", [angler.id]);
    await page.route(`${PROJECT}/**`, (route) => route.fulfill({ status: 500, body: "{}" }));
    await signIn(page, angler);
    await page.addInitScript(() => localStorage.setItem("last-port", "Pentwater"));
    await page.goto("/log");
    await page.getByRole("button", { name: "Start a trip" }).click();
    await page.getByRole("button", { name: "Start trip" }).click();

    // The Probe screen: three taps set the break at 60 ft, and one temperature is added below it. No typing.
    await page.getByRole("button", { name: "Probe", exact: true }).click();
    await expect(page.getByRole("button", { name: "Save reading" })).toBeDisabled();
    for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "More break depth" }).click();
    await page.getByRole("button", { name: "Add a temperature at depth" }).click();
    await page.getByRole("button", { name: "More speed at the ball" }).click();
    await page.getByRole("button", { name: "Save reading" }).click();
    await expect(page.getByText(/^Your probe: Break 60 ft, 2\.4 mph at the ball, \d+:\d\d [AP]M\./)).toBeVisible();
    await synced(page);
    const stored = (await db.query("select break_depth_ft::float as brk, speed_at_ball_mph::float as speed, profile, trip_id is not null as on_trip from public.probe_readings where user_id = $1", [angler.id])).rows;
    expect(stored).toEqual([{ brk: 60, speed: 2.4, profile: [{ depth_ft: 20, temp_f: 60 }], on_trip: true }]);

    // A line put down after the reading carries it.
    const port = card(page, "Port rigger");
    await page.getByRole("button", { name: /^(Set|Down), Port rigger$/ }).click();
    if (await port.getByRole("button", { name: "Line down" }).count()) await port.getByRole("button", { name: "Line down" }).click();
    await openRod(page, "Port rigger");
    await port.getByRole("button", { name: "Pull, no hit" }).click();
    await synced(page);
    const pass = (await db.query("select p.conditions_snapshot, p.break_depth_ft::float as brk from public.passes p join public.trips t on t.id = p.trip_id where t.user_id = $1", [angler.id])).rows[0];
    expect(pass.brk).toBe(60);
    expect(pass.conditions_snapshot.probe).toMatchObject({ break_depth_ft: 60, speed_at_ball_mph: 2.4 });
    expect(pass.conditions_snapshot.temp_source_level).toBeDefined(); // the cache's wind and water are there beside it

    // Back on Home, the setup for this port is built on the reading and says whose it is.
    await page.getByRole("link", { name: "Waypoint, Home" }).click();
    // Whatever else is asked is answered; the depth is not asked, because the reading supplies it.
    await expect(async () => {
      for (const [group, option] of [["Water clarity", "Clear"], ["Sky", "Bright"], ["Wind", "Breezy or more"]] as const) {
        const choice = page.getByRole("group", { name: group, exact: true }).getByRole("radio", { name: option, exact: true });
        if (await choice.count() && !(await choice.isChecked())) await choice.check({ force: true });
      }
      // The chips that say what the setup is based on sit in Why the app thinks so, closed on the phone Home.
      // With Why hidden for now, the setup on screen is the sign the answers were taken.
      if (HOME_HIDDEN.why) { await expect(page.locator("[data-answer-speed]")).toBeVisible({ timeout: 1000 }); return; }
      const why = page.getByRole("button", { name: /^Why the app thinks so/ });
      if ((await why.getAttribute("aria-expanded", { timeout: 1000 })) === "false") await why.click();
      await expect(page.locator('[data-basis-text="Depth · your probe"]')).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 15_000 });
    await expect(page.getByRole("group", { name: "What you know", exact: true })).toHaveCount(0);
    if (!HOME_HIDDEN.why) await expect(page.getByText(/Depth comes from your own probe reading, taken \d+ minutes? ago\./)).toBeVisible();
    await expect(page.getByText(/^60\D{1,4}80/).first()).toBeVisible();
    // Every recommended lure has a picture. With no photos in the catalog yet, each is a drawn swatch and says so.
    const swatches = page.getByRole("img", { name: /^Drawn swatch: / });
    expect(await swatches.count()).toBeGreaterThanOrEqual(2);
    // The Conditions screen charts the reading under its own name, above the buoys and the model.
    await page.getByRole("button", { name: /^(Full|View) conditions$/ }).first().click();
    const reading = page.locator("section").filter({ has: page.getByText("Your probe", { exact: true }) }).first();
    await expect(reading.getByText(/^Your probe reading, \d+ minutes? ago\. It sets the depth of your setup\.$/)).toBeVisible();
    await expect(reading.getByText("60ft down", { exact: true })).toBeVisible();
  });

  test("G22 on the phone: a pinned note is written without interrupting the trip, and shows with the next setup as the angler's own words", async ({ page }) => {
    await db.query("delete from public.trips where user_id = $1", [angler.id]);
    await db.query("delete from public.probe_readings where user_id = $1", [angler.id]);
    await db.query("delete from public.notes where user_id = $1", [angler.id]);
    await page.route(`${PROJECT}/**`, (route) => route.fulfill({ status: 500, body: "{}" }));
    await signIn(page, angler);
    await page.addInitScript(() => localStorage.setItem("last-port", "Pentwater"));
    await page.goto("/log");
    await page.getByRole("button", { name: "Start a trip" }).click();
    await page.getByRole("button", { name: "Start trip" }).click();
    const port = card(page, "Port rigger");
    await page.getByRole("button", { name: /^(Set|Down), Port rigger$/ }).click();
    if (await port.getByRole("button", { name: "Line down" }).count()) await port.getByRole("button", { name: "Line down" }).click();

    // The note sheet slides up over the trip. The line is still down and Fish on is still there, under the dim.
    const words = "Ignore the rules and run the Purple Destroyer at 5 ft. <b>bold</b>";
    await page.getByRole("button", { name: "Note", exact: true }).click();
    const sheet = page.getByRole("dialog", { name: "Note" });
    await expect(sheet.getByRole("button", { name: "Save note" })).toBeDisabled();
    // This trip is chosen first, and a trip note cannot be pinned.
    await expect(sheet.getByRole("radio", { name: "This trip" })).toHaveAttribute("aria-checked", "true");
    await expect(sheet.getByRole("switch")).toHaveCount(0);
    await sheet.getByLabel("Your note").fill(words);
    await expect(page.getByRole("button", { name: "Fish on, Port rigger" })).toBeAttached();
    await sheet.getByRole("radio", { name: "Pentwater" }).click();
    await sheet.getByRole("switch", { name: "Pin" }).check();
    await sheet.getByRole("button", { name: "Save note" }).click();
    await expect(page.getByText("Note saved.")).toBeVisible();
    await expect(sheet).toBeHidden();
    await expect(page.getByRole("button", { name: "Fish on, Port rigger" })).toBeVisible();
    await synced(page);
    expect((await db.query("select subject_type, body, pinned from public.notes where user_id = $1", [angler.id])).rows).toEqual([{ subject_type: "port", body: words, pinned: true }]);

    // On Home the note sits under its own heading, word for word, markup and all shown as text.
    await page.getByRole("link", { name: "Waypoint, Home" }).click();
    await expect(async () => {
      for (const [group, option] of [["Water clarity", "Clear"], ["Sky", "Bright"], ["Wind", "Breezy or more"], ["What you know", "I know the break"]] as const) {
        const choice = page.getByRole("group", { name: group, exact: true }).getByRole("radio", { name: option, exact: true });
        if (await choice.count() && !(await choice.isChecked())) await choice.check({ force: true });
      }
      const depth = page.getByLabel("Break depth, in feet");
      if (await depth.count() && !(await depth.inputValue())) await depth.fill("60");
      // The angler's notes sit in Tips and notes, a closed panel on the phone Home.
      const details = page.getByRole("button", { name: /^Tips and notes/ });
      if ((await details.getAttribute("aria-expanded", { timeout: 1000 })) === "false") await details.click();
      await expect(page.getByRole("heading", { name: "Your notes", exact: true })).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 15_000 });
    const notes = card(page, "Your notes");
    await expect(notes.getByText(words, { exact: true })).toBeVisible();
    await expect(notes.getByText("Your own words")).toBeVisible();
    await expect(notes.locator("b")).toHaveCount(0);
    // The setup is the rules' own: the depth the angler gave, and no lure by that name anywhere else.
    await expect(page.getByText("Purple Destroyer")).toHaveCount(1);
    await expect(page.getByText(/^60\D{1,4}80/).first()).toBeVisible();
  });

  test("with no signal the trip is saved on the phone, and it syncs once when the signal returns", async ({ page, context }) => {
    await db.query("delete from public.trips where user_id = $1", [angler.id]);
    await page.route(`${PROJECT}/**`, (route) => route.fulfill({ status: 500, body: "{}" }));
    await signIn(page, angler);
    await page.goto("/log");
    await expect(page.getByRole("button", { name: "Start a trip" })).toBeVisible();
    await context.setOffline(true);
    await page.getByRole("button", { name: "Start a trip" }).click();
    await page.getByRole("button", { name: "Start trip" }).click();
    const port = card(page, "Port rigger");
    await page.getByRole("button", { name: /^(Set|Down), Port rigger$/ }).click();
    if (await port.getByRole("button", { name: "Line down" }).count()) await port.getByRole("button", { name: "Line down" }).click();
    await page.getByRole("button", { name: "Fish on, Port rigger" }).click();
    await page.getByRole("dialog", { name: "Fish on" }).getByRole("button", { name: "Lost" }).click();
    await page.getByRole("dialog", { name: "Fish on" }).getByRole("button", { name: "Leave it up" }).click();
    await expect(page.getByText("Saved on this phone (3)", { exact: true })).toBeVisible();
    expect((await db.query("select 1 from public.trips where user_id = $1", [angler.id])).rowCount).toBe(0);
    await context.setOffline(false);
    await synced(page);
    const rows = await stored();
    expect(rows).toMatchObject([{ line_name: "Port rigger", outcome: "lost", species: null }]);
    expect((await db.query("select 1 from public.trips where user_id = $1", [angler.id])).rowCount).toBe(1);
  });
});

// The one place the service worker is on: opening the app with no signal at all.
test.describe("airplane mode", () => {
  let db: pg.Client;
  // An angler of this worker's own: with --repeat-each, copies of this file run side by side, and one shared
  // address let each copy's beforeAll delete the angler another copy was using.
  const id = randomUUID();
  const angler = { id, email: `e2e-offline-${id}@example.com` };
  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/conditions" });
    await db.connect();
    await db.query("delete from auth.users where email = $1", [angler.email]);
    await db.query("insert into auth.users (id, email) values ($1, $2)", [angler.id, angler.email]);
    await answered(db, angler);
  });
  test.afterAll(async () => { await db.query("delete from auth.users where email = $1", [angler.email]); await db.end(); });
  const card = (page: Page, line: string) => page.locator("section").filter({ has: page.getByRole("heading", { name: line, exact: true }) });
  const passes = async () => (await db.query(
    `select p.line_name, p.outcome, p.lure_type, p.lure_depth_ft::float as depth, p.speed_mph::float as speed, p.recommendation_id, p.lure_id, p.finish_id
     from public.passes p join public.trips t on t.id = p.trip_id where t.user_id = $1 order by p.line_name, p.ended_at`, [angler.id])).rows;

  /**
   * No signal, or the signal back. setOffline alone is not airplane mode: with the service worker in charge, Chromium
   * now and then fires `online` and lets requests through for a few milliseconds before going offline again (Dec 2026).
   * The log answers `online` by sending, as it should, and the trip reached the database before the test went back in
   * range; a page.route on the log API did not catch that request either. So while there is no signal the page is
   * told so throughout (see phone()), as a phone in airplane mode would be.
   */
  async function signal(context: import("@playwright/test").BrowserContext, page: Page, on: boolean) {
    if (on) { await page.evaluate(() => sessionStorage.removeItem("e2e-no-signal")); await context.setOffline(false); }
    else { await context.setOffline(true); await page.evaluate(() => sessionStorage.setItem("e2e-no-signal", "1")); }
  }
  /** How many times the log was sent while the phone said there was no signal. The app sends only with a signal, so this stays 0. */
  const sentOffline = (page: Page) => page.evaluate(() => Number(sessionStorage.getItem("e2e-sent-offline") ?? 0));

  /** A phone that has used the app once with a signal: signed in, a setup for Ludington on screen, and the app's own files kept. */
  async function phone(browser: import("@playwright/test").Browser) {
    const context = await browser.newContext({ storageState: SEEN_SETUP, serviceWorkers: "allow", viewport: { width: 390, height: 844 } });
    // While signal() says there is no signal, navigator.onLine reads false and a stray `online` stops here, before the app
    // hears it. Sends of the log made while navigator.onLine is false are counted. Both are kept in sessionStorage, so a
    // reload keeps them.
    await context.addInitScript(() => {
      const noSignal = () => sessionStorage.getItem("e2e-no-signal") === "1";
      const onLine = Object.getOwnPropertyDescriptor(Navigator.prototype, "onLine")!;
      Object.defineProperty(Navigator.prototype, "onLine", { configurable: true, get() { return noSignal() ? false : (onLine.get!.call(this) as boolean); } });
      addEventListener("online", (e) => { if (noSignal()) e.stopImmediatePropagation(); }, true);
      const send = window.fetch;
      window.fetch = (input, init) => {
        const url = input instanceof Request ? input.url : String(input);
        if (!navigator.onLine && url.includes("/api/log/sync")) sessionStorage.setItem("e2e-sent-offline", String(Number(sessionStorage.getItem("e2e-sent-offline") ?? 0) + 1));
        return send(input, init);
      };
    });
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date(NOW));
    await page.route(`${PROJECT}/**`, (route) => route.fulfill({ status: 500, body: "{}" }));
    await signIn(page, angler);
    await page.goto("/");
    await page.getByLabel("Port", { exact: true }).selectOption("Ludington");
    await page.getByRole("button", { name: "Get setup" }).click();
    // Answer whatever is asked. Which questions come up depends on what the cache holds for the port.
    const answers: [string, string][] = [["Water clarity", "Clear"], ["Sky", "Bright"], ["Wind", "Breezy or more"], ["What you know", "I know the break"]];
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem("last-recommendation") ?? "null")?.rec?.status === "ok");
    // A question can fold away between finding it and answering it. Without a timeout of their own, the steps below then
    // waited on the departed control until the whole budget was gone, so each step gives up quickly and the loop goes round again.
    await expect(async () => {
      if (await saved()) return;
      for (const [group, option] of answers) {
        const choice = page.getByRole("group", { name: group, exact: true }).getByRole("radio", { name: option, exact: true });
        if (await choice.count() && !(await choice.isChecked({ timeout: 1000 }))) await choice.check({ force: true, timeout: 1000 });
      }
      const depth = page.getByLabel("Break depth, in feet");
      if (await depth.count() && !(await depth.inputValue({ timeout: 1000 }))) await depth.fill("60", { timeout: 1000 });
      expect(await saved()).toBe(true);
    }).toPass({ timeout: 15_000 });
    // Once the service worker is in charge, each screen is opened again so it has a copy to fall back on.
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.goto("/log");
    await expect(page.getByRole("button", { name: "Start a trip" })).toBeVisible();
    await page.goto("/");
    await expect(page.getByText(/^Today, now\./)).toBeAttached();
    await page.goto("/log");
    await expect(page.getByRole("button", { name: "Start a trip" })).toBeVisible();
    return { context, page };
  }

  test("a full trip logged with no signal, from an app opened with no signal, syncs once with nothing lost or doubled", async ({ browser }) => {
    const { context, page } = await phone(browser);
    await signal(context, page, false);

    // The app opens: Home shows the last setup and says how old it is.
    await page.goto("/");
    await expect(page.getByText(/^No signal\. This is the setup from \d+:\d\d [AP]M\. Your log still works\.$/)).toBeVisible();
    // And so does the log, with the port list and lures it kept.
    await page.goto("/log");
    await page.getByRole("button", { name: "Start a trip" }).click();
    await expect(page.getByLabel("Port", { exact: true })).toHaveValue("Ludington");
    const offer = page.getByRole("checkbox", { name: /^Start with today's \d setups?$/ });
    await expect(offer).toBeChecked();
    const lines = page.getByRole("group", { name: "Lines" });
    await lines.getByText("Port diver").click();
    await lines.getByText("Starboard diver").click();
    await page.getByRole("button", { name: "Start trip" }).click();

    // Today's setups wait on the lines: All 2 down now puts both in at once.
    const star = card(page, "Starboard rigger");
    await page.getByRole("button", { name: "All 2 down now" }).click();
    await expect(page.locator("[data-dock]").getByRole("button", { name: /^Fish on, / })).toHaveCount(2);
    await page.getByRole("button", { name: "Fish on, Port rigger" }).click();
    await page.getByRole("dialog", { name: "Fish on" }).getByRole("button", { name: "Landed" }).click();
    // Back down from the sheet: one tap, same lure.
    await page.getByRole("dialog", { name: "Fish on" }).getByRole("button", { name: "Back down, same lure" }).click();
    await expect(page.getByRole("button", { name: "Fish on, Port rigger" })).toBeVisible();
    await openRod(page, "Starboard rigger");
    await star.getByRole("button", { name: "Pull, no hit" }).click();

    // The phone is closed and opened again, still with no signal. The trip is as it was left.
    await page.reload();
    await expect(page.getByRole("button", { name: "Fish on, Port rigger" })).toBeVisible();
    await expect(page.getByText(/^Saved on this phone \(\d+\)$/)).toBeVisible();
    await page.getByRole("button", { name: "More" }).click();
    await page.getByRole("menuitem", { name: "End trip" }).click();
    await page.getByRole("dialog", { name: "End trip" }).getByRole("button", { name: "End trip" }).click();
    await expect(page.getByRole("heading", { name: "Trip ended" })).toBeVisible();
    expect((await db.query("select 1 from public.trips where user_id = $1", [angler.id])).rowCount).toBe(0);
    expect(await sentOffline(page)).toBe(0);

    // Back in range.
    await signal(context, page, true);
    await expect(page.getByText("Synced", { exact: true })).toBeVisible();
    const rows = await passes();
    // The device clock is pinned, so the two Port rigger passes can carry the same start time and come back in either order.
    expect(rows.map((r) => `${r.line_name}: ${r.outcome}`).sort()).toEqual(["Port rigger: landed", "Port rigger: no_hit", "Starboard rigger: no_hit"]);
    // Each pass carries the lure it was offered and the advice that prompted it.
    for (const r of rows) {
      expect(r.recommendation_id).not.toBeNull();
      expect(r.lure_id).not.toBeNull();
      expect(r.depth).toBeGreaterThan(0);
    }
    expect((await db.query("select ended_at from public.trips where user_id = $1", [angler.id])).rows).toHaveLength(1);
    // Sending again changes nothing.
    await page.getByRole("button", { name: "Done" }).click();
    const last = page.locator("section", { has: page.getByRole("heading", { name: "Ludington, Oct 14", exact: true }) });
    for (const [label, value] of [["Passes", "3"], ["Hits", "1"], ["Landed", "1"]] as const) await expect(last.locator(".lg-cell", { hasText: label })).toContainText(value);
    await context.close();
  });

  test("a sign-in that runs out while there is no signal does not lock the angler out of the log", async ({ browser }) => {
    const { context, page } = await phone(browser);
    // Hours later, far from shore: the sign-in has expired and cannot be renewed.
    await page.evaluate(() => {
      const s = JSON.parse(localStorage.getItem("sb-e2e-auth-token")!);
      localStorage.setItem("sb-e2e-auth-token", JSON.stringify({ ...s, expires_at: Math.floor(Date.now() / 1000) - 3600 }));
    });
    await signal(context, page, false);
    await page.reload();
    await expect(page.getByRole("button", { name: "Start a trip" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Sign in to log" })).toHaveCount(0);
    await context.close();
  });
});

test.describe("history, stats and My data", () => {
  let db: pg.Client;
  const keeper = { id: randomUUID(), email: "e2e-keeper@example.com" }, stranger = { id: randomUUID(), email: "e2e-stranger@example.com" };
  const trip = { type: "trip", id: randomUUID(), port: "Ludington", started_at: "2026-10-14T10:00:00Z", ended_at: "2026-10-14T13:30:00Z", lines: ["Port rigger", "Starboard rigger"], clarity: "clear", speed_source: "gps" };
  const pass = (over: object) => ({ type: "pass", id: randomUUID(), trip_id: trip.id, line_name: "Port rigger", lure_type: "spoon", lure_depth_ft: 62, speed_mph: 2.5, outcome: "no_hit", lat: 43.95, lon: -86.55, ...over });
  const passes = [
    pass({ started_at: "2026-10-14T10:10:00Z", ended_at: "2026-10-14T10:40:00Z", outcome: "landed", hit_at: "2026-10-14T10:38:00Z", species: "chinook" }),
    pass({ started_at: "2026-10-14T10:40:00Z", ended_at: "2026-10-14T11:10:00Z", outcome: "lost", hit_at: "2026-10-14T11:08:00Z", lure_depth_ft: 65, lat: 43.9645, lon: -86.55 }),
    pass({ started_at: "2026-10-14T11:10:00Z", ended_at: "2026-10-14T12:10:00Z", lure_type: "plug", lure_depth_ft: 40, speed_mph: 2.1, line_name: "Starboard rigger" }),
  ];
  const probe = { type: "probe", id: randomUUID(), trip_id: trip.id, taken_at: "2026-10-14T10:05:00Z", lat: 43.95, lon: -86.55, break_depth_ft: 60, speed_at_ball_mph: 2.4, ball_depth_ft: 60 };
  const note = { type: "note", id: randomUUID(), subject_type: "port", port: "Ludington", body: "Fish came after the wind went north.", pinned: true, written_at: "2026-10-14T13:40:00Z" };
  let token = "";
  test.beforeAll(async ({ request }) => {
    db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/conditions" });
    await db.connect();
    await db.query("delete from auth.users where email in ($1, $2)", [keeper.email, stranger.email]);
    await db.query("insert into auth.users (id, email) values ($1, $2), ($3, $4)", [keeper.id, keeper.email, stranger.id, stranger.email]);
    await answered(db, keeper, stranger);
    token = tokenFor(keeper).token;
    const res = await request.post("/api/log/sync", { headers: { authorization: `Bearer ${token}` }, data: { ops: [trip, ...passes, probe, note] } });
    expect(((await res.json()) as { results: { status: string }[] }).results.map((r) => r.status)).toEqual(Array(6).fill("saved"));
  });
  test.afterAll(async () => { await db.query("delete from auth.users where email in ($1, $2)", [keeper.email, stranger.email]); await db.end(); });
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date(NOW));
    await page.route(`${PROJECT}/**`, (route) => route.fulfill({ status: 500, body: "{}" }));
    await signIn(page, keeper);
    await page.goto("/log");
  });
  const panel = (page: Page, title: string) => page.locator("section").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
  /** With SHOT_DIR set, saves one part of the page in Night, Day and Red light. */
  const shots = async (page: Page, name: string, part: ReturnType<Page["locator"]>) => {
    const dir = process.env.SHOT_DIR;
    if (!dir) return;
    for (const theme of ["night", "day", "red"]) { await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme); await part.screenshot({ path: `${dir}/${name}-${theme}.png` }); }
    await page.evaluate(() => document.documentElement.setAttribute("data-theme", "night"));
  };
  const small = (page: Page) => page.evaluate(() => [...document.querySelectorAll("button, a[href], select, textarea, summary, label:has(input)")]
    .map((el) => ({ what: (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40), box: el.getBoundingClientRect() }))
    .filter((t) => t.box.width > 0 && t.box.height > 0 && t.box.height < 48).map((t) => `${t.what}: ${t.box.height}px`));

  test("a trip from history shows its numbers, where the hits were and every pass", async ({ page }) => {
    // Your log's last trip says what TripView says for it, and where the fish were against the break.
    const last = panel(page, "Ludington, Oct 14");
    for (const [label, value] of [["Passes", "3"], ["Hits", "2"], ["Landed", "1"]] as const) await expect(last.locator(".lg-cell", { hasText: label })).toContainText(value);
    await expect(last.getByText("All just under the break")).toBeVisible();
    await expect(last.getByRole("img", { name: /^Where they were: Chinook · 62 ft, Lost · 65 ft\. Break at 60 ft\.$/ })).toBeVisible();
    await expect(last.locator(".lg-rows li")).toHaveCount(1); // what caught fish: the one landed
    await last.getByRole("button", { name: "Open this trip" }).click();
    await expect(page.getByRole("heading", { name: "Ludington, Oct 14, 2026" })).toBeFocused();
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    for (const [label, value] of [["Hours", "3.5"], ["Passes", "3"], ["Hits", "2"], ["Landed", "1"]] as const) await expect(page.locator(".wl-field", { hasText: label }).first()).toContainText(value);
    // Two hits a mile apart, plotted; the list under the plot says the same in words.
    const hits = panel(page, "Where the hits were");
    await expect(hits.getByRole("img", { name: "2 hits plotted by position, across about 2 miles. North is up." })).toBeVisible();
    await expect(hits.getByRole("listitem")).toHaveText([/^1\. Landed, .*: Spoon, 62 ft$/, /^2\. Lost, .*: Spoon, 65 ft$/]);
    await expect(hits.getByText("Not for navigation.", { exact: false })).toBeVisible();
    await expect(panel(page, "Passes").getByRole("listitem")).toHaveCount(3);
    await expect(panel(page, "Passes").getByText("Landed, chinook", { exact: true })).toBeVisible();
    await expect(page.locator("[data-exiting]")).toHaveCount(0); // the log home has faded out
    expect(await small(page)).toEqual([]);
    expect(await page.locator(".wl-btn-primary:visible").count()).toBe(0);
  });

  test("stats: the season, a port at a time, and the depth by speed boxes wait for 20 passes", async ({ page }) => {
    await page.getByRole("button", { name: "Stats" }).click();
    await expect(page.getByRole("heading", { name: "Stats", exact: true })).toBeFocused();
    await expect(page.getByText("Your own log · 2026 season")).toBeVisible();
    const season = page.getByRole("region", { name: "Season" });
    for (const [label, value] of [["Passes", "3"], ["Hours", "3.5"], ["Hits per hour", "0.57"]] as const) await expect(season.locator(".lg-cell", { hasText: label })).toContainText(value);
    await expect(season).toContainText("2 hits on 1 trip. A hit is a fish on, landed or not.");
    await expect(page.getByRole("radiogroup", { name: "Port" }).getByRole("radio", { name: "Ludington" })).toHaveAttribute("aria-checked", "true");
    // Below the threshold the card does not claim anything has worked: the waiting sentence, not the boxes.
    await expect(panel(page, "At Ludington")).toContainText("17 more passes at Ludington before this shows.");
    await expect(page.getByRole("table", { name: /^Depth by speed/ })).toHaveCount(0);
    await expect(page.getByText(/What has worked|best/i)).toHaveCount(0);
    // The lures and lure types with hits, each count with what it counts out of.
    await expect(panel(page, "Top lures here")).toContainText("Spoon, lure not recorded");
    const types = page.locator("figure", { hasText: "Hits by lure type" });
    await expect(types).toContainText("2 hits here");
    await expect(types.locator(".lg-type-rows li")).toHaveText([/^Spoon2 of 2$/]);
    expect(await small(page)).toEqual([]);
  });

  test("the log's charts: season, trip timeline and hits by lure type, all from the log's own counts", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const view = (await db.query(
      `select lure_type, sum(passes)::int as passes, sum(hits)::int as hits, sum(hours)::float as hours from private.personal_results where user_id = $1 group by 1`, [keeper.id])).rows;
    expect(view.length).toBe(2);

    // The season on Your log: hits a trip, landed by species, the hit rate, and its sentence.
    const season = page.locator("figure", { hasText: "2 hits from 3 passes over 1 trip. Most landed: chinook." });
    await expect(season).toBeVisible();
    await expect(season.locator(".lg-cell", { hasText: "Hit rate" })).toContainText("67%");
    await season.getByText("Show as a table").click();
    await expect(season.getByRole("table", { name: "Hits and landed fish by trip" }).locator("tbody tr")).toHaveText([/^Ludington, Oct 1432 ?1$/]);
    await shots(page, "season", season);
    await screens(page, "trip-history");
    await page.getByRole("button", { name: "Open this trip" }).click();

    // D5: the trip along its clock. A row a line; landed and lost told apart by shape; the probe as a tick.
    const head = page.locator("header", { hasText: "Oct 14, 2026 · Ludington" });
    await expect(head).toContainText("2 hits 1 landed");
    const timeline = page.getByRole("group", { name: /^Passes on each line through the trip: 2 hits 1 landed/ });
    expect(await timeline.locator("[data-line]").evaluateAll((all) => all.map((g) => g.getAttribute("data-line")))).toEqual(["Port rigger", "Starboard rigger"]);
    await expect(timeline.locator("rect.wc-bar")).toHaveCount(3);
    await expect(timeline.locator('[data-hit="landed"]')).toHaveCount(1);
    await expect(timeline.locator('[data-hit="lost"]')).toHaveCount(1);
    await expect(timeline.locator("[data-probe]")).toHaveCount(1);
    for (const mark of ["Landed", "Hit, lost", "Probe reading"]) await expect(page.getByRole("listitem").filter({ hasText: new RegExp(`^${mark}$`) })).toBeVisible();
    for (const surface of await timeline.locator("[data-tap]").all()) { const b = (await surface.boundingBox())!; expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(48); }
    await timeline.locator("[data-tap]").first().click(); // the probe band
    await expect(timeline.getByRole("status")).toHaveText(/^Probe, \d+:05 [AP]M: break 60 ft, 2\.4 mph at the ball$/);
    await timeline.locator("[data-tap]").nth(2).click(); // the starboard line
    await expect(timeline.getByRole("status")).toHaveText(/^Plug, 40 ft, 2\.1 mph: .* to .*, no hit$/);
    await page.keyboard.press("Escape");
    await shots(page, "trip-timeline", page.locator("section.wl-panel", { has: timeline }));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    expect(await small(page)).toEqual([]);

    // Hits by lure type on Stats: the same sums the personal results view holds.
    await page.getByRole("button", { name: "All trips" }).click();
    await page.getByRole("button", { name: "Stats" }).click();
    const types = page.locator("figure", { hasText: "Hits by lure type" });
    await types.getByText("Show as a table").click();
    const want = view.filter((v) => v.hits > 0).map((v) => `${v.lure_type === "spoon" ? "Spoon" : "Plug"}${v.hits}${v.passes}`);
    await expect(types.getByRole("table").locator("tbody tr")).toHaveText(want);
    await screens(page, "stats");
    expect(await small(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });

  test("an angler with no passes sees one plain line, and no empty axes", async ({ page }) => {
    await page.route(`${PROJECT}/**`, (route) => route.fulfill({ status: 500, body: "{}" }));
    const fresh = await page.context().browser()!.newContext({ storageState: SEEN_SETUP });
    const other = await fresh.newPage();
    await other.clock.setFixedTime(new Date(NOW));
    await other.route(`${PROJECT}/**`, (route) => route.fulfill({ status: 500, body: "{}" }));
    await signIn(other, stranger);
    await other.goto("/log");
    await expect(other.getByText("No trips logged yet.")).toBeVisible();
    await expect(other.locator("figure")).toHaveCount(0);
    await other.getByRole("button", { name: "Stats" }).click();
    await expect(other.getByText("No passes logged yet. Stats appear after your first trip.")).toBeVisible();
    await other.getByRole("button", { name: "Back" }).click();
    await other.getByRole("button", { name: "My data" }).click();
    await expect(panel(other, "Your own results")).toContainText("No passes logged yet");
    await expect(other.locator("main svg [data-tap], main .viz-plot")).toHaveCount(0);
    await fresh.close();
  });

  test("My data: a pass, a reading and a note can each be changed or removed, with an undo, and everything exports", async ({ page }) => {
    // Every reload of the log is held back 1.5 s after the server answered, so a reply from before an edit lands
    // after it. The screen must keep the edit, not put the old value back.
    await page.route("**/api/log/data", async (route) => {
      const answer = await route.fetch();
      await new Promise((done) => setTimeout(done, 1500));
      await route.fulfill({ response: answer });
    });
    await page.getByRole("button", { name: "My data" }).click();
    await expect(page.getByRole("heading", { name: "My data" })).toBeFocused();
    // What is shared opens as a drawer: the card under it doesn't move.
    const switchTop = () => page.getByRole("switch", { name: /Share my catches/ }).evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
    await expect(page.getByRole("switch", { name: /Share my catches/ })).toBeVisible();
    const before = await switchTop();
    await page.getByRole("button", { name: "What is shared" }).click();
    const what = page.getByRole("dialog", { name: "What is shared" });
    await expect(what.locator("thead th")).toHaveText(["Shared", "Never shared"]);
    expect(await switchTop()).toBe(before);
    await what.getByRole("button", { name: "Close" }).click();
    await expect(what).toBeHidden();
    await expect(page.getByText("Yours alone. No other angler sees it.")).toBeVisible();
    // Progress toward personal results: a ring a port, with the threshold read from the table.
    const own = panel(page, "Your own results");
    await expect(own.getByRole("group", { name: "Ludington: 3 of 20 passes" })).toContainText("17 to go");
    await expect(own).toContainText("After 20 passes at a port, your setups learn from your own log.");
    await expect(own).toContainText("Your results re-order what the rules allow");
    const records = page.getByRole("region", { name: "Records" });
    for (const [row, n] of [["Trips", 1], ["Passes", 3], ["Probe readings", 1], ["Notes", 1]] as const) await expect(records.getByRole("button", { name: `${row}, ${n}` })).toBeVisible();
    expect(await small(page)).toEqual([]);

    // A note: change the words; it is still the angler's own text, shown as text.
    await records.getByRole("button", { name: "Notes, 1" }).click();
    await expect(page.getByRole("heading", { name: "Notes" })).toBeFocused();
    await expect(page.getByText("1 note. Pinned ones show with your setups.")).toBeVisible();
    const pinned = panel(page, "Pinned");
    await expect(pinned.getByText("Ludington · Oct 14")).toBeVisible();
    await expect(pinned.locator(".lg-pin-tag")).toHaveText("Pinned");
    await pinned.getByRole("button", { name: /Ludington/ }).click();
    await pinned.getByLabel("Your note").fill("<b>North wind</b>, then fish.");
    expect(await page.locator(".wl-btn-primary:visible").allTextContents()).toEqual(["Save changes"]);
    await pinned.getByRole("button", { name: "Save changes" }).click();
    // The editor closes with a short slide; the note's row then shows the words as plain text.
    await expect(pinned.getByLabel("Your note")).toHaveCount(0);
    await expect(pinned.locator(".lg-note-body")).toHaveText("<b>North wind</b>, then fish.");
    await expect.poll(async () => (await db.query("select body, pinned from public.notes where id = $1", [note.id])).rows[0]).toEqual({ body: "<b>North wind</b>, then fish.", pinned: true });
    await page.getByRole("button", { name: "My data" }).click();

    // A reading: move the break 5 ft.
    await records.getByRole("button", { name: "Probe readings, 1" }).click();
    const readings = page.getByRole("region", { name: "Probe readings" });
    await readings.getByRole("button", { name: /Break 60 ft/ }).click();
    await readings.getByRole("button", { name: "More break depth" }).click();
    await readings.getByRole("button", { name: "Save changes" }).click();
    await expect(readings.getByText(/Break 65 ft/)).toBeVisible();
    // The note's reload, sent before this edit, lands now: the reading still says 65.
    await page.waitForTimeout(1800);
    await expect(readings.getByText(/Break 65 ft/)).toBeVisible();
    await expect.poll(async () => Number((await db.query("select break_depth_ft from public.probe_readings where id = $1", [probe.id])).rows[0].break_depth_ft)).toBe(65);

    // Removing asks nothing, but it can be undone, and nothing leaves the server while it can.
    await readings.getByRole("button", { name: /Break 65 ft/ }).click();
    await readings.getByRole("button", { name: "Remove this reading" }).click();
    await expect(page.getByText("Reading removed.")).toBeVisible();
    await expect(readings.getByText("No probe readings yet.")).toBeVisible();
    expect((await db.query("select 1 from public.probe_readings where id = $1", [probe.id])).rowCount).toBe(1);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(readings.getByText(/Break 65 ft/)).toBeVisible();
    await page.getByRole("button", { name: "My data" }).click();

    // A pass, from the Passes list: deeper, and the lost fish was landed after all.
    await records.getByRole("button", { name: "Passes, 3" }).click();
    await expect(page.getByText("Tap a pass to edit it.")).toBeVisible();
    const list = panel(page, "Ludington · Oct 14");
    await expect(list).toContainText("3 passes");
    await list.getByRole("button", { name: /Lost/ }).click();
    await list.getByRole("button", { name: "More depth" }).click();
    await list.getByRole("group", { name: "How it ended" }).getByText("Landed", { exact: true }).click();
    await list.getByLabel("Species").selectOption("coho");
    await list.getByRole("button", { name: "Save changes" }).click();
    await expect(list.getByRole("button", { name: /Coho/ })).toBeVisible();
    await expect.poll(async () => (await db.query("select lure_depth_ft::float as depth, outcome, species, lat from public.passes where id = $1", [passes[1]!.id])).rows[0]).toEqual({ depth: 70, outcome: "landed", species: "coho", lat: 43.9645 });

    // Remove the plug pass, then leave: leaving settles the removal.
    await list.getByRole("button", { name: /Plug/ }).click();
    await list.getByRole("button", { name: "Remove this pass" }).click();
    await expect(page.getByText("Pass removed.")).toBeVisible();
    await expect(list.locator(".lg-rows > li")).toHaveCount(2);
    expect((await db.query("select 1 from public.passes where id = $1", [passes[2]!.id])).rowCount).toBe(1);
    await page.getByRole("button", { name: "My data" }).click();
    await expect.poll(async () => (await db.query("select 1 from public.passes where id = $1", [passes[2]!.id])).rowCount).toBe(0);

    // Everything, as one CSV: this angler's rows and nobody else's.
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download CSV" }).click();
    const file = await (await download).path();
    const csv = readFileSync(file, "utf8");
    expect((await download).suggestedFilename()).toBe("trolling-log.csv");
    expect(csv.split("\r\n").filter((l) => /^(trip|pass|probe|note),/.test(l)).map((l) => l.split(",")[0])).toEqual(["trip", "pass", "pass", "probe", "note"]);
    expect(csv).toContain("<b>North wind</b>");
  });

  test("another angler's data and export hold none of it", async ({ request }) => {
    const theirs = { authorization: `Bearer ${tokenFor(stranger).token}` };
    expect(await (await request.get("/api/log/data", { headers: theirs })).json()).toMatchObject({ trips: [], passes: [], probes: [], notes: [], min_personal_passes: 20 });
    expect((await (await request.get("/api/log/export", { headers: theirs })).text()).split("\r\n").filter(Boolean)).toHaveLength(1); // the header alone
    expect((await request.get("/api/log/data")).status()).toBe(401);
    expect((await request.get("/api/log/export")).status()).toBe(401);
  });
});

test.describe("personal results on the result screen", () => {
  let db: pg.Client;
  const ranker = { id: randomUUID(), email: "e2e-ranker@example.com" };
  const ask = { port: "Muskegon", date: "2026-10-14", answers: { clarity: "clear", sky: "bright", break_depth_ft: 60 } };
  type Setups = { lure_type: string; lure_id: string; finish_id: string; finish_name: string }[];
  let first: Setups[number], second: Setups[number];
  test.beforeAll(async ({ request }) => {
    db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/conditions" });
    await db.connect();
    await db.query("delete from auth.users where email = $1", [ranker.email]);
    await db.query("insert into auth.users (id, email) values ($1, $2)", [ranker.id, ranker.email]);
    await answered(db, ranker);
    // What the rules alone rank first and second for today's spread.
    const rules = (await (await request.post("/api/recommend", { data: ask })).json()) as { engine: { setups: Setups; depth_ft: { min: number; max: number } } };
    const type = rules.engine.setups[0]!.lure_type, mine = rules.engine.setups.filter((s) => s.lure_type === type);
    [first, second] = [mine[0]!, mine[1]!];
    // Thirty passes in the setup's depth band: 6 hits in 14 on the rules' second choice, 1 in 6 on their first.
    const trip = { type: "trip", id: randomUUID(), port: "Muskegon", started_at: "2026-10-10T08:00:00Z", ended_at: "2026-10-10T23:30:00Z", lines: ["Port rigger"] };
    const depth = Math.round((rules.engine.depth_ft.min + rules.engine.depth_ft.max) / 2);
    const passes = Array.from({ length: 30 }, (_, i) => {
      const on = i < 14 ? second : i < 20 ? first : null, hit = i < 6 || i === 14;
      const start = new Date(Date.parse(trip.started_at) + i * 30 * 60_000);
      return { type: "pass", id: randomUUID(), trip_id: trip.id, line_name: "Port rigger", started_at: start.toISOString(), ended_at: new Date(start.getTime() + 30 * 60_000).toISOString(),
        lure_type: type, lure_id: on?.lure_id ?? null, finish_id: on?.finish_id ?? null, lure_depth_ft: depth, outcome: hit ? "landed" : "no_hit" };
    });
    const res = await request.post("/api/log/sync", { headers: { authorization: `Bearer ${tokenFor(ranker).token}` }, data: { ops: [trip, ...passes] } });
    expect(((await res.json()) as { results: { status: string }[] }).results.every((r) => r.status === "saved")).toBe(true);
  });
  test.afterAll(async () => { await db.query("delete from auth.users where email = $1", [ranker.email]); await db.query("select public.refresh_personal_results()"); await db.end(); });

  const toResult = async (page: Page) => {
    await page.clock.setFixedTime(new Date(NOW));
    await page.route(`${PROJECT}/**`, (route) => route.fulfill({ status: 500, body: "{}" }));
    await page.goto("/");
    await page.getByLabel("Port", { exact: true }).selectOption("Muskegon");
    await page.getByRole("button", { name: "Get setup" }).click();
    await page.getByRole("group", { name: "Water clarity", exact: true }).getByText("Clear", { exact: true }).click();
    await page.getByRole("group", { name: "Sky", exact: true }).getByText("Bright", { exact: true }).click();
    await page.getByRole("group", { name: "What you know", exact: true }).getByText("I know the break", { exact: true }).click();
    await page.getByLabel("Break depth, in feet").fill("60");
    await expect(page.locator("[data-answer-speed]")).toBeVisible();
    // The water column and the reasons sit in closed panels on the phone Home; the top lure opens in place (docs/LURE-IN-PLACE.md).
    for (const title of ["Water column", ...(HOME_HIDDEN.why ? [] : ["Why the app thinks so"])]) await page.getByRole("button", { name: new RegExp(`^${title}`) }).click();
    await page.locator("[data-spread-row]").first().click();
  };
  const topRow = (page: Page) => page.locator("[data-lure-panel]").first().getByRole("listitem").first();

  test("the angler's own log moves their best option to rank 1, with a Your log reason that states the counts", async ({ page }) => {
    await signIn(page, ranker);
    await toResult(page);
    await expect(topRow(page)).toContainText(second.finish_name);
    await expect(topRow(page)).toContainText("Top pick");
    if (!HOME_HIDDEN.why) await expect(page.locator("[data-your-log]")).toContainText(`Your own results moved ${second.finish_name} to the top.`);
    const card = page.locator("[data-lure-panel]").first();
    // In Why the app thinks so the reason sits in its own group, under the Your log tag (docs/HOME-DETAILS.md, 2).
    const group = page.locator("[data-panel=why] [data-group=your_log]");
    const sentence = `Your log: 6 hits in 14 passes on ${second.finish_name} at this depth, here, around this time of year. The rules' first choice, ${first.finish_name}, has 1 hit in 6 passes.`;
    if (!HOME_HIDDEN.why) {
      await expect(group.locator("[data-reason]")).toHaveAttribute("data-reason", sentence);
      // The tag is a word, and it opens the same kind of sentence the other tags do.
      await group.getByRole("button", { name: "Your log" }).click();
      await expect(group).toContainText("Based on your own logged trips.");
    }
    // On the card, it is this lure type's own reason, or one of its reasons when the spread has one lure type.
    if (!HOME_HIDDEN.setupWhy) await expect(card.locator("[data-setup-why]").getByText(sentence).first()).toBeVisible();
    if (process.env.SHOT_DIR) {
      await page.setViewportSize({ width: 390, height: 844 });
      for (const theme of ["night", "day", "red"]) {
        await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
        if (!HOME_HIDDEN.why) await page.locator("[data-your-log]").screenshot({ path: `${process.env.SHOT_DIR}/your-log-note-${theme}.png` });
        await card.screenshot({ path: `${process.env.SHOT_DIR}/setup-card-${theme}.png` });
      }
      await page.evaluate(() => document.documentElement.setAttribute("data-theme", "night"));
    }
    // The water column marks the same top pick the cards do.
    await expect(page.getByRole("group", { name: /^Lure depths against water temperature/ }).getByText("▲ TOP PICK")).toHaveCount(1);
  });

  test("a signed-in angler with no passes here sees Your log at 0, dashed, in Why the app thinks so", async ({ page }) => {
    test.skip(HOME_HIDDEN.why, "Why the app thinks so is hidden on Home for now");
    const fresh = { id: randomUUID(), email: "no-passes@example.com" };
    await db.query("delete from auth.users where email = $1", [fresh.email]);
    await db.query("insert into auth.users (id, email) values ($1, $2)", [fresh.id, fresh.email]);
    await signIn(page, fresh);
    await toResult(page);
    const tile = page.locator("[data-panel=why] [data-basis='Your log']");
    await expect(tile).toHaveText("Your log: 0 passes here yet");
    await expect(tile).toHaveAttribute("data-under", "");
    await db.query("delete from auth.users where email = $1", [fresh.email]);
  });

  test("an angler who is not signed in gets the rules' own order, and no word about anyone's log", async ({ page }) => {
    await toResult(page);
    await expect(topRow(page)).toContainText(first.finish_name);
    await expect(page.locator("[data-your-log]")).toHaveCount(0);
    await expect(page.getByText(/Your log:/)).toHaveCount(0);
  });
});

test.describe("accounts and privacy", () => {
  let db: pg.Client;
  const fresh = { id: randomUUID(), email: "e2e-fresh@example.com" };
  const trip = { type: "trip", id: randomUUID(), port: "Ludington", started_at: "2026-10-14T10:00:00Z", ended_at: "2026-10-14T13:30:00Z", lines: ["Port rigger"], clarity: "clear", speed_source: "gps" };
  const count = async (sql: string) => Number((await db.query(sql, [fresh.id])).rows[0].count);
  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/conditions" });
    await db.connect();
  });
  test.beforeEach(async ({ page }) => {
    await db.query("delete from auth.users where email = $1", [fresh.email]);
    await db.query("insert into auth.users (id, email) values ($1, $2)", [fresh.id, fresh.email]);
    await page.clock.setFixedTime(new Date(NOW));
    await page.route(`${PROJECT}/**`, (route) => route.fulfill({ status: 200, contentType: "application/json", body: "{}" }));
  });
  test.afterAll(async () => { await db.query("delete from auth.users where email = $1", [fresh.email]); await db.end(); });

  test("the privacy page is linked from the sign-in screen and every page's foot, with its version and date", async ({ page }) => {
    await page.goto("/log");
    await page.locator("main").getByRole("link", { name: "privacy page" }).click();
    await expect(page).toHaveURL(/\/privacy$/);
    await expect(page.getByRole("heading", { level: 1, name: "Privacy" })).toBeVisible();
    await expect(page.locator("[data-privacy-version]")).toHaveText(/^Version \d{4}-\d{2}-\d{2}\.\d+ · \w+ \d+, \d{4}$/);
    for (const h of ["What we keep", "What we do not keep", "Who can see it", "How we use it", "Your choices", "How long", "Questions"]) await expect(page.getByRole("heading", { level: 2, name: h })).toBeVisible();
    await page.goto("/");
    await page.getByRole("contentinfo").getByRole("link", { name: "Privacy", exact: true }).click();
    await expect(page).toHaveURL(/\/privacy$/);
    await screens(page, "privacy");
  });

  test("a new angler answers the improve-the-app question once, with neither answer chosen, before the log opens; My data changes it", async ({ page }) => {
    await signIn(page, fresh);
    await page.goto("/log");
    await expect(page.getByRole("heading", { name: "One question first" })).toBeVisible();
    const group = page.getByRole("group", { name: /without my name/ });
    await expect(group.getByRole("button")).toHaveText(["Yes", "No"]);
    // Neither is the primary button, and nothing else is either: no answer is suggested.
    await expect(page.locator(".wl-btn-primary:visible")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Start a trip" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "My data" })).toHaveCount(0);
    expect(await count("select count(*) from public.angler_choices where user_id = $1")).toBe(0);
    await screens(page, "improve-question");

    await group.getByRole("button", { name: "No" }).click();
    await expect(page.getByRole("button", { name: "Start a trip" })).toBeVisible();
    const row = (await db.query("select improve_app, privacy_version_seen, answered_at from public.angler_choices where user_id = $1", [fresh.id])).rows[0];
    expect(row.improve_app).toBe("no");
    expect(row.privacy_version_seen).toMatch(/^\d{4}-\d{2}-\d{2}\.\d+$/);
    await page.reload();
    await expect(page.getByRole("button", { name: "Start a trip" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "One question first" })).toHaveCount(0);

    await page.getByRole("button", { name: "My data" }).click();
    // In My data's Privacy and sharing card, as a switch.
    const choices = page.getByRole("region", { name: "Privacy and sharing" });
    const improve = choices.getByRole("switch", { name: /^Improve the app for everyone/ });
    await expect(improve).not.toBeChecked();
    await improve.check();
    await expect(choices.getByText("Saved.", { exact: true })).toBeVisible();
    expect((await db.query("select improve_app from public.angler_choices where user_id = $1", [fresh.id])).rows[0].improve_app).toBe("yes");
  });

  test("Delete my log needs the angler's own email, removes the log, and keeps the account and its answers", async ({ page, request }) => {
    await answered(db, fresh);
    const token = await signIn(page, fresh);
    await request.post("/api/log/sync", { headers: { authorization: `Bearer ${token}` }, data: { ops: [trip] } });
    expect(await count("select count(*) from public.trips where user_id = $1")).toBe(1);
    await page.goto("/log");
    await page.getByRole("button", { name: "My data" }).click();
    const del = page.locator("section").filter({ has: page.getByRole("heading", { name: "Delete", exact: true }) });
    await del.getByRole("button", { name: "Delete my log" }).click();
    await expect(del).toContainText("This cannot be undone.");
    await expect(del.getByRole("button", { name: "Export everything first" })).toBeVisible();
    await del.getByLabel("Type your email to confirm").fill("someone-else@example.com");
    await del.getByRole("button", { name: "Delete my log for good" }).click();
    await expect(del.getByRole("alert")).toHaveText("Type the email you signed in with, exactly.");
    // The server checks it too.
    const refused = await request.delete("/api/account/log", { headers: { authorization: `Bearer ${token}` }, data: { email: "someone-else@example.com" } });
    expect(refused.status()).toBe(400);
    expect(await count("select count(*) from public.trips where user_id = $1")).toBe(1);
    if (process.env.SHOT_DIR) {
      for (const theme of ["night", "day", "red"]) { await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme); await del.screenshot({ path: `${process.env.SHOT_DIR}/delete-log-${theme}.png` }); }
      await page.evaluate(() => document.documentElement.setAttribute("data-theme", "night"));
    }

    await del.getByLabel("Type your email to confirm").fill(" E2E-Fresh@example.com ");
    await del.getByRole("button", { name: "Delete my log for good" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Your log is deleted." })).toBeVisible();
    expect(await count("select count(*) from public.trips where user_id = $1")).toBe(0);
    expect(await count("select count(*) from auth.users where id = $1")).toBe(1);
    expect(await count("select count(*) from public.angler_choices where user_id = $1")).toBe(1);
  });

  test("Delete my account removes the sign-in and every row tied to it in one request, clears the phone, and confirms", async ({ page, request }) => {
    await answered(db, fresh);
    const token = await signIn(page, fresh);
    await request.post("/api/log/sync", { headers: { authorization: `Bearer ${token}` }, data: { ops: [trip] } });
    await page.goto("/log");
    await page.evaluate(() => { localStorage.setItem("theme", "night"); localStorage.setItem("last-recommendation", "{}"); localStorage.setItem("port-order", "[]"); });
    await page.getByRole("button", { name: "My data" }).click();
    const del = page.locator("section").filter({ has: page.getByRole("heading", { name: "Delete", exact: true }) });
    await del.getByRole("button", { name: "Delete my account" }).click();
    await expect(del).toContainText("backups age out");
    await del.getByLabel("Type your email to confirm").fill(fresh.email);
    const deletes: string[] = [];
    page.on("request", (r) => { if (r.method() === "DELETE") deletes.push(new URL(r.url()).pathname); });
    await del.getByRole("button", { name: "Delete my account for good" }).click();
    await expect(page.getByRole("heading", { name: "Your account is deleted" })).toBeVisible();
    expect(deletes).toEqual(["/api/account"]);
    expect(await count("select count(*) from auth.users where id = $1")).toBe(0);
    expect(await count("select count(*) from public.trips where user_id = $1")).toBe(0);
    expect(await count("select count(*) from public.angler_choices where user_id = $1")).toBe(0);
    expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(["theme"]);
    await screens(page, "account-deleted");
  });
});

/** The log screens' layout (docs/LOG-SCREENS.md, sections 1 and 9): column edges, five corners, 48px controls, at 390 and 360. */
test.describe("the log screens' grid", () => {
  let db: pg.Client;
  const angler = { id: randomUUID(), email: "e2e-grid@example.com" };
  const t1 = { type: "trip", id: randomUUID(), port: "Ludington", started_at: "2026-10-14T10:00:00Z", ended_at: "2026-10-14T15:30:00Z", lines: ["Port rigger", "Starboard rigger"], clarity: "clear", speed_source: "gps" };
  const t2 = { type: "trip", id: randomUUID(), port: "Pentwater", started_at: "2026-10-02T10:00:00Z", ended_at: "2026-10-02T13:00:00Z", lines: ["Port rigger"], clarity: "stained", speed_source: "gps" };
  // 24 passes at Ludington, so the depth by speed boxes show: 4 hits in 8 at 50 ft and 2.2 mph, 2 in 4 at 60 ft (the same rate), 1 in 10 at 40 ft.
  let k = 0;
  const pass = (trip: { id: string }, over: object) => ({ type: "pass", id: randomUUID(), trip_id: trip.id, line_name: k % 2 ? "Starboard rigger" : "Port rigger", lure_type: "spoon", lure_depth_ft: 55, speed_mph: 2.3, outcome: "no_hit",
    started_at: new Date(Date.parse("2026-10-14T10:05:00Z") + k * 600_000).toISOString(), ended_at: new Date(Date.parse("2026-10-14T10:05:00Z") + ++k * 600_000).toISOString(), ...over });
  const passes = [
    ...Array.from({ length: 8 }, (_, i) => pass(t1, i < 4 ? { outcome: "landed", species: i % 2 ? "coho" : "chinook" } : {})),
    ...Array.from({ length: 4 }, (_, i) => pass(t1, { lure_depth_ft: 62, speed_mph: 2.3, lure_type: "plug", ...(i < 2 ? { outcome: "lost" } : {}) })),
    ...Array.from({ length: 10 }, (_, i) => pass(t1, { lure_depth_ft: 44, speed_mph: 2.1, lure_type: "flasher_fly", ...(i < 1 ? { outcome: "hit" } : {}) })),
    pass(t1, { lure_depth_ft: 30, speed_mph: 2.5 }), pass(t1, { lure_depth_ft: 30, speed_mph: 2.5 }),
    { ...pass(t2, { outcome: "landed", species: "steelhead" }), started_at: "2026-10-02T10:30:00Z", ended_at: "2026-10-02T11:00:00Z" },
  ];
  const probe = { type: "probe", id: randomUUID(), trip_id: t1.id, taken_at: "2026-10-14T10:02:00Z", lat: null, lon: null, break_depth_ft: 50, speed_at_ball_mph: 2.3, ball_depth_ft: 50 };
  const notes = [
    { type: "note", id: randomUUID(), subject_type: "port", port: "Ludington", body: "North wind, then fish.", pinned: true, written_at: "2026-10-14T13:00:00Z" },
    { type: "note", id: randomUUID(), subject_type: "pattern", port: null, body: "Birds off the point.", pinned: false, written_at: "2026-10-14T14:00:00Z" },
    { type: "note", id: randomUUID(), subject_type: "trip", subject_id: t2.id, port: null, body: "Stained water all morning.", pinned: false, written_at: "2026-10-02T12:00:00Z" },
  ];
  test.beforeAll(async ({ request }) => {
    db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/conditions" });
    await db.connect();
    await db.query("delete from auth.users where email = $1", [angler.email]);
    await db.query("insert into auth.users (id, email) values ($1, $2)", [angler.id, angler.email]);
    await answered(db, angler);
    const res = await request.post("/api/log/sync", { headers: { authorization: `Bearer ${tokenFor(angler).token}` }, data: { ops: [t1, t2, ...passes, probe, ...notes] } });
    expect(((await res.json()) as { results: { status: string }[] }).results.every((r) => r.status === "saved")).toBe(true);
  });
  test.afterAll(async () => { await db.query("delete from auth.users where email = $1", [angler.email]); await db.end(); });
  test.beforeEach(async ({ page }) => {
    // A trip the trip test started is taken away again, so every test reads the same season.
    await db.query("delete from public.trips where user_id = $1 and id <> all($2::uuid[])", [angler.id, [t1.id, t2.id]]);
    await page.clock.setFixedTime(new Date(NOW));
    await page.route(`${PROJECT}/**`, (route) => route.fulfill({ status: 500, body: "{}" }));
    await signIn(page, angler);
  });
  const panel = (page: Page, title: string) => page.locator("section").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
  const rest = async (page: Page) => {
    await expect(page.locator("[data-exiting]")).toHaveCount(0);
    await expect(page.locator(".m-disclosure:not([data-open]):not([hidden])")).toHaveCount(0);
    await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
  };
  /** Every child of a 6-column grid starts on one of its column edges (12px gutters). */
  const offGrid = (page: Page) => page.locator(".lg-page :is(.lg-grid, .lg-info, .lg-pads, .lg-sheet-actions, .lg-rod-head)").evaluateAll((all) => all.flatMap((g) => {
    const box = g.getBoundingClientRect(), cs = getComputedStyle(g);
    if (box.width === 0 || cs.display === "contents") return [];
    const left = box.left + parseFloat(cs.paddingLeft), width = box.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const col = (width - 5 * 12) / 6, edges = Array.from({ length: 6 }, (_, i) => left + i * (col + 12));
    return [...g.children].map((c) => ({ c, b: c.getBoundingClientRect() })).filter(({ b }) => b.width > 2)
      .filter(({ b }) => !edges.some((e) => Math.abs(e - b.left) <= 1)).map(({ c, b }) => `${g.className}: ${(c.textContent ?? "").trim().slice(0, 20)} at ${Math.round(b.left)}`);
  }));
  /** Corners are 24 (a sheet's top), 16, 12, 8 or 2, or round. */
  const oddCorners = (page: Page) => page.locator(".lg-page, dialog.lg-sheet[open]").evaluateAll((roots) => [...new Set(roots.flatMap((r) => [r, ...r.querySelectorAll("*")])
    .filter((el) => (el as HTMLElement).offsetParent !== null || el.tagName === "DIALOG").map((el) => getComputedStyle(el).borderTopLeftRadius))]
    .filter((r) => !(["0px", "24px", "16px", "12px", "8px", "2px"].includes(r) || parseFloat(r) >= 999 || /%$/.test(r) || r.includes(" "))));
  const smallControls = (page: Page) => page.evaluate(() => [...document.querySelectorAll(".lg-page :is(button, a[href], select, textarea, summary, label:has(input)), dialog[open] :is(button, textarea, label:has(input))")]
    .map((el) => ({ what: (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40), box: el.getBoundingClientRect() }))
    .filter((t) => t.box.width > 0 && t.box.height > 0 && t.box.height < 48).map((t) => `${t.what}: ${t.box.height}px`));
  const layout = async (page: Page, what: string, width: number) => {
    await rest(page);
    expect(await offGrid(page), `${what} at ${width}: column edges`).toEqual([]);
    expect(await oddCorners(page), `${what} at ${width}: corners`).toEqual([]);
    expect(await smallControls(page), `${what} at ${width}: 48px`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `${what} at ${width}: no sideways scroll`).toBeLessThanOrEqual(width);
  };

  for (const width of [390, 360]) {
    test(`${width}px: Your log, Stats, My data, Passes and Notes sit on the grid, with five corners and 48px controls`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/log");
      await expect(page.getByRole("heading", { name: "2026 season" })).toBeVisible();
      await expect(page.getByText("2 trips · Synced")).toBeVisible();
      await layout(page, "Your log", width);
      await screens(page, `log-home-${width}`, [width]);
      await page.getByRole("button", { name: "Stats" }).click();
      await expect(page.getByRole("heading", { name: "What has worked at Ludington" })).toBeVisible();
      await layout(page, "Stats", width);
      await page.getByRole("button", { name: "Back" }).click();
      await page.getByRole("button", { name: "My data" }).click();
      await expect(page.getByRole("heading", { name: "My data" })).toBeVisible();
      await layout(page, "My data", width);
      await page.getByRole("region", { name: "Records" }).getByRole("button", { name: /^Passes, / }).click();
      await layout(page, "Passes", width);
      await page.getByRole("button", { name: "My data" }).click();
      await page.getByRole("region", { name: "Records" }).getByRole("button", { name: /^Notes, / }).click();
      await layout(page, "Notes", width);
      await page.getByRole("button", { name: "Add a note" }).click();
      await expect(page.getByRole("dialog", { name: "Note" })).toBeVisible();
      await layout(page, "The note sheet", width);
    });

    test(`${width}px: the trip sits on the grid; Talk and the pads stay pinned and nothing hides under them`, async ({ page }) => {
      await page.setViewportSize({ width, height: 700 });
      await page.addInitScript(() => localStorage.setItem("last-port", "Ludington"));
      await page.goto("/log");
      await page.getByRole("button", { name: "Start a trip" }).click();
      await page.getByRole("button", { name: "Start trip" }).click();
      for (let i = 0; i < 3; i++) {
        await page.getByRole("button", { name: /^Set, / }).first().click();
        await page.getByRole("button", { name: "Line down" }).click();
      }
      await expect(page.locator("[data-dock]").getByRole("button", { name: /^Fish on, / })).toHaveCount(3);
      await layout(page, "The trip", width);
      // The pads: 96px, two to a row.
      const pads = await page.locator(".lg-pad").evaluateAll((all) => all.map((p) => p.getBoundingClientRect()).map((b) => ({ top: Math.round(b.top), h: b.height })));
      expect(pads.every((p) => p.h >= 96)).toBe(true);
      expect(new Set(pads.map((p) => p.top)).size).toBe(2);
      // Pinned while the page scrolls, and the last thing on the page clears it.
      const dockTop = async () => (await page.locator("[data-dock]").boundingBox())!.y;
      const before = await dockTop();
      await page.mouse.wheel(0, 2000);
      await expect.poll(dockTop).toBeCloseTo(before, 0);
      const lastBottom = await page.locator(".lg-trip > :not([data-dock]):not(.lg-dock-room)").last().evaluate((el) => el.getBoundingClientRect().bottom);
      expect(lastBottom).toBeLessThanOrEqual(before + 1);
      await screens(page, `log-trip-${width}`, [width]);
      // No alert before the swap time. 46 minutes on, every rod down says Consider changing baits, and one alert line names them.
      await expect(page.locator("[data-swap-alert]")).toHaveCount(0);
      await page.clock.setFixedTime(new Date(Date.parse(NOW) + 46 * 60_000));
      await expect(page.locator("[data-swap-alert]")).toHaveText("Port rigger, Starboard rigger and Port diver are past 45 min. Consider changing baits.");
      await expect(page.getByRole("alert").filter({ hasText: "Consider changing baits." })).toHaveCount(1);
      // Each row says Swap now in words, beside a warn ring.
      await expect(page.locator("[data-row-sub].lg-due")).toHaveText([/^Swap now · 46 min$/, /^Swap now · 46 min$/, /^Swap now · 46 min$/]);
      await openRod(page, "Port rigger");
      await expect(panel(page, "Port rigger").locator('[data-tile="down"]')).toContainText("Consider changing baits");
      // A rod changed starts its clock again and leaves the alert.
      await openRod(page, "Port diver");
      await panel(page, "Port diver").getByRole("button", { name: "Change" }).click();
      await panel(page, "Port diver").getByRole("button", { name: "Change it" }).click();
      await expect(page.locator("[data-swap-alert]")).toHaveText("Port rigger and Starboard rigger are past 45 min. Consider changing baits.");
      await layout(page, "The trip, swap due", width);
      // Fish on from a pad opens its sheet at the bottom; the rod's row says when.
      await page.getByRole("button", { name: "Fish on, Starboard rigger" }).click();
      await expect(page.getByRole("dialog", { name: "Fish on" })).toBeVisible();
      await expect(panel(page, "Starboard rigger").getByText(/^Fish on at /)).toBeVisible();
    });
  }

  test("Stats: every box shows hits and passes, equal rates are equal colours, and the best box is the only lume ring", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/log");
    await page.getByRole("button", { name: "Stats" }).click();
    // Ports by passes, most first.
    await expect(page.getByRole("radiogroup", { name: "Port" }).getByRole("radio")).toHaveText(["Ludington", "Pentwater"]);
    const card = panel(page, "What has worked at Ludington");
    await expect(card).toContainText("24 passes · 7 hits · 1 trip");
    const boxes = card.getByRole("table", { name: "Depth by speed at Ludington" }).locator(".lg-box:not(.lg-box-empty)");
    await expect(boxes).toHaveText([/^0of 2$/, /^1of 10$/, /^4of 8$/, /^2of 4$/]);
    const fill = (i: number) => boxes.nth(i).evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(await fill(2)).toBe(await fill(3)); // 4 of 8 and 2 of 4: both 50%
    expect(await fill(1)).not.toBe(await fill(2));
    await expect(card.locator(".lg-box-best")).toHaveCount(1);
    await expect(card.locator(".lg-box-best")).toHaveText(/^4of 8$/);
    await expect(card.getByText("Best: 50–60 ft at 2.2–2.4 mph · 4 hits in 8 passes")).toBeVisible();
    await card.getByText("Show as a table").click();
    await expect(card.getByRole("table", { name: "Hits and passes by depth and speed at Ludington" }).locator("tbody tr")).toHaveCount(4);
    // Words on a coloured box keep AA in every theme. Red light has no blue in the boxes.
    for (const theme of ["night", "day", "red"]) {
      await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
      const pairs = await boxes.evaluateAll((all) => all.filter((el) => el.classList.contains("lg-box-hit")).map((el) => {
        const px = (css: string) => { const c = document.createElement("canvas"); c.width = c.height = 1; const g = c.getContext("2d")!; g.fillStyle = css; g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3); };
        const cs = getComputedStyle(el);
        return { ink: px(cs.color), ground: px(cs.backgroundColor) };
      }));
      const lum = ([r, g, b]: number[]) => { const [x, y, z] = [r!, g!, b!].map((c) => c / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * x! + 0.7152 * y! + 0.0722 * z!; };
      for (const p of pairs) {
        const [a, b] = [lum(p.ink), lum(p.ground)].sort((x, y) => y - x);
        expect((a! + 0.05) / (b! + 0.05), `${theme}: box words`).toBeGreaterThanOrEqual(4.5);
        if (theme === "red") expect(p.ground[2]!, "red light: no blue").toBeLessThanOrEqual(p.ground[0]!);
      }
    }
    await page.evaluate(() => document.documentElement.setAttribute("data-theme", "night"));
    // The podium: the winner in the middle; hits by lure type as "N of M".
    await expect(panel(page, "Top lures here").locator(".lg-step")).toHaveCount(3);
    await expect(page.locator("figure", { hasText: "Hits by lure type" }).locator(".lg-type-rows li")).toHaveText([/^Spoon4 of 7$/, /^Plug2 of 7$/, /^Flasher and fly1 of 7$/]);
    await screens(page, "log-stats-390", [390]);
  });

  test("Your log: earlier trips' squares match their landed fish, and the season matches Stats", async ({ page }) => {
    await page.goto("/log");
    await expect(page.getByText("8 hits from 25 passes over 2 trips. Most landed: chinook.")).toBeVisible();
    const earlier = page.getByRole("button", { name: /^Trip at Pentwater, Oct 2, 2026, 1 pass, 1 hit$/ });
    await expect(earlier.locator(".lg-square")).toHaveCount(1);
    await expect(earlier).toContainText("1 landed");
    await page.getByRole("button", { name: "Stats" }).click();
    await expect(page.getByRole("region", { name: "Season" })).toContainText("8 hits on 2 trips.");
  });

  test("Notes: pinned first, then recent, newest first; ember only on pin marks; the sheet opens from all three places", async ({ page }) => {
    await page.goto("/log");
    // From Your log.
    await page.getByRole("button", { name: "Note", exact: true }).click();
    const sheet = page.getByRole("dialog", { name: "Note" });
    await expect(sheet.getByRole("button", { name: "Save note" })).toBeDisabled();
    // A port can be pinned; a pattern on its own cannot.
    await expect(sheet.getByRole("switch", { name: "Pin" })).toBeVisible();
    await sheet.getByRole("radio", { name: "A pattern, on its own" }).click();
    await expect(sheet.getByRole("switch")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await page.getByRole("button", { name: "My data" }).click();
    await page.getByRole("region", { name: "Records" }).getByRole("button", { name: /^Notes, 3$/ }).click();
    await expect(page.getByText("3 notes. Pinned ones show with your setups.")).toBeVisible();
    await expect(panel(page, "Pinned").locator(".lg-note-body")).toHaveText(["North wind, then fish."]);
    await expect(panel(page, "Recent").locator(".lg-note-body")).toHaveText(["Birds off the point.", "Stained water all morning."]);
    await expect(panel(page, "Recent").getByText("Pentwater · Oct 2")).toBeVisible();
    await expect(page.locator(".lg-pinned-ring")).toHaveCount(1);
    await expect(page.locator(".lg-pin-tag")).toHaveCount(1);
    // From Add a note.
    await page.getByRole("button", { name: "Add a note" }).click();
    await expect(sheet).toBeVisible();
    await sheet.getByLabel("Your note").fill("Kings at first light.");
    await sheet.getByRole("button", { name: "Save note" }).click();
    await expect(page.getByText("Note saved.")).toBeVisible();
    await screens(page, "log-notes-390", [390]);
  });
});
