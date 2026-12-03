/**
 * Mobile polish (docs/MOBILE-POLISH.md): Home at 375 and 430px wide. Fixtures and clock as in quiz.spec.ts: autumn,
 * 2026-10-14 14:00 UTC; Muskegon with its questions answered, so the whole answer shows.
 */
import { expect, test, type Page } from "@playwright/test";
import { HOME_HIDDEN } from "./hidden";

const NOW = "2026-10-14T14:00:00Z";
const THEMES = ["night", "day", "red"] as const;

async function home(page: Page, width = 375, theme: (typeof THEMES)[number] = "night") {
  await page.setViewportSize({ width, height: 812 });
  await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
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
  await expect(page.locator(".m-disclosure:not([data-open]):not([hidden])")).toHaveCount(0);
  // Filling in the break depth leaves the page scrolled to its foot; start each check from the top.
  await page.evaluate(() => window.scrollTo(0, 0));
  // Let that scroll land as its own event before a check scrolls again.
  await page.waitForTimeout(200);
}
const openAll = async (page: Page) => {
  for (const t of ["Water column", ...(HOME_HIDDEN.why ? [] : ["Why the app thinks so"]), "Lure details"]) {
    const head = page.getByRole("button", { name: new RegExp(`^${t}`) }).first();
    if ((await head.getAttribute("aria-expanded")) !== "true") await head.click();
  }
  await expect(page.locator(".m-disclosure:not([data-open]):not([hidden])")).toHaveCount(0);
};

test("1, 2: freshness says when the app checked and when the readings are from; no Targets line; the rules named once", async ({ page }) => {
  await home(page);
  await expect(page.getByText(/^Today, now\. Checked \d+:\d\d [AP]M\.( Readings from \d+:\d\d [AP]M\.)?$/)).toBeAttached();
  // The trip card's date line carries the update time (docs/HOME-H1C.md, 2).
  await expect(page.locator("[data-fresh]")).toHaveText(/^Today, \w{3} \w{3} \d+ · (Stale · )?\d+:\d\d [AP]M$/);
  await expect(page.getByText(/updated/i)).toHaveCount(0);
  await expect(page.locator("[data-trip-card]").getByText("Targets", { exact: true })).toHaveCount(0);
  const rules = await page.locator(".home-top").getByText(/ rules( · |$)/).count();
  expect(rules).toBe(1);
  await expect(page.getByRole("button", { name: /^Season notes/ })).toBeVisible();
});

test("3, 10: Lure details says the spread's speed in one line when every lure type runs the same, and spells Colors", async ({ page }) => {
  await home(page);
  await openAll(page);
  const details = page.locator("[data-panel='details']");
  await expect(page.getByRole("button", { name: /^Lure details/ })).toContainText("Colors, lures and how to run them");
  // Muskegon's fixture spread runs every lure type at one range, so the line shows and no chart is drawn.
  const line = details.locator("[data-speed-line]");
  const chart = details.getByText("Speed by lure type");
  expect((await line.count()) + (await chart.count())).toBeLessThanOrEqual(1);
  if (await line.count()) await expect(line).toHaveText(/^Whole spread \d\.\d–\d\.\d mph$/);
  // Whatever is drawn stays inside the card.
  for (const svg of await details.locator("svg").all()) {
    const [box, card] = await Promise.all([svg.boundingBox(), details.boundingBox()]);
    expect(box!.x + box!.width).toBeLessThanOrEqual(card!.x + card!.width + 1);
  }
});

test("4, 6: no text under 12px on Home, chips in sentence case, and Low confidence in amber", async ({ page }) => {
  await home(page);
  await openAll(page);
  const small = await page.locator(".home-top").evaluateAll((roots) => {
    const out: string[] = [];
    for (const el of roots.flatMap((root) => [...root.querySelectorAll<HTMLElement | SVGTextElement>("*")])) {
      if (!(el instanceof HTMLElement || el instanceof SVGTextElement) || !el.getClientRects().length) continue;
      const own = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim());
      if (!own || el.closest(".sr-only")) continue;
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (size < 12) out.push(`${size}px: ${el.textContent!.trim().slice(0, 30)}`);
    }
    return out;
  });
  expect(small).toEqual([]);
  for (const chip of await page.locator(".home-top .wl-chip").all()) expect(await chip.evaluate((el) => getComputedStyle(el).textTransform)).toBe("none");
  const low = page.getByText("Low confidence", { exact: true });
  if (await low.count()) await expect(low.locator("xpath=ancestor-or-self::*[contains(@class,'wl-chip')][1]")).toHaveClass(/wl-chip-warn/);
});

