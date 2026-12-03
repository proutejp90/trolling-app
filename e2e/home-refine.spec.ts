/**
 * Home, refined (docs/HOME-REFINE.md): one 6-column grid with 12px margins and gutters, three corner sizes,
 * colour only where it means something, and motion on what opens and closes. Fixtures and clock as in
 * quiz.spec.ts: autumn, 2026-10-14 14:00 UTC.
 */
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { screens } from "./screens";
import { HOME_HIDDEN } from "./hidden";

const NOW = "2026-10-14T14:00:00Z";
const THEMES = ["night", "day", "red"] as const;

async function home(page: Page, theme: string, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto("/");
  await page.getByLabel("Port").selectOption("Muskegon");
  await page.getByRole("button", { name: "Get setup" }).click();
  await expect(page.getByText(/Today, now\./)).toBeAttached();
  for (const [legend, option] of [["Water clarity", "Clear"], ["Sky", "Bright"], ["Wind", "Breezy or more"], ["What you know", "I know the break"]] as const) {
    const g = page.getByRole("group", { name: legend, exact: true });
    if (await g.count()) await g.getByText(option, { exact: true }).click();
  }
  if (await page.getByLabel("Break depth, in feet").count()) await page.getByLabel("Break depth, in feet").fill("60");
  await expect(page.locator("[data-answer-speed]")).toBeVisible();
  // Every answered question folds into You said; wait for the panels to finish closing (they fade, then close up).
  await expect(page.locator("[data-you-said]")).toBeVisible();
  await expect(page.locator(".m-disclosure:not([data-open]):not([hidden])")).toHaveCount(0);
}

type Box = { what: string; left: number; right: number; top: number };
const boxes = (page: Page, sel: string): Promise<Box[]> => page.locator(sel).evaluateAll((all) => all
  .filter((el) => { const b = el.getBoundingClientRect(); return b.width > 2 && b.height > 2 && getComputedStyle(el).visibility !== "hidden"; })
  .map((el) => { const b = el.getBoundingClientRect(); return { what: (el.getAttribute("aria-label") ?? el.getAttribute("data-strip") ?? el.className.toString() ?? el.tagName).slice(0, 60) || el.tagName, left: b.left, right: b.right, top: b.top }; }));
const near = (a: number, b: number) => Math.abs(a - b) <= 1;

for (const width of [390, 360]) {
  for (const theme of THEMES) {
    test(`${width}px, ${theme}: every top-level row spans the 6-column grid and splits on its column edges`, async ({ page }) => {
      await home(page, theme, width);
      const left = 12, right = width - 12;
      const col = (right - left - 5 * 12) / 6;
      const lefts = Array.from({ length: 6 }, (_, i) => left + i * (col + 12)), rights = lefts.map((l) => l + col);
      // The app bar and every row of Home, the phone result's rows included.
      const rows = [...await boxes(page, ".wl-topbar"), ...await boxes(page, "main > .home-top > :not([data-phone-result]):not(.sr-only):not([role='status']), [data-phone-result] > :not(.sr-only)")];
      expect(rows.length).toBeGreaterThan(8);
      expect(rows.filter((r) => !near(r.left, left) || !near(r.right, right)).map((r) => `${r.what}: ${r.left.toFixed(1)} to ${r.right.toFixed(1)}`)).toEqual([]);
      // Day strip: six buttons, one a column.
      const days = await boxes(page, "[data-strip] .wl-day");
      expect(days).toHaveLength(6);
      days.forEach((d, i) => { expect(near(d.left, lefts[i]!), `day ${i} left`).toBe(true); expect(near(d.right, rights[i]!), `day ${i} right`).toBe(true); });
      // Fishing for and the now tiles: three a row, two columns each.
      for (const sel of ["[data-target-picker] [role='radio']", "[data-water-now] [data-now-tile]"]) {
        const three = await boxes(page, sel);
        expect(three, sel).toHaveLength(3);
        three.forEach((b, i) => { expect(near(b.left, lefts[i * 2]!), `${sel} ${i} left`).toBe(true); expect(near(b.right, rights[i * 2 + 1]!), `${sel} ${i} right`).toBe(true); });
      }
      // Speed and depth split on the card's centre line.
      const card = (await page.locator("[data-answer]").boundingBox())!, depth = (await page.locator("[data-answer-depth]").boundingBox())!;
      expect(near(depth.x, card.x + card.width / 2)).toBe(true);
      // Inside a card, text starts 16px in; a label outside starts at the margin.
      const label = (await page.locator("[data-answer-speed] .wl-label").boundingBox())!;
      expect(near(label.x, card.x + 16)).toBe(true);
      const outside = (await page.locator("[data-water-now] > div > .wl-label").boundingBox())!;
      expect(near(outside.x, left)).toBe(true);
      if (width === 390) await screens(page, `home-refine-${theme}`, [390]);
    });
  }
}

