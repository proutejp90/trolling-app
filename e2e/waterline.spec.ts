/** Waterline, Part A: three themes, the old theme names carried over, no stray colours, and fonts that work with no signal. */
import { expect, test, type Page } from "@playwright/test";
import { SEEN_SETUP } from "./seen-setup";

const NOW = "2026-10-14T14:00:00Z";
const theme = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme);
const saved = (page: Page) => page.evaluate(() => localStorage.getItem("theme"));

/** Waits for screen changes and opening or closing panels to finish, so sizes are read at rest. */
async function settled(page: Page) {
  await expect(page.locator("[data-exiting]")).toHaveCount(0);
  await expect(page.locator(".m-disclosure:not([data-open]):not([hidden])")).toHaveCount(0);
  // A menu that is opening is drawn open a frame later; wait for that, then for its growth to end.
  await expect(page.locator(".m-pop:not([data-open])")).toHaveCount(0);
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.playState === "running" && (a.effect as KeyframeEffect | null)?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => null))));
}

test.describe("themes", () => {
  test("a browser that saved Meridian's light opens in Day, and dark opens in Night; the new name is saved", async ({ browser }) => {
    for (const [old, now] of [["light", "day"], ["dark", "night"]] as const) {
      const context = await browser.newContext({ storageState: SEEN_SETUP, colorScheme: old === "light" ? "dark" : "light" }); // the saved choice wins over the phone's setting
      const page = await context.newPage();
      await page.addInitScript((t) => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("theme", t); sessionStorage.setItem("seeded", "1"); } }, old);
      await page.goto("/");
      expect(await theme(page)).toBe(now);
      expect(await saved(page)).toBe(now);
      await context.close();
    }
  });

  test("with nothing saved the phone's setting decides: dark gives Night, light gives Day", async ({ browser }) => {
    for (const [scheme, expected] of [["dark", "night"], ["light", "day"]] as const) {
      const context = await browser.newContext({ storageState: SEEN_SETUP, colorScheme: scheme });
      const page = await context.newPage();
      await page.goto("/");
      expect(await theme(page)).toBe(expected);
      expect(await saved(page)).toBeNull(); // following the phone is not a choice to remember
      await context.close();
    }
  });

  test("the top bar's Settings button offers all three in words with the current one checked, and remembers the choice", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/");
    const control = page.getByRole("button", { name: "Settings", exact: true });
    await expect(control).toHaveAttribute("data-theme-now", "night");
    await expect(control).toBeVisible();
    expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await control.click();
    const menu = page.getByRole("menu", { name: "Theme" });
    await expect(menu.getByRole("menuitemradio")).toHaveText(["Night", "Day", "Red light"]);
    await expect(menu.getByRole("menuitemradio", { name: "Night" })).toHaveAttribute("aria-checked", "true");
    await settled(page); // the menu grows from 0.98 as it opens
    for (const item of await menu.getByRole("menuitemradio").all()) expect((await item.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await menu.getByRole("menuitemradio", { name: "Red light" }).click();
    await expect(menu).toHaveCount(0);
    expect(await theme(page)).toBe("red");
    await expect(control).toHaveAttribute("data-theme-now", "red");
    await page.reload();
    expect(await theme(page)).toBe("red");
    // Escape closes the menu without changing anything.
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    expect(await theme(page)).toBe("red");
  });

  for (const name of ["night", "day", "red"] as const) {
    test(`${name}: Home and the Log render on Waterline's ground and ink, in Barlow`, async ({ page }) => {
      await page.clock.setFixedTime(new Date(NOW));
      await page.addInitScript((t) => localStorage.setItem("theme", t), name);
      for (const path of ["/", "/log"]) {
        await page.goto(path);
        const seen = await page.evaluate(() => {
          const root = getComputedStyle(document.documentElement);
          // The build may shorten a colour (#fff), so the token is read back the way the browser paints it.
          const painted = (token: string) => { const probe = document.createElement("i"); probe.style.color = `var(${token})`; document.body.append(probe); const c = getComputedStyle(probe).color; probe.remove(); return c; };
          return { ground: root.backgroundColor, bg: painted("--bg"), ink: root.color, inkToken: painted("--ink"), font: root.fontFamily, scheme: root.colorScheme };
        });
        expect(seen.ground, path).toBe(seen.bg);
        expect(seen.ink, path).toBe(seen.inkToken);
        expect(seen.font).toMatch(/^"?Barlow"?,/);
        expect(seen.scheme).toBe(name === "day" ? "light" : "dark");
      }
    });
  }
});

