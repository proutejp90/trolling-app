/**
 * Waterline 2 and 3 (docs/WATERLINE-2.md, docs/WATERLINE-3.md): glass in all three themes, the top bar,
 * ember marks and the sky icons. The component test page is open in this run (DEV_GALLERY=1).
 */
import { expect, test, type Page } from "@playwright/test";
import { contrastOver, look, prefer, token } from "./look";

const THEMES = ["night", "day", "red"] as const;
async function open(page: Page, theme: (typeof THEMES)[number], path: string) {
  await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
  await page.goto(path);
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
}
const gallery = (page: Page, theme: (typeof THEMES)[number]) => open(page, theme, "/dev/components");
/** The first screen of the app, which carries the top bar. */
const home = (page: Page, theme: (typeof THEMES)[number]) => open(page, theme, "/");
/** What each theme's glass is made of, as the browser reports it (docs/WATERLINE-3.md, A1). */
const GLASS = {
  night: { panel: "linear-gradient(rgba(18, 24, 30, 0.62), rgba(10, 14, 18, 0.55))", control: "rgba(255, 255, 255, 0.08)", edge: "rgba(255, 255, 255, 0.14)", highlight: "rgba(255, 255, 255, 0.28) 0px 1px 0px 0px inset", shadow: "rgba(0, 0, 0, 0.45) 0px 10px 30px", sheen: "rgba(255, 255, 255, 0.16) 0%", rim: false },
  day: { panel: "linear-gradient(rgba(255, 255, 255, 0.46), rgba(255, 255, 255, 0.24))", control: "rgba(255, 255, 255, 0.45)", edge: "rgba(255, 255, 255, 0.9)", highlight: "rgba(255, 255, 255, 0.95) 0px 1px 0px 0px inset", shadow: "rgba(15, 23, 32, 0.16) 0px 10px 30px", sheen: "rgba(255, 255, 255, 0.65) 0%", rim: true },
  red: { panel: "linear-gradient(rgba(34, 7, 6, 0.62), rgba(16, 3, 2, 0.55))", control: "rgba(255, 122, 107, 0.08)", edge: "rgba(255, 122, 107, 0.22)", highlight: "rgba(255, 150, 140, 0.22) 0px 1px 0px 0px inset", shadow: "rgba(0, 0, 0, 0.5) 0px 10px 30px", sheen: "rgba(255, 122, 107, 0.08) 0%", rim: false },
} as const;