test("only three corner sizes on Home: 16, 12 and 8, and full round only on a status dot", async ({ page }) => {
  await home(page, "night", 390);
  const odd = await page.locator(".wl-topbar, .wl-topbar *, .home-top, .home-top *").evaluateAll((all) => all.flatMap((el) => {
    const b = el.getBoundingClientRect();
    if (b.width < 1 || b.height < 1) return [];
    const r = parseFloat(getComputedStyle(el).borderTopLeftRadius) || parseFloat(getComputedStyle(el).borderBottomLeftRadius);
    if (!r) return [];
    const dot = b.width <= 12 && b.height <= 12 && r >= Math.min(b.width, b.height) / 2;
    // The speed and depth scale bars are 6px tall with 3px corners, as section 4.7 draws them.
    const bar = r === 3 && b.height <= 6 && el.closest(".home-scale");
    return [16, 12, 8, 2].includes(r) || dot || bar ? [] : [`${el.tagName.toLowerCase()}.${el.className.toString().split(" ").slice(0, 3).join(".")}: ${r}px`];
  }));
  expect([...new Set(odd)]).toEqual([]);
});

test("colour carries meaning only: neutral tiles and chips, ink numbers; the speed half is lume and the depth half sonar", async ({ page }) => {
  await home(page, "night", 390);
  // No status tone on a chip but the confidence chip and a stale freshness chip.
  const toned = await page.locator(".home-top :is(.wl-chip-lume, .wl-chip-sonar, .wl-chip-ember, .wl-chip-warn, .wl-chip-alert)").evaluateAll((all) => all.filter((el) => el.getClientRects().length > 0).map((el) => el.closest("[data-answer]") ? "confidence" : el.closest("[data-fresh]") || el.matches("[data-fresh]") ? "fresh" : el.textContent));
  expect(toned.filter((t) => t !== "confidence" && t !== "fresh")).toEqual([]);
  // Tiles have no tint and no coloured edge; numbers are ink.
  const ink = await page.evaluate(() => getComputedStyle(document.body).getPropertyValue("--ink").trim());
  const probe = await page.evaluate((c) => { const d = document.createElement("div"); d.style.color = c; document.body.append(d); const v = getComputedStyle(d).color; d.remove(); return v; }, ink);
  const numbers = await page.locator(".home-top .wl-num:not(.wl-day .wl-num):not(.home-big .wl-num)").evaluateAll((all) => all.map((el) => getComputedStyle(el).color));
  expect(numbers.length).toBeGreaterThan(4);
  expect([...new Set(numbers)]).toEqual([probe]);
  const edges = await page.locator(".home-now-tile, .home-top .wl-chip:not([class*='wl-chip-'])").evaluateAll((all) => all.map((el) => getComputedStyle(el).borderTopColor));
  for (const e of edges) expect(e, "a tile or chip edge").not.toMatch(/rgb\(198, 255, 61\)|rgb\(58, 214, 255\)|rgb\(255, 106, 26\)/);
  // Fishing for: the chosen option has a lume edge and a check, ink text, no lume fill.
  const chosen = page.locator("[data-target-picker] [aria-checked='true']");
  await expect(chosen.locator("svg")).toHaveCount(1);
  await expect(chosen.locator(".fish-square")).toHaveCount(0); // the check takes its place, so the name fits
  expect(await chosen.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe("rgb(198, 255, 61)");
  // One lume fill on the screen: the selected day.
  const fills = await page.locator(".home-top *").evaluateAll((all) => all.filter((el) => el.getClientRects().length > 0 && getComputedStyle(el).backgroundColor === "rgb(198, 255, 61)").map((el) => el.className.toString()));
  expect(fills.filter((c) => !/wl-day|home-scale-band/.test(c))).toEqual([]);
  // The one exception (4.7): speed carries a lume tint, number and band; depth the same in sonar.
  const colourOf = (name: string) => page.evaluate((n) => { const d = document.createElement("div"); d.style.color = `var(${n})`; document.querySelector(".home-top")!.append(d); const v = getComputedStyle(d).color; d.remove(); return v; }, name);
  for (const [half, text, tint] of [["[data-answer-speed]", "--on-glass-lume-text", "lume"], ["[data-answer-depth]", "--on-glass-sonar", "sonar"]] as const) {
    const want = await colourOf(text);
    expect(await page.locator(`${half} .home-big-num`).evaluate((el) => getComputedStyle(el).color), `${half} number`).toBe(want);
    expect(await page.locator(`${half} .home-scale-band`).evaluate((el) => getComputedStyle(el).backgroundColor), `${half} band`).toBe(want);
    const bg = await page.locator(half).evaluate((el) => getComputedStyle(el).backgroundImage);
    expect(bg, `${half} tint`).toMatch(/linear-gradient/);
    // The browser reports the tint as color(srgb r g b / a), 0 to 1: compare it with the token's rgb.
    const want255 = (await colourOf(`--${tint}`)).match(/\d+/g)!.slice(0, 3).map(Number);
    const stop = bg.match(/color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/);
    expect(stop, `${half} tint stop`).not.toBeNull();
    stop!.slice(1, 4).map((v) => Number(v) * 255).forEach((v, i) => expect(Math.abs(v - want255[i]!), `${half} tint is ${tint}`).toBeLessThanOrEqual(1));
    expect(await page.locator(half).evaluate((el) => getComputedStyle(el).borderTopColor + getComputedStyle(el).borderTopWidth)).not.toMatch(/198, 255, 61|58, 214, 255/);
  }
});

test("no Targets line under Fishing for; the scale bars are hidden from screen readers and sit where the numbers put them", async ({ page }) => {
  await home(page, "night", 390);
  // The selected Fishing for button already says the fish (docs/MOBILE-POLISH.md, 2).
  await expect(page.locator("[data-home-targets]")).toHaveCount(0);
  // The sentence for screen readers is still in the season row.
  await expect(page.getByRole("region", { name: "Season" }).locator("[data-season-targets]")).toHaveText("Chinook");
  // The scale bars are hidden from screen readers; the range and the line say it all.
  await expect(page.locator(".home-scale")).toHaveCount(2);
  for (const bar of await page.locator(".home-scale").all()) await expect(bar).toHaveAttribute("aria-hidden", "true");
  await expect(page.locator("[data-answer-speed] .home-big-sub")).toHaveText("At the lure");
  await expect(page.locator("[data-answer-speed] .home-scale-ends")).toHaveText("1 mph4 mph");
  await expect(page.locator("[data-answer-depth] .home-scale-ends")).toHaveText(/^Surface\d+ ft$/);
  // Each band starts and ends where its range sits on its scale, within 1px.
  for (const [half, lo] of [["[data-answer-speed]", 1], ["[data-answer-depth]", 0]] as const) {
    const nums = (await page.locator(`${half} .home-big-num`).textContent())!.match(/\d+(\.\d+)?/g)!.map(Number);
    const [min, max] = [nums[0]!, nums[1] ?? nums[0]!];
    const hi = half === "[data-answer-speed]" ? 4 : Number((await page.locator(`${half} .home-scale-ends span`).last().textContent())!.replace(/\D/g, ""));
    const track = (await page.locator(`${half} .home-scale-track`).boundingBox())!, band = (await page.locator(`${half} .home-scale-band`).boundingBox())!;
    const at = (v: number) => track.x + (Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo) * track.width;
    expect(Math.abs(band.x - at(min)), `${half} band start`).toBeLessThanOrEqual(1);
    if (max > min) expect(Math.abs(band.x + band.width - at(max)), `${half} band end`).toBeLessThanOrEqual(1);
  }
  // The line under the depth restates the break or the water; with neither, it is left out.
  for (const sub of await page.locator("[data-answer-depth] .home-big-sub").all()) await expect(sub).toHaveText(/^(Above|Below|Across) the \d+ ft break$|^\d+ ft of water$/);
  await expect(page.locator("[data-answer-meta] li").first()).toHaveText(/^\d+ lines?$/);
  // Each spread row is still a button, 64px or more, with its line count.
  for (const r of await page.locator("[data-spread-row]").all()) expect((await r.boundingBox())!.height).toBeGreaterThanOrEqual(64);
  await expect(page.locator("[data-spread-row]").first().locator(".home-spread-count")).toHaveText(/^\d+lines?$/);
});

test.describe("the Forecast on Home", () => {
  let db: pg.Client;
  // A day of forecast hours for Muskegon, so the hour strip has cards; removed afterwards.
  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/conditions" });
    await db.connect();
    await db.query(
      `insert into public.forecasts (port_id, valid_at, fetched_at, sky_cover_pct, precip_pct, air_temp_c, wind_dir_deg, wind_speed_ms)
       select p.id, timestamptz '2026-10-14T04:00:00Z' + (h || ' hours')::interval, '2026-10-14T13:30:00Z', 20 + h, h, 10, 225, 4 + h / 10.0
       from public.ports p, generate_series(0, 23) h where p.name = 'Muskegon' on conflict (port_id, valid_at) do nothing`);
  });
  test.afterAll(async () => {
    await db.query("delete from public.forecasts f using public.ports p where f.port_id = p.id and p.name = 'Muskegon' and f.fetched_at = '2026-10-14T13:30:00Z'");
    await db.end();
  });
for (const width of [390, 360]) {
  test(`${width}px: the Forecast's hour strip scrolls sideways in one row, and no Fishing for name is cut off`, async ({ page }) => {
    await home(page, "night", width);
    // The day strip's six-button grid is the day strip's alone.
    const head = page.getByRole("button", { name: /^Forecast/ });
    if ((await head.getAttribute("aria-expanded")) === "false") await head.click();
    const strip = page.locator(".wl-hours").first();
    await expect(strip).toBeVisible();
    const s = await strip.evaluate((el) => ({ ov: getComputedStyle(el).overflowX, display: getComputedStyle(el).display, wide: el.scrollWidth > el.clientWidth + 1, tops: [...new Set([...el.children].map((c) => Math.round(c.getBoundingClientRect().top)))].length }));
    expect(s).toEqual({ ov: "auto", display: "flex", wide: true, tops: 1 });
    // It can be scrolled, and the page itself never scrolls sideways.
    await strip.evaluate((el) => { el.scrollLeft = 200; });
    expect(await strip.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    for (const name of await page.locator(".target-name").all()) expect(await name.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), await name.textContent() ?? "").toBe(true);
  });
}
});

