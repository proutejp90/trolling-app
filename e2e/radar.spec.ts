/**
 * The closed radar card (docs/WEATHER-RADAR.md, 3 and 6, build step 2). The job's line comes from the Mesonet run
 * recorded on 2026-12-05 (fixtures/radar, linked into the autumn set): Muskegon's model brings rain at 21:30 UTC,
 * 4:30 PM at the port, from the 20:00 UTC (3 PM) run. The phone's radar host is the made-up radar.e2e.test, answered
 * here with the recorded live time and a recorded tile; nothing reaches the Mesonet.
 */
import { readFileSync } from "node:fs";
import { expect, test, type Page, type Request } from "@playwright/test";
import { stillFrame } from "../src/lib/radar-still";
import { base, drawing, painted, ramp } from "./radar-drawing";
import { answerHome } from "./answer-home";
import { screens } from "./screens";

const NOW = "2026-10-14T14:00:00Z";
const HOST = "https://radar.e2e.test";
const tile = Buffer.from((JSON.parse(readFileSync("fixtures/radar/radar/live-7-33-46.json", "utf8")) as { base64: string }).base64, "base64");

/** Answers the radar host: the live frame's time and any tile. Returns the requests it saw. */
async function radarHost(page: Page, opts: { down?: boolean } = {}) {
  const seen: Request[] = [];
  await page.route(`${HOST}/**`, async (route) => {
    seen.push(route.request());
    if (opts.down) return route.abort();
    if (route.request().url().endsWith("n0q_0.json")) return route.fulfill({ json: { meta: { product: "N0Q", valid: "2026-10-14T13:55:00Z" } } });
    return route.fulfill({ body: tile, contentType: "image/png", headers: { "cache-control": "public, max-age=300", "access-control-allow-origin": "*" } });
  });
  return seen;
}

test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date(NOW)); });

test("the port page: the radar card right after the water card, with the line, its source and the still", async ({ page }) => {
  await radarHost(page);
  await page.goto("/port/muskegon");
  const card = page.getByRole("region", { name: "Radar" });
  await expect(card).toBeVisible();
  const water = await page.locator("[data-water-now]").boundingBox();
  const box = await card.boundingBox();
  expect(box!.y).toBeGreaterThan(water!.y + water!.height - 1);
  await expect(card.locator("[data-radar-line]")).toHaveText("Rain likely around 4:30 PM");
  await expect(card.locator("[data-radar-source]")).toHaveText("Model forecast, 3 PM run");
  // The still shows the newest live frame and its time, with the port marked.
  await expect(card.locator("[data-radar-time]")).toHaveText("Radar 9:55 AM");
  await expect(card.getByRole("img", { name: "Radar 9:55 AM, Muskegon marked" })).toBeVisible();
  const tiles = card.locator("[data-radar-tile]");
  // The tiles are drawn a moment after the picture's frame, so wait for the first one before reading it.
  await expect(tiles.first()).toBeAttached();
  expect(await tiles.first().getAttribute("data-radar-src")).toMatch(/^https:\/\/radar\.e2e\.test\/cache\/tile\.py\/1\.0\.0\/ridge::USCOMP-N0Q-202610141355\/9\/\d+\/\d+\.png$/);
  // The still is recoloured like the Radar side's map: blob pictures painted only in the ramp (Drawing the radar, 6).
  const still = card.locator(".radar-still");
  // All of the frame's tiles, each painted (they arrive one by one as their recolouring finishes).
  const all = stillFrame(43.227, -86.341, { width: 360, height: 160, z: 9 }).tiles.length; // Muskegon, as seeded
  await expect.poll(async () => (await painted(still)).urls.length).toBe(all);
  const colours = await ramp(still), got = await painted(still);
  expect(got.urls.every((u) => u.startsWith("blob:"))).toBe(true);
  expect(Object.keys(got.colours).length).toBeGreaterThan(0);
  expect(Object.keys(got.colours).every((c) => colours.includes(c))).toBe(true);
  // The radar is smoothed and slightly blurred, so the data's squares don't show (Drawing the radar, 1).
  const d = await drawing(card.locator(".radar-still"));
  expect(d.rendering.every((r) => r === "auto")).toBe(true);
  expect(d.screenBlur).toBeGreaterThan(0.3);
  expect(d.screenBlur).toBeLessThan(1.5);
  // The radar sits at 70% so the lake and shore show through it (Drawing the radar, 2).
  expect(d.opacity).toBeCloseTo(0.7, 2);
  // The label sits outside the card, for the eye only (docs/SPACING.md); the section's name says Radar, and the link starts with the line.
  const link = card.getByRole("link");
  await expect(link.locator(".wl-label")).toHaveCount(0);
  await expect(card.locator(".h1c-label")).toHaveAttribute("aria-hidden", "true");
  await expect(card.locator(".h1c-label")).toHaveText("Radar");
  await expect(card.locator(".h1c-label svg")).toHaveCount(0); // a plain label, like every section's (docs/HOME-POLISH.md, 9)
  expect((await link.textContent())?.trim().startsWith(await link.locator("[data-radar-line]").textContent() ?? "")).toBe(true);
  // The port is the dark map's own light ink, not ember (the map is dark in every theme: Drawing the radar, 3).
  const dot = await card.locator(".radar-port").evaluate((el) => getComputedStyle(el).fill);
  const colour = (v: string) => page.evaluate((x) => { const p = document.createElement("p"); p.style.color = `var(${x})`; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; }, v);
  expect(dot).toBe(await colour("--radar-map-ink"));
  expect(dot).not.toBe(await colour("--ember"));
});