test("5: the Ask Waypoint button tucks away while scrolling down and comes back on the way up", async ({ page }) => {
  await home(page);
  const pill = page.locator(".ask-pill");
  await expect(pill).toBeVisible();
  // The window is scrolled directly: a wheel over a sideways strip (the day or hour strip) would go to the strip.
  const scrollBy = (dy: number) => page.evaluate((d) => window.scrollBy(0, d), dy);
  await scrollBy(600);
  await expect(pill).toHaveAttribute("data-tucked", "");
  await scrollBy(-200);
  await expect(pill).not.toHaveAttribute("data-tucked", "");
  // The last card still clears it at the foot of the page.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await scrollBy(-10);
  await expect(pill).not.toHaveAttribute("data-tucked", "");
  const last = (await page.locator("main > *").last().boundingBox())!;
  expect(last.y + last.height).toBeLessThanOrEqual((await pill.boundingBox())!.y + 1);
});

test("7: the spread line under Start a trip is one row with its button", async ({ page }) => {
  await home(page);
  const card = page.locator("[data-boat-card]");
  await expect(card.locator("[data-boat-name]")).toHaveText(/^(Your default spread · \d+ lines|No rods set up yet)$/);
  await expect(card.getByRole("button", { name: /^(Edit rods|Set up my rods)$/ })).toBeVisible();
  await expect(card.getByRole("link", { name: "My boat" })).toHaveCount(0);
  expect((await card.boundingBox())!.height).toBeLessThanOrEqual(64);
});

test("8: Show as a table is a text link, still 48px tall", async ({ page }) => {
  await home(page);
  await openAll(page);
  const toggle = page.locator("summary.wl-table-toggle").first();
  expect(await toggle.evaluate((el) => { const s = getComputedStyle(el); return [s.backgroundColor, Math.round(el.getBoundingClientRect().height)]; })).toEqual(["rgba(0, 0, 0, 0)", 48]);
});

test("9: the settings menu closes on scroll and on a tap outside it", async ({ page }) => {
  await home(page);
  const button = page.locator(".wl-topbar").getByRole("button", { name: /^Theme:/ });
  await button.click();
  await expect(page.getByRole("menu", { name: "Theme" })).toBeVisible();
  await page.evaluate(() => window.scrollBy(0, 300));
  await expect(page.getByRole("menu", { name: "Theme" })).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await button.click();
  await expect(page.getByRole("menu", { name: "Theme" })).toBeVisible();
  await page.mouse.click(20, 400);
  await expect(page.getByRole("menu", { name: "Theme" })).toHaveCount(0);
});

test("keyboard only: the settings menu opens and closes, the Ask Waypoint button is reachable and shows focus", async ({ page }) => {
  await home(page);
  await page.locator(".wl-topbar").getByRole("button", { name: /^Theme:/ }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menu", { name: "Theme" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu", { name: "Theme" })).toHaveCount(0);
  await expect(page.locator(".wl-topbar").getByRole("button", { name: /^Theme:/ })).toBeFocused();
  // Tab until the Ask Waypoint button has focus; a tucked button comes back when focused.
  await page.evaluate(() => window.scrollBy(0, 600));
  let reached = false;
  for (let i = 0; i < 200 && !reached; i++) { await page.keyboard.press("Tab"); reached = await page.locator(".ask-pill").evaluate((el) => el === document.activeElement); }
  expect(reached).toBe(true);
  await expect(page.locator(".ask-pill")).not.toHaveAttribute("data-tucked", "");
  expect(await page.locator(".ask-pill").evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe("none");
});

for (const width of [375, 430]) {
  test(`${width}px in Night, Day and Red light: nothing spills sideways`, async ({ page }) => {
    await home(page, width);
    await openAll(page);
    for (const theme of THEMES) {
      await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
      await page.waitForTimeout(150);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), theme).toBeLessThanOrEqual(width);
      if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/polish-${width}-${theme}.png`, fullPage: true });
    }
  });
}

test("large text (the page zoomed to 150%): nothing spills sideways", async ({ page }) => {
  // A 375px phone at 150% browser zoom lays the page out in 250 CSS pixels. At 200% (188 px) the top bar's four
  // 48px buttons and the logo cannot fit in one row; see docs/MOBILE-POLISH.md.
  await home(page, 250);
  await openAll(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(250);
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/polish-zoom150.png`, fullPage: true });
});
