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
  const tooSmall = async (page: Page) => (await targets(page)).filter((t) => t.height < 48);
  // Part C: one h1 on every screen, and never more than one lume-filled button.
  const shape = async (page: Page, primary: string | null, what: string) => {
    await expect(page.getByRole("heading", { level: 1 }), `${what}: one h1`).toHaveCount(1);
    expect(await page.locator(".wl-btn-primary:visible").allTextContents(), `${what}: its primary button`).toEqual(primary ? [primary] : []);
  };

  test("Home, the questions, the result, Conditions in use and Conditions: every tappable thing is at least 48px tall", async ({ page }) => {
    await page.clock.setFixedTime(new Date(NOW));
    await page.goto("/");
    expect(await tooSmall(page), "Home, before a port is chosen").toEqual([]);
    await shape(page, "Get setup", "Home, before a port is chosen");
    await page.getByLabel("Port").selectOption("Muskegon");
    await page.getByRole("button", { name: "Get setup" }).click();
    await expect(page.getByText(/Today, now\./)).toBeVisible();
    expect(await tooSmall(page), "Home, with questions").toEqual([]);
    await shape(page, null, "Home, with questions");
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
    // The setup is already on screen, so nothing here is the step forward.
    await shape(page, null, "the result");
    await page.getByRole("button", { name: "Change conditions" }).click();
    await page.getByRole("button", { name: "Change sky" }).click();
    expect(await tooSmall(page), "Conditions in use").toEqual([]);
    await shape(page, "Done", "Conditions in use");
    await page.getByRole("button", { name: "Done" }).click();
    await page.getByRole("button", { name: "View conditions" }).click();
    await expect(page.getByRole("heading", { name: "Conditions at Muskegon" })).toBeVisible();
    expect(await tooSmall(page), "Conditions").toEqual([]);
    await shape(page, null, "Conditions");
    await page.getByRole("button", { name: /^Theme:/ }).click();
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

test("the component test page is not served by a production build", async ({ request }) => {
  expect((await request.get("/dev/components")).status()).toBe(404);
});
