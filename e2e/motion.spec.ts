/**
 * Motion (docs/MOTION-SPEC.md, section 9): a tap during a transition registers, everything that opens closes with
 * its exit whichever way it is closed, reduced motion leaves no transform animation and sheets still work, the app's
 * own Reduce motion switch, press feedback, and no layout shift when a skeleton gives way to content.
 * Fixtures and clock as in quiz.spec.ts: autumn, 2026-10-14 14:00 UTC.
 */
import { expect, test, type Page } from "@playwright/test";
import { HOME_HIDDEN } from "./hidden";

const NOW = "2026-10-14T14:00:00Z";

async function home(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto("/");
  await page.getByLabel("Port", { exact: true }).selectOption("Muskegon");
  await page.getByRole("button", { name: "Get setup" }).click();
  await expect(page.getByText(/Today, now\./)).toBeAttached();
  for (const [legend, option] of [["Water clarity", "Clear"], ["Sky", "Bright"], ["Wind", "Breezy or more"], ["What you know", "I know the break"]] as const) {
    const g = page.getByRole("group", { name: legend, exact: true });
    if (await g.count()) await g.getByText(option, { exact: true }).click();
  }
  if (await page.getByLabel("Break depth, in feet").count()) await page.getByLabel("Break depth, in feet").fill("60");
  await expect(page.locator("[data-answer-speed]")).toBeVisible();
}
async function openLureDetails(page: Page) {
  // A lure opens in place in Run this today (docs/LURE-IN-PLACE.md); its colors carry the zoom.
  const row = page.locator("[data-spread-row]").first();
  if ((await row.getAttribute("aria-expanded")) !== "true") await row.click();
  await expect(page.locator("[data-lure-panel] [data-lure-zoom]").first()).toBeVisible();
}
/** The lure sheet that is open, or still closing (its contents stay until the exit ends). There is one per picture. */
const sheet = (page: Page) => page.locator("dialog.m-sheet:has([data-lure-zoom-handle])");
const openSheets = (page: Page) => page.locator("dialog.m-sheet[open]");
/** Every running CSS animation or transition that moves something: its transform keyframes, other than none. */
const movingTransforms = (page: Page) => page.evaluate(() => document.getAnimations().flatMap((a) => {
  const fx = a.effect as KeyframeEffect | null;
  const frames = fx?.getKeyframes?.() ?? [];
  return frames.flatMap((f) => ["transform", "translate", "scale"].map((k) => String((f as Record<string, unknown>)[k] ?? ""))).filter((v) => v && !/^(none|matrix\(1, 0, 0, 1, 0, 0\)|translate(X|Y)?\(0(px)?\)|scale\(1\)|1|0px)$/.test(v.trim()));
}));

