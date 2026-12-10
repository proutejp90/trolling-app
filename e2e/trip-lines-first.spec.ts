/**
 * The trip screen, lines first (docs/TRIP-LINES-FIRST.md): Lines in with every rod's setup and one button for all of
 * them, In the water as one card of rows, a trip left open, and the head, strip and Talk bar, at 360 and 390px in
 * Night, Day and Red.
 */
import { createSign, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { KEY_DIR } from "./global-setup";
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


/** The boat: two riggers, two wire divers, a copper and a flat line. */
const BOAT = {
  default_port: "Ludington", preferred_targets: [], people_fishing: 3, setup_completed_at: null, setup_skipped_steps: [],
  setups: [{ id: null, name: "Full spread", is_default: true, people_fishing: 3, rods: [
    { rod_type: "flat_line", count: 1 }, { rod_type: "copper", count: 1, copper_ft: 300, on_board: true },
    { rod_type: "diver", count: 2, line_type: "wire", diver_size: "standard", diver_position: "low" }, { rod_type: "downrigger", count: 2 },
  ] }],
};
/** Today's recommendation as the phone keeps it: a fly on the riggers and divers, a spoon on the copper, and nothing for the flat line. */
const setup = (rank: number, type: string, min: number, max: number) => ({
  rank, lure_type: type, lure_id: null, lure_name: "", body_style: null, finish_id: null, finish_name: "", attractor_id: null, attractor_name: null, attractor_finish_id: null, attractor_finish_name: null,
  leader_in: type === "flasher_fly" ? 24 : null, depth_ft: { min, max }, speed_mph: { min: 2.2, max: 2.6 }, position: null, rule_codes: [],
});
const REC = {
  port: "Ludington", date: "2026-10-14", saved_at: NOW,
  rec: {
    status: "ok", recommendation_id: null, day: { is_today: true },
    engine: { setups: [setup(1, "flasher_fly", 80, 100), setup(2, "spoon", 50, 70)], spread_speed_mph: { min: 2.3, max: 2.5 } },
    spread: [
      { rod: "Copper, 300 ft", rod_type: "copper", setup_rank: 2, depth_ft: 60, fixed: true, note: null },
      { rod: "Low wire diver", rod_type: "diver", setup_rank: 1, depth_ft: 45, fixed: false, note: null }, { rod: "Low wire diver", rod_type: "diver", setup_rank: 1, depth_ft: 55, fixed: false, note: null },
      { rod: "Downrigger", rod_type: "downrigger", setup_rank: 1, depth_ft: 90, fixed: false, note: null }, { rod: "Downrigger", rod_type: "downrigger", setup_rank: 1, depth_ft: 80, fixed: false, note: null },
    ],
  },
};
const HOUR = 3_600_000;

test.describe.configure({ mode: "serial" });

test.describe("the trip screen, lines first (docs/TRIP-LINES-FIRST.md)", () => {
  let db: pg.Client;
  const angler = { id: randomUUID(), email: "e2e-linesfirst@example.com" };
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
  test.beforeEach(async () => { await db.query("delete from public.trips where user_id = $1", [angler.id]); });

  const rod = (page: Page, line: string) => page.locator(`section[data-rod="${line}"]`);
  const names = (page: Page, state?: string) => page.locator(state ? `section[data-rod][data-state="${state}"]` : "section[data-rod]").evaluateAll((els) => els.map((e) => e.getAttribute("data-rod")));
  const synced = async (page: Page) => { await expect(page.locator("[data-exiting]")).toHaveCount(0); await expect(page.locator(".lg-head")).toContainText("Synced"); };
  const trips = async () => (await db.query("select started_at, ended_at from public.trips where user_id = $1", [angler.id])).rows as { started_at: Date; ended_at: Date | null }[];
  const passes = async () => (await db.query(
    "select p.line_name, p.outcome, p.lure_type, p.lure_depth_ft::float as depth, p.speed_mph::float as speed, p.started_at, p.ended_at from public.passes p join public.trips t on t.id = p.trip_id where t.user_id = $1 order by p.line_name", [angler.id])).rows;
  /** In Night, Day and Red: nothing tappable under 48px, and no sideways scroll. */
  const fits = async (page: Page, what: string) => {
    for (const theme of ["night", "day", "red"]) {
      await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
      const small = await page.evaluate(() => [...document.querySelectorAll("button, a[href], select, textarea, summary, input, label:has(input)")]
        .map((el) => ({ what: (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40), box: el.getBoundingClientRect() }))
        .filter((t) => t.box.width > 0 && t.box.height > 0 && (t.box.height < 47.5 || t.box.width < 47.5)).map((t) => `${t.what}: ${Math.round(t.box.width)}x${Math.round(t.box.height)}`));
      expect(small, `${what}, ${theme}: every target is at least 48px`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${what}, ${theme}: no sideways scroll`).toBeLessThanOrEqual(0);
    }
    await page.evaluate(() => document.documentElement.setAttribute("data-theme", "night"));
  };

  async function startTrip(page: Page, width = 390) {
    await page.setViewportSize({ width, height: 844 });
    await page.clock.setFixedTime(new Date(NOW));
    await page.route(`${PROJECT}/**`, (route) => route.fulfill({ status: 500, body: "{}" }));
    await signIn(page, angler);
    await page.addInitScript((rec) => { localStorage.setItem("last-port", "Ludington"); localStorage.setItem("last-recommendation", JSON.stringify(rec)); }, REC);
    await page.goto("/log");
    await page.getByRole("button", { name: "Start a trip" }).click();
    await expect(page.getByRole("group", { name: "Lines" }).getByRole("checkbox", { checked: true })).toHaveCount(6);
    // Without "Start with today's setups", a rod's setup is the one today's spread gives that rod; the flat line gets none.
    await page.getByText(/^Start with today's \d setups?$/).click();
    await expect(page.getByRole("checkbox", { name: /^Start with today's \d setups?$/ })).not.toBeChecked();
    await page.getByRole("button", { name: "Start trip" }).click();
    await expect(page.getByRole("heading", { name: "Ludington" })).toBeVisible();
  }

  for (const width of [360, 390]) {
    test(`at ${width}px a new trip opens on Lines in, every setup filled in; one button puts them all down, and it becomes In the water`, async ({ page }) => {
      await startTrip(page, width);
      // The head: the port, then Probe, Note and More, 48px each. The Probe and Note row is gone.
      for (const name of ["Probe", "Note", "More"]) {
        const box = (await page.locator(".lg-head").getByRole("button", { name, exact: true }).boundingBox())!;
        expect(Math.round(Math.min(box.width, box.height)), name).toBeGreaterThanOrEqual(48);
      }
      await expect(page.locator(".lg-head").getByRole("button", { name: "Probe" })).toHaveAttribute("title", "Probe");
      await expect(page.locator(".lg-trip .lg-grid").getByRole("button", { name: "Note" })).toHaveCount(0);
      // The strip: today's range under the speed, rods down, and no probe. No track and no segments.
      const strip = page.locator("[data-info-bar]");
      await expect(strip.locator('[data-cell="speed"] [data-range]')).toHaveText("Range 2.3–2.5");
      await expect(strip.locator('[data-cell="rods"]')).toContainText("0/6");
      await expect(strip.locator('[data-cell="break"]')).toContainText("No probe");
      await expect(page.locator(".lg-track, .lg-segs")).toHaveCount(0);

      // Lines in, in the order lines are set whatever the boat's own order: riggers, divers, the copper, then the flat line.
      await expect(page.getByRole("heading", { name: "Lines in" })).toBeVisible();
      await expect(page.locator("[data-todays-setup]")).toHaveText("Today's setup");
      expect(await names(page)).toEqual(["Port rigger", "Starboard rigger", "Port diver", "Starboard diver", "Copper 300", "Flat line"]);
      await expect(page.locator("[data-row-setup]")).toHaveText(["Flasher and fly · 90 ft", "Flasher and fly · 80 ft", "Flasher and fly · 45 ft", "Flasher and fly · 55 ft", "Spoon · 60 ft", "Not set yet"]);
      // A rod with no known setup shows Set, and isn't counted in the one lume button.
      await expect(rod(page, "Flat line").getByRole("button", { name: "Set, Flat line" })).toBeVisible();
      await expect(page.locator("[data-all-down]")).toHaveText("All 5 down now");
      expect(await page.locator(".wl-btn-primary:visible").allTextContents()).toEqual(["All 5 down now"]);
      expect((await page.locator("[data-all-down]").boundingBox())!.height).toBeGreaterThanOrEqual(56);
      await expect(page.locator("[data-lines-hint]")).toHaveText("Or tap Down as each one goes in. Change a lure or depth by tapping the rod.");
      // Talk is one 64px bar: Hey Waypoint, the mic, and the sync word.
      const bar = (await page.locator("[data-talkbar]").boundingBox())!, mic = (await page.locator(".lg-mic-disc").boundingBox())!;
      expect(Math.round(bar.height)).toBe(64);
      expect(Math.round(mic.width)).toBe(56);
      expect(mic.y).toBeGreaterThanOrEqual(bar.y);
      await fits(page, "Lines in");
      await screens(page, `trip-lines-in-${width}`, [width]);

      // Tapping a row opens the set-line form, filled with the setup shown.
      await rod(page, "Copper 300").locator("[data-row-open]").click();
      await expect(rod(page, "Copper 300").locator("[data-from-today]")).toBeVisible();
      await expect(rod(page, "Copper 300").getByRole("group", { name: "Lure type" }).getByRole("radio", { name: "Spoon" })).toBeChecked();
      await expect(rod(page, "Copper 300").getByText("60 ft", { exact: true })).toBeVisible();
      await rod(page, "Copper 300").getByRole("button", { name: "Cancel" }).click();
      await expect(page.getByRole("group", { name: "Lure type" })).toHaveCount(0);

      // All 5 down now: every rod with a setup goes down at the same time. The flat line stays up, with Set.
      await page.locator("[data-all-down]").click();
      await expect(page.getByRole("heading", { name: "In the water" })).toBeVisible();
      await expect(page.locator("[data-rods-on]")).toHaveText("5 down · 1 up");
      expect(await names(page, "down")).toEqual(["Port rigger", "Starboard rigger", "Port diver", "Starboard diver", "Copper 300"]);
      expect(await names(page, "up")).toEqual(["Flat line"]);
      await expect(rod(page, "Flat line").locator("[data-row-setup]")).toHaveText("Up · Not set yet");
      await expect(page.locator("[data-all-down], [data-lines-hint]")).toHaveCount(0);
      expect(await page.locator(".wl-btn-primary:visible").allTextContents()).toEqual([]);
      await expect(strip.locator('[data-cell="rods"]')).toContainText("5/6");
      await expect(page.locator("[data-dock]").getByRole("button", { name: /^Fish on, / })).toHaveCount(5);
      // A row down is 68px: the depth, and a 44px ring of minutes.
      const first = rod(page, "Port rigger");
      expect(Math.round((await first.locator(".lg-line-row").boundingBox())!.height)).toBeGreaterThanOrEqual(68);
      await expect(first.locator("[data-depth]")).toHaveText("90ft");
      expect(Math.round((await first.locator("[data-ring] .lg-ring").boundingBox())!.width)).toBe(44);
      await fits(page, "In the water");

      // One rod's card is open at a time; Pull, no hit closes it and the rod is up with Down, in ink-3 with a dashed tile.
      await first.locator("[data-row-open]").click();
      await expect(first.locator('[data-tile="depth"]')).toContainText("90 ft");
      await rod(page, "Port diver").locator("[data-row-open]").click();
      await expect(page.locator("[data-tile]")).toHaveCount(2);
      await expect(first.locator("[data-tile]")).toHaveCount(0);
      // The card is still sliding open when the button first shows; a tap that lands mid-slide is tried again.
      await expect(async () => {
        const pull = rod(page, "Port diver").getByRole("button", { name: "Pull, no hit" });
        if (await pull.count()) await pull.click();
        await expect(page.locator("[data-rods-on]")).toHaveText("4 down · 2 up", { timeout: 1000 });
      }).toPass();
      expect(await names(page, "up")).toEqual(["Port diver", "Flat line"]);
      await expect(rod(page, "Port diver").locator("[data-row-setup]")).toHaveText("Up · Flasher and fly · 45 ft");
      await expect(rod(page, "Port diver").locator(".lg-line-icon-up")).toHaveCount(1);
      // Past the swap time a row says Swap now in words, with an icon.
      await page.clock.setFixedTime(new Date(Date.parse(NOW) + 48 * 60_000));
      await expect(first.locator("[data-swap-now]")).toHaveText("Swap now · 48 min");
      await expect(first.locator("[data-swap-now] svg")).toHaveCount(1);
      await fits(page, "In the water, swap due");
      await screens(page, `trip-in-the-water-${width}`, [width]);

      // Down on the row logs the rod at once, with the setup shown and no form.
      await rod(page, "Port diver").getByRole("button", { name: "Down, Port diver" }).click();
      await expect(page.getByRole("group", { name: "Lure type" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Fish on, Port diver" })).toBeVisible();
      await synced(page);
      // The pulled pass is stored as it was shown: today's fly at 45 ft, at the boat's speed.
      expect(await passes()).toEqual([expect.objectContaining({ line_name: "Port diver", outcome: "no_hit", lure_type: "flasher_fly", depth: 45, speed: 2.4 })]);
    });
  }

  test("a trip with nothing logged for 4 hours opens with Still out; End it ends the trip at the last thing logged", async ({ page }) => {
    await startTrip(page);
    await rod(page, "Port rigger").getByRole("button", { name: "Down, Port rigger" }).click();
    await page.clock.setFixedTime(new Date(Date.parse(NOW) + 30 * 60_000));
    await rod(page, "Port rigger").locator("[data-row-open]").click();
    await rod(page, "Port rigger").getByRole("button", { name: "Pull, no hit" }).click();
    await synced(page);
    // Under four hours after the pull, the screen opens as it was.
    await page.clock.setFixedTime(new Date(Date.parse(NOW) + 4 * HOUR));
    await page.reload();
    await expect(page.getByRole("heading", { name: "Lines in" })).toBeVisible();
    await expect(page.locator("[data-still-out]")).toHaveCount(0);

    // Five hours on: the warn card under the head, in words with an icon, and no lume button on the screen.
    // (The day's name, from today to a weekday to a date, is covered in tests/trip-lines-first.test.ts.)
    await page.clock.setFixedTime(new Date(Date.parse(NOW) + 5 * HOUR));
    await page.reload();
    const card = page.locator("[data-still-out]");
    await expect(card.getByRole("heading")).toHaveText("Still out from today?");
    await expect(card.locator("svg").first()).toBeVisible();
    await expect(card).toContainText(/This trip started today \d+:00 [AP]M\. Nothing logged since \d+:30 [AP]M\./);
    await expect(card.getByRole("button")).toHaveText([/^End it at today \d+:30 [AP]M$/, "Pick an end time", "I'm still out"]);
    await expect(page.locator("[data-all-down]")).toHaveCount(0);
    expect(await page.locator(".wl-btn-primary:visible").allTextContents()).toEqual([]);
    await fits(page, "Still out");
    await screens(page, "trip-still-out-390", [390]);

    // I'm still out puts the card away, and the Lines in button is back. Four more hours with nothing logged bring it back.
    await card.getByRole("button", { name: "I'm still out" }).click();
    await expect(card).toHaveCount(0);
    await expect(page.locator("[data-all-down]")).toBeVisible();
    await page.clock.setFixedTime(new Date(Date.parse(NOW) + 8 * HOUR));
    await page.reload();
    await expect(page.getByRole("heading", { name: "Ludington" })).toBeVisible();
    await expect(card).toHaveCount(0);
    await page.clock.setFixedTime(new Date(Date.parse(NOW) + 9.5 * HOUR));
    await page.reload();
    await expect(card).toBeVisible();

    // End it: the trip ends at the pull, half an hour after it started, not nine hours later.
    await card.getByRole("button", { name: /^End it at / }).click();
    await expect(page.getByRole("heading", { name: "Trip ended" })).toBeVisible();
    const summary = page.locator("section", { has: page.getByRole("heading", { name: "Trip ended" }) });
    await expect(summary.locator(".wl-field", { hasText: "Hours" })).toContainText("0.5");
    await expect(summary.locator(".wl-field", { hasText: "Passes" })).toContainText("1");
    await expect.poll(async () => (await trips())[0]?.ended_at?.toISOString() ?? null, { timeout: 15_000 }).toBe(new Date(Date.parse(NOW) + 30 * 60_000).toISOString());
    expect((await passes()).map((p) => [p.line_name, p.ended_at.toISOString()])).toEqual([["Port rigger", new Date(Date.parse(NOW) + 30 * 60_000).toISOString()]]);
  });

  test("Pick an end time takes a time from the last thing logged to now, and a rod still down closes then", async ({ page }) => {
    await startTrip(page);
    await rod(page, "Port rigger").getByRole("button", { name: "Down, Port rigger" }).click();
    await expect(page.getByRole("button", { name: "Fish on, Port rigger" })).toBeVisible();
    await page.clock.setFixedTime(new Date(Date.parse(NOW) + 6 * HOUR));
    await page.reload();
    const card = page.locator("[data-still-out]");
    await card.getByRole("button", { name: "Pick an end time" }).click();
    const field = card.getByLabel("End time");
    // Once it has opened, the field is 48px tall.
    await expect.poll(async () => (await field.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    // The phone's own clock, two hours after the rod went down.
    const at = Date.parse(NOW) + 2 * HOUR;
    const local = await page.evaluate((ms) => { const d = new Date(ms), p = (v: number) => String(v).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; }, at);
    // A time after now is refused.
    await field.fill(local.replace("2026-10-14", "2026-10-20"));
    await expect(card.getByRole("button", { name: "Pick a time in that span" })).toBeDisabled();
    await field.fill(local);
    await fits(page, "Still out, picking a time");
    await card.getByRole("button", { name: "End the trip then" }).click();
    await expect(page.getByRole("heading", { name: "Trip ended" })).toBeVisible();
    await expect.poll(async () => (await trips())[0]?.ended_at?.toISOString() ?? null, { timeout: 15_000 }).toBe(new Date(at).toISOString());
    expect((await passes()).map((p) => [p.line_name, p.outcome, p.ended_at.toISOString()])).toEqual([["Port rigger", "no_hit", new Date(at).toISOString()]]);
  });
});
