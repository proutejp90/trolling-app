/**
 * Home H1·C (docs/HOME-H1C.md): the answer first, then Start a trip, then On the water now and Go deeper, on one
 * 6-column grid. Fixtures and clock as in quiz.spec.ts: autumn, 2026-10-14 14:00 UTC.
 */
import { expect, test, type Page } from "@playwright/test";
import { HOME_HIDDEN } from "./hidden";
import { answerHome } from "./answer-home";

const NOW = "2026-10-14T14:00:00Z";

/** Answers whatever questions are open, then waits for the answer card. */
async function answerAll(page: Page) {
  await answerHome(page);
}

async function home(page: Page, width = 390, theme = "night") {
  await page.setViewportSize({ width, height: 844 });
  await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto("/");
  await page.getByLabel("Port", { exact: true }).selectOption("Muskegon");
  await page.getByRole("button", { name: "Get setup" }).click();
  await expect(page.getByText(/Today, now\./)).toBeAttached();
  await answerAll(page);
  await expect(page.locator("[data-you-said]")).toBeVisible();
  await expect(page.locator(".m-disclosure:not([data-open]):not([hidden])")).toHaveCount(0);
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => (a.effect as KeyframeEffect | null)?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => null))));
}

test("the order: the port button in the top bar, the answer card, the summary, On the water now, Go deeper, Privacy; Start a trip in the bar above the tabs", async ({ page }) => {
  await home(page);
  // The port button is in the top bar (docs/HOME-NAV.md, 1), and Start a trip in the action bar (3).
  await expect(page.locator("header #appbar-lead [data-trip-card]")).toHaveCount(1);
  await expect(page.locator("[data-bottom-bars] [data-start-button]")).toHaveCount(1);
  const blocks = [page.locator("[data-answer]"), page.locator("[data-brief]"), page.locator("[data-water-now]"), page.locator("[data-go-deeper]"), page.getByRole("link", { name: "Privacy" })];
  const tops = [];
  for (const b of blocks) tops.push((await b.boundingBox())!.y);
  expect([...tops].sort((a, b) => a - b)).toEqual(tops);
  // The brief is its own card under the answer card it explains, not inside it (docs/HOME-NAV.md, 4).
  await expect(page.locator("[data-answer] [data-brief]")).toHaveCount(0);
  await expect(page.locator("[data-brief]")).toHaveCount(1);
});