test("Home: nothing radar loads until On the water now scrolls into view; then one time file and one frame's tiles", async ({ page, context }) => {
  // Answering Home's questions scrolls the page, often far enough to bring the card on screen, where loading is right.
  // So the answers are given once, kept as Full conditions keeps them, and Home opens afresh in a new tab with them
  // in place, at the top of the page with the card below the fold.
  await page.goto("/?port=Muskegon");
  await answerHome(page);
  await page.locator("[data-water-now]").getByRole("button", { name: "Full conditions" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Weather" })).toBeVisible();
  const saved = await page.evaluate(() => sessionStorage.getItem("home-return"));
  expect(saved).toBeTruthy();
  await page.close();

  const home = await context.newPage();
  await home.clock.setFixedTime(new Date(NOW));
  await home.addInitScript((v) => { if (!sessionStorage.getItem("radar-test-seeded")) { sessionStorage.setItem("home-return", v); sessionStorage.setItem("radar-test-seeded", "1"); } }, saved!);
  const seen = await radarHost(home);
  await home.goto("/?port=Muskegon");
  await expect(home.locator("[data-answer-speed]")).toBeVisible();
  const card = home.locator("[data-radar-card]");
  await expect(card).toHaveCount(1);
  expect(await home.evaluate(() => scrollY)).toBe(0);
  expect((await card.boundingBox())!.y).toBeGreaterThan(home.viewportSize()!.height);
  await home.waitForTimeout(1000);
  expect(seen).toHaveLength(0);
  await card.scrollIntoViewIfNeeded();
  await expect(home.locator("[data-radar-time]")).toHaveText("Radar 9:55 AM");
  const urls = seen.map((r) => r.url());
  expect(urls.filter((u) => u.endsWith("n0q_0.json"))).toHaveLength(1);
  const tileUrls = urls.filter((u) => u.endsWith(".png"));
  expect(tileUrls.length).toBeGreaterThan(0);
  expect(tileUrls.length).toBeLessThanOrEqual(6);
  expect(new Set(tileUrls.map((u) => u.split("/").slice(-5, -3).join("/"))).size).toBe(1); // one frame, one zoom
});

test("tapping the card opens Weather for the port, asked for the Radar side", async ({ page }) => {
  await radarHost(page);
  await page.goto("/port/muskegon");
  await page.getByRole("region", { name: "Radar" }).getByRole("link").click();
  await expect(page).toHaveURL(/\/weather\?port=muskegon&side=radar$/);
  await expect(page.getByRole("heading", { level: 1, name: "Weather" })).toBeVisible();
});

test("with the radar host down, the line stays, the still gives way, and the rest of the page is unaffected", async ({ page }) => {
  await radarHost(page, { down: true });
  await page.goto("/port/muskegon");
  const card = page.getByRole("region", { name: "Radar" });
  await expect(card.locator("[data-radar-line]")).toHaveText("Rain likely around 4:30 PM");
  // The still keeps its place, without a radar picture, and says so.
  await expect(card.locator("[data-radar-still]")).toHaveAttribute("data-radar-still", "unavailable");
  await expect(card.locator("[data-radar-unavailable]")).toContainText("Radar unavailable");
  await expect(card.getByRole("button", { name: "Retry" })).toBeVisible();
  await expect(card.locator("[data-radar-tile]")).toHaveCount(0);
  expect((await card.locator("[data-radar-still]").boundingBox())!.height).toBe(160);
  for (const t of ["wind", "waves", "water"]) await expect(page.locator(`[data-now-tile="${t}"]`)).toBeVisible();
});

/** Rewrites the stored line on the way to the phone, to show the card's other states. */
async function withRadar(page: Page, radar: object, alerts: object[] = []) {
  await page.route("**/api/recommend", async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    body.conditions.radar = { ...body.conditions.radar, ...radar };
    if (alerts.length) body.conditions.forecast_panel.alerts = alerts;
    await route.fulfill({ response: res, json: body });
  });
}

test("storms are amber, always with the word and the storm icon; storms near now says live radar and how far", async ({ page }) => {
  await radarHost(page);
  await withRadar(page, { kind: "storms_near", source: "live", storm_miles: 14, storm_bearing: "west" });
  await page.goto("/port/muskegon");
  const card = page.getByRole("region", { name: "Radar" });
  await expect(card).toHaveAttribute("data-radar-card", "storms_near");
  await expect(card.locator("[data-radar-line]")).toHaveText("Storms near now");
  await expect(card.locator("[data-radar-source]")).toHaveText("Live radar, heavy returns 14 mi west");
  await expect(card.locator("[data-radar-line] svg.lucide-cloud-lightning")).toHaveCount(1);
  const [line, warn] = await card.locator("[data-radar-line]").evaluate((el) => {
    const p = document.createElement("p"); p.style.color = "var(--warn)"; document.body.append(p); const w = getComputedStyle(p).color; p.remove();
    return [getComputedStyle(el).color, w];
  });
  expect(line).toBe(warn);
});

test("a dry port says how long, with the sun; a marine warning sits above the line inside the card", async ({ page }) => {
  await radarHost(page);
  await withRadar(page, { kind: "dry", hours: 18, at: null }, [{ event: "Small Craft Advisory", headline: "Small Craft Advisory issued", ends_at: "2026-10-15T00:00:00Z", issued_at: "2026-10-14T12:00:00Z", url: "https://alerts.weather.gov/x", severity: "Minor" }]);
  await page.goto("/port/muskegon");
  const card = page.getByRole("region", { name: "Radar" });
  await expect(card.locator("[data-radar-line]")).toHaveText("Dry for the next 18 hours");
  await expect(card.locator("[data-radar-line] svg.lucide-sun")).toHaveCount(1);
  await expect(card.locator("[data-radar-alert]")).toContainText("Small Craft Advisory until 8:00 PM");
  const alert = await card.locator("[data-radar-alert]").boundingBox();
  const line = await card.locator("[data-radar-line]").boundingBox();
  expect(alert!.y).toBeLessThan(line!.y);
});

test("on Home the warning is said once: the advisory row near the top, not again inside the radar card", async ({ page }) => {
  await radarHost(page);
  await withRadar(page, { kind: "dry", hours: 18, at: null }, [{ event: "Small Craft Advisory", headline: "Small Craft Advisory issued", ends_at: "2026-10-15T00:00:00Z", issued_at: "2026-10-14T12:00:00Z", url: "https://alerts.weather.gov/x", severity: "Minor" }]);
  await page.goto("/?port=Muskegon");
  await answerHome(page);
  const card = page.getByRole("region", { name: "Radar" });
  await expect(card.locator("[data-radar-line]")).toHaveText("Dry for the next 18 hours");
  await expect(card.locator("[data-radar-alert]")).toHaveCount(0);
  await expect(page.getByText("Small Craft Advisory", { exact: true })).toHaveCount(1);
  await page.evaluate(() => window.scrollTo(0, 0));
  await screens(page, "home-fixes", [390]);
});

test("the line never states a time without likely or possible", async ({ page }) => {
  await radarHost(page);
  for (const radar of [{ kind: "rain", at: "2026-10-14T18:00:00Z" }, { kind: "snow", at: "2026-10-14T18:30:00Z" }, { kind: "storms", at: "2026-10-14T19:00:00Z" }]) {
    await page.unroute("**/api/recommend");
    await withRadar(page, radar);
    await page.goto("/port/muskegon");
    const text = await page.locator("[data-radar-line]").textContent();
    expect(text).toMatch(/\b(likely|possible) around \d{1,2}(:\d{2})? (AM|PM)$/);
  }
});

for (const theme of ["night", "day", "red"] as const) {
  test(`${theme}: the card is ink on glass, its line and source readable`, async ({ page }) => {
    await radarHost(page);
    await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
    await page.goto("/port/muskegon");
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    const card = page.getByRole("region", { name: "Radar" });
    await expect(card.locator("[data-radar-time]")).toBeVisible();
    // The still's base is plain and dark in every theme: land, a little lighter water, the shore and the port's
    // name, no roads or place names (Drawing the radar, 3).
    const b = await base(card.locator(".radar-still"));
    expect(b.land).toBeLessThan(0.02);
    expect(b.water).toBeLessThan(0.05);
    expect(b.water).toBeGreaterThan(b.land);
    expect(b.label).toBeGreaterThan(0.3);
    expect(b.texts).toBe(1);
    expect(b.paths).toBe(2);
    // No lime on the card. (In Red, lume, ink and warn are one colour, so there is nothing to tell apart.)
    if (theme === "red") return;
    const lime = await card.evaluate((el) => {
      const p = document.createElement("p"); p.style.color = "var(--lume)"; document.body.append(p); const l = getComputedStyle(p).color; p.remove();
      return [...el.querySelectorAll("*")].some((n) => getComputedStyle(n).color === l || getComputedStyle(n).backgroundColor === l);
    });
    expect(lime).toBe(false);
  });
}
