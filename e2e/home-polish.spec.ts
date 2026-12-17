/**
 * Home's polish pass (docs/HOME-POLISH.md), on the built app. Fixtures and clock as in quiz.spec.ts: autumn,
 * 2026-10-14 14:00 UTC. The radar host is the made-up radar.e2e.test, answered here; /api/summaries and
 * /api/recommend are slowed, failed or aged here to reach each state.
 */
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { answerHome } from "./answer-home";

const NOW = "2026-10-14T14:00:00Z";
const HOST = "https://radar.e2e.test";
const tile = Buffer.from((JSON.parse(readFileSync("fixtures/radar/radar/live-7-33-46.json", "utf8")) as { base64: string }).base64, "base64");
type Theme = "night" | "day" | "red";

async function radarHost(page: Page, state: { down: boolean; hold?: Promise<void> }) {
  await page.route(`${HOST}/**`, async (route) => {
    if (state.hold) await state.hold;
    if (state.down) return route.abort();
    if (route.request().url().endsWith("n0q_0.json")) return route.fulfill({ json: { meta: { product: "N0Q", valid: "2026-10-14T13:55:00Z" } } });
    return route.fulfill({ body: tile, contentType: "image/png", headers: { "access-control-allow-origin": "*" } });
  });
}
async function open(page: Page, theme: Theme = "night") {
  await page.clock.setFixedTime(new Date(NOW));
  await page.addInitScript((t) => { try { localStorage.setItem("theme", t); } catch { /* first load only */ } }, theme);
  await page.goto("/");
  await page.getByLabel("Port", { exact: true }).selectOption("Muskegon");
  await page.getByRole("button", { name: "Get setup" }).click();
  await answerHome(page);
}
const brief = (page: Page) => page.getByRole("region", { name: "Conditions brief" });
/** The questions fold away for a moment after the last answer; measure once they have gone. */
const settle = async (page: Page) => { await expect(page.locator(".home-top.h1c > .m-disclosure:not([hidden])")).toHaveCount(0); await page.waitForTimeout(300); };
// Start a trip is pinned in the bar above the tabs (docs/HOME-NAV.md, 3), so what must not move is the page under the
// summary: On the water now, measured from the top of the page.
const startTop = async (page: Page) => Math.round((await page.locator("[data-water-now]").boundingBox())!.y + (await page.evaluate(() => window.scrollY)));

test.describe("1. one value a measure, with its source and age", () => {
  test("each tile says where its number is from and how old, and names the forecast as a forecast", async ({ page }) => {
    await radarHost(page, { down: false });
    await open(page);
    for (const t of ["wind", "waves", "water"]) {
      const tileEl = page.locator(`[data-now-tile="${t}"]`);
      await expect(tileEl.locator("[data-tile-from]")).toHaveText(/^(Buoy|Station|Airport|Lake model|NWS forecast)( · .+)?$/);
      await expect(tileEl.locator("[data-tile-sub]")).toHaveText(/^(Forecast: .+|No forecast)$/);
    }
    // Whole degrees on the tile, as the summary says them.
    await expect(page.locator('[data-now-tile="water"]')).toContainText(/\d{2} °F/);
    await expect(page.locator('[data-now-tile="water"]')).not.toContainText(/\d\.\d/);
    // Nothing on the water card calls a forecast value "now".
    for (const t of await page.locator("[data-now-tile]").all()) await expect(t).not.toContainText(/\bnow\b/i);
    await expect(page.locator("[data-water-now]").getByRole("button", { name: /^Forecast/ })).not.toContainText(/\bnow\b/i);
  });

  test("the light says Live data under an hour, and Updated 2h ago, as a different shape, when the newest reading is older", async ({ page }) => {
    await radarHost(page, { down: false });
    await open(page);
    const light = page.locator(".wl-topbar .wl-light");
    await expect(light).toHaveAttribute("data-status", "live");
    await expect(light).toHaveText("Live data");
    // The same answer with every reading 2 hours old: not Stale (that is 6 hours), and no longer Live.
    await page.route("**/api/recommend", async (route) => {
      const res = await route.fetch();
      const body = await res.json();
      const c = body.conditions;
      for (const r of c.readings ?? []) r.age_minutes = 120;
      if (c.surface_station) c.surface_station.age_minutes = 120;
      if (c.forecast_panel?.observed_waves) c.forecast_panel.observed_waves.age_minutes = 120;
      await route.fulfill({ response: res, json: body });
    });
    await page.reload();
    await expect(light).toHaveAttribute("data-status", "aged", { timeout: 15_000 });
    await expect(light).toHaveText("Updated 2h ago");
    expect(await light.evaluate((el) => getComputedStyle(el).whiteSpace)).toBe("nowrap");
    // Told apart by shape, not colour: a dash, not the dot.
    const dash = await light.locator("i").boundingBox();
    expect(dash!.width).toBeGreaterThan(dash!.height * 2);
  });
});

