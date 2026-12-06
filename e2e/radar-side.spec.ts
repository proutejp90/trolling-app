/**
 * The Radar side of Weather (docs/WEATHER-RADAR.md, 3, 5 and 6, build step 3): the past hour of live radar on a map
 * around the port. The line is the job's, from the recorded 2026-12-05 run linked into the autumn set (Muskegon:
 * rain around 4:30 PM, from the 3 PM run). The phone's radar host is radar.e2e.test, answered here with the newest
 * frame's time (13:55 UTC, 9:55 AM at the port) and a recorded tile; nothing reaches the Mesonet.
 */
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { liveDbz } from "../src/lib/radar-palette";
import { rampStep } from "../src/lib/radar-recolor";
import { base, drawing, painted, ramp } from "./radar-drawing";

const NOW = "2026-10-14T14:00:00Z";
const HOST = "https://radar.e2e.test";
const tile = Buffer.from((JSON.parse(readFileSync("fixtures/radar/radar/live-7-33-46.json", "utf8")) as { base64: string }).base64, "base64");

/** Answers the radar host. Returns every URL it was asked for, in order. */
async function radarHost(page: Page) {
  const seen: string[] = [];
  await page.route(`${HOST}/**`, async (route) => {
    const url = route.request().url();
    seen.push(url);
    if (url.endsWith("n0q_0.json")) return route.fulfill({ json: { meta: { product: "N0Q", valid: "2026-10-14T13:55:00Z" } } });
    return route.fulfill({ body: tile, contentType: "image/png", headers: { "cache-control": "public, max-age=300", "access-control-allow-origin": "*" } });
  });
  return seen;
}
const tiles = (seen: string[]) => seen.filter((u) => u.endsWith(".png"));
const shownTile = (page: Page) => page.locator("[data-radar-frame] [data-radar-tile]").and(page.locator("g[style*='opacity: 1'] image"));
const box = async (page: Page) => (await page.locator("[data-radar-map] svg").getAttribute("viewBox"))!.split(" ").map(Number);

test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date(NOW)); });