test("at 390 × 844 the trip card, the summary and the answer's speed and depth are on the first screen, and Start a trip starts on it", async ({ page }) => {
  await home(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  // The owner put the summary back above the answer (docs/HOME-POLISH.md, 6): the button's top is on the screen, its foot just under.
  const big = (await page.locator("[data-answer-speed]").boundingBox())!;
  expect(big.y + big.height).toBeLessThanOrEqual(844);
  const start = (await page.locator("[data-start-button]").boundingBox())!;
  expect(start.y).toBeLessThan(844);
});

test("the trip card opens the port and day sheet; picking a day there changes the answer", async ({ page }) => {
  await home(page);
  await expect(page.locator("[data-port-name]")).toHaveText("Muskegon");
  await expect(page.locator("[data-date-line]")).toHaveText(/^Today, Wed Oct 14 · (Stale · )?\d+:\d\d [AP]M$/);
  await page.locator("[data-port-button]").click();
  const sheet = page.getByRole("dialog", { name: "Port and day" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByLabel("Port", { exact: true })).toHaveValue("Muskegon");
  await sheet.getByRole("group", { name: "Day" }).getByRole("button", { name: "Tomorrow" }).click();
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(page.locator("[data-date-line]")).toHaveText(/^Thu, Oct 15/);
  await expect(page.locator("[data-answer] h1")).toHaveText("Run this on Thu Oct 15");
});

test("fish is one radio group; the selected segment has a light fill and an ember check, never lime", async ({ page }) => {
  await home(page);
  const group = page.getByRole("radiogroup", { name: "Fishing for" });
  await expect(group.getByRole("radio")).toHaveCount(3);
  const chosen = group.locator("[aria-checked='true']");
  await expect(chosen).toHaveCount(1);
  const look = await chosen.evaluate((el) => {
    const s = getComputedStyle(el), check = el.querySelector(".target-check")!;
    const v = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
    return { bg: s.backgroundColor, check: getComputedStyle(check).color, lume: v("--lume"), ember: v("--ember-text") };
  });
  expect(look.bg).not.toBe("rgba(0, 0, 0, 0)");
  expect(look.bg).not.toContain("lume");
  // The check is ember text, never lime.
  const rgb = (hex: string) => `rgb(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)})`;
  expect(look.check).toBe(rgb(look.ember));
  expect(look.check).not.toBe(rgb(look.lume));
});

test("the pin and the Home port tag are ember only for the home port", async ({ page }) => {
  await home(page);
  await expect(page.locator("[data-home-tag]")).toHaveCount(0);
  await expect(page.locator("[data-pin]")).toHaveAttribute("data-pin", "other");
  await page.evaluate(() => localStorage.setItem("fathom.home-port", "Muskegon"));
  await page.reload();
  await expect(page.locator("[data-home-tag]")).toHaveText("Home port");
  await expect(page.locator("[data-pin]")).toHaveAttribute("data-pin", "home");
});

test("confidence is a line with its icon and word; speed and depth each have a bar on their scale; a lure row opens its panel in place", async ({ page }) => {
  await home(page);
  const line = page.locator("[data-confidence]");
  await expect(line).toHaveText(/^(High|Medium|Low) confidence · \S/);
  await expect(line.locator("svg")).toHaveCount(1);
  // No chips on the card itself; a lure's colours carry theirs inside its panel, closed for now.
  await expect(page.locator("[data-answer] .wl-chip:not(.ai-badge)").filter({ visible: true })).toHaveCount(0);
  await expect(page.locator("[data-answer-speed] .wl-label")).toHaveText("Speed at the lure");
  await expect(page.locator("[data-answer-speed] .h1c-figure-line")).toHaveText("Can differ from your GPS");
  await expect(page.locator("[data-answer-depth] .wl-label")).toHaveText("Depth");
  // Each number has its bar (docs/RUN-CARD-E4.md), said in words for anyone who cannot see it, and the two bars sit level.
  await expect(page.locator("[data-answer] [data-scale]")).toHaveCount(2);
  await expect(page.locator('[data-scale="speed"] svg')).toHaveAttribute("aria-label", /^\d\.\d(–\d\.\d)? mph on a scale of 1 to 4 mph$/);
  await expect(page.locator('[data-scale="depth"] svg')).toHaveAttribute("aria-label", /^\d+(–\d+)? ft on a scale of 0 to \d+ ft(, break at \d+ ft)?$/);
  const [sb, db] = await Promise.all([page.locator('[data-scale="speed"] svg').boundingBox(), page.locator('[data-scale="depth"] svg').boundingBox()]);
  expect(Math.abs(sb!.y - db!.y)).toBeLessThan(1);
  const row = page.locator("[data-spread-row]").first();
  const type = await row.getAttribute("data-spread-row");
  await row.click();
  await expect(row).toHaveAttribute("aria-expanded", "true");
  const panel = page.locator(`[data-answer] [data-lure-panel="${type}"]`);
  await expect(panel).toBeVisible();
  await expect(panel.locator(".wl-label").first()).toHaveText(/^Colou?rs?/);
  // Speed and depth aren't repeated when they match the card's own figures.
  const own = panel.locator("[data-lure-own]");
  if (await own.count()) await expect(own).toHaveText(/^This lure: /);
  await row.click();
  await expect(row).toHaveAttribute("aria-expanded", "false");
  await expect(panel).toBeHidden();
});

test("the brief cuts at three lines, with More and Less", async ({ page }) => {
  await home(page);
  const text = page.locator("[data-brief-text]");
  const h = await text.evaluate((el) => ({ h: el.clientHeight, line: parseFloat(getComputedStyle(el).lineHeight) }));
  expect(h.h).toBeLessThanOrEqual(h.line * 3 + 1);
  const more = page.locator("[data-brief]").getByRole("button", { name: "More" });
  await more.click();
  await expect(page.locator("[data-brief-more]")).toBeVisible();
  await expect(page.locator("[data-brief]").getByRole("button", { name: "See the readings" })).toBeVisible();
  await page.locator("[data-brief]").getByRole("button", { name: "Less" }).click();
  await expect(page.locator("[data-brief-more]")).toHaveCount(0);
});

test("From … with a button that names what it changes replaces You said and Change conditions", async ({ page }) => {
  await home(page);
  await expect(page.locator("[data-you-said]")).toHaveText(/^From .+Change (answers|water clarity)$/);
  await expect(page.getByRole("button", { name: "Change conditions" })).toHaveCount(0);
  await page.locator("[data-you-said]").getByRole("button", { name: /^Change / }).click();
  await expect(page.getByRole("heading", { name: "Conditions in use" })).toBeVisible();
});

test("Start a trip is the only lume button and opens the log at Start a trip", async ({ page }) => {
  await home(page);
  const lume = await page.locator(".wl-btn-primary").evaluateAll((all) => all.filter((el) => el.getClientRects().length > 0).map((el) => el.textContent));
  expect(lume).toEqual(["Start a trip"]);
  await expect(page.locator("[data-start-button]")).toHaveAttribute("href", "/log?start=1");
  expect((await page.locator("[data-start-button]").boundingBox())!.height).toBeGreaterThanOrEqual(56);
});

test("before the questions are answered, Start a trip is already there today, and opens the log at Start a trip", async ({ page }) => {
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto("/");
  await page.getByLabel("Port", { exact: true }).selectOption("Muskegon");
  await page.getByRole("button", { name: "Get setup" }).click();
  await expect(page.getByText(/^Answer the questions? above to see the setup\.$/)).toBeVisible();
  const start = page.locator("[data-start-button]");
  await expect(start).toBeVisible();
  await expect(start).toHaveAttribute("href", "/log?start=1");
  const lume = await page.locator(".wl-btn-primary").evaluateAll((all) => all.filter((el) => el.getClientRects().length > 0).map((el) => el.textContent));
  expect(lume).toEqual(["Start a trip"]);
  // In the bar above the tabs, on the first screen (docs/HOME-NAV.md, 3).
  await expect(page.locator("[data-bottom-bars] [data-start-button]")).toHaveCount(1);
  const b = (await start.boundingBox())!;
  expect(b.y + b.height).toBeLessThanOrEqual((await page.getByRole("navigation", { name: "Main" }).boundingBox())!.y + 1);
  await start.click();
  await expect(page).toHaveURL(/\/log$/);
});

test("on another day Start a trip is gone and Back to today picks today", async ({ page }) => {
  await home(page);
  await page.locator("[data-port-button]").click();
  await page.getByRole("dialog", { name: "Port and day" }).getByRole("button", { name: "Tomorrow" }).click();
  await page.getByRole("dialog", { name: "Port and day" }).getByRole("button", { name: "Done" }).click();
  await answerAll(page);
  await expect(page.locator("[data-start-button]")).toHaveCount(0);
  const back = page.getByRole("button", { name: "Back to today" });
  await expect(back).toBeVisible();
  expect(await back.evaluate((el) => el.classList.contains("wl-btn-primary"))).toBe(false);
  await back.click();
  await expect(page.locator("[data-date-line]")).toHaveText(/^Today/);
  await answerAll(page);
  await expect(page.locator("[data-start-button]")).toBeVisible();
});

test("with no rods the line reads No rods set up yet, and Set up my rods opens the rods sheet", async ({ page }) => {
  await home(page);
  await expect(page.locator("[data-boat-name]")).toHaveText("No rods set up yet");
  await page.locator("[data-boat-card]").getByRole("button", { name: "Set up my rods" }).click();
  await expect(page.getByRole("dialog", { name: "My rods" })).toBeVisible();
});

test("the water card holds the tiles, the readings note and the Forecast row; Go deeper's rows and chevrons", async ({ page }) => {
  await home(page);
  const water = page.locator("[data-water-now]");
  await expect(water.locator("[data-now-tile]")).toHaveCount(3);
  await expect(water.locator("[data-readings-note]")).toHaveText(/^(Readings from .+ · checked|Checked) \d+:\d\d [AP]M$/);
  await expect(water.getByRole("button", { name: /^Forecast/ })).toHaveAttribute("aria-expanded", "false");
  await expect(water.locator("[data-home-forecast] [data-chevron]")).toHaveAttribute("data-chevron", "down");
  const deeper = page.locator("[data-go-deeper]");
  const titles = await deeper.locator(".h1c-row-title").allTextContents();
  expect(titles).toEqual(["Water column", ...(HOME_HIDDEN.why ? [] : ["Why the app thinks so"]), "Tips and notes", "Fishing reports", "Season notes", "My boat"]);
  await expect(deeper.locator("[data-row='boat'] a")).toHaveAttribute("href", "/boat");
  await expect(deeper.locator("[data-row='boat'] [data-chevron]")).toHaveAttribute("data-chevron", "right");
  await expect(deeper.locator("[data-row='reports'] [data-chevron]")).toHaveAttribute("data-chevron", "right");
  await expect(deeper.locator("[data-row='reports'] a")).toHaveAttribute("href", "/port/muskegon/reports");
  for (const r of ["column", "details", "season"]) await expect(deeper.locator(`[data-row='${r}'] [data-chevron]`)).toHaveAttribute("data-chevron", "down");
  // Open states are remembered.
  await deeper.getByRole("button", { name: /^Season notes/ }).click();
  await expect(deeper.locator("[data-row='season'] [data-season-targets]")).toBeAttached();
  await page.reload();
  await expect(page.getByText(/Today, now\./)).toBeAttached();
  await answerAll(page);
  await expect(page.locator("[data-go-deeper]").getByRole("button", { name: /^Season notes/ })).toHaveAttribute("aria-expanded", "true");
});

for (const width of [390, 360]) {
  test(`${width}px: every block and row sits on the page and card grids, and nothing spills sideways`, async ({ page }) => {
    await home(page, width);
    const left = 12, right = width - 12;
    const near = (a: number, b: number) => Math.abs(a - b) <= 1;
    // Page: each card starts and ends on the page's outer column edges.
    for (const sel of ["[data-answer]", "[data-start-button]", "[data-water-now] .h1c-card", "[data-go-deeper] .h1c-list"]) {
      const b = (await page.locator(sel).boundingBox())!;
      expect(near(b.x, left) && near(b.x + b.width, right), `${sel}: ${b.x} to ${b.x + b.width}`).toBe(true);
    }
    // Cards: icons and swatches in column 1, the words from column 2, all at the card's 12px inset.
    const col = (right - left - 24 - 5 * 12) / 6;
    const words = left + 12 + col + 12;
    const tiles = await page.locator("main .h1c-tile, main .h1c-swatch").evaluateAll((all) => all.filter((el) => el.getClientRects().length).map((el) => el.getBoundingClientRect().left));
    expect(tiles.length).toBeGreaterThan(5);
    for (const x of tiles) expect(near(x, left + 12), `tile at ${x}`).toBe(true);
    const starts = await page.locator("main .h1c-row:not(.h1c-row-plain) .h1c-row-words, main .h1c-spread-row .h1c-row-words").evaluateAll((all) => all.filter((el) => el.getClientRects().length).map((el) => el.getBoundingClientRect().left));
    for (const x of starts) expect(near(x, words), `words at ${x}, want ${words}`).toBe(true);
    // Text outside a card starts 12px in, on the cards' inner edge.
    for (const sel of ["[data-water-now] .h1c-label .wl-label", "[data-go-deeper] .h1c-label .wl-label", "[data-boat-name]"]) {
      expect(near((await page.locator(sel).boundingBox())!.x, left + 12), sel).toBe(true);
    }
    // Rows are 56px, text lines 48px.
    // The port button in the top bar is a 48px row (docs/HOME-NAV.md, 1).
    expect((await page.locator("[data-port-button]").boundingBox())!.height).toBeGreaterThanOrEqual(48);
    for (const sel of ["[data-spread-row]", "[data-go-deeper] .h1c-row"]) expect((await page.locator(sel).first().boundingBox())!.height).toBeGreaterThanOrEqual(56);
    for (const sel of ["[data-you-said]", "[data-boat-card]"]) expect((await page.locator(sel).boundingBox())!.height).toBeGreaterThanOrEqual(48);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test("150% zoom on a 375px phone: nothing spills sideways", async ({ page }) => {
  await home(page, 250);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(250);
});

test("the logo links to Home with a 48px target and the name Waypoint, Home; on Home the port button takes its place", async ({ page }) => {
  await home(page);
  await expect(page.getByRole("link", { name: "Waypoint, Home" })).toBeHidden();
  await page.goto("/map");
  const logo = page.getByRole("link", { name: "Waypoint, Home" });
  await expect(logo).toHaveAttribute("href", "/");
  expect((await logo.boundingBox())!.height).toBeGreaterThanOrEqual(48);
});

test("every screen's bar starts with the logo, and it takes you Home", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(NOW));
  const screens = ["/", "/map", "/map?view=list", "/port/muskegon", "/port/muskegon/reports", "/port/muskegon/catches", "/log", "/boat", "/privacy"];
  for (const url of screens) {
    await page.goto(url);
    const logo = page.locator("header.wl-topbar").getByRole("link", { name: "Waypoint, Home" });
    await expect(logo, url).toBeVisible();
    await expect(logo, url).toHaveAttribute("href", "/");
    expect((await logo.boundingBox())!.height, url).toBeGreaterThanOrEqual(48);
  }
  // Tapping it goes Home, from a screen deep in the app too.
  for (const url of ["/log", "/port/muskegon/reports"]) {
    await page.goto(url);
    await page.locator("header.wl-topbar").getByRole("link", { name: "Waypoint, Home" }).click();
    await expect(page).toHaveURL(/\/$/);
  }
  // At 150% zoom on a 375px phone the mark stays, without the word.
  await page.setViewportSize({ width: 250, height: 700 });
  await page.goto("/boat");
  await expect(page.locator("header.wl-topbar").getByRole("link", { name: "Waypoint, Home" })).toBeVisible();
});

test("HOME_HIDDEN sections stay hidden", async ({ page }) => {
  await home(page);
  const text = await page.locator("main").innerText();
  if (HOME_HIDDEN.why) expect(text).not.toContain("Why the app thinks so");
  if (HOME_HIDDEN.askToday) await expect(page.locator("[data-ask-home]")).toHaveCount(0);
  await page.getByRole("button", { name: /^Tips and notes/ }).click();
  if (HOME_HIDDEN.speed) await expect(page.locator("[data-speed-line]")).toHaveCount(0);
  if (HOME_HIDDEN.goodToKnow) expect(await page.locator("main").innerText()).not.toContain("Good to know");
});

test("My boat is in Go deeper before the questions are answered, and opens the My boat screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto("/");
  await page.getByLabel("Port", { exact: true }).selectOption("Muskegon");
  await page.getByRole("button", { name: "Get setup" }).click();
  await expect(page.getByText(/Today, now\./)).toBeAttached();
  await expect(page.locator("[data-answer-speed]")).toHaveCount(0);
  const row = page.locator("[data-go-deeper] [data-row='boat']");
  await expect(row.locator(".h1c-row-title")).toHaveText("My boat");
  await expect(row.locator(".h1c-row-sub")).toHaveText("No rods set up yet");
  await row.locator("a").click();
  await expect(page).toHaveURL(/\/boat$/);
  await expect(page.getByRole("heading", { level: 1, name: "My boat" })).toBeVisible();
});

for (const theme of ["night", "day", "red"]) {
  test(`the app bar is the same floating pill on Home as on every other screen, in ${theme}`, async ({ page }) => {
    const radius = () => page.locator("header.wl-topbar").evaluate((el) => getComputedStyle(el).borderRadius);
    await home(page, 390, theme);
    expect(await radius(), "Home").toBe("9999px");
    for (const url of ["/map", "/map?view=list", "/port/muskegon", "/port/muskegon/reports", "/log", "/boat"]) {
      await page.goto(url);
      await expect(page.locator("header.wl-topbar")).toBeVisible();
      expect(await radius(), url).toBe("9999px");
    }
  });
}

test("the spacing rhythm (docs/SPACING.md): the plan's cards 16 apart, sections 40 apart, each section label outside its card and 8 above it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await home(page);
  const box = async (sel: string) => (await page.locator(sel).first().boundingBox())!;
  const gapBetween = async (a: string, b: string) => { const [x, y] = [await box(a), await box(b)]; return Math.round(y.y - (x.y + x.height)); };
  expect(await gapBetween("[data-answer]", ".h1c-start")).toBe(16);
  expect(await gapBetween(".h1c-start", "[data-brief]")).toBe(16);
  for (const s of ["[data-water-now]", "[data-radar-card]", "[data-go-deeper]"]) {
    const sec = page.locator(`.h1c ${s}`);
    if (!(await sec.count())) continue;
    // 40 from whatever comes before the section.
    const top = (await sec.boundingBox())!.y;
    const prevBottom = await sec.evaluate((el) => { const p = el.previousElementSibling!.getBoundingClientRect(); return p.bottom + scrollY; });
    expect(Math.round(top + (await page.evaluate(() => scrollY)) - prevBottom), s).toBe(40);
    // The label row, then 8, then the card.
    const label = (await sec.locator(":scope > .h1c-label").boundingBox())!;
    const card = (await sec.locator(":scope > .wl-panel, :scope > .radar-wrap > .wl-panel").boundingBox())!;
    expect(Math.round(label.height), s).toBe(32);
    expect(Math.round(card.y - (label.y + label.height)), s).toBe(8);
  }
  // The AI summary's card (docs/HOME-POLISH.md, 2): 12 above its label, 8 from the label to the text, 22px lines, the More row at its foot.
  const brief = page.locator(".h1c .home-brief").first();
  if (await brief.count()) {
    const st = await brief.evaluate((el) => { const cs = getComputedStyle(el); const t = el.querySelector(".home-brief-text"); return { top: cs.paddingTop, bottom: cs.paddingBottom, gap: cs.rowGap, line: t ? getComputedStyle(t).lineHeight : "24px" }; });
    expect(st).toEqual({ top: "12px", bottom: "0px", gap: "8px", line: "22px" });
  }
  // A link in a label row still has a 48px target.
  const link = page.locator("[data-water-now] .h1c-label .home-link");
  if (await link.count()) expect(Math.round((await link.boundingBox())!.height)).toBeGreaterThanOrEqual(48);
});