test.describe("2. the summary holds its place", () => {
  test("the card is there before the summary, at the height it keeps, and Start a trip does not move when it lands", async ({ page }) => {
    await radarHost(page, { down: false });
    let release!: () => void;
    const held = new Promise<void>((ok) => { release = ok; });
    await page.route("**/api/summaries", async (route) => { await held; await route.continue(); });
    await open(page);
    await expect(brief(page)).toHaveAttribute("data-brief", "loading");
    await expect(brief(page)).toHaveAttribute("aria-busy", "true");
    await settle(page);
    const before = { box: await brief(page).boundingBox(), start: await startTop(page), tiles: await page.locator("[data-water-now]").boundingBox() };
    // The summary is its own card under the answer it explains (docs/HOME-NAV.md, 4).
    const answer = (await page.locator("[data-answer]").boundingBox())!;
    expect(before.box!.y).toBeGreaterThanOrEqual(answer.y + answer.height);
    release();
    await expect(brief(page)).not.toHaveAttribute("data-brief", "loading");
    await expect(brief(page).getByRole("button", { name: "More" })).toBeVisible();
    expect((await brief(page).boundingBox())!.height).toBe(before.box!.height);
    expect(await startTop(page)).toBe(before.start);
    expect((await page.locator("[data-water-now]").boundingBox())!.y).toBe(before.tiles!.y);
  });

  test("a summary that cannot be read says so in the same height, and Retry asks again", async ({ page }) => {
    await radarHost(page, { down: false });
    let fail = true;
    await page.route("**/api/summaries", (route) => (fail ? route.fulfill({ status: 500, json: { error: "down" } }) : route.continue()));
    await open(page);
    await expect(brief(page)).toHaveAttribute("data-brief", "unavailable");
    await expect(brief(page).locator("[data-brief-unavailable]")).toHaveText("Summary unavailable");
    await settle(page);
    const height = (await brief(page).boundingBox())!.height, start = await startTop(page);
    const retry = brief(page).getByRole("button", { name: "Retry" });
    expect((await retry.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    fail = false;
    await retry.click();
    await expect(brief(page).getByRole("button", { name: "More" })).toBeVisible();
    expect((await brief(page).boundingBox())!.height).toBe(height);
    expect(await startTop(page)).toBe(start);
  });

  test("with summaries off there is no card, from the first paint", async ({ page }) => {
    await radarHost(page, { down: false });
    await page.addInitScript(() => { try { localStorage.setItem("fathom.ai-summaries", "off"); } catch { /* nothing */ } });
    let asked = 0;
    await page.route("**/api/summaries", (route) => { asked++; return route.continue(); });
    await open(page);
    await expect(brief(page)).toHaveCount(0);
    expect(asked).toBe(0);
  });

  for (const [w, h] of [[375, 812], [1440, 900]] as const) {
    test(`${w}px: layout shift under 0.1 on a return to Home, and Start a trip is drawn once`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await radarHost(page, { down: false });
      await open(page);
      // To Weather and back: Home starts again with its answers kept, as on a return visit.
      await page.getByRole("button", { name: "Full conditions" }).first().click();
      await page.waitForURL(/\/weather/);
      await page.addInitScript(() => {
        const w = window as unknown as { __cls: number; __start: number[] };
        w.__cls = 0; w.__start = [];
        new PerformanceObserver((list) => { for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.__cls += e.value; }).observe({ type: "layout-shift", buffered: true });
        const tick = () => { const b = document.querySelector("[data-start-button]"); if (b) { const y = Math.round(b.getBoundingClientRect().top + window.scrollY); if (w.__start[w.__start.length - 1] !== y) w.__start.push(y); } requestAnimationFrame(tick); };
        requestAnimationFrame(tick);
      });
      await page.goto("/");
      await expect(page.locator("[data-answer-speed]")).toBeVisible();
      await expect(brief(page).getByRole("button", { name: "More" })).toBeVisible();
      await page.waitForTimeout(1500);
      const m = await page.evaluate(() => { const x = window as unknown as { __cls: number; __start: number[] }; return { cls: x.__cls, start: x.__start }; });
      expect(m.cls).toBeLessThan(0.1);
      expect(m.start).toHaveLength(1);
      // 6: the first screen holds the answer's speed and depth, and Start a trip is pinned above the tabs (docs/HOME-NAV.md).
      if (w === 375) {
        const big = (await page.locator("[data-answer-speed]").boundingBox())!;
        expect(big.y + big.height).toBeLessThanOrEqual(h);
        expect(m.start[0]!).toBeLessThan(h + 80);
      }
    });
  }
});

test.describe("3. lime in Day", () => {
  test("the speed dial's arc is lime at Night and Day's link olive in Day", async ({ page }) => {
    await radarHost(page, { down: false });
    await open(page, "day");
    const colours = () => page.evaluate(() => {
      const probe = document.createElement("span"); probe.style.color = "var(--lume-mark)"; document.body.append(probe);
      const lime = document.createElement("span"); lime.style.color = "var(--lume)"; document.body.append(lime);
      const out = { fill: getComputedStyle(document.querySelector(".h1c-dial-speed")!).stroke, olive: getComputedStyle(probe).color, lime: getComputedStyle(lime).color };
      probe.remove(); lime.remove();
      return out;
    });
    const day = await colours();
    expect(day.fill).toBe(day.olive);
    expect(day.fill).not.toBe(day.lime);
    await page.evaluate(() => { document.documentElement.dataset.theme = "night"; });
    const night = await colours();
    expect(night.fill).toBe(night.lime);
  });
});

test.describe("4. the radar card's states", () => {
  for (const theme of ["night", "day"] as const) {
    test(`${theme}: Loading radar, then the picture; no map is drawn until there is one`, async ({ page }) => {
      let release!: () => void;
      const state = { down: false, hold: new Promise<void>((ok) => { release = ok; }) };
      await radarHost(page, state);
      await open(page, theme);
      const card = page.getByRole("region", { name: "Radar" });
      await card.scrollIntoViewIfNeeded();
      const still = card.locator("[data-radar-still]");
      await expect(still).toHaveAttribute("data-radar-still", "loading");
      await expect(still.locator("[data-radar-loading]")).toHaveText("Loading radar");
      await expect(still.locator(".radar-shore")).toHaveCount(0);
      const height = (await still.boundingBox())!.height;
      release();
      await expect(still).toHaveAttribute("data-radar-still", "shown");
      await expect(still.locator(".radar-shore")).toHaveCount(1);
      await expect(card.locator("[data-radar-time]")).toHaveText("Radar 9:55 AM");
      expect((await still.boundingBox())!.height).toBe(height);
    });

    test(`${theme}: Radar unavailable with the last frame's time, and Retry brings the picture`, async ({ page }) => {
      const state = { down: true };
      await radarHost(page, state);
      await open(page, theme);
      const card = page.getByRole("region", { name: "Radar" });
      await card.scrollIntoViewIfNeeded();
      const still = card.locator("[data-radar-still]");
      await expect(still).toHaveAttribute("data-radar-still", "unavailable");
      await expect(still.locator("[data-radar-unavailable]")).toContainText("Radar unavailable");
      await expect(still.locator("[data-radar-last]")).toHaveText(/^Last radar \d{1,2}:\d{2} [AP]M$/);
      await expect(still.locator(".radar-shore")).toHaveCount(0);
      // The line from the data is still there.
      await expect(card.locator("[data-radar-line]")).toHaveText("Rain likely around 4:30 PM");
      const retry = card.getByRole("button", { name: "Retry" });
      expect((await retry.boundingBox())!.height).toBeGreaterThanOrEqual(48);
      // Retry sits in the still's lower right corner, and the icon beside the words is an icon's size.
      const stillBox = (await still.boundingBox())!, retryBox = (await retry.boundingBox())!;
      expect(retryBox.x + retryBox.width).toBeLessThanOrEqual(stillBox.x + stillBox.width);
      expect(retryBox.x).toBeGreaterThan(stillBox.x + stillBox.width / 2);
      expect(retryBox.y + retryBox.height).toBeLessThanOrEqual(stillBox.y + stillBox.height);
      expect((await still.locator("[data-radar-unavailable] svg").boundingBox())!.width).toBeLessThanOrEqual(20);
      // A button beside the link, never inside it.
      expect(await retry.evaluate((el) => Boolean(el.closest("a")))).toBe(false);
      state.down = false;
      await retry.click();
      await expect(still).toHaveAttribute("data-radar-still", "shown");
      await expect(retry).toHaveCount(0);
      await expect(page).toHaveURL(/\/$/); // Retry did not follow the card's link
    });
  }
});

test.describe("5 to 12. names, labels and the top bar", () => {
  test("the Settings button, one large heading, plain section labels, and the renamed controls", async ({ page }) => {
    await radarHost(page, { down: false });
    await open(page);
    const settings = page.locator(".wl-topbar").getByRole("button", { name: "Settings", exact: true });
    await expect(settings).toBeVisible();
    await expect(page.locator(".wl-topbar").getByRole("button", { name: /^Theme/ })).toHaveCount(0);
    // One h1, and the summary's heading is a label.
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(["Run this today"]);
    await expect(brief(page).locator(".wl-label")).toHaveText("Today at Muskegon");
    // No section label carries an icon.
    await expect(page.locator(".h1c-label svg")).toHaveCount(0);
    // The From line's button says what it changes.
    await expect(page.locator(".h1c-from").getByRole("button")).toHaveText(/^Change /);
    // The line under the tiles ends without a full stop.
    await expect(page.locator("[data-water-now]")).toContainText(/checked \d{1,2}:\d{2} [AP]M(?!\.)/);
  });

  test("a lure's line is color, model, maker, and is not cut at 375px", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await radarHost(page, { down: false });
    await open(page);
    const lines = page.locator("[data-lure-line]");
    expect(await lines.count()).toBeGreaterThan(0);
    for (const line of await lines.all()) {
      expect((await line.textContent())!.split(" · ").length).toBeGreaterThanOrEqual(2);
      expect(await line.evaluate((el) => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    }
  });

  for (const w of [375, 768, 1440]) {
    test(`${w}px: the bar is the column's width and centred, and every button in it is at least 48px`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: 900 });
      await radarHost(page, { down: false });
      await open(page);
      const bar = (await page.locator(".wl-topbar").boundingBox())!, col = (await page.locator(".home-top.h1c").boundingBox())!;
      expect(Math.round(bar.x)).toBe(Math.round(col.x));
      expect(Math.round(bar.width)).toBe(Math.round(col.width));
      for (const b of await page.locator(".wl-topbar a:visible, .wl-topbar button:visible").all()) {
        const box = (await b.boundingBox())!;
        expect(box.width).toBeGreaterThanOrEqual(48);
        expect(box.height).toBeGreaterThanOrEqual(48);
      }
      // The light is one line.
      const light = (await page.locator(".wl-topbar .wl-light").boundingBox())!;
      expect(light.height).toBeLessThanOrEqual(24);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
  }

  test("keyboard: Settings, the summary's More and the radar's Retry are reached by Tab and show a focus ring", async ({ page }) => {
    const state = { down: true };
    await radarHost(page, state);
    await open(page);
    for (const target of [page.locator(".wl-topbar").getByRole("button", { name: "Settings", exact: true }), brief(page).getByRole("button", { name: "More" }), page.getByRole("region", { name: "Radar" }).getByRole("button", { name: "Retry" })]) {
      // The radar asks for its picture only once its card is near the screen.
      await page.getByRole("region", { name: "Radar" }).scrollIntoViewIfNeeded();
      await target.focus();
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Tab");
      await expect(target).toBeFocused();
      const ring = await target.evaluate((el) => { const s = getComputedStyle(el); return s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0 || s.boxShadow !== "none"; });
      expect(ring).toBe(true);
    }
  });
});