test.describe("motion", () => {
  test("a tap during the sheet's entrance registers: Close, tapped within 100ms, closes it", async ({ page }) => {
    await home(page);
    await openLureDetails(page);
    await page.locator("[data-lure-panel] [data-lure-zoom]").first().click();
    // Hold the sheet part-way through its rise (its own entrance transition, paused at a point it reaches in under
    // 100ms), so the tap is surely mid-transition however busy the machine is.
    const close = sheet(page).getByRole("button", { name: "Close" });
    // Attached is only the start; the rise is held at 90ms below, however long the render took.
    await close.waitFor({ state: "attached", timeout: 1000 });
    const held = await sheet(page).evaluate(async (d) => {
      for (let i = 0; i < 20 && !d.getAnimations().length; i++) await new Promise((r) => setTimeout(r, 5));
      const rise = d.getAnimations()[0];
      if (!rise) return false;
      rise.pause();
      rise.currentTime = 90;
      return true;
    });
    expect(held).toBe(true);
    // Tap whatever is under the middle of Close where it is drawn, mid-rise.
    const hit = await close.evaluate((btn) => {
      const r = btn.getBoundingClientRect(), cx = r.x + r.width / 2, cy = r.y + r.height / 2;
      const under = document.elementFromPoint(cx, cy);
      under?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: cx, clientY: cy }));
      const m = new DOMMatrix(getComputedStyle(btn.closest("dialog")!).transform);
      return { onButton: Boolean(under && btn.contains(under)), midRise: Math.abs(m.m42) > 1 };
    });
    expect(hit).toEqual({ onButton: true, midRise: true });
    await expect(openSheets(page)).toHaveCount(0);
  });

  test("the sheet leaves with its exit, closed by Escape, the scrim or the back button, and the page stays put", async ({ page }) => {
    await home(page);
    await openLureDetails(page);
    const open = page.locator("[data-lure-panel] [data-lure-zoom]").first();
    const url = page.url();
    for (const how of ["escape", "scrim", "back"] as const) {
      await open.click();
      await expect(sheet(page)).toHaveAttribute("open", "");
      await expect.poll(async () => Math.round((await sheet(page).boundingBox())!.y + (await sheet(page).boundingBox())!.height)).toBe(844);
      if (how === "escape") await page.keyboard.press("Escape");
      else if (how === "scrim") await page.mouse.click(195, 20);
      else await page.goBack();
      // The contents stay while the sheet slides down, then leave.
      await expect(openSheets(page)).toHaveCount(0);
      expect(await sheet(page).count(), how).toBe(1);
      await expect(sheet(page)).toHaveCount(0);
      expect(page.url(), how).toBe(url);
      // Focus goes back to the picture that opened it.
      if (how !== "back") await expect(open).toBeFocused();
    }
  });

  test("with reduced motion nothing slides, rises or scales, and the sheet still opens and closes", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await home(page);
    await openLureDetails(page);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--shift-3").trim())).toBe("0px");
    await page.locator("[data-lure-panel] [data-lure-zoom]").first().click();
    await expect(sheet(page)).toHaveAttribute("open", "");
    // Sampled while it opens: no transform moves anywhere on the page.
    for (let i = 0; i < 4; i++) { expect(await movingTransforms(page)).toEqual([]); await page.waitForTimeout(40); }
    await page.keyboard.press("Escape");
    await expect(openSheets(page)).toHaveCount(0);
    expect(await movingTransforms(page)).toEqual([]);
    // Panels open with no height animation: a disclosure is fully open at once.
    await page.getByRole("button", { name: HOME_HIDDEN.why ? /^Water column/ : /^Why the app thinks so/ }).click();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--motion-height").trim())).toMatch(/^0m?s$/);
  });

  test("the app's own Reduce motion switch, in the theme menu: kept on this phone and applied before the first paint", async ({ page }) => {
    await home(page);
    // Filling in the break depth scrolls the page to its foot; let that land, or the menu closes on it (it closes on scroll).
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(200);
    const item = page.getByRole("menuitemcheckbox", { name: /Reduce motion/ });
    // The menu closes on scroll, and a late scroll from the answer settling can close it before the tap; open it again then.
    await expect(async () => {
      if (!(await item.count())) await page.getByRole("button", { name: "Settings", exact: true }).click();
      await page.getByRole("menu", { name: "Theme" }).evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
      if ((await item.getAttribute("aria-checked")) !== "true") await item.click({ timeout: 1000 });
      await expect(item).toHaveAttribute("aria-checked", "true", { timeout: 1000 });
    }).toPass({ timeout: 15_000 });
    await expect(page.locator("html")).toHaveAttribute("data-motion", "reduce");
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--shift-1").trim())).toBe("0px");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-motion", "reduce");
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("menuitemcheckbox", { name: /Reduce motion/ }).click();
    await expect(page.locator("html")).not.toHaveAttribute("data-motion", "reduce");
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--shift-1").trim())).toBe("4px");
  });

  test("a pressed button shrinks to --scale-press, and not at all with reduced motion", async ({ page }) => {
    await home(page);
    const button = page.locator("[data-port-button]");
    await button.hover();
    await page.mouse.down();
    await expect.poll(() => button.evaluate((el) => getComputedStyle(el).scale)).toBe("0.97");
    await page.mouse.up();
    // The release opened the Port and day sheet; close it and press again.
    await page.getByRole("dialog", { name: "Port and day" }).getByRole("button", { name: "Done" }).click();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await button.hover();
    await page.mouse.down();
    await expect.poll(() => button.evaluate((el) => getComputedStyle(el).scale)).toBe("1");
    await page.mouse.up();
  });

  test("a summary on its way shows nothing, then a skeleton, then the words, with little layout shift", async ({ page }) => {
    let release = () => {};
    await page.route("**/api/summaries", async (route) => { await new Promise<void>((r) => { release = r; }); await route.continue(); });
    await page.addInitScript(() => {
      (window as unknown as { cls: number }).cls = 0;
      new PerformanceObserver((list) => { for (const e of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) if (!e.hadRecentInput) (window as unknown as { cls: number }).cls += e.value; }).observe({ type: "layout-shift", buffered: true });
    });
    await home(page);
    await expect(page.locator("[data-skeleton]")).toHaveCount(1);
    const before = await page.evaluate(() => (window as unknown as { cls: number }).cls);
    release();
    await expect(page.locator("[data-brief]")).toBeVisible();
    await page.waitForTimeout(400);
    const shift = (await page.evaluate(() => (window as unknown as { cls: number }).cls)) - before;
    expect(shift).toBeLessThan(0.1);
  });
});

