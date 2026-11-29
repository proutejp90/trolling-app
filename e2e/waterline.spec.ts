/** Waterline, Part A: three themes, the old theme names carried over, no stray colours, and fonts that work with no signal. */
import { expect, test, type Page } from "@playwright/test";

const NOW = "2026-10-14T14:00:00Z";
const theme = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme);
const saved = (page: Page) => page.evaluate(() => localStorage.getItem("theme"));

test.describe("themes", () => {
  test("a browser that saved Meridian's light opens in Day, and dark opens in Night; the new name is saved", async ({ browser }) => {
    for (const [old, now] of [["light", "day"], ["dark", "night"]] as const) {
      const context = await browser.newContext({ colorScheme: old === "light" ? "dark" : "light" }); // the saved choice wins over the phone's setting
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
      const context = await browser.newContext({ colorScheme: scheme });
      const page = await context.newPage();
      await page.goto("/");
      expect(await theme(page)).toBe(expected);
      expect(await saved(page)).toBeNull(); // following the phone is not a choice to remember
      await context.close();
    }
  });

  test("the top bar's control names the theme, offers all three in words with the current one checked, and remembers the choice", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/");
    const control = page.getByRole("button", { name: "Theme: Night" });
    await expect(control).toBeVisible();
    expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await control.click();
    const menu = page.getByRole("menu", { name: "Theme" });
    await expect(menu.getByRole("menuitemradio")).toHaveText(["Night", "Day", "Red light"]);
    await expect(menu.getByRole("menuitemradio", { name: "Night" })).toHaveAttribute("aria-checked", "true");
    for (const item of await menu.getByRole("menuitemradio").all()) expect((await item.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await menu.getByRole("menuitemradio", { name: "Red light" }).click();
    await expect(menu).toHaveCount(0);
    expect(await theme(page)).toBe("red");
    await expect(page.getByRole("button", { name: "Theme: Red light" })).toBeVisible();
    await page.reload();
    expect(await theme(page)).toBe("red");
    // Escape closes the menu without changing anything.
    await page.getByRole("button", { name: "Theme: Red light" }).click();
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
  const context = await browser.newContext({ serviceWorkers: "allow", viewport: { width: 390, height: 844 } });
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