test.describe("glass", () => {
  for (const theme of THEMES) {
    test(`${theme}: the three glass classes are frosted, each with its own radius, edge and sheen, and Day alone has a rim`, async ({ page }) => {
      await gallery(page, theme);
      const g = GLASS[theme];
      const panel = await look(page, '[data-glass="panel"]'), inner = await look(page, '[data-glass="inner"]'), control = await look(page, '[data-glass="control"]');
      for (const surface of [panel, inner, control]) {
        expect(surface.blur).toBe("blur(28px) saturate(1.7)");
        expect(surface.edge).toBe(g.edge);
        expect(surface.shadow).toContain(g.highlight);
      }
      expect([panel.radius, inner.radius, control.radius]).toEqual(["28px", "20px", "9999px"]);
      expect(panel.image).toContain(g.panel);
      expect(panel.shadow).toContain(g.shadow);
      expect(inner.shadow).not.toContain("10px 30px");
      expect(control.color).toBe(g.control);
      // The sheen and the rim are their own layers, under the words.
      for (const kind of ["panel", "inner", "control"]) {
        const layers = await page.locator(`[data-glass="${kind}"]`).evaluate((el) => { const b = getComputedStyle(el, "::before"), a = getComputedStyle(el, "::after"); return { sheen: b.backgroundImage, zs: [b.zIndex, a.zIndex], events: [b.pointerEvents, a.pointerEvents], rim: a.boxShadow }; });
        // The sheen is under the words in every theme; the rim layer exists in Day alone.
        expect([layers.zs[0], layers.events[0]]).toEqual(["-1", "none"]);
        if (g.rim) expect([layers.zs[1], layers.events[1]]).toEqual(["-1", "none"]);
        expect(layers.sheen).toContain(`linear-gradient(135deg, ${g.sheen}`);
        // Day's rim: a bright top edge and a soft shade at the bottom, inside the surface, and a faint dark line outside it.
        if (g.rim) { expect(layers.rim).toContain("rgba(255, 255, 255, 0.55) 0px 0px 0px 1px inset"); expect(layers.rim).toContain("rgba(15, 23, 32, 0.1) 0px -10px 20px -14px inset"); }
        else expect(layers.rim).toBe("none");
      }
      expect(panel.shadow.includes("rgba(5, 7, 10, 0.06) 0px 0px 0px 1px")).toBe(g.rim);
      // The scene is behind the page: five glows on the theme's own base.
      expect(await page.evaluate(() => getComputedStyle(document.body).backgroundImage)).toMatch(/^radial-gradient\(.*radial-gradient\(.*radial-gradient\(.*radial-gradient\(.*radial-gradient\(/);
    });
  }

  for (const theme of THEMES) {
    for (const [name, value] of [["prefers-reduced-transparency", "reduce"], ["prefers-contrast", "more"]] as const) {
      test(`${theme} with ${name}: ${value} is flat: no blur, no scene, no sheen, no rim, solid surfaces`, async ({ page, browserName }) => {
        test.skip(browserName !== "chromium", "the preference is set through Chromium's own tools");
        await prefer(page, name, value);
        await gallery(page, theme);
        expect(await page.evaluate((q) => matchMedia(q).matches, `(${name}: ${value})`)).toBe(true);
        const panel = await look(page, '[data-glass="panel"]'), inner = await look(page, '[data-glass="inner"]'), control = await look(page, '[data-glass="control"]');
        for (const g of [panel, inner, control]) { expect(g.blur).toBe("none"); expect(g.image).toBe("none"); expect(g.edge).toBe(await token(page, "border")); }
        expect([panel.color, inner.color, control.color]).toEqual([await token(page, "surface-2"), await token(page, "surface-1"), await token(page, "surface-2")]);
        expect(panel.shadow).not.toMatch(/10px 30px|inset/);
        expect(await page.evaluate(() => { const b = getComputedStyle(document.body); return [b.backgroundImage, b.backgroundColor]; })).toEqual(["none", await token(page, "bg")]);
        expect(await page.locator('[data-glass="panel"]').evaluate((el) => [getComputedStyle(el, "::before").backgroundImage, getComputedStyle(el, "::after").boxShadow])).toEqual(["none", "none"]);
        // Accent words are the tokens themselves again.
        expect(await page.locator('[data-ember="word"]').evaluate((el) => getComputedStyle(el).color)).toBe(await token(page, "ember-text"));
        // The top bar is the full-width bar again, on surface-1 with a hairline under it.
        await page.goto("/");
        expect(await look(page, ".wl-topbar")).toMatchObject({ position: "static", x: 0, y: 0, w: 390, h: 57, radius: "0px", blur: "none", color: await token(page, "surface-1") });
        expect(await page.locator(".wl-topbar").evaluate((el) => { const c = getComputedStyle(el); return [c.borderBottomWidth, c.borderBottomColor, c.borderTopWidth]; })).toEqual(["1px", await token(page, "border"), "0px"]);
      });
    }
  }

  for (const theme of THEMES) {
    test(`${theme}: small text on inner glass is ink-2, and it passes AA over what the glass actually shows`, async ({ page }) => {
      await gallery(page, theme);
      const card = page.locator('[data-glass="inner"]');
      await card.scrollIntoViewIfNeeded();
      const ink2 = await token(page, "ink-2");
      for (const line of await card.locator("[data-glass-label], [data-glass-text]").all()) {
        expect(await line.evaluate((el) => getComputedStyle(el).color)).toBe(ink2);
        expect(await contrastOver(line, ink2)).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});

test.describe("top bar", () => {
  for (const theme of THEMES) {
    test(`${theme}: it is a floating glass pill: 56px tall, 10px down, 12px in, and it stays put as the page scrolls`, async ({ page }) => {
      await home(page, theme);
      const g = GLASS[theme];
      const bar = await look(page, ".wl-topbar");
      expect(bar).toMatchObject({ position: "sticky", x: 12, y: 10, w: 390 - 24, h: 56, radius: "9999px", blur: "blur(28px) saturate(1.7)", color: g.control });
      expect(bar.shadow).toContain(g.shadow);
      // The one lume button on the screen is a solid fill, never glass.
      await expect(page.locator(".wl-btn-primary:visible")).toHaveCount(1);
      expect(await page.locator(".wl-btn-primary").evaluate((el) => { const c = getComputedStyle(el); return [c.backgroundColor, c.backgroundImage, c.backdropFilter]; })).toEqual([await token(page, "lume"), "none", "none"]);
      // On a short screen, so the page is sure to scroll.
      await page.setViewportSize({ width: 390, height: 260 });
      await page.evaluate(() => window.scrollTo(0, 200));
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(60);
      expect(await look(page, ".wl-topbar")).toMatchObject({ x: 12, y: 10 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    });
  }
});

test.describe("ember marks", () => {
  for (const theme of THEMES) {
    test(`${theme}: the dot, the bar and the underline are ember at their sizes, the word is ember-text, and the Your log chip sits on ember-soft`, async ({ page }) => {
      await gallery(page, theme);
      const size = (sel: string) => page.locator(sel).evaluate((el) => { const b = el.getBoundingClientRect(), s = getComputedStyle(el); return { w: Math.round(b.width), h: Math.round(b.height), fill: s.backgroundColor, radius: s.borderTopLeftRadius }; });
      const ember = await token(page, "ember");
      expect(await size('[data-ember="dot"]')).toEqual({ w: 8, h: 8, fill: ember, radius: "9999px" });
      expect(await size('[data-ember="bar"]')).toMatchObject({ h: 3, fill: ember, radius: "1.5px" });
      expect(await size('[data-ember="underline"]')).toEqual({ w: 22, h: 3, fill: ember, radius: "1.5px" });
      // The word sits on a glass panel, so it reads the on-glass colour: the token itself, or a shade darker in Day.
      expect(await page.locator('[data-ember="word"]').evaluate((el) => getComputedStyle(el).color)).toBe(await token(page, "on-glass-ember-text"));
      const chip = page.locator(".wl-chip-ember", { hasText: "Your log" }).first();
      expect(await chip.evaluate((el) => { const s = getComputedStyle(el); return [s.backgroundColor, s.color]; })).toEqual([await token(page, "ember-soft"), await token(page, "ember-text")]);
    });
  }
});

test.describe("sky icons", () => {
  for (const theme of THEMES) {
    test(`${theme}: the sky key shows all eight icons with their words, drawn in the sky colours`, async ({ page }) => {
      await gallery(page, theme);
      const key = page.getByRole("region", { name: "Sky key" });
      await expect(key.getByRole("listitem")).toHaveText(["Clear", "Night, clear", "Partly cloudy", "Night, partly cloudy", "Cloudy", "Showers", "Rain likely", "Thunderstorms"]);
      const drawn = await key.evaluate((el) => [...el.querySelectorAll("svg")].map((svg) => ({
        kind: svg.getAttribute("data-sky"), size: svg.getBoundingClientRect().width, cap: getComputedStyle(svg).strokeLinecap, stroke: getComputedStyle(svg).strokeWidth,
        paints: [...new Set([...svg.querySelectorAll("*")].flatMap((n) => [getComputedStyle(n).fill, getComputedStyle(n).stroke]).filter((c) => c !== "none"))].sort(),
      })));
      expect(drawn.map((d) => d.kind)).toEqual(["sun", "moon", "partly", "night-partly", "cloud", "showers", "rain", "storm"]);
      for (const d of drawn) expect(d).toMatchObject({ size: 20, cap: "round", stroke: "2px" });
      const [sun, moon, cloud, fill, rain] = await Promise.all(["sky-sun", "sky-moon", "sky-cloud", "sky-cloud-fill", "sky-rain"].map((t) => token(page, t)));
      const paints = Object.fromEntries(drawn.map((d) => [d.kind, d.paints]));
      const set = (...c: string[]) => [...new Set(c)].sort();
      expect(paints).toEqual({
        sun: set(sun!), moon: set(moon!), partly: set(sun!, cloud!, fill!), "night-partly": set(moon!, cloud!, fill!), cloud: set(cloud!, fill!),
        showers: set(sun!, cloud!, fill!, rain!), rain: set(cloud!, fill!, rain!), storm: set(sun!, cloud!, fill!, rain!),
      });
    });
  }
});
