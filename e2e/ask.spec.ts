/**
 * Ask Waypoint (docs/ASK-TERN.md, 8): open the sheet, ask a conditions question, see an answer and a card; ask from
 * Home's card; ask with the mic stubbed. Autumn fixtures, clock at 2026-10-14 14:00 UTC; the run has no AI key, so
 * the keyword router plans and the template words every answer.
 */
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { screens } from "./screens";
import { HOME_HIDDEN } from "./hidden";

const NOW = "2026-10-14T14:00:00Z";

// Each run starts with no stored questions, so nothing is answered from an earlier run's cache or counted to its limit.
test.beforeAll(async () => {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL }); await db.connect();
  await db.query("delete from public.ask_queries where device_id is null or device_id not like 'device-admin-ask%'");
  await db.end();
});
test.describe.configure({ mode: "serial" });

async function home(page: Page, port = "Muskegon") {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto("/");
  await page.getByLabel("Port", { exact: true }).selectOption(port);
  await page.getByRole("button", { name: "Get setup" }).click();
  await expect(page.getByText(/Today, now\./)).toBeAttached();
  // The fixture day asks for what the forecast cannot tell; answered as in home-refine.spec.ts, the setup shows.
  for (const [legend, option] of [["Water clarity", "Clear"], ["Sky", "Bright"], ["Wind", "Breezy or more"], ["What you know", "I know the break"]] as const) {
    const g = page.getByRole("group", { name: legend, exact: true });
    if (await g.count()) await g.getByText(option, { exact: true }).click();
  }
  if (await page.getByLabel("Break depth, in feet").count()) await page.getByLabel("Break depth, in feet").fill("60");
  await expect(page.locator("[data-answer-speed]")).toBeVisible();
}