test("with the network off, the first screen draws in Barlow, not a fallback font", async ({ browser }) => {
  const context = await browser.newContext({ storageState: SEEN_SETUP, serviceWorkers: "allow", viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.goto("/");
  // Once the service worker is in charge it is handed every font file the styles declare.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();
  await expect.poll(() => page.evaluate(async () => {
    const cache = await caches.open("code-v2");
    return (await cache.keys()).filter((r) => r.url.endsWith(".woff2")).length;
  })).toBeGreaterThanOrEqual(4); // Barlow 500, 600, 700 and Barlow Condensed 600

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("link", { name: "Log" })).toBeVisible();
  const fonts = await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([document.fonts.load('500 16px "Barlow"'), document.fonts.load('600 16px "Barlow Condensed"')]);
    return { ui: document.fonts.check('500 16px "Barlow"'), data: document.fonts.check('600 16px "Barlow Condensed"'), loaded: [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family.replace(/"/g, "")) };
  });
  expect(fonts.loaded).toContain("Barlow");
  expect(fonts.loaded).toContain("Barlow Condensed");
  expect(fonts.ui && fonts.data).toBe(true);
  await context.close();
});

// Part B: wet hands, gloves, waves. Nothing an angler taps is under 48px.
test.describe("touch targets", () => {
  /** Every visible thing that can be tapped, with its height. A hidden radio or checkbox is measured by its tile. */
  const targets = (page: Page) => page.evaluate(() => {
    const out: { what: string; height: number }[] = [];
    const seen = new Set<Element>();
    for (const el of document.querySelectorAll("button, a[href], select, textarea, summary, input, label:has(input)")) {
      const tile = el instanceof HTMLInputElement && (el.type === "radio" || el.type === "checkbox") ? el.closest("label") : el;
      if (!tile || seen.has(tile)) continue;
      seen.add(tile);
      const box = tile.getBoundingClientRect();
      if (box.width === 0 || box.height === 0 || getComputedStyle(tile).visibility === "hidden") continue;
      out.push({ what: `${tile.tagName.toLowerCase()} "${(tile.getAttribute("aria-label") ?? tile.textContent ?? "").trim().slice(0, 40)}"`, height: Math.round(box.height * 10) / 10 });
    }
    return out;
  });
  // Measured once the screen that was left has faded out and nothing is mid-transition.
  const tooSmall = async (page: Page) => { await settled(page); return (await targets(page)).filter((t) => t.height < 48); };
  // Part C: one h1 on every screen, and never more than one lume-filled button.
  const shape = async (page: Page, primary: string | null, what: string) => {
    await settled(page);
    await expect(page.getByRole("heading", { level: 1 }), `${what}: one h1`).toHaveCount(1);
    expect(await page.locator(".wl-btn-primary:visible").allTextContents(), `${what}: its primary button`).toEqual(primary ? [primary] : []);
  };

  test("Home, the questions, the result, Conditions in use and Conditions: every tappable thing is at least 48px tall", async ({ page }) => {
    await page.clock.setFixedTime(new Date(NOW));
    await page.goto("/");
    expect(await tooSmall(page), "Home, before a port is chosen").toEqual([]);
    await shape(page, "Get setup", "Home, before a port is chosen");
    await page.getByLabel("Port", { exact: true }).selectOption("Muskegon");
    await page.getByRole("button", { name: "Get setup" }).click();
    await expect(page.getByText(/Today, now\./)).toBeAttached();
    expect(await tooSmall(page), "Home, with questions").toEqual([]);
    // Start a trip shows today before the questions are answered too (DECISIONS, Dec 2026).
    await shape(page, "Start a trip", "Home, with questions");
    await expect(async () => {
      for (const [group, option] of [["Water clarity", "Clear"], ["Sky", "Bright"], ["Wind", "Breezy or more"], ["What you know", "I know the break"]] as const) {
        const choice = page.getByRole("group", { name: group, exact: true }).getByRole("radio", { name: option, exact: true });
        if (await choice.count() && !(await choice.isChecked())) await choice.check({ force: true });
      }
      const depth = page.getByLabel("Break depth, in feet");
      if (await depth.count() && !(await depth.inputValue())) await depth.fill("60");
      await expect(page.getByRole("img", { name: /^Drawn swatch/ }).first()).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 15_000 });
    expect((await targets(page)).length).toBeGreaterThan(20);
    expect(await tooSmall(page), "the result").toEqual([]);
    // The setup is on screen; the one step forward is Start a trip (docs/HOME-H1C.md, 4).
    await shape(page, "Start a trip", "the result");
    // The From row's Edit opens Conditions in use (docs/HOME-H1C.md, 3.6).
    await page.locator("[data-you-said]").getByRole("button", { name: /^Change (answers|water clarity)$/ }).click();
    await page.getByRole("button", { name: "Change sky" }).click();
    expect(await tooSmall(page), "Conditions in use").toEqual([]);
    await shape(page, "Done", "Conditions in use");
    await page.getByRole("button", { name: "Done" }).click();
    await page.getByRole("button", { name: /^(Full|View) conditions$/ }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: "Weather" })).toBeVisible();
    await expect(page.locator("[data-weather-forecast]")).toBeVisible();
    expect(await tooSmall(page), "Conditions").toEqual([]);
    await shape(page, null, "Conditions");
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    expect(await tooSmall(page), "the theme menu").toEqual([]);
  });

  test("the Log's sign-in screen: every tappable thing is at least 48px tall", async ({ page }) => {
    await page.goto("/log");
    await expect(page.getByRole("heading", { name: "Sign in to log" })).toBeVisible();
    expect((await targets(page)).length).toBeGreaterThan(3);
    expect(await tooSmall(page)).toEqual([]);
    await shape(page, "Email me a sign-in link", "Log sign-in");
  });
});

