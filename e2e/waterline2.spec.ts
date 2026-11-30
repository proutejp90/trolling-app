/**
 * Waterline 2, part B (docs/WATERLINE-2.md): glass at Night and flat everywhere else, the top bar,
 * ember marks and the sky icons. The component test page is open in this run (DEV_GALLERY=1).
 */
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

const THEMES = ["night", "day", "red"] as const;
async function open(page: Page, theme: (typeof THEMES)[number], path: string) {
  await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
  await page.goto(path);
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
}
const gallery = (page: Page, theme: (typeof THEMES)[number]) => open(page, theme, "/dev/components");
/** The first screen of the app, which carries the top bar. */
const home = (page: Page, theme: (typeof THEMES)[number]) => open(page, theme, "/");
const look = (page: Page, sel: string) => page.locator(sel).first().evaluate((el) => {
  const s = getComputedStyle(el), b = el.getBoundingClientRect();
  return { blur: s.backdropFilter || (s as unknown as Record<string, string>).webkitBackdropFilter, image: s.backgroundImage, color: s.backgroundColor, radius: s.borderTopLeftRadius, edge: s.borderTopColor, shadow: s.boxShadow, position: s.position, x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) };
});
const token = (page: Page, name: string) => page.evaluate((n) => { const d = document.createElement("div"); d.style.background = `var(--${n})`; document.body.append(d); const c = getComputedStyle(d).backgroundColor; d.remove(); return c; }, name);
/** Chromium only: what the reader has asked their device for. */
async function prefer(page: Page, name: string, value: string) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setEmulatedMedia", { features: [{ name, value }] });
}
const lum = ([r, g, b]: number[]) => { const [x, y, z] = [r!, g!, b!].map((c) => c / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * x! + 0.7152 * y! + 0.0722 * z!; };
const rgb = (css: string) => css.match(/[\d.]+/g)!.slice(0, 3).map(Number);

test.describe("glass", () => {
  test("at Night the three glass classes are frosted, each with its own radius, edge and sheen", async ({ page }) => {
    await gallery(page, "night");
    const panel = await look(page, '[data-glass="panel"]'), inner = await look(page, '[data-glass="inner"]'), control = await look(page, '[data-glass="control"]');
    for (const g of [panel, inner, control]) {
      expect(g.blur).toBe("blur(28px) saturate(1.7)");
      expect(g.edge).toBe("rgba(255, 255, 255, 0.14)");
      expect(g.shadow).toContain("rgba(255, 255, 255, 0.28) 0px 1px 0px 0px inset");
    }
    expect([panel.radius, inner.radius, control.radius]).toEqual(["28px", "20px", "9999px"]);
    expect(panel.image).toContain("linear-gradient(rgba(18, 24, 30, 0.62), rgba(10, 14, 18, 0.55))");
    expect(panel.shadow).toContain("rgba(0, 0, 0, 0.45) 0px 10px 30px");
    expect(inner.shadow).not.toContain("10px 30px");
    expect(control.color).toBe("rgba(255, 255, 255, 0.08)");
    // The sheen is its own layer, under the words.
    const sheen = await page.locator('[data-glass="panel"]').evaluate((el) => { const s = getComputedStyle(el, "::before"); return { image: s.backgroundImage, z: s.zIndex, events: s.pointerEvents }; });
    expect(sheen).toMatchObject({ z: "-1", events: "none" });
    expect(sheen.image).toContain("linear-gradient(135deg, rgba(255, 255, 255, 0.16) 0%");
  });

  for (const theme of ["day", "red"] as const) {
    test(`in ${theme} the same classes change nothing: a panel is a flat panel and a chip is a chip`, async ({ page }) => {
      await gallery(page, theme);
      const panel = await look(page, '[data-glass="panel"]'), inner = await look(page, '[data-glass="inner"]'), control = await look(page, '[data-glass="control"]');
      // Exactly what Waterline's own classes give them, next to a plain panel and a plain chip on the same page.
      const plainPanel = await look(page, ".wl-panel:not(.wl-glass-panel)"), plainChip = await look(page, ".wl-chip:not([class*='wl-chip-']):not(.wl-glass-control)");
      expect({ ...panel, x: 0, y: 0, w: 0, h: 0 }).toEqual({ ...plainPanel, x: 0, y: 0, w: 0, h: 0 });
      expect({ ...control, x: 0, y: 0, w: 0, h: 0 }).toEqual({ ...plainChip, x: 0, y: 0, w: 0, h: 0 });
      for (const g of [panel, inner, control]) { expect(g.blur).toBe("none"); expect(g.image).toBe("none"); }
      expect(panel.color).toBe(await token(page, "surface-2"));
      expect(panel.radius).toBe("20px");
      expect(await page.locator('[data-glass="panel"]').evaluate((el) => getComputedStyle(el, "::before").content)).toBe("none");
    });
  }

  for (const [name, value] of [["prefers-reduced-transparency", "reduce"], ["prefers-contrast", "more"]] as const) {
    test(`with ${name}: ${value}, Night is flat: no blur, no scene, solid surfaces`, async ({ page, browserName }) => {
      test.skip(browserName !== "chromium", "the preference is set through Chromium's own tools");
      await prefer(page, name, value);
      await gallery(page, "night");
      expect(await page.evaluate((q) => matchMedia(q).matches, `(${name}: ${value})`)).toBe(true);
      const panel = await look(page, '[data-glass="panel"]'), inner = await look(page, '[data-glass="inner"]'), control = await look(page, '[data-glass="control"]');
      for (const g of [panel, inner, control]) { expect(g.blur).toBe("none"); expect(g.image).toBe("none"); expect(g.edge).toBe(await token(page, "border")); }
      expect([panel.color, inner.color, control.color]).toEqual([await token(page, "surface-2"), await token(page, "surface-1"), await token(page, "surface-2")]);
      expect(panel.shadow).toBe("none");
      expect((await look(page, "[data-glass-demo]")).image).toBe("none"); // the scene is the plain background
      expect(await page.locator('[data-glass="panel"]').evaluate((el) => getComputedStyle(el, "::before").backgroundImage)).toBe("none");
      // The top bar is the full-width bar again.
      await page.goto("/");
      expect(await look(page, ".wl-topbar")).toMatchObject({ position: "static", x: 0, y: 0, w: 390, radius: "0px", blur: "none" });
    });
  }

  test("small text on inner glass at Night is ink-2, and it passes AA over the brightest the glass gets", async ({ page }) => {
    await gallery(page, "night");
    const card = page.locator('[data-glass="inner"]');
    await card.scrollIntoViewIfNeeded();
    const colors = await card.evaluate((el) => [...el.querySelectorAll("[data-glass-label], [data-glass-text]")].map((n) => getComputedStyle(n).color));
    const ink2 = await token(page, "ink-2");
    expect(colors).toEqual([ink2, ink2]);
    // Hide the words, photograph the glass where each line of words sits, and take its brightest pixel: the worst case for light text.
    await card.evaluate((el) => { for (const n of el.querySelectorAll<HTMLElement>("*")) n.style.color = "transparent"; });
    for (const line of await card.locator("[data-glass-label], [data-glass-text]").all()) {
      const { data } = await sharp(await line.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      let brightest = 0;
      for (let i = 0; i < data.length; i += 3) brightest = Math.max(brightest, lum([data[i]!, data[i + 1]!, data[i + 2]!]));
      expect((lum(rgb(ink2)) + 0.05) / (brightest + 0.05)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

test.describe("top bar", () => {
  test("at Night it is a floating glass pill: 56px tall, 10px down, 12px in, and it stays put as the page scrolls", async ({ page }) => {
    await home(page, "night");
    const bar = await look(page, ".wl-topbar");
    expect(bar).toMatchObject({ position: "sticky", x: 12, y: 10, w: 390 - 24, h: 56, radius: "9999px", blur: "blur(28px) saturate(1.7)", color: "rgba(255, 255, 255, 0.08)" });
    expect(bar.shadow).toContain("rgba(0, 0, 0, 0.45) 0px 10px 30px");
    // On a short screen, so the page is sure to scroll.
    await page.setViewportSize({ width: 390, height: 260 });
    await page.evaluate(() => window.scrollTo(0, 200));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(60);
    expect(await look(page, ".wl-topbar")).toMatchObject({ x: 12, y: 10 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
  for (const theme of ["day", "red"] as const) {
    test(`in ${theme} it is today's bar: full width on surface-1 with a hairline under it`, async ({ page }) => {
      await home(page, theme);
      const bar = await look(page, ".wl-topbar");
      expect(bar).toMatchObject({ position: "static", x: 0, y: 0, w: 390, h: 57, radius: "0px", blur: "none", shadow: "none", color: await token(page, "surface-1") });
      expect(await page.locator(".wl-topbar").evaluate((el) => { const s = getComputedStyle(el); return [s.borderBottomWidth, s.borderBottomColor, s.borderTopWidth]; })).toEqual(["1px", await token(page, "border"), "0px"]);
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
      expect(await page.locator('[data-ember="word"]').evaluate((el) => getComputedStyle(el).color)).toBe(await token(page, "ember-text"));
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