test("what opens and closes moves: a panel grows in and shrinks out, and is gone when closed", async ({ page }) => {
  await home(page, "night", 390);
  const head = page.getByRole("button", { name: /^Water column/ });
  const body = page.locator(`#${await head.getAttribute("aria-controls")}`);
  await expect(body).toBeHidden();
  await head.click();
  await expect(body).toHaveAttribute("data-open", "");
  await expect(body).toBeVisible();
  expect(await body.evaluate((el) => getComputedStyle(el).transitionProperty)).toMatch(/grid-template-rows/);
  // Open, the panel's contents keep to its width: no strip or chart is laid out wider than the card.
  expect(await body.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await head.click();
  await expect(body).toBeHidden();
  // The port picker slides open and away.
  await page.locator("[data-port-button]").click();
  await expect(page.getByLabel("Port")).toBeVisible();
  await page.locator("[data-port-button]").click();
  await expect(page.getByLabel("Port")).toHaveCount(0);
});

test("with reduced motion nothing moves", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await home(page, "night", 390);
  const head = page.getByRole("button", { name: /^Water column/ });
  await head.click();
  const body = page.locator(`#${await head.getAttribute("aria-controls")}`);
  expect(await body.evaluate((el) => getComputedStyle(el).transitionDuration)).toMatch(/^0s/);
});