// The component test page is closed in a production build unless the server is started with DEV_GALLERY=1,
// which this run does. tests/dev-gallery.test.ts holds the rule that keeps it off the live site.
test.describe("chart pieces", () => {
  for (const theme of ["night", "day", "red"] as const) {
    test(`${theme}: every chart piece is on the test page, reads by tap and by keyboard, and has 48px tap targets`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
      await page.goto("/dev/components");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      for (const piece of ["ChartFrame and Axis", "Bars", "RankedBars", "RangeBars", "Line", "HeatGrid", "Meter", "Viz ramp and hatch"]) await expect(page.getByRole("heading", { name: piece, exact: true })).toBeVisible();
      const charts = page.locator("[data-charts]");
      // Every tap surface, heat cell and ranked row is at least 48px each way it is tapped.
      const targets = await charts.evaluate((el) => [...el.querySelectorAll("[data-tap], .viz-cell, .viz-row, summary")].map((n) => { const b = n.getBoundingClientRect(); return { what: n.getAttribute("class") ?? n.tagName, w: Math.round(b.width), h: Math.round(b.height) }; }));
      expect(targets.length).toBeGreaterThan(12);
      expect(targets.filter((t) => t.w < 48 || t.h < 48)).toEqual([]);
      // Tap a bar: one label, with the value, unit and time. Tap it again: gone.
      const bars = page.getByRole("group", { name: /^Passes and hits by trip/ });
      const surface = bars.locator("[data-tap]");
      const box = (await surface.boundingBox())!;
      await surface.click({ position: { x: box.width - 12, y: 30 } });
      await expect(bars.getByRole("status")).toHaveText("Oct 14: 8 passes, 3 hits");
      await expect(charts.locator(".viz-tap")).toHaveCount(1);
      // The label stays inside the chart, even for the last bar.
      const label = (await bars.locator(".viz-tap").boundingBox())!, plot = (await bars.boundingBox())!;
      expect(label.x).toBeGreaterThanOrEqual(plot.x - 1);
      expect(label.x + label.width).toBeLessThanOrEqual(plot.x + plot.width + 1);
      await surface.click({ position: { x: box.width - 12, y: 30 } });
      await expect(charts.locator(".viz-tap")).toHaveCount(0);
      // By keyboard: arrows step through a line's readings, Escape closes; a tap elsewhere closes too.
      const line = page.getByRole("group", { name: /^Water temperature, last 48 hours/ });
      await line.focus();
      await page.keyboard.press("ArrowRight");
      await expect(line.getByRole("status")).toHaveText(/°F/);
      await page.keyboard.press("Escape");
      await expect(line.getByRole("status")).toHaveCount(0);
      await page.keyboard.press("ArrowLeft");
      await expect(line.getByRole("status")).toHaveCount(1);
      await page.getByRole("heading", { name: "Meter", exact: true }).click();
      await expect(line.getByRole("status")).toHaveCount(0);
      // A heat cell prints its counts on a pill and reads out on tap; an empty cell has no number and is not a button.
      const heat = page.getByRole("table", { name: /^Hits per hour by depth and speed/ });
      await heat.getByRole("button", { name: /^60 to 70 ft at 2\.4 to 2\.6 mph/ }).click();
      await expect(charts.locator(".viz-tap")).toHaveText(/6 hits in 14 passes/);
      expect(await heat.getByRole("cell", { name: "No passes" }).first().textContent()).toBe("");
      // Text is never drawn in a mark's colour: the pill is ink on surface-2.
      const pill = await heat.locator(".viz-pill").first().evaluate((n) => { const c = getComputedStyle(n), probe = document.createElement("i"); probe.style.cssText = "color:var(--ink);background:var(--surface-2)"; document.body.append(probe); const want = getComputedStyle(probe); const same = c.color === want.color && c.backgroundColor === want.backgroundColor; probe.remove(); return same; });
      expect(pill).toBe(true);
      // The table behind each chart is closed until asked for.
      expect(await charts.locator("details").evaluateAll((all) => all.filter((d) => (d as HTMLDetailsElement).open).length)).toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    });
  }
});