test("the Ask Waypoint button at the foot of the screen opens the sheet; a conditions question gets an answer, a source and a card", async ({ page }) => {
  await home(page);
  // On the phone the button is the way in; the bar's search icon is hidden (docs/ASK-TERN.md, Ask Waypoint button (N4)).
  await expect(page.locator(".wl-topbar").getByRole("button", { name: "Ask Waypoint" })).toBeHidden();
  const pill = page.locator(".ask-pill");
  await expect(pill).toBeVisible();
  // It tucks away while the page scrolls down (docs/MOBILE-POLISH.md, 5): measured once it is back.
  await expect(pill).not.toHaveAttribute("data-tucked", "");
  const box = (await pill.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(48);
  expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height - 24 + 1);
  await pill.click();
  const sheet = page.getByRole("dialog", { name: "Ask Waypoint" });
  await expect(sheet).toBeVisible();
  await expect(pill).toHaveCount(0);
  // The empty state: four examples.
  await expect(sheet.locator(".ask-try")).toHaveCount(4);
  await screens(page, "ask-empty", [390]);

  await sheet.getByLabel("Your question").fill("Where's the break off Muskegon today?");
  await sheet.getByRole("button", { name: "Ask", exact: true }).click();
  const answer = sheet.locator("[data-ask-answer]");
  await expect(answer).toBeVisible();
  await expect(answer.locator(".ask-text")).not.toBeEmpty();
  await expect(answer.locator(".ask-source")).toContainText(/^From /);
  await expect(answer.locator("[data-ask-card='conditions']")).toBeVisible();
  await expect(answer.locator("[data-ask-card='conditions'] dt")).toHaveText(["Break", "Surface", "Waves"]);
  for (const b of await answer.locator(".ask-thumbs button, .ask-card-head").all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await screens(page, "ask-answer", [390]);

  // A thumb is stored.
  const sent = page.waitForResponse((r) => r.url().endsWith("/api/ask/feedback"));
  await answer.getByRole("button", { name: "Good answer" }).click();
  expect((await sent).status()).toBe(200);
  await expect(answer.getByRole("button", { name: "Good answer" })).toHaveAttribute("aria-pressed", "true");

  // Closing brings the button back, and the question is remembered.
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(pill).toBeVisible();
  await pill.click();
  await expect(sheet.locator(".ask-recent")).toContainText("Where's the break off Muskegon today?");
});

test("Home's Ask about today card asks its question for the port on Home (Muskegon), with What's working in the Y3 order", async ({ page }) => {
  test.skip(HOME_HIDDEN.askToday, "The Ask about today card is hidden on Home for now");
  await home(page);
  const card = page.locator("[data-ask-home]");
  await expect(card.getByRole("heading", { name: "Ask about today" })).toBeVisible();
  await expect(card.locator(".ask-chip")).toHaveCount(3);
  for (const c of await card.locator(".ask-chip").all()) expect((await c.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await card.getByRole("button", { name: "What's working here this week?" }).click();
  const sheet = page.getByRole("dialog", { name: "Ask Waypoint" });
  const answer = sheet.locator("[data-ask-answer]");
  await expect(answer).toBeVisible();
  await expect(answer.locator("[data-ask-card]").first()).toHaveAttribute("data-ask-card", "working");
  await expect(answer.locator("[data-ask-card='working'] dt")).toHaveText(["Depth", "Water", "Speed"]);
  await expect(answer.locator("[data-ask-card='working'] .ask-card-sub").first()).toContainText("Muskegon · DNR");
  await expect(answer.locator(".ask-footer")).toContainText("fewer than 5 anglers have shared");
  // The rules need the break depth the angler typed on Home, which Ask is not sent: the setup card waits and says so.
  await expect(answer.locator(".ask-num")).toHaveText(["1", "2"]);
  await expect(answer.locator(".ask-note", { hasText: "No setup for Muskegon yet" })).toBeVisible();
  await screens(page, "ask-working", [390]);
});

test("asks with the mic: the spoken question is sent as text, and no audio is recorded", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    const live: { on: boolean; opts: { onText: (t: string) => void; onEnd: () => void } }[] = [];
    w.__fathomSpeech = { onDevice: "unavailable", create: (opts: never) => { const r = { on: false, opts, start() { r.on = true; live.push(r); }, stop() { r.on = false; }, abort() { r.on = false; } }; return r; } };
    w.__say = (text: string) => { const r = [...live].reverse().find((x) => x.on); if (!r) throw new Error("nothing is listening"); r.opts.onText(text); r.on = false; r.opts.onEnd(); };
    w.__recorders = 0;
    (window as unknown as { MediaRecorder: unknown }).MediaRecorder = class { constructor() { (w.__recorders as number)++; } };
  });
  await home(page);
  await page.locator(".ask-pill").click();
  const sheet = page.getByRole("dialog", { name: "Ask Waypoint" });
  await sheet.getByRole("button", { name: "Ask by voice" }).click();
  const asked = page.waitForRequest((r) => r.url().endsWith("/api/ask") && r.method() === "POST");
  await page.evaluate(() => (window as unknown as { __say: (t: string) => void }).__say("How's the water off Muskegon?"));
  expect((await asked).postDataJSON()).toMatchObject({ question: "How's the water off Muskegon?" });
  await expect(sheet.getByLabel("Your question")).toHaveValue("How's the water off Muskegon?");
  await expect(sheet.locator("[data-ask-card='conditions']")).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __recorders: number }).__recorders)).toBe(0);
});

test("from 1024px the top bar's search icon is the way in and there is no Ask Waypoint button", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/map");
  await expect(page.locator(".ask-pill")).toBeHidden();
  const icon = page.locator(".wl-topbar").getByRole("button", { name: "Ask Waypoint" });
  await expect(icon).toBeVisible();
  await icon.click();
  await expect(page.getByRole("dialog", { name: "Ask Waypoint" })).toBeVisible();
  await expect(icon).toHaveAttribute("aria-expanded", "true");
});

test("the last card scrolls clear of the Ask Waypoint button", async ({ page }) => {
  await page.goto("/map?view=list");
  // Let the list fill before going to its foot, or the page grows under the scroll.
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(300);
  const pill = (await page.locator(".ask-pill").boundingBox())!;
  const last = page.locator("main > *").last();
  const lastBox = (await last.boundingBox())!;
  expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(pill.y + 1);
});