/**
 * Home's details (docs/HOME-DETAILS.md): Why the app thinks so grouped by evidence, Why this setup against the spread,
 * one tip at a time, and Good to know as today, then always.
 */
async function details(page: Page, theme: string, width: number) {
  await home(page, theme, width);
  if (!HOME_HIDDEN.why) await page.getByRole("button", { name: /Why the app thinks so/ }).click();
  await page.getByRole("button", { name: /Lure details/ }).click();
  await expect(page.locator(HOME_HIDDEN.goodToKnow ? "[data-tips]" : "[data-good-to-know]")).toBeVisible();
  await page.waitForTimeout(400);
}
/** Each child's left edge is on one of its grid's six column edges (12px gutters). */
const offGrid = (page: Page, grid: string) => page.locator(grid).evaluateAll((all) => all.flatMap((g) => {
  const box = g.getBoundingClientRect(), cs = getComputedStyle(g), left = box.left + parseFloat(cs.paddingLeft), width = box.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const col = (width - 5 * 12) / 6, edges = Array.from({ length: 6 }, (_, k) => left + k * (col + 12));
  return [...g.children].map((c) => c.getBoundingClientRect()).filter((b) => b.width > 2).filter((b) => !edges.some((e) => Math.abs(e - b.left) <= 1)).map((b) => `${grid}: ${Math.round(b.left)}`);
}));

