/**
 * Voice logging on an active trip (docs/VOICE-AND-RECAP.md, part 1). The browser's speech recognition is replaced
 * by a fake that hands the app text, so the tests say exactly what the angler said. The run has no AI key, so a
 * sentence the phone cannot place is kept as a note.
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
async function signIn(page: Page, user: { id: string; email: string }) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const body = `${b64({ alg: "ES256", kid: "e2e", typ: "JWT" })}.${b64({ iss: `${PROJECT}/auth/v1`, aud: "authenticated", role: "authenticated", sub: user.id, email: user.email, exp })}`;
  const sig = createSign("SHA256").update(body).sign({ key: readFileSync(join(KEY_DIR, "e2e-private.pem"), "utf8"), dsaEncoding: "ieee-p1363" });
  const session = { access_token: `${body}.${sig.toString("base64url")}`, refresh_token: "e2e-refresh", token_type: "bearer", expires_in: 3600, expires_at: exp, user: { id: user.id, email: user.email, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: NOW } };
  await page.addInitScript((s) => localStorage.setItem("sb-e2e-auth-token", JSON.stringify(s)), session);
}

/**
 * The fake speech engine. `window.__say(text)` hands text to whichever recognizer is listening. Spoken
 * confirmations are recorded, and MediaRecorder and getUserMedia are counted: the app must never use either.
 */
async function fakeSpeech(page: Page, onDevice: "available" | "unavailable" | "downloadable", handsFree: "on" | "off" | null = "off") {
  await page.addInitScript(({ onDevice, handsFree }) => {
    const w = window as unknown as Record<string, unknown>;
    const live: { on: boolean; opts: { onText: (t: string) => void; onEnd: () => void; continuous: boolean } }[] = [];
    w.__recognizers = live;
    w.__fathomSpeech = { onDevice, create: (opts: never) => { const r = { on: false, opts, start() { r.on = true; live.push(r); }, stop() { r.on = false; setTimeout(() => (opts as { onEnd: () => void }).onEnd(), 10); }, abort() { r.on = false; } }; return r; } };
    w.__say = (text: string) => { const r = [...live].reverse().find((x) => x.on); if (!r) throw new Error("nothing is listening"); r.opts.onText(text); };
    w.__spoken = [] as string[];
    window.speechSynthesis.speak = (u: SpeechSynthesisUtterance) => { (w.__spoken as string[]).push(u.text); };
    w.__recorders = 0; w.__mics = 0;
    (window as unknown as { MediaRecorder: unknown }).MediaRecorder = class { constructor() { (w.__recorders as number)++; } };
    if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => { (w.__mics as number)++; throw new Error("not used"); };
    if (handsFree) localStorage.setItem("fathom-hands-free", handsFree);
  }, { onDevice, handsFree });
}

test.describe.configure({ mode: "serial" });
/** A rod's row on the trip screen (docs/TRIP-LINES-FIRST.md): a tap opens its card when it is down, or the set-line form when it is up. */
const tapRod = (page: Page, line: string) => page.locator(`section[data-rod="${line}"] [data-row-open]`).click();