test.describe("with Reduce motion on", () => {
  test.use({ reducedMotion: "reduce" });

  test("the Radar side: the line, the map with its ring, the frame's time, the slider at Now and the legend", async ({ page }) => {
    await radarHost(page);
    await page.goto("/weather?port=muskegon&side=radar");
    const tabs = page.getByRole("tablist", { name: "Weather view" });
    await expect(tabs.getByRole("tab", { name: "Radar" })).toHaveAttribute("aria-selected", "true");
    // The switch's two parts are full touch targets.
    for (const t of ["Radar", "Forecast"]) expect((await tabs.getByRole("tab", { name: t }).boundingBox())!.height).toBeGreaterThanOrEqual(48);
    const side = page.getByRole("tabpanel").getByRole("region", { name: "Radar" });
    await expect(side.locator("[data-radar-line]")).toHaveText("Rain likely around 4:30 PM");
    await expect(side.locator("[data-radar-source]")).toHaveText("Model forecast, 3 PM run");
    await expect(side.locator("[data-radar-ring]")).toHaveCount(1);
    await expect(side.locator("[data-radar-frame-time]")).toHaveText("Radar 9:55 AM · Observed");
    const slider = side.getByRole("slider", { name: "Radar time" });
    await expect(slider).toHaveAttribute("aria-valuetext", "9:55 AM, observed");
    await expect(slider).toHaveAttribute("aria-valuemax", "6");
    await expect(side.locator(".radar-track-labels")).toHaveText("−1 hrNow");
    expect(await shownTile(page).first().getAttribute("data-radar-src")).toMatch(/\/ridge::USCOMP-N0Q-202610141355\/9\/\d+\/\d+\.png$/);
    // The radar is smoothed and slightly blurred, so the data's squares don't show (Drawing the radar, 1).
    const d = await drawing(side.locator("[data-radar-map]"));
    expect(d.rendering.every((r) => r === "auto")).toBe(true);
    expect(d.screenBlur).toBeGreaterThan(0.3);
    expect(d.screenBlur).toBeLessThan(1.5);
    // The radar sits at 70% so the lake and shore show through it (Drawing the radar, 2).
    expect(d.opacity).toBeCloseTo(0.7, 2);
    // The map is the card's width and about 300px tall; the play button is a full touch target.
    const map = await side.locator("[data-radar-map]").boundingBox();
    expect(map!.height).toBe(300);
    const play = await side.getByRole("button", { name: "Play the radar loop" }).boundingBox();
    expect(Math.min(play!.width, play!.height)).toBeGreaterThanOrEqual(48);
    expect((await slider.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await expect(side.locator("[data-radar-legend]")).toContainText("LightModerateHeavy");
    await expect(side.locator("[data-radar-legend]")).toContainText("Radar: NOAA, via Iowa Environmental Mesonet. Radar coverage is weaker far from shore.");
  });

  test("play never starts by itself; the slider steps through the hour by key, each step saying its time", async ({ page }) => {
    await radarHost(page);
    await page.goto("/weather?port=muskegon&side=radar");
    const play = page.locator("[data-radar-play]");
    await expect(page.locator("[data-radar-frame-time]")).toHaveText("Radar 9:55 AM · Observed");
    await page.waitForTimeout(2000);
    await expect(play).toHaveAttribute("data-radar-play", "paused");
    await expect(page.locator("[data-radar-frame-time]")).toHaveText("Radar 9:55 AM · Observed");
    const slider = page.getByRole("slider", { name: "Radar time" });
    await slider.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(slider).toHaveAttribute("aria-valuetext", "9:45 AM, observed");
    await expect(page.locator("[data-radar-frame-time]")).toHaveText("Radar 9:45 AM · Observed");
    await expect.poll(async () => shownTile(page).first().getAttribute("data-radar-src")).toMatch(/N0Q-202610141345\//);
    await page.keyboard.press("Home");
    await expect(slider).toHaveAttribute("aria-valuetext", "8:55 AM, observed");
    await page.keyboard.press("End");
    await expect(slider).toHaveAttribute("aria-valuetext", "9:55 AM, observed");
    // Play on request loops the frames.
    await play.click();
    await expect(play).toHaveAttribute("data-radar-play", "playing");
    await expect(slider).not.toHaveAttribute("aria-valuetext", "9:55 AM, observed");
  });
});

test("play starts by itself once the frame is in, and dragging the slider stops it", async ({ page }) => {
  await radarHost(page);
  await page.goto("/weather?port=muskegon&side=radar");
  const play = page.locator("[data-radar-play]");
  await expect(play).toHaveAttribute("data-radar-play", "playing");
  const slider = page.getByRole("slider", { name: "Radar time" });
  await expect(slider).not.toHaveAttribute("aria-valuetext", "9:55 AM, observed");
  // Clear of the floating Ask button, as a thumb would find it.
  await slider.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  const b = (await slider.boundingBox())!;
  await page.mouse.move(b.x + 12, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + 14, b.y + b.height / 2);
  await page.mouse.up();
  await expect(play).toHaveAttribute("data-radar-play", "paused");
  await expect(slider).toHaveAttribute("aria-valuetext", "8:55 AM, observed");
});

test("frames cross-fade: the old one out and the new one in together, each over --motion-fast", async ({ page }) => {
  await radarHost(page);
  await page.goto("/weather?port=muskegon&side=radar");
  const play = page.locator("[data-radar-play]");
  await expect(play).toHaveAttribute("data-radar-play", "playing");
  await play.click();
  const slider = page.getByRole("slider", { name: "Radar time" });
  await slider.focus();
  await page.keyboard.press("End");
  await expect.poll(() => page.locator("[data-radar-frame]").count()).toBeGreaterThan(1);
  await page.waitForTimeout(500);
  await page.keyboard.press("ArrowLeft");
  const fades = await page.evaluate(() => {
    const fast = getComputedStyle(document.documentElement).getPropertyValue("--motion-fast").trim();
    const runs = document.getAnimations().filter((a) => (a.effect as KeyframeEffect | null)?.target instanceof Element && ((a.effect as KeyframeEffect).target as Element).matches("[data-radar-frame]"));
    runs.forEach((a) => a.pause());
    // Halfway through, the two frames are at half each: a linear cross-fade, not an eased one that has all but
    // swapped by then.
    runs.forEach((a) => { a.currentTime = Number((a.effect as KeyframeEffect).getTiming().duration) / 2; });
    const half = runs.map((a) => Number(getComputedStyle((a.effect as KeyframeEffect).target as Element).opacity));
    return { half, fast, runs: runs.map((a) => ({ prop: (a as CSSTransition).transitionProperty, ms: Number((a.effect as KeyframeEffect).getTiming().duration), to: ((a.effect as KeyframeEffect).target as SVGGElement).style.opacity })) };
  });
  const fast = fades.fast.endsWith("ms") ? parseFloat(fades.fast) : parseFloat(fades.fast) * 1000;
  expect(fast).toBe(100);
  expect(fades.runs).toHaveLength(2);
  expect(fades.runs.every((r) => r.prop === "opacity" && r.ms === fast)).toBe(true);
  // One frame on its way out as the next comes in, so the radar never blinks to the bare map between frames.
  expect(fades.runs.map((r) => r.to).sort()).toEqual(["0", "1"]);
  for (const o of fades.half) expect(o).toBeCloseTo(0.5, 1);
});

for (const theme of ["night", "red"] as const) {
  test(`${theme}: the radar is recoloured from the tokens, nothing below radar_light_dbz, and the legend shows the same ramp`, async ({ page }) => {
    // The recorded tile, read here the way the phone reads it: how many pixels are at or above 20 dBZ, and in which step.
    const { data } = await sharp(tile).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const steps = new Map<number, number>();
    for (let p = 0; p < data.length; p += 4) {
      if (!data[p + 3]) continue;
      const z = liveDbz(data[p]!, data[p + 1]!, data[p + 2]!), st = z === null ? null : rampStep(z, 20, 45);
      if (st !== null) steps.set(st, (steps.get(st) ?? 0) + 1);
    }
    const kept = [...steps.values()].reduce((a, b) => a + b, 0);
    expect(kept).toBeGreaterThan(0);
    expect(kept).toBeLessThan(256 * 256);

    await radarHost(page);
    await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
    await page.goto("/weather?port=muskegon&side=radar");
    const side = page.locator("[data-radar-side]"), map = side.locator("[data-radar-map]");
    await expect(side.locator("[data-radar-frame-time]")).toHaveText(/Radar \d/);
    await expect.poll(async () => (await painted(map)).urls.length, { timeout: 10000 }).toBeGreaterThan(0);
    const colours = await ramp(side), got = await painted(map);
    expect(got.urls.every((u) => u.startsWith("blob:"))).toBe(true);
    // Every painted pixel is a ramp colour, and each step has as many pixels as the tile has returns in it.
    expect(Object.keys(got.colours).every((c) => colours.includes(c))).toBe(true);
    for (const [st, n] of steps) expect(got.colours[colours[st]!], `step ${st + 1}`).toBe(n * got.urls.length);
    // The legend is the same seven colours, in order.
    const legend = await side.locator("[data-radar-ramp]").evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor));
    expect(legend).toEqual(colours);
    // Night's viz ramp, warn and alert in Night; Red light's own in Red, so nothing on it is any other hue.
    const token = (v: string) => side.evaluate((el, x) => { const p = document.createElement("span"); p.style.color = `var(${x})`; el.append(p); const c = getComputedStyle(p).color; p.remove(); return c; }, v);
    const want = await Promise.all(["--viz-1", "--viz-2", "--viz-3", "--viz-4", "--viz-5", "--warn", "--alert"].map(token));
    expect(colours).toEqual(want);
  });
}

test("nothing radar loads on Forecast; Radar loads the shown frame first; Radar, Forecast, Radar loads no tile twice", async ({ page }) => {
  const seen = await radarHost(page);
  await page.goto("/weather?port=muskegon&side=forecast");
  await expect(page.locator("[data-forecast-open]")).toBeVisible();
  await page.waitForTimeout(500);
  expect(seen).toHaveLength(0);
  await page.getByRole("tab", { name: "Radar" }).click();
  await expect(page.locator("[data-radar-frame-time]")).toHaveText(/Radar \d/);
  await expect.poll(() => tiles(seen).length).toBeGreaterThan(0);
  expect(tiles(seen)[0]).toContain("N0Q-202610141355"); // the frame at Now comes first
  await page.getByRole("tab", { name: "Forecast" }).click();
  const left = tiles(seen).length;
  await page.waitForTimeout(1500);
  expect(tiles(seen).length - left).toBeLessThanOrEqual(9); // at most the one frame already on its way
  await page.getByRole("tab", { name: "Radar" }).click();
  // All seven frames, each tile once.
  await expect.poll(() => new Set(tiles(seen).map((u) => u.split("/")[6])).size, { timeout: 15000 }).toBe(7);
  expect(new Set(tiles(seen)).size).toBe(tiles(seen).length);
  expect(seen.filter((u) => u.endsWith("n0q_0.json"))).toHaveLength(1);
});

test("the map pans and zooms, and stays over the lake", async ({ page }) => {
  await radarHost(page);
  await page.goto("/weather?port=muskegon&side=radar");
  const map = page.locator("[data-radar-map] svg");
  await expect(map).toBeVisible();
  await map.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  const [x0, , w0] = await box(page);
  const b = (await map.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 - 60, b.y + b.height / 2, { steps: 4 });
  await page.mouse.up();
  const [x1] = await box(page);
  expect(x1!).toBeGreaterThan(x0!); // dragged left, the view moved east
  await page.mouse.wheel(0, -300);
  await expect.poll(async () => (await box(page))[2]!).toBeLessThan(w0!);
  // Zoomed in as far as it goes, one radar cell (0.005°, 2.5 world pixels tall here) is 4 screen pixels: the map
  // stops where the radar's detail does (Drawing the radar, 5).
  for (let i = 0; i < 20; i++) await page.mouse.wheel(0, -300);
  await expect.poll(async () => {
    const [, , w] = await box(page), cell = (256 * 2 ** 9 / 360) * 0.005 / Math.cos((43.2342 * Math.PI) / 180);
    return Number(((cell * b.width) / w!).toFixed(2));
  }).toBeCloseTo(4, 1);
  // Dragged far away, the centre stops at the lake's edge.
  for (let i = 0; i < 8; i++) { await page.mouse.move(b.x + 10, b.y + 10); await page.mouse.down(); await page.mouse.move(b.x + b.width - 10, b.y + b.height - 10, { steps: 2 }); await page.mouse.up(); }
  const [x2, y2, w2, h2] = await box(page);
  const centre = { x: x2! + w2! / 2, y: y2! + h2! / 2 };
  // Lake Michigan's box at zoom 9, in world pixels (src/lib/radar-loop.ts lakeBounds).
  expect(centre.x).toBeGreaterThanOrEqual(33468);
  expect(centre.x).toBeLessThanOrEqual(34671);
  expect(centre.y).toBeGreaterThanOrEqual(46570);
  expect(centre.y).toBeLessThanOrEqual(48839);
});

test("tapping the port page's radar card opens the Radar side with the slider at Now", async ({ page }) => {
  await radarHost(page);
  await page.goto("/port/muskegon");
  await page.locator("[data-radar-card]").getByRole("link").click();
  await expect(page).toHaveURL(/\/weather\?port=muskegon&side=radar$/);
  await expect(page.getByRole("tab", { name: "Radar" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("slider", { name: "Radar time" })).toHaveAttribute("aria-valuemax", "6");
  await expect(page.locator("[data-radar-frame-time]")).toHaveText(/^Radar \d{1,2}:\d{2} (AM|PM) · Observed$/);
});

for (const theme of ["night", "day", "red"] as const) {
  test(`${theme}: ink on glass around the map, no lime`, async ({ page }) => {
    await radarHost(page);
    await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
    await page.goto("/weather?port=muskegon&side=radar");
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    const side = page.locator("[data-radar-side]");
    await expect(side.locator("[data-radar-frame-time]")).toHaveText(/Radar \d/);
    // The map's base is plain and dark in every theme: land, a little lighter water, the shore and the port's name,
    // no roads or place names (Drawing the radar, 3).
    const b = await base(side.locator("[data-radar-map]"));
    expect(b.land).toBeLessThan(0.02);
    expect(b.water).toBeLessThan(0.05);
    expect(b.water).toBeGreaterThan(b.land);
    expect(b.label).toBeGreaterThan(0.3);
    expect(b.texts).toBe(1);
    expect(b.paths).toBe(2);
    if (theme === "red") return; // In Red, lume, ink and warn are one colour, so there is nothing to tell apart.
    const lime = await side.evaluate((el) => {
      const p = document.createElement("p"); p.style.color = "var(--lume)"; document.body.append(p); const l = getComputedStyle(p).color; p.remove();
      return [...el.querySelectorAll("*")].some((n) => getComputedStyle(n).color === l || getComputedStyle(n).backgroundColor === l);
    });
    expect(lime).toBe(false);
  });
}