test.describe("Home details", () => {
  for (const width of [390, 360]) {
    test(`${width}px: every cell starts on a column edge, corners are 16, 12, 8 or 2, and every control is 48px`, async ({ page }) => {
      await details(page, "night", width);
      for (const grid of [".hd-legend", ".hd-tiles", ".hd-actions", ".hd-works", ".hd-apart-row"]) expect(await offGrid(page, grid), grid).toEqual([]);
      const scope = "[data-panel=why], [data-setup-why], [data-tips], [data-good-to-know]";
      const radii = await page.locator(scope).evaluateAll((roots) => [...new Set(roots.flatMap((r) => [r, ...r.querySelectorAll("*")]).map((el) => getComputedStyle(el).borderTopLeftRadius))]);
      // A dot or a chip's pill is fully round; everything else is one of the four sizes.
      for (const r of radii) expect(["0px", "16px", "12px", "8px", "2px"].includes(r) || parseFloat(r) >= 999 || /%$/.test(r), r).toBe(true);
      const small = await page.locator(scope).evaluateAll((roots) => roots.flatMap((r) => [...r.querySelectorAll("button, summary, a, [role=tab]")])
        .map((el) => ({ what: el.textContent!.trim().slice(0, 30), h: el.getBoundingClientRect().height })).filter((x) => x.h > 0 && x.h < 48 && !/^(Science|Reports|Lore|Experience|Your log)$/.test(x.what)));
      expect(small).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    });
  }

  test("Why the app thinks so: each reason once, under its first tag; the bar's segments are the evidence counts; the tiles are the inputs", async ({ page }) => {
    test.skip(HOME_HIDDEN.why, "Why the app thinks so is hidden on Home for now");
    await details(page, "night", 390);
    const why = page.locator("[data-panel=why]");
    const rows = await why.locator("[data-reason]").evaluateAll((all) => all.map((li) => ({ text: li.getAttribute("data-reason")!, group: li.closest("[data-group]")!.getAttribute("data-group")! })));
    expect(rows.length).toBeGreaterThan(2);
    expect(new Set(rows.map((r) => r.text)).size).toBe(rows.length);
    // The group order is research first.
    const order = ["science", "reports", "lore", "your_log"];
    const groups = await why.locator("[data-group]").evaluateAll((all) => all.map((g) => g.getAttribute("data-group")!));
    expect(groups).toEqual([...groups].sort((a, b) => order.indexOf(a) - order.indexOf(b)));
    // Segments: one per kind with reasons, length by count; the legend says the same in words.
    const seg = await why.locator(".hd-stack > span").evaluateAll((all) => all.map((s) => ({ kind: s.getAttribute("data-kind"), grow: Number((s as HTMLElement).style.flexGrow) })));
    const legend = await why.locator(".hd-legend .sr-only").allTextContents();
    expect(legend.map((t) => Number(/, (\d+) of/.exec(t)![1]))).toEqual(seg.map((s) => s.grow));
    expect(seg.every((s) => s.grow > 0)).toBe(true);
    const total = Number(/^(\d+) reasons?$/.exec((await why.locator(".hd-rest .hd-head-row .wl-label").nth(1).textContent())!)![1]);
    expect(total).toBe(rows.length);
    // The tiles: one per input, the same words as the chips. Nobody is signed in here, so nothing is said about a log.
    await expect(why.locator("[data-basis-text]")).toHaveText([/^Water/, /^Sky/, /^Wind/, /^Clarity/, /^Depth/]);
    await expect(why.locator("[data-basis='Your log']")).toHaveCount(0);
  });

  test("Why this setup: own reasons against the spread, this card alone in lume, and Show and Hide by tap and keyboard", async ({ page }) => {
    await details(page, "night", 390);
    const card = page.locator("[data-setup-why][open]").first();
    await expect(card.locator(".hd-why-count")).toHaveText(/^\d+ of its own$/);
    const here = card.locator(".hd-apart-row[data-here]");
    await expect(here).toHaveCount(1);
    const lume = await page.evaluate(() => { const d = document.createElement("i"); d.style.color = "var(--lume)"; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; });
    const bars = await card.locator(".hd-apart-bar").evaluateAll((all) => all.map((b) => ({ here: Boolean(b.closest("[data-here]")), bg: getComputedStyle(b).backgroundColor })));
    for (const b of bars) expect(b.bg === lume, JSON.stringify(b)).toBe(b.here);
    await expect(here.locator(".hd-this-card")).toHaveCount(1);
    const show = card.getByRole("button", { name: "Show" });
    if (await show.count()) {
      const n = Number(/^(\d+) more/.exec((await card.locator(".hd-shared-line").textContent())!)![1]);
      await show.click();
      await expect(card.getByRole("button", { name: "Hide" })).toHaveAttribute("aria-expanded", "true");
      await expect(card.locator("[data-shared] [data-reason]")).toHaveCount(n);
      // It points at Why the app thinks so only while that panel is on Home.
      await expect(card.getByText("All of them are also in Why the app thinks so.")).toHaveCount(HOME_HIDDEN.why ? 0 : 1);
      await card.getByRole("button", { name: "Hide" }).focus();
      await page.keyboard.press("Enter");
      await expect(card.locator("[data-shared] [data-reason]")).toHaveCount(0);
      await page.keyboard.press("Space");
      await expect(card.locator("[data-shared] [data-reason]")).toHaveCount(n);
    }
  });

  test("tips: one card each with its own rule's tags, a topic for every tip, topic buttons and arrow keys move between them", async ({ page }) => {
    await details(page, "night", 390);
    const deck = page.locator("[data-tips]");
    const cards = deck.locator(".hd-tip");
    const n = await cards.count();
    expect(n).toBeGreaterThan(1);
    await expect(deck.locator(".hd-panel-head")).toContainText(`Swipe through ${n} tips`);
    for (const t of await deck.locator(".hd-tip-topic").allTextContents()) expect(t).not.toBe("Tip");
    // The same single tag on every tip sits once in the head; otherwise each card carries its own.
    const headTag = await deck.locator(".hd-panel-head .wl-chip").count();
    expect(headTag + (await deck.locator(".hd-tip-tags").count() ? 1 : 0)).toBe(1);
    const tabs = deck.getByRole("tab");
    await expect(tabs).toHaveCount(n);
    await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
    await tabs.nth(1).click();
    await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
    await expect(cards.nth(1)).toHaveAttribute("data-current", "");
    await page.keyboard.press("ArrowLeft");
    await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
    await expect(tabs.first()).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(tabs.nth(1)).toBeFocused();
    // Only the current card is lume.
    await expect(deck.locator(".hd-tip[data-current]")).toHaveCount(1);
  });

  test("tips: with reduced motion a jump does not slide", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await details(page, "night", 390);
    const deck = page.locator("[data-tips]");
    await deck.getByRole("tab").nth(1).click();
    // No smooth scroll: the strip is at the card on the very next frame.
    const at = await deck.locator(".hd-tips").evaluate((el) => new Promise<{ left: number; want: number }>((r) => requestAnimationFrame(() => r({ left: el.scrollLeft, want: Math.min((el.children[1] as HTMLElement).offsetLeft, el.scrollWidth - el.clientWidth) }))));
    expect(at.want).toBeGreaterThan(0);
    expect(Math.abs(at.left - at.want)).toBeLessThanOrEqual(2);
  });

  test("Good to know: the report gap only under Today, the four standing lines with their leads, and the footer last", async ({ page }) => {
    test.skip(HOME_HIDDEN.goodToKnow, "Good to know is hidden on Home for now");
    await details(page, "night", 390);
    const gtk = page.locator("[data-good-to-know]");
    await expect(gtk.locator("[data-standing] .hd-work-lead")).toHaveText(["Speed at the lure", "Chinook only, April to October", "Color bands not measured here", "Experience, not research"]);
    const gap = gtk.locator("[data-today=gap]");
    if (await gap.count()) await expect(gap).toContainText("TodayNo recent DNR reportNo Michigan DNR fishing report for this port or its neighbors in the last 21 days.", { ignoreCase: true });
    const today = await gtk.locator("[data-today]").count();
    await expect(gtk.locator(".hd-panel-head p")).toHaveText(`${today} for today, 4 always true`);
    const last = await gtk.evaluate((el) => (el.lastElementChild as HTMLElement).getAttribute("data-footer"));
    expect(last).toBe("");
    await expect(gtk.locator("[data-footer]")).toHaveText("A starting setup based on conditions, reports and angler experience.");
  });

  for (const theme of THEMES) {
    test(`${theme}: pictures of the four sections`, async ({ page }) => {
      await details(page, theme, 390);
      const dir = process.env.SHOT_DIR;
      if (!dir) return;
      for (const [name, sel] of [["why", "[data-panel=why]"], ["setup", "[data-setup-why]"], ["tips", "[data-tips]"], ["good-to-know", "[data-good-to-know]"]] as const) {
        if (!(await page.locator(sel).count())) continue; // a section hidden for now
        await page.locator(sel).first().screenshot({ path: `${dir}/home-details-${name}-390-${theme}.png` });
      }
    });
  }
});