test.describe("pulling a sheet down with a finger", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test("pulls down from the heading or the body, not only the grab bar; a nudge, a swipe across or scrolled content leaves it open", async ({ page, context }) => {
    const cdp = await context.newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) =>
      cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
    const pull = async (x: number, y: number, dx: number, dy: number) => {
      await touch("touchStart", x, y);
      for (let i = 1; i <= 12; i++) { await touch("touchMove", x + (dx * i) / 12, y + (dy * i) / 12); await page.waitForTimeout(16); }
      await touch("touchEnd");
    };
    const drawer = page.getByRole("dialog", { name: "Settings" });
    const isOpen = () => drawer.evaluate((d) => (d as HTMLDialogElement).open);
    const openIt = async () => {
      await page.locator(".wl-topbar").getByRole("button", { name: "Settings", exact: true }).click();
      await expect(drawer).toHaveAttribute("open", "");
      await expect.poll(async () => Math.round((await drawer.boundingBox())!.y + (await drawer.boundingBox())!.height)).toBe(844);
    };
    await page.goto("/");

    for (const theme of ["night", "day", "red"]) {
      await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
      // From the Settings heading, below the grab bar: this did nothing before.
      await openIt();
      const head = (await drawer.getByRole("heading", { name: "Settings" }).boundingBox())!;
      await pull(head.x + 40, head.y + head.height / 2, 0, 300);
      await expect.poll(isOpen, theme).toBe(false);
    }

    // From the body, below the heading.
    await openIt();
    const body = (await drawer.locator(".wl-label").first().boundingBox())!;
    await pull(body.x + 10, body.y + body.height / 2, 0, 300);
    await expect.poll(isOpen).toBe(false);

    // The grab bar still works.
    await openIt();
    const bar = (await drawer.locator("[data-sheet-handle]").boundingBox())!;
    await pull(bar.x + bar.width / 2, bar.y + bar.height / 2, 0, 300);
    await expect.poll(isOpen).toBe(false);

    // A short nudge settles back; a swipe across is not a pull.
    await openIt();
    const head = (await drawer.getByRole("heading", { name: "Settings" }).boundingBox())!;
    await pull(head.x + 40, head.y + head.height / 2, 0, 30);
    await page.waitForTimeout(600);
    expect(await isOpen()).toBe(true);
    await pull(head.x + 40, head.y + head.height / 2, 200, 40);
    await page.waitForTimeout(600);
    expect(await isOpen()).toBe(true);

    // Content scrolled down: pulling down scrolls it back up and the sheet stays.
    await drawer.evaluate((d) => {
      const spacer = document.createElement("div");
      spacer.style.height = "2000px";
      d.querySelector("[data-settings-drawer]")!.append(spacer);
      d.scrollTop = 200;
    });
    await pull(head.x + 40, 400, 0, 120);
    await page.waitForTimeout(600);
    expect(await isOpen()).toBe(true);
    expect(await drawer.evaluate((d) => d.scrollTop)).toBeLessThan(200);
  });
});