test.describe("voice logging", () => {
  let db: pg.Client;
  const angler = { id: randomUUID(), email: "e2e-voice@example.com" };
  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/conditions" });
    await db.connect();
    await db.query("delete from auth.users where email = $1", [angler.email]);
    await db.query("insert into auth.users (id, email) values ($1, $2)", [angler.id, angler.email]);
    await db.query("insert into public.angler_choices (user_id, improve_app, privacy_version_seen, answered_at) values ($1, 'no', 'test', now())", [angler.id]);
  });
  test.afterAll(async () => { await db.query("delete from auth.users where email = $1", [angler.email]); await db.end(); });
  test.beforeEach(async ({ page, context }) => {
    await page.clock.setFixedTime(new Date(NOW));
    await page.route(`${PROJECT}/**`, (route) => route.fulfill({ status: 500, body: "{}" }));
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation({ latitude: 43.95512, longitude: -86.55034 });
    await signIn(page, angler);
    await page.addInitScript(() => localStorage.setItem("last-port", "Ludington"));
  });

  const card = (page: Page, line: string) => page.locator("section").filter({ has: page.getByRole("heading", { name: line, exact: true }) });
  const synced = (page: Page) => expect(page.getByText("Synced", { exact: true })).toBeVisible();
  const said = (page: Page) => page.locator("[data-voice-said]");
  const passes = async () => (await db.query(
    `select p.line_name, p.outcome, p.entered_by, p.species, p.weight_lb::float as weight, p.lure_depth_ft::float as depth from public.passes p join public.trips t on t.id = p.trip_id where t.user_id = $1 order by p.ended_at, p.line_name`, [angler.id])).rows;

  /** A trip at Ludington with the port rigger and port diver down. */
  async function trip(page: Page) {
    await db.query("delete from public.trips where user_id = $1", [angler.id]);
    await db.query("delete from public.notes where user_id = $1", [angler.id]);
    await page.goto("/log");
    await page.getByRole("button", { name: "Start a trip" }).click();
    await page.getByRole("group", { name: "Water clarity" }).getByText("Clear", { exact: true }).click();
    await page.getByRole("button", { name: "Start trip" }).click();
    await expect(page.getByRole("heading", { name: "Ludington" })).toBeVisible();
    for (const line of ["Port rigger", "Port diver"]) {
      const c = card(page, line);
      await tapRod(page, line);
      await c.getByLabel("Lure", { exact: true }).selectOption({ label: "Magnum spoon" });
      await c.getByLabel("Finish").selectOption({ label: "Green glow" });
      // The form is still sliding open when its button first shows; a tap that lands mid-slide is tried again.
      await expect(async () => {
        const down = c.getByRole("button", { name: "Line down" });
        if (await down.count()) await down.click();
        await expect(page.getByRole("button", { name: `Fish on, ${line}` })).toBeVisible({ timeout: 1000 });
      }).toPass();
    }
    await synced(page);
  }
  /** Hold Talk, say it, let go. */
  async function talk(page: Page, words: string) {
    const button = page.locator("[data-talk]");
    await button.dispatchEvent("pointerdown");
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await page.evaluate((w) => (window as unknown as { __say: (t: string) => void }).__say(w), words);
    await button.dispatchEvent("pointerup");
  }

  test("hold Talk and say 'Fish on, port rigger': the pass is hit at once, confirmed in a line and aloud, and stored as entered by voice", async ({ page }) => {
    await fakeSpeech(page, "unavailable");
    await trip(page);
    await expect(page.locator("[data-mic-why]")).toContainText("No audio is kept.");
    expect((await page.locator("[data-talk]").boundingBox())!.height).toBeGreaterThanOrEqual(56);
    await screens(page, "voice-active-trip", [390]);
    await talk(page, "Fish on, port rigger");
    await expect(said(page)).toHaveText(/^Port rigger: fish on, \d+:\d\d (AM|PM)$/);
    // The hit is on the line card straight away, from the phone alone.
    await expect(card(page, "Port rigger").getByText(/^Fish on at/)).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken)).toContainEqual(expect.stringMatching(/^Port rigger: fish on/));
    await synced(page);
    expect(await passes()).toEqual([expect.objectContaining({ line_name: "Port rigger", outcome: "hit", entered_by: "voice" })]);
    const voice = (await db.query("select v.text, v.status, v.parser, cardinality(v.entry_ids) as n from public.voice_entries v join public.trips t on t.id = v.trip_id where t.user_id = $1", [angler.id])).rows;
    expect(voice).toEqual([{ text: "Fish on, port rigger", status: "saved", parser: "device", n: 1 }]);
    // Then "landed, king, twelve pounds" finishes it.
    await talk(page, "landed, king, twelve pounds");
    await expect(said(page)).toHaveText("Landed, chinook, 12 lb");
    await synced(page);
    expect((await passes()).at(-1)).toMatchObject({ outcome: "landed", species: "chinook", weight: 12, entered_by: "voice" });
    // No audio: the app never made a recorder or opened the microphone itself.
    expect(await page.evaluate(() => ({ r: (window as unknown as { __recorders: number }).__recorders, m: (window as unknown as { __mics: number }).__mics }))).toEqual({ r: 0, m: 0 });
  });

  test("'Fish on, port' with a port rigger and a port diver down shows both, and saves nothing until one is tapped", async ({ page }) => {
    await fakeSpeech(page, "unavailable");
    await trip(page);
    await talk(page, "Fish on, port");
    const choose = page.locator("[data-voice-choose]");
    await expect(choose.getByRole("button")).toHaveText(["Port rigger", "Port diver", "Cancel, save nothing"]);
    for (const b of await choose.locator(".voice-choice").all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(64);
    await screens(page, "voice-which-line", [390]);
    await synced(page);
    expect(await passes()).toEqual([]);
    await choose.getByRole("button", { name: "Port diver" }).click();
    await expect(said(page)).toHaveText(/^Port diver: fish on/);
    await synced(page);
    expect(await passes()).toEqual([expect.objectContaining({ line_name: "Port diver", outcome: "hit" })]);
  });

  test("'Raise the port rigger to 45' ends the running pass and starts one at 45 ft; Undo puts everything back", async ({ page }) => {
    await fakeSpeech(page, "unavailable");
    await trip(page);
    await talk(page, "Raise the port rigger to 45");
    await expect(said(page)).toHaveText("Port rigger: 45 ft");
    await expect(card(page, "Port rigger").locator("[data-depth]")).toHaveText("45ft");
    await synced(page);
    expect(await passes()).toEqual([expect.objectContaining({ line_name: "Port rigger", outcome: "no_hit", entered_by: "tap" })]);
    await page.getByRole("button", { name: /^Undo \(\d+ s\)$/ }).click();
    await expect(said(page)).toHaveText("Undone");
    await expect(card(page, "Port rigger").locator("[data-depth]")).not.toHaveText("45ft");
    await synced(page);
    expect(await passes()).toEqual([]);
  });

  test("hands-free: asked once; 'Hey Waypoint, fish on, port rigger' logs with no touch, and the same words without the wake phrase log nothing", async ({ page }) => {
    await fakeSpeech(page, "available", null);
    await trip(page);
    const ask = page.locator("[data-hands-free-ask]");
    await expect(ask).toContainText("Words said without “Hey Waypoint” are ignored and not kept.");
    await screens(page, "voice-hands-free-ask", [390]);
    await ask.getByRole("button", { name: "Yes, listen" }).click();
    await expect(page.locator("[data-listening]")).toContainText("Listening for “Hey Waypoint”");
    await page.evaluate(() => (window as unknown as { __say: (t: string) => void }).__say("fish on, port rigger"));
    await synced(page);
    expect(await passes()).toEqual([]);
    expect(await page.locator("[data-voice-said]").count()).toBe(0);
    await page.evaluate(() => (window as unknown as { __say: (t: string) => void }).__say("Hey Waypoint, fish on, port rigger"));
    await expect(said(page)).toHaveText(/^Port rigger: fish on/);
    await synced(page);
    expect(await passes()).toEqual([expect.objectContaining({ line_name: "Port rigger", outcome: "hit", entered_by: "voice" })]);
    // Nothing said without the wake phrase was kept anywhere.
    const texts = (await db.query("select text from public.voice_entries v join public.trips t on t.id = v.trip_id where t.user_id = $1", [angler.id])).rows.map((r) => r.text);
    expect(texts).toEqual(["fish on, port rigger"]);
  });

  test("hands-free stays off where the phone can only recognise speech by sending it away, and says why", async ({ page }) => {
    await fakeSpeech(page, "unavailable", null);
    await trip(page);
    const ask = page.locator("[data-hands-free-ask]");
    await ask.getByRole("button", { name: "Yes, listen" }).click();
    await expect(ask).toContainText("hands-free listening stays off");
    await expect(ask.getByRole("button", { name: "Yes, listen" })).toHaveCount(0);
    await ask.getByRole("button", { name: "OK" }).click();
    await expect(ask).toHaveCount(0);
    await expect(page.locator("[data-listening]")).toHaveCount(0);
  });

  test("said with no signal and not placeable on the phone: held with the time it was said, and kept as a note once read", async ({ page, context }) => {
    await fakeSpeech(page, "available");
    await trip(page);
    await context.setOffline(true);
    await talk(page, "starboard rigger, green dolphin spoon, 150 back");
    await expect(said(page)).toHaveText("Saved. It will be read when you have a signal");
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    // With no model in this run, the words become a trip note, written at the time they were said.
    await expect.poll(async () => (await db.query("select v.status from public.voice_entries v join public.trips t on t.id = v.trip_id where t.user_id = $1", [angler.id])).rows.map((r) => r.status), { timeout: 15_000 }).toEqual(["kept_as_note"]);
    const note = (await db.query("select n.body, n.created_at from public.notes n where n.user_id = $1 and n.subject_type = 'trip'", [angler.id])).rows;
    expect(note).toEqual([{ body: "starboard rigger, green dolphin spoon, 150 back", created_at: new Date(NOW) }]);
  });

  test("a sentence the phone can't place, with a signal but no model, is kept as a trip note: nothing said is lost", async ({ page }) => {
    await fakeSpeech(page, "unavailable");
    await trip(page);
    await talk(page, "the birds are working off the point");
    await expect(said(page)).toHaveText("Kept as a note");
    await synced(page);
    expect((await db.query("select body from public.notes where user_id = $1 and subject_type = 'trip'", [angler.id])).rows).toEqual([{ body: "the birds are working off the point" }]);
  });
});
