/**
 * Flows through Home, Conditions in use and Conditions.
 * The app runs on the autumn fixtures with the clock at 2026-10-14 14:00 UTC (10 a.m. at the ports),
 * so Muskegon's buoy last reported 20 minutes ago. The device clock is pinned to the same moment.
 */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { SEEN_SETUP } from "./seen-setup";
import pg from "pg";
import { screens } from "./screens";
import { contrastOver, groundUnder, rgb, style, token } from "./look";
import { HOME_HIDDEN } from "./hidden";

/** The phone Home's closed panels, less any hidden for now. */
const PANELS = ["Water column", ...(HOME_HIDDEN.why ? [] : ["Why the app thinks so"]), "Tips and notes", "Season notes"];

/** A Based on tile in Why the app thinks so, by the same words the chips used: "Water 60.3 °F · buoy". */
const basis = (page: Page, text: string) => page.locator(`[data-basis-text="${text}"]`);
/** Waits until nothing is mid-transition: panels done opening or closing, and every finite animation finished. */
async function rest(page: Page) {
  await expect(page.locator(".m-disclosure:not([data-open]):not([hidden])")).toHaveCount(0);
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => (a.effect as KeyframeEffect | null)?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => null))));
}

const NOW = "2026-10-14T14:00:00Z";
const TODAY = "2026-10-14";

/** Opens a port. A first visit has no port, so it is picked once; after that Home loads on its own. */
async function open(page: Page, port = "Muskegon") {
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto("/");
  await page.getByLabel("Port", { exact: true }).selectOption(port);
  await page.getByRole("button", { name: "Get setup" }).click();
  await expect(page.getByText(/Today, now\./)).toBeAttached();
}

/** The trip card's Port and day sheet (docs/HOME-H1C.md, 2), opened if it isn't. */
async function daySheet(page: Page) {
  const sheet = page.getByRole("dialog", { name: "Port and day" });
  if (!(await sheet.isVisible())) await page.locator("[data-port-button]").click();
  await expect(sheet).toBeVisible();
  return sheet;
}
async function closeSheet(page: Page) {
  const sheet = page.getByRole("dialog", { name: "Port and day" });
  await sheet.getByRole("button", { name: "Done" }).click();
  // Wait until it has gone, so the next open is a fresh one and not the sheet on its way out.
  await expect(sheet).toBeHidden();
}

/** Picks a day from the calendar in the Port and day sheet, then closes the sheet. */
async function pickDate(page: Page, date: string) {
  if (date === TODAY) return;
  const sheet = await daySheet(page);
  await sheet.getByRole("button", { name: "Another day" }).click();
  await sheet.getByLabel("Date").fill(date);
  await sheet.getByLabel("Date").blur();
  await closeSheet(page);
  await expect(page.getByRole("group", { name: "Time on the water" })).toBeVisible();
}

async function start(page: Page, date: string, port = "Muskegon") {
  await open(page, port);
  await pickDate(page, date);
}

/** Picks the fish the setup is for. The app pre-picks one by month: brown trout November to April, lake trout in May. */
const fishFor = (page: Page, label: "Chinook" | "Brown trout" | "Lake trout") => page.getByRole("radiogroup", { name: "Fishing for" }).getByRole("radio", { name: label }).click();

const group = (page: Page, name: string) => page.getByRole("group", { name, exact: true });
const choose = (page: Page, name: string, option: string) => group(page, name).getByText(option, { exact: true }).click();

/** Answers what the app asks on a day with no forecast: a daytime window, then clarity, sky and wind. */
async function answer(page: Page, opts: { where?: string; break?: string } = {}) {
  if (await group(page, "Time on the water").count()) await choose(page, "Time on the water", "Midday");
  await choose(page, "Water clarity", "Clear");
  await choose(page, "Sky", "Bright");
  if (await group(page, "Wind").count()) await choose(page, "Wind", "Breezy or more"); // today the buoy answers it
  if (opts.where) await choose(page, "Where are you fishing", opts.where);
  if (opts.break) {
    await choose(page, "What you know", "I know the break");
    await page.getByLabel("Break depth, in feet").fill(opts.break);
  }
}
/** With SHOT_DIR set, saves the spread's charts in Night, Day and Red light, for a pull request. */
async function shots(page: Page, name: string) {
  const dir = process.env.SHOT_DIR;
  if (!dir) return;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, 0));
  const now = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
  for (const theme of ["night", "day", "red"]) {
    await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
    await page.locator("section.wl-panel", { has: page.getByRole("group", { name: /^Lure depths against water temperature/ }) }).screenshot({ path: `${dir}/${name}-${theme}.png` });
  }
  await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t ?? "night"), now);
}
/** With SHOT_DIR set, saves one part of the page in Night, Day and Red light. */
async function themed(page: Page, name: string, part: Locator) {
  const dir = process.env.SHOT_DIR;
  if (!dir) return;
  const now = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
  for (const theme of ["night", "day", "red"]) {
    await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
    await part.screenshot({ path: `${dir}/${name}-${theme}.png` });
  }
  await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t ?? "night"), now);
}
/** Goes to Conditions in use, from the From row's Edit. */
async function changeConditions(page: Page) {
  // The From row's Edit (docs/HOME-H1C.md, 3.6) replaced You said's Edit and Change conditions.
  await page.locator("[data-you-said]").getByRole("button", { name: /^Change / }).click();
}
/** The answer is on screen: the Run this today card with its speed. The closed panels stay closed. */
const answerShown = (page: Page) => expect(page.locator("[data-answer-speed]")).toBeVisible();
/**
 * The answer is on screen, with the phone Home's closed panels opened, so a flow can read everything the result says.
 * The panels are remembered, so this happens once a visit.
 */
async function shown(page: Page) {
  await answerShown(page);
  for (const title of PANELS) {
    const head = page.getByRole("button", { name: new RegExp(`^${title}`) }).first();
    // Each panel grows open and moves the ones below it: wait for it before tapping the next.
    if ((await head.count()) && (await head.getAttribute("aria-expanded")) === "false") { await head.click(); await expect(head).toHaveAttribute("aria-expanded", "true"); await rest(page); }
  }  // The top lure's panel, opened in place under its row (docs/LURE-IN-PLACE.md).
  const row = page.locator("[data-spread-row]").first();
  if ((await row.count()) && (await row.getAttribute("aria-expanded")) === "false") { await row.click(); await expect(row).toHaveAttribute("aria-expanded", "true"); await rest(page); }
}
/** A folding section of the Conditions screen, by its title. Its header is a button holding the title and a summary line. */
const zone = (page: Page, title: string) => page.locator("section", { has: page.getByRole("heading", { name: new RegExp(`^${title}`), level: 2 }) });
const header = (page: Page, title: string) => zone(page, title).getByRole("button").first();
const unfold = async (page: Page, title: string) => { if ((await header(page, title).getAttribute("aria-expanded")) === "false") await header(page, title).click(); };
const miles = async (rows: Locator) => (await rows.allTextContents()).map((t) => Number(/([\d.]+) mi/.exec(t)![1]));

test.describe("recommendation flow", () => {
  for (const month of [4, 5, 6, 7, 8, 9, 10]) {
    test(`returns setups for month ${month}`, async ({ page }) => {
      await start(page, `2027-${String(month).padStart(2, "0")}-15`);
      // These are the Chinook rules' months. April and May open on a trout target, so Chinook is picked.
      await fishFor(page, "Chinook");
      await answer(page, { where: month === 8 ? "Offshore" : undefined });
      // June, September and October have no depth default: the app must ask before it answers.
      if ([6, 9, 10].includes(month)) {
        await expect(page.getByText("There is no depth default for this month")).toBeVisible();
        await expect(page.locator("[data-answer-speed]")).toHaveCount(0);
        await choose(page, "What you know", "I know the break");
        await page.getByLabel("Break depth, in feet").fill("45");
      }
      await shown(page);
      await expect(page.getByText("Speed at the lure", { exact: true }).first()).toBeVisible();
      expect(await page.getByRole("listitem").filter({ hasText: /spoon|plug|fly|Meat rig/i }).count()).toBeGreaterThan(0);
      if (!HOME_HIDDEN.goodToKnow) await expect(page.getByText("A starting setup based on conditions, reports and angler experience.")).toBeVisible();
    });
  }

  test("G34: with a port remembered, today's recommendation loads with no tap", async ({ page }) => {
    await open(page);
    await answer(page, { break: "60" });
    await shown(page);
    // A second visit: no port to pick, no button to press, and the water clarity is not asked again.
    await page.reload();
    await expect(page.getByRole("button", { name: "Get setup" })).toHaveCount(0);
    await expect(page.locator("[data-port-name]")).toHaveText("Muskegon");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Run this today");
    await expect(page.getByText(/^Today, now\. Checked \d+:\d\d AM\.( Readings from \d+:\d\d [AP]M\.)?$/)).toBeAttached();
    await expect((await daySheet(page)).getByRole("button", { name: "Today", exact: true })).toHaveAttribute("aria-pressed", "true");
    await closeSheet(page);
    await expect(group(page, "Water clarity")).toHaveCount(0);
    await expect(group(page, "Time on the water")).toHaveCount(0); // today is now
  });

  test("Muskegon today uses cached buoy data and shows its age", async ({ page }) => {
    await open(page);
    await expect(group(page, "Wind")).toHaveCount(0); // the buoy answers it
    await answer(page, { break: "60" });
    await shown(page);
    await expect(page.getByText("Low confidence")).toBeVisible();
    // The plan card's chips say what the setup is based on and how old the reading is.
    if (!HOME_HIDDEN.why) await expect(basis(page, "Water 60.3 °F · buoy")).toBeVisible();
    if (!HOME_HIDDEN.why) await expect(page.getByText("Buoy 20 min old")).toBeVisible();
    if (!HOME_HIDDEN.why) await expect(page.locator('[data-basis-text="Wind calm · buoy"], [data-basis-text="Wind breezy · buoy"]')).toBeVisible();
    if (!HOME_HIDDEN.why) await expect(basis(page, "Depth · your break")).toBeVisible();
    if (!HOME_HIDDEN.why) await expect(page.getByText("Depth comes from your break depth.").first()).toBeVisible();
    await expect(page.locator("[data-answer-depth]")).toContainText("60–80");

    await page.getByRole("button", { name: /^(Full|View) conditions$/ }).first().click();
    // Full conditions opens the Weather screen on Forecast (docs/WEATHER-RADAR.md, 2), with no questions asked.
    await expect(page).toHaveURL(/\/weather\?port=muskegon&side=forecast/);
    await expect(page.getByRole("heading", { level: 1, name: "Weather" })).toBeVisible();
    // Closed, the section still names the station the engine read and its reading.
    await expect(header(page, "Water stations")).toContainText("Muskegon Buoy, MI · 60.3 °F · used for water");
    await unfold(page, "Water stations");
    await expect(page.getByText("Muskegon Buoy, MI", { exact: true })).toBeVisible();
    // The station's row: its main reading is the trailing value, the rest is the line beneath.
    const buoy = page.getByRole("listitem").filter({ hasText: "Muskegon Buoy, MI" });
    await expect(buoy.getByText("60.3", { exact: true })).toBeVisible();
    await expect(buoy.getByText(/(Waves [\d.]+ ft · )?Wind [\d.]+ mph from [NSEW]{1,3} \(\d+°\)/)).toBeVisible();
    await expect(page.getByText("Used for water", { exact: true })).toBeVisible();
    await expect(page.getByText(/of \d+ hours from the north or east\.$/).first()).toBeVisible();
    await expect(page.getByText("No forecast covers that time.").first()).toBeVisible();
  });

  test("a trip weeks away falls back to month defaults and says so", async ({ page }) => {
    await start(page, "2027-08-15");
    await expect(page.getByText("Forecasts do not reach this date.").first()).toBeAttached();
    await answer(page, { where: "Offshore" });
    await shown(page);
    if (!HOME_HIDDEN.why) await expect(page.getByText(/^Forecasts do not reach \d+ days ahead\. Results use month defaults\.$/)).toBeVisible();
    // Golden scenario G11, through the whole stack.
    await expect(page.locator("[data-answer-speed]")).toContainText("2.0–2.2");
    await expect(page.locator("[data-answer-depth]")).toContainText("50–90");
    await expect(page.locator("[data-spread-row='flasher_fly']")).toContainText("Flasher and fly");
    await expect(page.locator("[data-spread-row='meat_rig']")).toContainText("Meat rig");

    // The water column: one bar per lure type, and its numbers are the setup cards' own.
    const column = page.getByRole("group", { name: /^Lure depths against water temperature/ });
    const bars = await column.locator("[data-lure]").evaluateAll((all) => all.map((g) => ({ type: g.getAttribute("data-lure")!, min: g.getAttribute("data-min"), max: g.getAttribute("data-max") })));
    expect(bars.map((b) => b.type)).toEqual(["flasher_fly", "meat_rig"]);
    // Each lure's panel says its own depth only when it differs from the card's 50–90 ft (docs/LURE-IN-PLACE.md).
    for (const b of bars) {
      await page.locator(`[data-spread-row='${b.type}']`).click();
      const own = page.locator(`[data-lure-panel='${b.type}'] [data-lure-own]`);
      if (b.min === "50" && b.max === "90") await expect(own).toHaveCount(0);
      else await expect(own).toContainText(b.min === b.max ? `${b.min} ft down` : `${b.min} to ${b.max} ft down`);
    }
    await page.locator("[data-spread-row][aria-expanded='true']").click();
    await expect(column.getByText("▲ TOP PICK")).toHaveCount(1);
    await shots(page, "two-lure-types");
    await screens(page, "result", [390]);
    expect((await column.locator("[data-tap]").evaluateAll((all) => all.map((r) => r.getBoundingClientRect()))).every((r) => r.width >= 48 && r.height >= 48)).toBe(true);
    // Tapping a lure reads its depth and opens its panel in place.
    await page.evaluate(() => window.scrollTo(0, 0));
    await column.locator("[data-tap]").nth(1).click();
    await expect(column.getByRole("status")).toHaveText("Meat rig: 50 to 90 ft down, 2 lines");
    await expect(page.locator("#setup-meat_rig")).toBeInViewport();
    // Two lure types at the same speed: one line, not a chart (docs/MOBILE-POLISH.md, 3).
    if (!HOME_HIDDEN.speed) await expect(page.locator("[data-speed-line]")).toHaveText("Whole spread 2.0–2.2 mph");
    await expect(page.getByRole("group", { name: /^Speed at the lure by lure type/ })).toHaveCount(0);
    // Why this setup, against the spread (docs/HOME-DETAILS.md, 3): its own reasons, counted on its summary, and the shared ones counted by kind.
    const first = page.locator("#setup-flasher_fly");
    if (HOME_HIDDEN.setupWhy) await expect(page.locator("[data-setup-why]")).toHaveCount(0); // hidden for now: no fold on any card
    else {
    const ownCount = Number(/^(\d+) of its own$/.exec((await first.locator(".hd-why-count").textContent())!.trim())![1]);
    await expect(first.locator(".hd-apart-row[data-here] .hd-apart-reason p").filter({ hasNotText: "Nothing of its own" })).toHaveCount(ownCount);
    await expect(first.locator(".hd-apart-row")).toHaveCount(2);
    const sharedLine = first.locator("[data-shared] .hd-shared-line");
    if (await sharedLine.count()) {
      const sharedCount = Number(/^(\d+) more, shared with the spread$/.exec((await sharedLine.textContent())!.trim())![1]);
      await expect(first.locator("[data-shared] .hd-shared-head p").nth(1)).toHaveText(/^(Science|Reports|Experience|Your log) \d+( · (Science|Reports|Experience|Your log) \d+)*$/);
      await expect(first.locator(".hd-strip > .hd-block")).toHaveCount(sharedCount);
    }
    }
    // The chart keeps a table, closed until asked for.
    expect(await column.locator("xpath=ancestor::figure").locator("details").evaluate((d) => (d as HTMLDetailsElement).open)).toBe(false);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => window.innerWidth));
    // Why spoons were left out is not shown: the owner took the Left out section away.
    await expect(page.getByText(/One spread cannot serve both\./)).toHaveCount(0);
    await expect(page.getByText(/month defaults/)).toHaveCount(HOME_HIDDEN.why ? 1 : 2); // beside the confidence badge, and in the source line under the water column
    if (!HOME_HIDDEN.why) await expect(page.getByText("Reports", { exact: true }).first()).toBeVisible();
    if (!HOME_HIDDEN.why) await expect(page.getByText("Experience", { exact: true }).first()).toBeVisible();
  });

  test("a winter date gets a cold-water setup: targets as chips, the rules line that opens, body baits, and no cold-water notice", async ({ page }) => {
    await start(page, "2027-01-15");
    // January opens on brown trout; the cold-water rules are the Chinook choice's in cold water.
    await fishFor(page, "Chinook");
    await answer(page);
    await shown(page);
    await expect(page.getByRole("heading", { name: "Out of season" })).toHaveCount(0);
    const season = page.getByRole("region", { name: "Season" });
    await expect(season.locator("[data-season-targets]")).toHaveText("Brown trout, steelhead and coho");
    // The species as chips, each with a fish icon and its word.
    // The Targets line under Fishing for is gone (docs/MOBILE-POLISH.md, 2); the species are still read out in the season row.
    await expect(page.locator("[data-trip-card] [data-home-targets]")).toHaveCount(0);
    // The owner removed the cold-water safety notice.
    await expect(season.getByRole("note")).toHaveCount(0);
    await expect(page.getByText(/dangerous within minutes/)).toHaveCount(0);
    // The rules are named once, on the answer card; the season row opens to the details (docs/MOBILE-POLISH.md, 2).
    await expect(page.locator("[data-answer-rules]")).toHaveText(/^Cold-water rules/);
    // Season notes is a Go deeper row that opens in place (docs/HOME-H1C.md, 6).
    const more = page.locator("[data-go-deeper]").getByRole("button", { name: /^Season notes/ });
    expect((await more.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    if ((await more.getAttribute("aria-expanded")) !== "true") await more.click();
    // Which rules applied and what decided it: no temperature reaches January from October, so the calendar did.
    await expect(season.locator("[data-season-line]")).toHaveText("Cold-water rules apply. No surface temperature is available for this date, so the calendar decided: the cold-water rules run from November 1 to April 15.");
    await expect(season.locator("[data-ice]")).toHaveText("The app cannot see ice. It does not know whether a launch or harbor is open.");
    const link = season.getByRole("link", { name: "Michigan Fishing Regulations" });
    await expect(link).toHaveAttribute("href", "https://www.michigan.gov/dnrdigests");
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    // Body baits lead and small spoons follow. No salmon plug, no meat rig, no flasher and fly.
    const cards = page.locator("[data-spread-row] .h1c-row-title");
    expect(await cards.allTextContents()).toEqual(["Body bait", "Spoon"]);
    await expect(page.getByText("Stickbait (placeholder)").first()).toBeVisible();
    await expect(page.getByText("Crankbait (placeholder)").first()).toBeVisible();
    await expect(page.getByText(/House plug/)).toHaveCount(0);
    await expect(page.getByText("Vary your speed until a fish hits, then hold that speed.")).toBeVisible();
    if (!HOME_HIDDEN.why) await expect(page.getByText("Depth comes from the cold-water rules, which rest on captains' articles and not on a measurement.").first()).toBeVisible();
    // The details read in all three themes. The rules line has a word and an icon, never colour alone.
    for (const theme of ["night", "day", "red"]) {
      await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
      await expect(more.locator("[data-chevron]")).toBeVisible();

      for (const sel of ["[data-ice]", "[data-season-line]", "[data-regulations] p"]) {
        const line = season.locator(sel).first();
        // The measurement hides the letters to read the ground under them, so the colour is read fresh in each theme.
        const ink = await line.evaluate((el) => { (el as HTMLElement).style.color = ""; return getComputedStyle(el).color; });
        expect(await contrastOver(line, ink), `${theme} ${sel}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    await page.evaluate(() => { document.documentElement.setAttribute("data-theme", "night"); for (const el of document.querySelectorAll<HTMLElement>("[data-season] *")) { el.style.color = ""; el.style.visibility = ""; } });
    await screens(page, "year-round-january");
  });

  test("in the cold months the app opens on a setup's questions, never on a dead end", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-11-28T15:00:00Z"));
    await page.goto("/");
    await page.getByRole("button", { name: "Get setup" }).click();
    await expect(page.locator("[data-port-name]")).toHaveText("Muskegon");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Run this today");
    await expect(page.getByRole("heading", { name: "Out of season" })).toHaveCount(0);
    await expect(page.getByText(/season runs April/)).toHaveCount(0);
    // Only what the app could not answer itself is asked.
    await expect(page.getByText(/^Answer the questions? above to see the setup\.$/).or(page.locator("[data-answer-speed]"))).toBeVisible();
    for (const [legend, option] of [["Time on the water", "Midday"], ["Water clarity", "Clear"], ["Sky", "Bright"], ["Wind", "Breezy or more"]] as const) if (await group(page, legend).count()) await choose(page, legend, option);
    await shown(page);
    // Late November opens on brown trout, the month's pick.
    await expect(page.getByRole("radio", { name: "Brown trout" })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("region", { name: "Season" }).locator("[data-season-targets]")).toHaveText("Brown trout");
    // Chinook brings back the cold-water rules and the period's own list of fish.
    await fishFor(page, "Chinook");
    for (const [legend, option] of [["Water clarity", "Clear"], ["Sky", "Bright"], ["Wind", "Breezy or more"]] as const) if (await group(page, legend).count()) await choose(page, legend, option);
    await shown(page);
    await expect(page.getByRole("region", { name: "Season" }).locator("[data-season-targets]")).toHaveText("Steelhead, brown trout and lake trout");
  });

  test("the target picker: pre-picked by month and the charter logs, three 48px chips, and each trout target runs its own rules", async ({ page }) => {
    // May's own fish is lake trout, but Muskegon's charter boats caught more Chinook in May, so the logs pick Chinook
    // and the line under the picker says why, with the DNR's credit (docs/CHARTER-MONTHS.md, Pre-picking the fish).
    await start(page, "2027-05-15");
    const picker = page.getByRole("radiogroup", { name: "Fishing for" });
    await expect(picker.getByRole("radio", { name: "Chinook" })).toHaveAttribute("aria-checked", "true");
    const note = page.locator("[data-target-line]");
    await expect(note).toContainText(/^In May, charter boats here caught more Chinook than lake trout: about [\d.]+ vs [\d.]+ per 100 angler hours\./);
    await expect(note).toContainText("Data derived from the Michigan Department of Natural Resources. The rates are Waypoint's calculation.");
    expect((await note.getByRole("link", { name: "About this data" }).boundingBox())!.height).toBeGreaterThanOrEqual(48);
    // January: the logs hold no trips, so the month's brown trout, and no line.
    await (await daySheet(page)).getByLabel("Date").fill("2027-01-15");
    await page.getByRole("dialog", { name: "Port and day" }).getByLabel("Date").blur();
    await closeSheet(page);
    await expect(note).toHaveCount(0);
    await expect(picker.getByRole("radio")).toHaveText(["Chinook", "Brown trout", "Lake trout"]);
    for (const box of await picker.getByRole("radio").evaluateAll((all) => all.map((b) => b.getBoundingClientRect().height))) expect(box).toBeGreaterThanOrEqual(48);
    // Chosen reads by shape as well as colour: the chosen chip carries a check.
    await expect(picker.getByRole("radio", { name: "Brown trout" })).toHaveAttribute("aria-checked", "true");
    await expect(picker.getByRole("radio", { name: "Brown trout" }).locator("svg")).toHaveCount(1);
    await expect(picker.getByRole("radio", { name: "Chinook" }).locator("svg")).toHaveCount(0);
    await answer(page);
    await shown(page);
    const season = page.getByRole("region", { name: "Season" });
    await expect(season.locator("[data-season-targets]")).toHaveText("Brown trout");
    await expect(page.locator("[data-answer-rules]")).toHaveText(/^Brown trout rules$/);
    if (!HOME_HIDDEN.why) await expect(page.getByText("Depth comes from the brown trout rules, which rest on fishing reports and articles and not on a measurement.").first()).toBeVisible();
    // Body baits lead. Spoons follow only where a spoon in the catalog holds its action at the slow brown trout speed.
    const cards = page.locator("[data-spread-row] .h1c-row-title");
    const brownCards = await cards.allTextContents();
    expect(brownCards[0]).toBe("Body bait");
    expect(brownCards.every((c) => ["Body bait", "Spoon"].includes(c))).toBe(true);
    // Lake trout: a fly behind an attractor first, then spoons.
    await fishFor(page, "Lake trout");
    await shown(page);
    await expect(season.locator("[data-season-targets]")).toHaveText("Lake trout");
    await expect(page.locator("[data-answer-rules]")).toHaveText(/^Lake trout rules$/);
    expect((await cards.allTextContents())[0]).toBe("Flasher and fly");
    await screens(page, "target-lake-trout");
  });
});

test.describe("day selection", () => {
  test("the day strip lists today, tomorrow and the next three days, and Today returns in one tap", async ({ page }) => {
    await open(page);
    const sheet = await daySheet(page);
    const strip = sheet.getByRole("group", { name: "Day" }).getByRole("button");
    // Each toggle prints weekday over date; its name for a screen reader is the fuller one.
    // On the phone: Today and the next four days, then Other (docs/HOME-REFINE.md, 4.3).
    expect(await strip.evaluateAll((all) => all.map((b) => b.getAttribute("aria-label")))).toEqual(["Today", "Tomorrow", "Fri 16", "Sat 17", "Sun 18", "Another day"]);
    await expect(strip).toHaveText(["Today14", "Thu15", "Fri16", "Sat17", "Sun18", "Other…"]);
    await sheet.getByRole("button", { name: "Fri 16" }).click();
    await expect(sheet.getByRole("button", { name: "Fri 16" })).toHaveAttribute("aria-pressed", "true");
    await expect(sheet.getByText("A forecast day.")).toBeVisible();
    await closeSheet(page);
    await expect(page.locator("[data-port-name]")).toHaveText("Muskegon");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Run this on Fri Oct 16");
    // Another day takes a time window, and starts at first light.
    await expect(group(page, "Time on the water").getByRole("radio", { name: "First light" })).toBeChecked();
    // G37: back to today in one tap from the sheet, live data again.
    await (await daySheet(page)).getByRole("button", { name: "Today", exact: true }).click();
    await closeSheet(page);
    await expect(page.getByText(/^Today, now\. Checked/)).toBeAttached();
    await expect(group(page, "Time on the water")).toHaveCount(0);
    await expect(group(page, "Wind")).toHaveCount(0);
  });

  test("G35: three days ahead is a forecast day at first light, with confidence no higher than medium", async ({ page }) => {
    await open(page);
    await (await daySheet(page)).getByRole("button", { name: "Sat 17" }).click();
    await closeSheet(page);
    // First light: the light is low, so sky is not asked. Tomorrow's water is not today's, so buoys are not used.
    await expect(group(page, "Sky")).toHaveCount(0);
    await choose(page, "Water clarity", "Clear");
    await choose(page, "Wind", "Breezy or more");
    await choose(page, "What you know", "I know the break");
    await page.getByLabel("Break depth, in feet").fill("60");
    await shown(page);
    await expect(page.getByText("High confidence")).toHaveCount(0);
    if (!HOME_HIDDEN.why) await expect(page.getByText("No live water data")).toBeVisible();
    if (!HOME_HIDDEN.why) await expect(basis(page, "Sky low light · time of day")).toBeVisible();
    if (!HOME_HIDDEN.why) await expect(page.getByText(/Buoy readings apply to today only\./)).toBeVisible();
  });

  test("G36: eight days ahead uses month defaults, says the forecasts do not reach, and is low confidence", async ({ page }) => {
    await start(page, "2026-10-22");
    await expect(page.getByText("Forecasts do not reach this date.").first()).toBeAttached();
    await answer(page, { break: "60" });
    await shown(page);
    await expect(page.getByText("Low confidence")).toBeVisible();
    if (!HOME_HIDDEN.why) await expect(page.getByText(/Forecasts do not reach 8 days ahead\./)).toBeVisible();
  });

  test("a past date is labeled as past, not as advice", async ({ page }) => {
    await start(page, "2026-10-10");
    await expect(page.getByText("Past date", { exact: true }).first()).toBeAttached();
    await expect(page.getByText("Shown for review, not as advice.").first()).toBeAttached();
    await answer(page, { break: "60" });
    await shown(page);
    if (!HOME_HIDDEN.why) await expect(page.getByText(/This date has passed\. It is shown for review, not as advice\./)).toBeVisible();
    await page.getByRole("button", { name: /^(Full|View) conditions$/ }).first().click();
    await expect(page.getByText(/Not used: this date has passed\.$/).first()).toBeVisible();
  });

  test("a bad date shows its error at the field and changes nothing", async ({ page }) => {
    await open(page);
    let requests = 0;
    page.on("request", (r) => { if (r.url().includes("/api/recommend")) requests++; });
    const sheet = await daySheet(page);
    await sheet.getByRole("button", { name: "Another day" }).click();
    await page.getByLabel("Date").focus();
    await page.keyboard.type("0715152027"); // month, day, then a six-digit year
    await page.getByLabel("Date").blur();
    const message = page.getByText("Enter a date like 07/15/2027.");
    await expect(message).toBeVisible();
    await expect(page.getByLabel("Date")).toHaveAttribute("aria-invalid", "true");
    expect(await page.getByLabel("Date").getAttribute("aria-describedby")).toBe(await message.locator("xpath=..").getAttribute("id"));
    await page.getByLabel("Date").fill("2031-07-15");
    await page.getByLabel("Date").blur();
    await expect(page.getByText("Pick a date between 2025 and 2028.")).toBeVisible();
    expect(requests).toBe(0);
    await expect(sheet.getByRole("button", { name: "Today", exact: true })).toHaveAttribute("aria-pressed", "true");
  });

  test("the server names the date field when the date is bad", async ({ request }) => {
    const res = await request.post("/api/recommend", { data: { port: "Muskegon", date: "152027-07-15" } });
    expect(res.status()).toBe(400);
    expect(await res.json()).toEqual({ error: "Enter a date like 07/15/2027.", field: "date" });
  });

  test("a network failure shows the general error box", async ({ page }) => {
    await page.clock.setFixedTime(new Date(NOW));
    await page.route("**/api/recommend", (route) => route.abort());
    await page.goto("/");
    await page.getByRole("button", { name: "Get setup" }).click();
    await expect(page.getByRole("main").getByRole("alert").filter({ hasText: "Couldn't build a setup. Check your connection and try again." })).toBeVisible();
  });
});

test.describe("screens", () => {
  test("each screen opens at the top with its heading focused, and has one main heading", async ({ page }) => {
    const atTop = async (heading: string) => {
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
      await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
    };
    await open(page);
    await answer(page, { break: "60" });
    await shown(page);
    await expect(page.locator("[data-port-name]")).toHaveText("Muskegon");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Run this today");
    await page.getByRole("button", { name: /^(Full|View) conditions$/ }).first().scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await page.getByRole("button", { name: /^(Full|View) conditions$/ }).first().click();
    await atTop("Weather");
    await expect(page.locator("[data-weather-forecast]").getByRole("heading", { level: 2 })).toHaveText([/^Forecast/, /^Wind, last 48 hours/, /^Temperature at depth/, /^Water stations/, /^Wind stations/, /^Farther stations, not used/]);
    await page.getByRole("button", { name: "Back" }).click();
    // Weather is its own page now, so Back returns to Home where the angler left it, answers kept. A page change
    // doesn't move focus; Next's route announcer reads the new page (DECISIONS, Weather screen).
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Run this today");
    await expect(page.getByRole("group", { name: "What you know" })).toHaveCount(0);
    await changeConditions(page);
    await atTop("Conditions in use");
    await page.getByRole("button", { name: "Done" }).click();
    await atTop("Run this today");
    await expect(page.getByRole("heading", { level: 2 })).toHaveText([...(HOME_HIDDEN.askToday ? [] : ["Ask about today"]), /^Forecast/, /^Water column/, ...(HOME_HIDDEN.why ? [] : [/^Why the app thinks so/]), /^Tips and notes/, /^Season notes/]); // the rows that open in place (docs/HOME-H1C.md, 5 and 6)
    expect((await page.locator("[data-spread-row] .h1c-count .wl-num").allTextContents()).reduce((n, t) => n + Number(t), 0)).toBe(4);
  });

  test("answering one question moves none of the others", async ({ page }) => {
    await start(page, "2027-07-15");
    await choose(page, "Time on the water", "Midday"); // in daylight, clarity, sky and wind all matter
    for (const legend of ["Time on the water", "Water clarity", "Sky", "Wind"]) await expect(group(page, legend)).toBeVisible();
    await expect(page.getByText("3 left")).toBeVisible();
    // Where things sit on the page, not in the window, so scrolling does not count as moving.
    const place = async (text: string) => {
      const box = (await page.getByText(text, { exact: true }).boundingBox())!;
      return { x: box.x + box.width / 2, y: box.y + (await page.evaluate(() => window.scrollY)) + box.height / 2 };
    };
    const overcast = await place("Overcast"), calm = await place("Calm");
    const settled = page.waitForResponse((r) => r.url().includes("/api/recommend") && (r.request().postData() ?? "").includes("clear"));
    await choose(page, "Water clarity", "Clear");
    await settled;
    await expect(page.getByText("2 left")).toBeVisible();
    expect(await place("Calm")).toEqual(calm);
    // Tap where Overcast was before the first answer.
    await page.getByText("Overcast", { exact: true }).scrollIntoViewIfNeeded();
    await page.mouse.click(overcast.x, overcast.y - (await page.evaluate(() => window.scrollY)));
    await expect(page.getByRole("radio", { name: "Overcast" })).toBeChecked();
    // A chosen tile's mark shows its check; an unchosen tile's mark is an empty ring. Waterline keeps the check in both and hides it in the second.
    const check = (label: string) => page.locator("label", { hasText: label }).locator(".mark svg").evaluate((svg) => getComputedStyle(svg).opacity);
    expect(await check("Overcast")).toBe("1");
    expect(await check("Bright")).toBe("0");
    await choose(page, "Wind", "Calm");
    await shown(page);
    // Every question answered: the panels shrink to one row of what the angler said, with a way back in.
    await expect(page.getByRole("heading", { name: "On the water" })).toHaveCount(0);
    await expect(page.locator("[data-you-said]")).toHaveText("From Midday · Overcast · Calm · Clear waterChange answers");
  });

  // April 20, not April 1: with no temperature the calendar gives the cold-water rules through April 15.
  for (const date of ["2027-04-20", "2027-07-15"]) {
    test(`${date}: the summary names no fishing location the angler did not choose, and depth's source is said once`, async ({ page }) => {
      await start(page, date, "Grand Haven");
      await fishFor(page, "Chinook");
      await answer(page);
      await shown(page);
      await expect(page.getByText(/This setup is for (offshore|staging) fish/)).toHaveCount(0);
      await expect(page.getByText("Low confidence")).toBeVisible();
      // Said once in words, in the plan; the water column's source line says it again under the chart, and nowhere else.
      await expect(page.getByText(/month defaults/i)).toHaveCount(HOME_HIDDEN.why ? 1 : 2);
      const column = page.getByRole("group", { name: /^Lure depths against water temperature/ });
      await expect(column.getByText("No temperature profile for this date")).toBeVisible();
      await expect(page.getByText("Depth from month defaults.", { exact: true })).toBeVisible();
      await expect(column.locator("[data-break], [data-break-line]")).toHaveCount(0);
      // One bar per lure type; the speed chart shows only when there are two or more.
      const types = await column.locator("[data-lure]").count();
      expect(types).toBeGreaterThan(0);
      // Two or more lure types: the chart when their speeds differ, else one line (docs/MOBILE-POLISH.md, 3).
      expect(await page.getByRole("group", { name: /^Speed at the lure by lure type/ }).count() + await page.locator("[data-speed-line]").count()).toBe(HOME_HIDDEN.speed || types < 2 ? 0 : 1);
      await shots(page, `grand-haven-${date}`);
      // The result is zoned, each input has a chip with its source, and status badges carry an icon.
      await expect(page.getByRole("heading", { level: 2 })).toHaveText([...(HOME_HIDDEN.askToday ? [] : ["Ask about today"]), /^Forecast/, /^Water column/, ...(HOME_HIDDEN.why ? [] : [/^Why the app thinks so/]), /^Tips and notes/, /^Season notes/]); // the rows that open in place (docs/HOME-H1C.md, 5 and 6)
      expect((await page.locator("[data-spread-row] .h1c-count .wl-num").allTextContents()).reduce((n, t) => n + Number(t), 0)).toBe(4);
      if (!HOME_HIDDEN.why) expect(await page.getByRole("list", { name: "What the setup is based on" }).locator("[data-basis-text]").evaluateAll((all) => all.map((t) => t.getAttribute("data-basis-text")))).toEqual(["Sky bright · you", "Wind breezy · you", "Clarity clear · you", "Depth · month default"]);
      if (!HOME_HIDDEN.why) for (const text of ["Low confidence", "No live water data"]) await expect(page.getByText(text, { exact: true }).locator("svg")).toHaveCount(1);
      const top = page.locator("[data-spread-row]").first();
      await expect(top.locator(".h1c-top-pick")).toHaveCount(1);
      await expect(top.locator(".h1c-count")).toBeVisible();
    });
  }

  test("an August trip near the river mouth says the setup is for staging fish", async ({ page }) => {
    test.skip(HOME_HIDDEN.why, "Why the app thinks so is hidden on Home for now");
    await start(page, "2027-08-15");
    await answer(page, { where: "Near the river mouth" });
    await shown(page);
    await expect(page.getByText("This setup is for staging fish.")).toBeVisible();
  });

  for (const theme of ["night", "day", "red"]) {
    test(`${theme}: Why this setup has a chevron, and the top card starts open`, async ({ page }) => {
      test.skip(HOME_HIDDEN.setupWhy, "Why this setup is hidden for now");
      await start(page, "2027-08-15");
      await answer(page, { where: "Offshore" });
      await shown(page);
      await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
      const why = page.locator("summary", { hasText: "Why this setup" });
      await expect(why).toHaveCount(2);
      for (const s of await why.all()) await expect(s.locator("svg")).toBeVisible();
      const openOnes = () => page.locator("[data-lure-panel] details").evaluateAll((all) => all.map((d) => (d as HTMLDetailsElement).open));
      expect(await openOnes()).toEqual([true, false]);
      await why.nth(1).click();
      expect(await openOnes()).toEqual([true, true]);
      await why.first().click();
      expect(await openOnes()).toEqual([false, true]);
    });
  }

  test("a tag opens and closes its sentence by tap and by keyboard", async ({ page }) => {
    test.skip(HOME_HIDDEN.why, "Why the app thinks so is hidden on Home for now");
    await start(page, "2027-08-15");
    await answer(page, { where: "Offshore" });
    await shown(page);
    const sentences = { Science: "Based on fisheries research.", Reports: "Based on recent Michigan DNR fishing reports.", Experience: "Captain and angler experience. No research backs it." };
    for (const [tag, sentence] of Object.entries(sentences)) {
      // The tag at the head of its group in Why the app thinks so (docs/HOME-DETAILS.md, 2).
      const button = page.locator("[data-panel=why] .hd-group-head").getByRole("button", { name: tag, exact: true }).first();
      if (!(await button.count())) continue;
      await expect(button).toHaveAttribute("aria-expanded", "false");
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await button.click();
      await expect(button).toHaveAttribute("aria-expanded", "true");
      await expect(page.locator(`[id="${await button.getAttribute("aria-controls")}"]`)).toHaveText(sentence);
      await button.focus();
      await page.keyboard.press("Enter");
      await expect(button).toHaveAttribute("aria-expanded", "false");
      await expect(page.getByText(sentence)).toHaveCount(0);
      await page.keyboard.press("Space");
      await expect(page.getByText(sentence)).toHaveCount(1);
      await page.keyboard.press("Space");
    }
    // A tag inside a sentence is drawn small but keeps a 48px tap area.
    for (const h of await page.locator(".hd-tag-small").evaluateAll((all) => all.map((b) => getComputedStyle(b, "::before").height))) expect(h).toBe("48px");
    // Glow finishes carry a label, depth and speed sit side by side, and reason text starts at one edge.
    await expect(page.getByText("Glow", { exact: true }).first()).toBeVisible();
    const depth = (await page.locator("[data-answer-depth]").boundingBox())!, speed = (await page.locator("[data-answer-speed]").boundingBox())!;
    expect(depth.y).toBe(speed.y);
    const edges = await page.locator("[data-panel=why] [data-reason] .hd-reason-body").evaluateAll((all) => all.map((e) => Math.round(e.getBoundingClientRect().x)));
    expect(edges.length).toBeGreaterThan(2);
    expect(new Set(edges).size).toBe(1);
  });

  test("Writing reasons shows while the agent's words are on their way, then goes", async ({ page }) => {
    test.skip(HOME_HIDDEN.why, "Why the app thinks so is hidden on Home for now");
    // The test server has no model key, so say an agent is available and hold its answer.
    await page.route("**/api/recommend", async (route) => {
      const res = await route.fetch();
      const body = await res.json();
      await route.fulfill({ response: res, json: body.status === "ok" ? { ...body, agent_available: true, recommendation_id: "00000000-0000-4000-8000-000000000000" } : body });
    });
    let release = () => {};
    await page.route("**/api/explain", async (route) => { await new Promise<void>((r) => { release = r; }); await route.fulfill({ status: 500, json: {} }); });
    await start(page, "2027-07-15");
    await answer(page);
    await shown(page);
    await expect(page.getByText("Writing reasons…")).toBeVisible();
    release();
    // The fallback stays and no error shows.
    await expect(page.getByText("Writing reasons…")).toHaveCount(0);
    await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
    await shown(page);
  });

  test("the logo goes Home from any screen that shows it, with a 48px target (docs/HOME-H1C.md, 8)", async ({ page }) => {
    await page.goto("/map");
    const logo = page.getByRole("banner").getByRole("link", { name: "Waypoint, Home" });
    expect((await logo.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await logo.click();
    await expect(page).toHaveURL(/\/$/);
  });

  test("the top bar is the content column's width, centred, and shows Offline only while the device is offline", async ({ page, context }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.clock.setFixedTime(new Date(NOW));
    await page.goto("/");
    // A floating pill as wide as the content column and centred, in every theme (docs/HOME-POLISH.md, 10).
    const pill = (await page.getByRole("banner").boundingBox())!;
    expect(pill.width).toBe(448 - 24);
    expect(pill.x).toBe((1440 - pill.width) / 2);
    const name = (await page.getByRole("banner").getByRole("img", { name: "Waypoint" }).boundingBox())!;
    expect(name.x).toBe(pill.x + 16); // the logo starts 16 inside the pill
    // On a wide screen the one button follows the card instead of sitting at the bottom of the window.
    const card = (await page.locator("form > section").last().boundingBox())!;
    expect((await page.getByRole("button", { name: "Get setup" }).boundingBox())!.y - (card.y + card.height)).toBeLessThan(40);
    await expect(page.getByText("Offline", { exact: true })).toHaveCount(0);
    await context.setOffline(true);
    await expect(page.getByRole("banner").getByText("Offline", { exact: true })).toBeVisible();
    await context.setOffline(false);
    await expect(page.getByText("Offline", { exact: true })).toHaveCount(0);
  });
});

test.describe("conditions screen", () => {
  test("lists the stations in range by what they measure, and the rest behind a closed row", async ({ page }) => {
    await open(page);
    await answer(page, { break: "60" });
    await shown(page);
    await page.getByRole("button", { name: /^(Full|View) conditions$/ }).first().click();
    // Both station sections start closed, with the station in use in the summary.
    await expect(header(page, "Water stations")).toHaveAttribute("aria-expanded", "false");
    await expect(header(page, "Wind stations")).toContainText(/ mph [NSEW]{1,3} · used for wind$/);
    await unfold(page, "Water stations");
    await unfold(page, "Wind stations");
    const water = await miles(zone(page, "Water stations").locator("li")), wind = await miles(zone(page, "Wind stations").locator("li"));
    expect(water.length).toBeGreaterThan(0);
    expect(wind.length).toBeGreaterThan(0);
    for (const d of [...water, ...wind]) expect(d).toBeLessThanOrEqual(25);
    expect(new Set(water).size).toBe(water.length); // no place is listed twice
    for (const row of await zone(page, "Water stations").locator("li").allTextContents()) expect(row).toMatch(/Water|Waves/);
    for (const row of await zone(page, "Wind stations").locator("li").allTextContents()) { expect(row).toMatch(/Wind/); expect(row).not.toMatch(/Water|Waves/); }
    await expect(zone(page, "Water stations").locator("li").first()).toContainText(/NDBC|GLOS|NWS/);
    await expect(zone(page, "Wind stations").getByText("Used for wind", { exact: true })).toHaveCount(1);
    const farther = zone(page, "Farther stations, not used");
    await expect(header(page, "Farther stations, not used")).toHaveAttribute("aria-expanded", "false");
    await expect(header(page, "Farther stations, not used")).toContainText(/\d+ stations?$/);
    await unfold(page, "Farther stations, not used");
    const far = await miles(farther.locator("li"));
    expect(far.length).toBeGreaterThan(0);
    for (const d of far) expect(d).toBeGreaterThan(25);
    await expect(farther.getByText("Not used", { exact: true }).first()).toBeVisible();
    await expect(farther.getByText(/Used for/)).toHaveCount(0);
  });

  test("station rows carry a 48-hour sparkline and open the station's card; the wind strip shows every hour", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);
    await answer(page, { break: "60" });
    await shown(page);
    await page.getByRole("button", { name: /^(Full|View) conditions$/ }).first().click();
    await unfold(page, "Water stations");
    await unfold(page, "Wind stations");
    // Every station in range shows the shape of its main reading, with the latest value in words beside it.
    for (const title of ["Water stations", "Wind stations"]) {
      const rows = zone(page, title).locator("li");
      for (const row of await rows.all()) await expect(row.getByRole("img", { name: /^(Water temperature|Wind speed) over the last 48 hours\. Latest [\d.]+ (°F|mph)$/ })).toHaveCount(1);
    }
    const spark = zone(page, "Water stations").getByRole("img", { name: "Water temperature over the last 48 hours. Latest 60.3 °F" });
    expect(await spark.evaluate((svg) => [svg.getBoundingClientRect().width, svg.getBoundingClientRect().height])).toEqual([96, 28]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

    // The row opens the station's card: one chart per reading, each with its own axis and table.
    await page.getByRole("button", { name: "Muskegon Buoy, MI: the last 48 hours" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Muskegon Buoy, MI");
    await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
    const water = page.getByRole("group", { name: /^Water temperature over the last 48 hours, latest 60\.3 °F/ });
    await expect(water).toBeVisible();
    await expect(page.getByRole("group", { name: /^Wind speed over the last 48 hours, latest [\d.]+ mph/ })).toBeVisible();
    await expect(page.getByText(/^Muskegon Buoy, MI, NDBC · measured · reading from 20 minutes ago$/).first()).toBeVisible();
    await expect(page.locator("[data-exiting]")).toHaveCount(0); // the station list has faded out
    expect(await page.locator("figure svg").count()).toBe(await page.locator("figure").count()); // one plot a chart: never two readings on one axis
    for (const surface of await page.locator("[data-tap]").all()) { const b = (await surface.boundingBox())!; expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(48); }
    await water.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(water.getByRole("status")).toHaveText(/^60\.3 °F, Wed \d+ [AP]M$/);
    expect(await page.locator("figure details").evaluateAll((all) => all.filter((d) => (d as HTMLDetailsElement).open).length)).toBe(0);
    await themed(page, "station-card", page.locator("main"));
    await screens(page, "station-card");
    await page.getByRole("button", { name: "Weather" }).click();
    await expect(header(page, "Water stations")).toHaveAttribute("aria-expanded", "true"); // back where it was
    await themed(page, "station-rows", zone(page, "Water stations"));

    // The wind strip: 48 cells, the filled ones being the hours the sentence counts.
    const summary = await header(page, "Wind, last 48 hours").innerText();
    const [, counted, hours] = /(\d+) of (\d+) hours from the north or east/.exec(summary)!.map(Number);
    await unfold(page, "Wind, last 48 hours");
    const wind = zone(page, "Wind, last 48 hours");
    await expect(wind.locator(".wind-cell")).toHaveCount(48);
    await expect(wind.locator('.wind-cell[data-state="counted"]')).toHaveCount(counted!);
    await expect(wind.locator('.wind-cell[data-state="missing"]')).toHaveCount(48 - hours!);
    await expect(wind.locator(".wind-cell svg")).toHaveCount(hours!); // every hour with a reading carries its arrow
    await expect(wind.getByText(new RegExp(`^${counted} of ${hours} hours from the north or east${hours! < 48 ? `\\. ${48 - hours!} hours? missing` : ""}\\.$`))).toBeVisible();
    const strip = (await wind.locator("[data-tap]").boundingBox())!;
    expect(strip.height).toBeGreaterThanOrEqual(48);
    await wind.locator('.wind-cell:not([data-state="missing"])').last().click();
    await expect(wind.getByRole("status")).toHaveText(/^\w{3} \d+ [AP]M: from [NSEW]{1,3} \(\d+°\)(, [\d.]+ mph)?$/);
    await wind.locator('.wind-cell:not([data-state="missing"])').last().click();
    await expect(wind.getByRole("status")).toHaveCount(0);
    await themed(page, "wind-strip", wind);
  });

  test("the wind line says when the trip is too far off to use it, and no wave value shows without a source", async ({ page }) => {
    await start(page, "2027-07-15");
    await answer(page);
    await shown(page);
    await page.getByRole("button", { name: /^(Full|View) conditions$/ }).first().click();
    await expect(page.getByText(/hours from the north or east\. Not used for this trip: it is \d+ days away\.$/).first()).toBeVisible();
    await expect(page.getByText("No forecast covers that time.").first()).toBeVisible();
    await expect(page.getByText(/Waves, observed/)).toHaveCount(0); // G32
    await expect(page.getByRole("columnheader", { name: "Waves" })).toHaveCount(0);
  });
});

test.describe("prefilled conditions and the forecast panel", () => {
  // One worker runs these in order: the rows seeded below are shared, and removed when the last one ends.
  test.describe.configure({ mode: "serial" });
  // Ludington gets a forecast, a marine forecast and an alert for the fixture day. No other test uses that port.
  const headline = "Small Craft Advisory issued October 14 at 3:30AM EDT until October 14 at 7:00PM EDT by NWS Grand Rapids MI";
  const marineText = "Pentwater to Manistee MI-\n.REST OF TODAY...Southwest winds 10 to 20 knots. Waves 1 to 3 feet.";
  let db: pg.Client;
  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/conditions" });
    await db.connect();
    const port = (await db.query("select id from public.ports where name = 'Ludington'")).rows[0].id;
    const hours = Array.from({ length: 24 }, (_, h) => ({ valid_at: new Date(Date.UTC(2026, 9, 14, 4 + h)).toISOString(), sky: 20 + h, rain: h, air: 10 + h / 4, dir: 225, speed: 4 + h / 10 }));
    await db.query(
      `insert into public.forecasts (port_id, valid_at, fetched_at, sky_cover_pct, precip_pct, air_temp_c, wind_dir_deg, wind_speed_ms)
       select $1, x.valid_at, $3, x.sky, x.rain, x.air, x.dir, x.speed from jsonb_to_recordset($2::jsonb) as x(valid_at timestamptz, sky numeric, rain numeric, air numeric, dir numeric, speed numeric)
       on conflict (port_id, valid_at) do update set fetched_at = excluded.fetched_at, sky_cover_pct = excluded.sky_cover_pct, precip_pct = excluded.precip_pct, air_temp_c = excluded.air_temp_c, wind_dir_deg = excluded.wind_dir_deg, wind_speed_ms = excluded.wind_speed_ms`,
      [port, JSON.stringify(hours), "2026-10-14T10:00:00Z"], // fetched four hours before the test clock: stale
    );
    // Forecast waves at a sample point off Ludington: 2 ft building by a tenth of a foot an hour.
    const point = (await db.query(
      `insert into public.model_points (port_id, label, lat, lon, node_index, bottom_depth_m) values ($1, 'mid', 43.95, -86.55, 300, 36.6)
       on conflict (port_id, label) do update set bottom_depth_m = excluded.bottom_depth_m returning id`, [port])).rows[0].id;
    await db.query(
      `insert into public.wave_forecasts (model_point_id, run_at, valid_at, wave_height_m, peak_period_s, direction_deg, source)
       select $1, '2026-10-14T13:00:00Z', timestamptz '2026-10-14T04:00:00Z' + (h || ' hours')::interval, 0.61 + h * 0.03, 5, 290, 'nws_grid' from generate_series(0, 23) h
       on conflict (model_point_id, valid_at, source) do nothing`, [point]);
    const alert = { event: "Small Craft Advisory", headline, issued_at: "2026-10-14T03:30:00-04:00", starts_at: "2026-10-14T03:30:00-04:00", ends_at: "2026-10-14T19:00:00-04:00", url: "https://forecast.weather.gov/shmrn.php?mz=lmz849" };
    await db.query(
      `insert into public.marine_forecasts (port_id, zone, forecast_text, issued_at, text_fetched_at, alerts, alerts_fetched_at) values ($1, 'LMZ849', $2, $3, $3, $4, $5)
       on conflict (port_id) do update set forecast_text = excluded.forecast_text, issued_at = excluded.issued_at, alerts = excluded.alerts, alerts_fetched_at = excluded.alerts_fetched_at`,
      [port, marineText, "2026-10-14T13:06:00Z", JSON.stringify([alert]), "2026-10-14T13:55:00Z"],
    );
  });
  test.afterAll(async () => {
    await db.query("delete from public.forecasts where port_id = (select id from public.ports where name = 'Ludington')");
    await db.query("delete from public.marine_forecasts where port_id = (select id from public.ports where name = 'Ludington')");
    await db.query("delete from public.model_points where port_id = (select id from public.ports where name = 'Ludington')");
    await db.end();
  });

  /** Today at Ludington: the forecast gives the sky and a shore station the wind, so only clarity and depth are asked. */
  async function toResult(page: Page) {
    await open(page, "Ludington");
    await expect(group(page, "Sky")).toHaveCount(0);
    await expect(group(page, "Wind")).toHaveCount(0);
    await choose(page, "Water clarity", "Clear");
    await choose(page, "What you know", "I know the break");
    await page.getByLabel("Break depth, in feet").fill("60");
    await shown(page);
  }
  const row = (page: Page, name: string) => page.getByRole("listitem").filter({ has: page.getByText(name, { exact: true }) });

  test("G41, G44: sky and wind are prefilled with their sources, and only what no source supplies is asked", async ({ page }) => {
    await toResult(page); // it checks that sky and wind are not asked: only clarity and a depth October has no default for
    if (!HOME_HIDDEN.why) await expect(basis(page, "Sky bright · forecast")).toBeVisible();
    if (!HOME_HIDDEN.why) await expect(page.locator('[data-basis-text="Wind calm · buoy"], [data-basis-text="Wind breezy · buoy"]')).toBeVisible();
    await changeConditions(page);
    await expect(row(page, "Sky")).toContainText("Bright");
    await expect(row(page, "Sky")).toContainText("Forecast");
    await expect(row(page, "Wind")).toContainText("Measured");
    await expect(row(page, "Lines")).toContainText("Default");
    await expect(row(page, "Water clarity")).toContainText("Your answer");
    await expect(row(page, "Time on the water")).toContainText("Your phone"); // today the time is read from the clock, never asked
  });

  test("today the time comes off the phone's clock, and a window picked from the dock wins until Reset", async ({ page }) => {
    await toResult(page);
    await changeConditions(page);
    // 10 a.m. at the port, two hours after sunrise.
    await expect(row(page, "Time on the water")).toContainText("Morning, 10:00 AM");
    await expect(row(page, "Time on the water")).toContainText("Your phone");
    await page.getByRole("button", { name: "Change time on the water" }).click();
    await choose(page, "Time on the water", "Evening");
    await expect(row(page, "Time on the water")).toContainText("Evening");
    await expect(row(page, "Time on the water")).toContainText("Your answer");
    await expect(row(page, "Time on the water")).toContainText("The clock says morning, 10:00 AM.");
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByText(/^Today, evening\./)).toBeVisible();
    await changeConditions(page);
    await page.getByRole("button", { name: "Reset to the data" }).click();
    await expect(row(page, "Time on the water")).toContainText("Morning, 10:00 AM");
    await expect(row(page, "Time on the water")).toContainText("Your phone");
  });

  test("a phone set to another time zone sees the port's time, and is told so", async ({ browser }) => {
    const context = await browser.newContext({ storageState: SEEN_SETUP, timezoneId: "America/Los_Angeles", viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await toResult(page);
    await changeConditions(page);
    await expect(row(page, "Time on the water")).toContainText("Morning, 10:00 AM");
    await expect(row(page, "Time on the water")).toContainText("Shown in Ludington's time. This phone is set to another time zone.");
    await context.close();
    // A phone on the port's own time is told nothing of the kind.
    const home = await browser.newContext({ storageState: SEEN_SETUP, timezoneId: "America/Detroit", viewport: { width: 390, height: 844 } });
    const local = await home.newPage();
    await toResult(local);
    await changeConditions(local);
    await expect(row(local, "Time on the water")).toContainText("Morning, 10:00 AM");
    await expect(row(local, "Time on the water")).not.toContainText("time zone");
    await home.close();
  });

  test("a phone whose clock is wrong is not believed: the server's time is used and labeled Default", async ({ page }) => {
    await toResult(page);
    await page.clock.setFixedTime(new Date("2026-10-14T16:30:00Z")); // two and a half hours fast
    // Refresh is in the trip card's sheet (docs/HOME-H1C.md, 2).
    await (await daySheet(page)).locator("[data-refresh]").click();
    await closeSheet(page);
    await changeConditions(page);
    await expect(row(page, "Time on the water")).toContainText("Morning, 10:00 AM");
    await expect(row(page, "Time on the water")).toContainText("Default");
    await expect(row(page, "Time on the water")).toContainText("This phone's clock could not be used");
  });

  test("G42, G43: a change wins and is marked as the angler's; Reset returns every value to the data", async ({ page }) => {
    await toResult(page);
    await changeConditions(page);
    await page.getByRole("button", { name: "Change sky" }).click();
    await choose(page, "Sky", "Overcast");
    await expect(row(page, "Sky")).toContainText("Your answer");
    await expect(row(page, "Sky")).toContainText("The data said bright (Forecast).");
    await page.getByRole("button", { name: "Done" }).click();
    if (!HOME_HIDDEN.why) await expect(basis(page, "Sky overcast · you")).toBeVisible(); // the engine ran again with the answer
    await changeConditions(page);
    await page.getByRole("button", { name: "Reset to the data" }).click();
    await expect(row(page, "Sky")).toContainText("Bright");
    await expect(row(page, "Sky")).toContainText("Forecast");
    await expect(row(page, "Sky")).not.toContainText("The data said");
    await expect(row(page, "Water clarity")).toContainText("Needs your answer");
  });

  test("G45: yesterday's clarity and line count come back labeled as the angler's last answer", async ({ page }) => {
    await toResult(page);
    await changeConditions(page);
    await page.getByRole("button", { name: "Change water clarity" }).click();
    await choose(page, "Water clarity", "Stained");
    await page.getByRole("button", { name: "Change lines" }).click();
    await page.getByRole("button", { name: "More lines" }).click();
    await page.getByRole("button", { name: "More lines" }).click();
    await expect(row(page, "Lines")).toContainText("Your answer");
    await page.reload();
    await expect(page.getByText(/Today, now\./)).toBeAttached();
    await expect(group(page, "Water clarity")).toHaveCount(0); // not asked again
    await choose(page, "What you know", "I know the break");
    await page.getByLabel("Break depth, in feet").fill("60");
    await shown(page);
    expect((await page.locator("[data-spread-row] .h1c-count .wl-num").allTextContents()).reduce((n, t) => n + Number(t), 0)).toBe(6);
    await changeConditions(page);
    await expect(row(page, "Water clarity")).toContainText("Stained");
    await expect(row(page, "Water clarity")).toContainText("Your last answer");
    await expect(row(page, "Lines")).toContainText("Your last answer");
  });

  test("G30: an active alert shows word for word on the result and on the panel, with its times and link", async ({ page }) => {
    await toResult(page);
    // The alert is a region named by the Weather Service's own headline; its lines are the event, its end and who issued it.
    // On Home it is one tappable row above the answer: the event in bold, when it ends and who issued it, and the full text a tap away.
    const row = page.locator("[data-advisory]");
    await expect(row).toHaveCount(1);
    await expect(row).toHaveText("Small Craft AdvisoryUntil 7:00 PM today · NWS Grand Rapids");
    await expect(row).toHaveAttribute("href", "https://forecast.weather.gov/shmrn.php?mz=lmz849");
    expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    expect((await row.boundingBox())!.y).toBeLessThan((await page.getByRole("heading", { level: 1 }).boundingBox())!.y);
    expect(await page.locator(".home-advisory").evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(await token(page, "alert-soft"));
    await page.getByRole("button", { name: /^(Full|View) conditions$/ }).first().click();
    // On Conditions it is the region named by the Weather Service's own headline, word for word.
    const banner = page.getByRole("region", { name: headline });
    await expect(banner).toHaveCount(1);
    await expect(banner.getByText("Small Craft Advisory", { exact: true })).toBeVisible();
    await expect(banner.getByText("Until Wed 7:00 PM", { exact: true })).toBeVisible();
    await expect(banner.getByText("Issued by NWS Grand Rapids, Oct 14, 3:30 AM", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Read the full text at weather.gov" })).toHaveAttribute("href", "https://forecast.weather.gov/shmrn.php?mz=lmz849");
    // The advisory is the only thing on the screen in the alert colour, and it sits above every section.
    expect(await page.locator(".bg-alert-soft").count()).toBe(1);
    expect((await banner.boundingBox())!.y).toBeLessThan((await page.locator("[data-forecast-open]").boundingBox())!.y);
  });

  test("G31: the panel shows the day by hour and the marine text, and marks a four-hour-old forecast stale", async ({ page }) => {
    await toResult(page);
    await page.getByRole("button", { name: /^(Full|View) conditions$/ }).first().click();
    const forecast = zone(page, "Forecast");
    await expect(forecast.getByText(/National Weather Service\. Forecast fetched 4 hours ago\. Alerts checked 5 minutes ago\./)).toBeVisible();
    // Sunrise and sunset are two fields, each a label over a time.
    await expect(forecast.getByText("Sunrise", { exact: true })).toBeVisible();
    await expect(forecast.getByText(/^\d+:\d\d AM$/)).toBeVisible();
    await expect(forecast.getByText(/^\d+:\d\d PM$/)).toBeVisible();
    await expect(forecast.locator("tbody tr")).toHaveCount(24);
    await expect(forecast.locator("thead th")).toHaveText(["Time", "Wind", "Waves", "Cloud", "Rain", "Air"]);
    await expect(forecast.locator("tbody tr").first()).toHaveText(/12 AM.*9 mph.*SW.*2 ft.*20%.*0%.*50 °F/);
    await expect(forecast.getByText("Waves are the National Weather Service forecast at the mid point, over 120 ft of water. A forecast, not a measurement.")).toBeVisible();
    // The marine text is its own section, closed, laid out by the product's own period names.
    const marine = zone(page, "Nearshore marine forecast");
    await expect(header(page, "Nearshore marine forecast")).toContainText("Issued Oct 14, 9:06 AM · 1 periods");
    await unfold(page, "Nearshore marine forecast");
    await expect(marine.getByText("Pentwater to Manistee MI · issued Oct 14, 9:06 AM")).toBeVisible();
    await expect(marine.getByText("REST OF TODAY", { exact: true })).toBeVisible();
    await expect(marine.getByText("Southwest winds 10 to 20 knots. Waves 1 to 3 feet.", { exact: true })).toBeVisible();
    await expect(forecast.getByText("Stale", { exact: true })).toBeVisible();
    await expect(forecast.getByRole("link", { name: "See the current forecast at weather.gov" })).toHaveAttribute("href", "https://forecast.weather.gov/shmrn.php?mz=lmz849");
  });

  test("the forecast leads the screen: summary fields, the chart and the hour strip, all from the same hours", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await toResult(page);
    await page.getByRole("button", { name: /^(Full|View) conditions$/ }).first().click();
    const forecast = zone(page, "Forecast");
    // Closed or open, the header carries the glance: the wind at its forecast hour, the peak to come, the wave range.
    await expect(page.locator("[data-forecast-open] .wl-collapse-head")).toContainText(/^ForecastWind \d+ mph SW at \d+ [AP]M, \d+ mph SW by 11 PM · waves 2–4 ft( · rain to \d+%)?$/);
    for (const label of ["Wind now", "Peak wind", "Waves", "Rain", "Sunrise", "Sunset"]) await expect(forecast.getByText(label, { exact: true }).first()).toBeVisible();
    await expect(forecast.locator(".wl-field", { hasText: "Wind now" })).toContainText(/SW · forecast for 10 AM/);
    await expect(forecast.locator(".wl-field", { hasText: "Rain" })).toContainText(/23%11 PM · highest chance, forecast/);
    // The advisory, the summary fields and the top of the chart are inside the first two screens.
    const chart = forecast.getByRole("img", { name: /^Wind \d+ mph from the SW at 12 AM, peak \d+ mph from the SW at 11 PM\. Waves 2 to 4 ft\./ });
    await expect(chart).toBeVisible();
    for (const part of [page.getByRole("region", { name: headline }), forecast.locator(".wl-field").first(), chart]) expect((await part.boundingBox())!.y).toBeLessThan(2 * 844);
    await expect(chart.getByText("Now", { exact: true })).toHaveCount(1);
    await screens(page, "conditions");
    // The hour strip opens on the current hour.
    const focus = forecast.locator(".wl-hour[data-focus]");
    await expect(focus).toHaveAttribute("data-hour", "10 AM");
    // It was scrolled sideways into the strip's window, without moving the page.
    expect(await focus.evaluate((card) => { const strip = card.parentElement!, a = card.getBoundingClientRect(), b = strip.getBoundingClientRect(); return strip.scrollLeft > 0 && a.left >= b.left && a.right <= b.right; })).toBe(true);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    // Only the strip scrolls sideways, never the page.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await expect(forecast.locator(".wl-hour").first().getByRole("img")).toHaveAttribute("aria-label", /^(Clear|Night, clear|Partly cloudy|Night, partly cloudy|Cloudy|Showers|Rain likely|Thunderstorms)$/);
    // The chart, the strip and the table say the same thing for every hour.
    const numbers = await forecast.evaluate((el) => {
      const text = (n: Element | null | undefined) => n?.textContent?.trim() ?? "";
      const by = (sel: string, read: (n: Element) => string) => Object.fromEntries([...el.querySelectorAll(sel)].map((n) => [n.getAttribute("data-hour"), read(n)]));
      return {
        chart: by("svg rect[data-hour]", (n) => n.getAttribute("data-mph") ?? ""),
        strip: by(".wl-hour", (n) => text(n.querySelector('[data-field="wind"]'))),
        table: by("tbody tr", (n) => text(n.querySelector('[data-field="wind"]'))),
        stripWaves: by(".wl-hour", (n) => text(n.querySelector('[data-field="waves"]'))), tableWaves: by("tbody tr", (n) => text(n.querySelector('[data-field="waves"]'))),
        stripRain: by(".wl-hour", (n) => text(n.querySelector('[data-field="rain"]'))), tableRain: by("tbody tr", (n) => text(n.querySelector('[data-field="rain"]'))),
      };
    });
    expect(Object.keys(numbers.chart)).toHaveLength(24);
    expect(numbers.strip).toEqual(numbers.chart);
    expect(numbers.table).toEqual(numbers.chart);
    expect(numbers.stripWaves).toEqual(numbers.tableWaves);
    expect(numbers.stripRain).toEqual(numbers.tableRain);
    // Nothing on the screen rates the day. (The Weather Service's own words are in the advisory and the marine text.)
    const words = await page.locator("main").evaluate((el) => { const copy = el.cloneNode(true) as HTMLElement; copy.querySelectorAll(".bg-alert-soft, .bg-warn-soft, dl").forEach((n) => n.remove()); return copy.textContent ?? ""; });
    expect(words).not.toMatch(/\b(calm|rough|safe|unsafe|dangerous|hazardous|good|bad|poor|ideal|fishable)\b/i);
  });

  test("sections fold by tap and by keyboard, say so, and stay as they were left", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await toResult(page);
    await page.getByRole("button", { name: /^(Full|View) conditions$/ }).first().click();
    // On the Weather screen the Forecast is shown open, with no toggle; the longer reads open in place (docs/WEATHER-RADAR.md, 2).
    await expect(page.locator("[data-forecast-open]")).toBeVisible();
    await expect(page.locator("[data-forecast-open] [aria-expanded]")).toHaveCount(0);
    const titles = ["Temperature at depth", "Water stations", "Wind stations", "Wind, last 48 hours", "Nearshore marine forecast", "Farther stations, not used"];
    const states = async () => Object.fromEntries(await Promise.all(titles.map(async (t) => [t, (await header(page, t).count()) ? await header(page, t).getAttribute("aria-expanded") : "absent"])));
    expect(await states()).toMatchObject({ "Temperature at depth": "true", "Wind, last 48 hours": "false", "Nearshore marine forecast": "false" });
    // By keyboard: the header is a button named by its title and summary, and it controls its body.
    const wind = header(page, "Wind, last 48 hours");
    await wind.focus();
    await page.keyboard.press("Enter");
    await expect(wind).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator(`[id="${await wind.getAttribute("aria-controls")}"]`)).toBeVisible();
    await page.keyboard.press("Space");
    await expect(wind).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator(`[id="${await wind.getAttribute("aria-controls")}"]`)).toBeHidden();
    expect((await wind.boundingBox())!.height).toBeGreaterThanOrEqual(56);
    // By tap, then away and back: the marine forecast stays open and the temperature at depth stays closed.
    await header(page, "Nearshore marine forecast").click();
    await header(page, "Temperature at depth").click();
    await page.getByRole("button", { name: /^Back/ }).first().click();
    await shown(page);
    await page.getByRole("button", { name: /^(Full|View) conditions$/ }).first().click();
    await expect(header(page, "Nearshore marine forecast")).toHaveAttribute("aria-expanded", "true");
    await expect(header(page, "Temperature at depth")).toHaveAttribute("aria-expanded", "false");
    // Closed, every section still shows its title and summary.
    for (const t of titles) if (await header(page, t).count()) {
      if ((await header(page, t).getAttribute("aria-expanded")) === "true") await header(page, t).click();
      await expect(header(page, t)).toHaveAttribute("aria-expanded", "false");
      expect((await header(page, t).innerText()).split("\n").filter(Boolean).length).toBeGreaterThanOrEqual(2);
    }
  });

  test("G38: today's alert does not show on another day", async ({ page }) => {
    await open(page, "Ludington");
    await expect(page.getByText(headline, { exact: true })).toHaveCount(0); // nothing to show until there is a result
    await (await daySheet(page)).getByRole("button", { name: "Tomorrow" }).click();
    await closeSheet(page);
    await choose(page, "Water clarity", "Clear");
    await choose(page, "Wind", "Breezy or more"); // tomorrow's hours are not in the cache
    await choose(page, "What you know", "I know the break");
    await page.getByLabel("Break depth, in feet").fill("60");
    await shown(page);
    await expect(page.getByText(headline, { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: /^(Full|View) conditions$/ }).first().click();
    await expect(page.getByText(headline, { exact: true })).toHaveCount(0);
    await expect(page.getByText(/Nearshore marine forecast/)).toBeVisible(); // the text covers the coming days
  });
  // Waterline 2, part C (docs/WATERLINE-2.md): the real screens at Night, and unchanged in Day and Red light.
  test.describe("Home: the answer at the top", () => {
    test.use({ viewport: { width: 390, height: 844 } });
    const answer = (page: Page) => page.locator("[data-answer]");
    const top = async (l: Locator) => (await l.first().boundingBox())!.y + (await l.page().evaluate(() => window.scrollY));
    const bottom = async (l: Locator) => { const b = (await l.first().boundingBox())!; return b.y + b.height + (await l.page().evaluate(() => window.scrollY)); };
    const panelHead = (page: Page, title: string) => page.getByRole("button", { name: new RegExp(`^${title}`) }).first();
    /** The last recommendation the page was given, as the server sent it. */
    // The response is checked field by field below; its full type lives on the server.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const lastRec = (page: Page) => { const box: { rec: any } = { rec: null }; page.on("response", async (r) => { if (r.url().endsWith("/api/recommend") && r.ok()) { try { box.rec = await r.json(); } catch { /* aborted */ } } }); return box; };
    async function toAnswer(page: Page) {
      await open(page, "Ludington");
      await choose(page, "Water clarity", "Clear");
      await choose(page, "What you know", "I know the break");
      await page.getByLabel("Break depth, in feet").fill("60");
      await answerShown(page);
    }

    test("an open question shows above the answer card, which waits for it, and You said shows only once all are answered", async ({ page }) => {
      await open(page, "Ludington");
      const clarity = group(page, "Water clarity");
      await expect(clarity).toBeVisible();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Run this today");
      await expect(answer(page)).toContainText(/Answer the questions? above to see the setup\./);
      // The question panels open in (List add); measure once they are fully open.
      await expect(page.locator(".m-disclosure:not([data-open]):not([hidden])")).toHaveCount(0);
      await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => (a.effect as KeyframeEffect | null)?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => null))));
      expect(await bottom(clarity)).toBeLessThan(await top(answer(page)));
      await expect(page.locator("[data-you-said]")).toHaveCount(0);
      await choose(page, "Water clarity", "Clear");
      await choose(page, "What you know", "I know the break");
      await page.getByLabel("Break depth, in feet").fill("60");
      await answerShown(page);
      await expect(clarity).toHaveCount(0);
      await expect(page.locator("[data-you-said]")).toHaveText("From Clear water · 60 ftChange answers");
    });

    test("the advisory, the answer card, the summary, the water card and Go deeper, in that order; the port button in the top bar and Start a trip above the tabs", async ({ page }) => {
      await toAnswer(page);
      // docs/HOME-NAV.md: the port button is in the top bar and Start a trip in the bar above the tabs, out of the page's order.
      await expect(page.locator("header [data-trip-card]")).toHaveCount(1);
      await expect(page.locator("[data-bottom-bars] [data-start-button]")).toHaveCount(1);
      const blocks = [page.locator("[data-advisory]"), answer(page), page.locator("[data-you-said]"), page.getByRole("region", { name: "Conditions brief" }), ...(HOME_HIDDEN.askToday ? [] : [page.locator("[data-ask-home]")]), page.locator("[data-water-now]"),
        page.locator("[data-home-forecast]"), panelHead(page, "Water column"), ...(HOME_HIDDEN.why ? [] : [panelHead(page, "Why the app thinks so")]), panelHead(page, "Tips and notes"), panelHead(page, "Season notes")];
      const tops: number[] = [];
      for (const b of blocks) { await expect(b.first()).toBeAttached(); tops.push(await top(b)); }
      expect(tops).toEqual([...tops].sort((x, y) => x - y));
      await expect(page.getByRole("region", { name: "Conditions brief" })).toBeVisible();
      // One h1, the answer's. The trip card names the port, the day and the update time.
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Run this today");
      await expect(page.locator("[data-port-name]")).toHaveText("Ludington");
      await expect(page.locator("[data-date-line]")).toHaveText(/^Today, Wed Oct 14 · \d+:\d\d (AM|PM)$/);
      await expect(page.locator("[data-your-time]")).toHaveCount(0);
      // One filled button, Start a trip; every control at least 48px; a spread row 56px.
      expect(await page.locator(".wl-btn-primary").count()).toBe(1);
      for (const l of [page.locator("[data-port-button]"), page.locator("[data-advisory]"), ...(HOME_HIDDEN.why ? [] : [page.getByRole("button", { name: "Why this setup" }).first()]), page.getByRole("button", { name: "Full conditions" })]) expect((await l.boundingBox())!.height).toBeGreaterThanOrEqual(48);
      for (const r of await page.locator("[data-spread-row]").all()) expect((await r.boundingBox())!.height).toBeGreaterThanOrEqual(56);
      // The closed panels start closed.
      for (const t of PANELS) await expect(panelHead(page, t)).toHaveAttribute("aria-expanded", "false");
      await screens(page, "home-top-closed", [390]);
    });

    test("every number on the answer card and the tiles is one the result, and the conditions already give", async ({ page }) => {
      const box = lastRec(page);
      await toAnswer(page);
      await expect.poll(() => box.rec?.status).toBe("ok");
      const rec = box.rec, setups = rec.engine.setups as { depth_ft: { min: number; max: number }; lure_type: string }[];
      const r1 = (r: { min: number; max: number }) => `${r.min.toFixed(1)}–${r.max.toFixed(1)}`;
      const r0 = (r: { min: number; max: number }) => (r.min === r.max ? `${r.min}` : `${r.min}–${r.max}`);
      const depth = { min: Math.min(...setups.map((s) => s.depth_ft.min)), max: Math.max(...setups.map((s) => s.depth_ft.max)) };
      // docs/HOME-NAV.md, 2: the label, the dial's scale, the number in its middle, then its line.
      await expect(page.locator("[data-answer-speed]")).toHaveText(`Speed at the lure1234${r1(rec.engine.spread_speed_mph)} mphCan differ from your GPS`);
      await expect(page.locator("[data-answer-depth] .h1c-big-num")).toHaveText(`${r0(depth)} ft`);
      expect((await page.locator("[data-spread-row] .h1c-count .wl-num").allTextContents()).reduce((n, t) => n + Number(t), 0)).toBe(setups.length);
      // One row a lure type, with its line count; the first is the top pick.
      const types = [...new Set(setups.map((s) => s.lure_type))];
      await expect(page.locator("[data-spread-row]")).toHaveCount(types.length);
      for (const t of types) await expect(page.locator(`[data-spread-row="${t}"]`)).toContainText(new RegExp(`${setups.filter((s) => s.lure_type === t).length}lines?$`));
      await expect(page.locator(`[data-spread-row="${types[0]}"]`)).toContainText("Top pick");
      // Wind from the station the result read; water from the surface temperature it used.
      const station = rec.conditions.readings.find((x: { used_for: string[]; wind_speed_mph: number | null }) => x.used_for.includes("wind") && x.wind_speed_mph !== null);
      if (station) await expect(page.locator('[data-now-tile="wind"] .home-now-num')).toHaveText(new RegExp(`^${Math.round(station.wind_speed_mph)} mph`));
      // With no surface temperature, the tile says so rather than guess.
      if (rec.conditions.water_temp_surface_f === null) await expect(page.locator('[data-now-tile="water"]')).toHaveText("Water—No reading");
      else await expect(page.locator('[data-now-tile="water"] .home-now-num')).toHaveText(`${Math.round(rec.conditions.water_temp_surface_f)} °F`);
      if (rec.conditions.forecast_panel.observed_waves) {
        // The buoy's height leads, with where it is from and how old (docs/HOME-POLISH.md, 1).
        await expect(page.locator('[data-now-tile="waves"] .home-now-num')).toHaveText(`${rec.conditions.forecast_panel.observed_waves.height_ft} ft`);
        await expect(page.locator('[data-now-tile="waves"] [data-tile-from]')).toHaveText(/^(Buoy|Station) · \d+ (min|hr|days?) old$/);
      }
      const waves = (await page.locator('[data-now-tile="waves"] .home-now-num').textContent())!.replace(/\s*ft$/, "");
      const speed = (await page.locator("[data-answer-speed] .h1c-big-num").textContent())!.replace(/\s*mph$/, "");
      expect(speed).toMatch(/\d/);
      expect(waves.length).toBeGreaterThan(0);
    });

    test("a spread row opens its lure panel in place, one at a time, with no sideways scroll; Why this setup opens Why the app thinks so", async ({ page }) => {
      await toAnswer(page);
      const rows = page.locator("[data-spread-row]");
      const last = (await rows.last().getAttribute("data-spread-row"))!;
      await rows.last().click();
      await expect(rows.last()).toHaveAttribute("aria-expanded", "true");
      await expect(panelHead(page, "Tips and notes")).toHaveAttribute("aria-expanded", "false");
      await expect(page.locator(`[data-lure-panel="${last}"]`)).toBeInViewport();
      if ((await rows.count()) > 1) {
        await rows.first().click();
        await expect(rows.first()).toHaveAttribute("aria-expanded", "true");
        await expect(rows.last()).toHaveAttribute("aria-expanded", "false");
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      // A colour's picture opens the lure drawer from inside the panel.
      const zoom = page.locator("[data-answer] [data-lure-panel] [data-lure-zoom]").filter({ visible: true }).first();
      if (await zoom.count()) {
        await zoom.click();
        await expect(page.locator("dialog.m-sheet:has([data-lure-zoom-handle])")).toBeVisible();
        await page.keyboard.press("Escape");
      }
      await page.evaluate(() => window.scrollTo(0, 0));
      if (!HOME_HIDDEN.why) await page.getByRole("button", { name: "Why this setup" }).first().click();
      if (!HOME_HIDDEN.why) await expect(panelHead(page, "Why the app thinks so")).toHaveAttribute("aria-expanded", "true");
      if (HOME_HIDDEN.why) await expect(page.getByRole("button", { name: "Why this setup" })).toHaveCount(0); // no link into a hidden panel
      if (!HOME_HIDDEN.why) await expect.poll(() => page.locator("#home-why").evaluate((el) => Math.abs(el.getBoundingClientRect().top))).toBeLessThan(120);
      if (!HOME_HIDDEN.why) await expect(page.getByText(/^\d+ reasons?: /).first()).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, 0));
      await screens(page, "home-top-details", [390]);
    });

    test("the date line says Stale in words when the last refresh is old, and Refresh in the sheet refreshes", async ({ page }) => {
      await page.route("**/api/recommend", async (route) => {
        try {
          const res = await route.fetch(); const body = await res.json();
          // The last refresh seven hours before now: the chip's own clock, not the water reading's.
          if (body.day && body.conditions) body.day.checked_at = new Date(Date.parse(body.conditions.now) - 7 * 3_600_000).toISOString();
          await route.fulfill({ response: res, json: body });
        } catch { /* the page moved on */ }
      });
      await toAnswer(page);
      const line = page.locator("[data-fresh]");
      await expect(line).toHaveText(/^Today, Wed Oct 14 · Stale · \d+:\d\d (AM|PM)$/);
      await expect(line).toHaveAttribute("data-fresh", "stale");
      let asked = 0;
      page.on("request", (r) => { if (r.url().endsWith("/api/recommend")) asked++; });
      await (await daySheet(page)).locator("[data-refresh]").click();
      await expect.poll(() => asked).toBeGreaterThan(0);
      await page.unrouteAll({ behavior: "ignoreErrors" });
    });

    test("each closed panel remembers its state after a reload", async ({ page }) => {
      await toAnswer(page);
      await panelHead(page, "Water column").click();
      await panelHead(page, "Tips and notes").click();
      await page.reload();
      await choose(page, "What you know", "I know the break");
      await page.getByLabel("Break depth, in feet").fill("60");
      await answerShown(page);
      await expect(panelHead(page, "Water column")).toHaveAttribute("aria-expanded", "true");
      if (!HOME_HIDDEN.why) await expect(panelHead(page, "Why the app thinks so")).toHaveAttribute("aria-expanded", "false");
      await expect(panelHead(page, "Tips and notes")).toHaveAttribute("aria-expanded", "true");
      await expect(panelHead(page, "Water column")).toContainText(/Where \d+(–\d+)? ft sits today/);
    });

    test("nothing the phone result showed before is missing", async ({ page }) => {
      await toAnswer(page);
      await shown(page); // opens the three panels
      await expect(page.getByRole("group", { name: /^Lure depths against water temperature/ })).toHaveCount(1);
      // Speed: the chart when the lure types differ, else one line (docs/MOBILE-POLISH.md, 3).
      expect(await page.getByRole("group", { name: /^Speed at the lure by lure type/ }).count() + await page.locator("[data-speed-line]").count()).toBe(HOME_HIDDEN.speed ? 0 : 1);
      await expect(page.getByRole("region", { name: "Season" })).toBeVisible();
      if (!HOME_HIDDEN.why) await expect(page.getByRole("list", { name: "What the setup is based on" })).toBeVisible();
      await expect(page.getByText(/^(Low|Medium|High) confidence · /).first()).toBeVisible();
      for (const name of ["Full conditions", /^Change /, ...(HOME_HIDDEN.why ? [] : ["Why this setup"])]) await expect(page.getByRole("button", { name }).first()).toBeVisible();
      await expect(page.getByRole("link", { name: /^Fishing reports/ })).toBeVisible();
      // Every lure type has its row, and each row opens its own panel in place (docs/LURE-IN-PLACE.md).
      expect(await page.locator("[data-lure-panel]").count()).toBe(await page.locator("[data-spread-row]").count());
      await expect(page.locator("[data-lure-panel]").filter({ visible: true })).toHaveCount(1);
      if (!HOME_HIDDEN.goodToKnow) for (const h of ["Good to know"]) await expect(page.getByRole("heading", { name: h })).toBeVisible();
      await expect(page.getByRole("heading", { name: /^(If nothing bites|How to run it)$/ })).toBeVisible();
      if (!HOME_HIDDEN.why) await expect(page.getByText("What these reasons rest on").first()).toBeVisible();
      await expect(page.locator("[data-home-forecast]")).toBeVisible();
    });
  });

  const THEMES = ["night", "day", "red"] as const;
  const forecastPanel = (page: Page) => zone(page, "Forecast");
  async function themedResult(page: Page, theme: (typeof THEMES)[number], date?: string) {
    await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
    if (!date) return toResult(page);
    // Another day: the forecast for it is put in first, so there are hours to draw the angler's time on.
    const port = (await db.query("select id from public.ports where name = 'Ludington'")).rows[0].id;
    await db.query(
      `insert into public.forecasts (port_id, valid_at, fetched_at, sky_cover_pct, precip_pct, air_temp_c, wind_dir_deg, wind_speed_ms)
       select $1, timestamptz '${date}T04:00:00Z' + (h || ' hours')::interval, '2026-10-14T13:30:00Z', 20 + h, h, 10, 225, 4 + h / 10.0 from generate_series(0, 23) h
       on conflict (port_id, valid_at) do nothing`, [port]);
    await start(page, date, "Ludington");
    // With a forecast in, the app asks only what it cannot answer itself.
    for (const [legend, option] of [["Time on the water", "Midday"], ["Water clarity", "Clear"], ["Sky", "Bright"], ["Wind", "Breezy or more"], ["What you know", "I know the break"]] as const) if (await group(page, legend).count()) await choose(page, legend, option);
    if (await page.getByLabel("Break depth, in feet").count()) await page.getByLabel("Break depth, in feet").fill("60");
    await shown(page);
  }
  const themedConditions = async (page: Page, theme: (typeof THEMES)[number], date?: string) => { await themedResult(page, theme, date); await page.getByRole("button", { name: /^(Full|View) conditions$/ }).first().click(); await expect(page.getByRole("heading", { level: 1, name: "Weather" })).toBeVisible(); await expect(page.locator("[data-weather-forecast]")).toBeVisible(); };

  test.describe("screens at Night", () => {
    test("Result: the scene is behind the page, panels are glass, the gauge track is glass, and the data stays solid", async ({ page }) => {
      await themedResult(page, "night");
      expect((await style(page, "body", ["background-image"]))["background-image"]).toMatch(/^radial-gradient\(.*radial-gradient\(.*radial-gradient\(.*radial-gradient\(.*radial-gradient\(/);
      // Nothing opaque sits between the scene and the panels.
      expect(await page.evaluate(() => { const out: string[] = []; for (let el = document.querySelector("section.wl-panel")!.parentElement; el && el !== document.body; el = el.parentElement) { const c = getComputedStyle(el).backgroundColor; if (c !== "rgba(0, 0, 0, 0)") out.push(`${el.tagName}.${el.className}: ${c}`); } return out; })).toEqual([]);
      const panels = await page.locator("section.wl-panel").evaluateAll((all) => all.map((el) => { const s = getComputedStyle(el); return { blur: s.backdropFilter, radius: s.borderTopLeftRadius, edge: s.borderTopColor }; }));
      expect(panels.length).toBeGreaterThan(1);
      // Home, refined (docs/HOME-REFINE.md): glass panels on the phone Home have 16px corners.
      for (const p of panels) expect(p).toEqual({ blur: "blur(28px) saturate(1.7)", radius: "16px", edge: "rgba(255, 255, 255, 0.14)" });
      // Header strips and hairlines inside the glass.
      // The setup cards that carried one now open in place in Run this today (docs/LURE-IN-PLACE.md); a header strip shows when the angler has notes.
      if (await page.locator("section.wl-panel .wl-panel-head").count()) expect(await style(page, "section.wl-panel .wl-panel-head", ["background-color", "border-bottom-color"])).toEqual({ "background-color": "rgba(255, 255, 255, 0.035)", "border-bottom-color": "rgba(255, 255, 255, 0.1)" });
      // The water column's lure bars keep their own colour at full strength.
      expect((await style(page, ".wc-bar", ["fill", "opacity"]))).toEqual({ fill: await token(page, "viz-3"), opacity: "1" });
      // One h1, and no more than one lume button (this screen has none: nothing here is the step forward).
      await expect(page.locator("h1")).toHaveCount(1);
      expect(await page.locator(".wl-btn-primary:visible").count()).toBeLessThanOrEqual(1);
      // Secondary buttons, neutral chips and the port select are glass controls; a status chip keeps its own fill.
      // The port select sits behind Change port now.
      if (!(await page.locator("select.wl-glass-control").count())) await page.locator("[data-port-button]").click();
      for (const sel of [".wl-btn.wl-glass-control", ".wl-chip.wl-glass-control", "select.wl-glass-control"]) expect((await style(page, sel, ["backdrop-filter", "border-top-left-radius"])), sel).toEqual({ "backdrop-filter": "blur(28px) saturate(1.7)", "border-top-left-radius": "8px" }); // 8px controls on Home (docs/HOME-REFINE.md)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    });

    test("Conditions today: the advisory stays solid, the Forecast is glass, the NOW card alone is lume, and the table toggle is a capsule", async ({ page }) => {
      await themedConditions(page, "night");
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.locator(".wl-btn-primary:visible")).toHaveCount(0); // this screen moves you nowhere: no primary action
      // A warning is never see-through.
      const advisory = page.locator("section.bg-alert-soft").first();
      expect(await advisory.evaluate((el) => { const s = getComputedStyle(el); return [s.backgroundColor, s.backgroundImage, s.backdropFilter]; })).toEqual([await token(page, "alert-soft"), "none", "none"]);
      const forecast = forecastPanel(page);
      expect(await forecast.evaluate((el) => getComputedStyle(el).backdropFilter)).toBe("blur(28px) saturate(1.7)");
      // The header sits on the glass strip. On the Weather screen the Forecast is shown open, so it has no chevron.
      expect(await forecast.locator(".wl-collapse-head").evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgba(255, 255, 255, 0.035)");
      await expect(forecast.locator(".wl-chev-wrap")).toHaveCount(0);
      expect((await forecast.locator(".wl-collapse-head").boundingBox())!.height).toBeGreaterThanOrEqual(56);
      // The chart sits in an inner-glass frame; night hours are shaded, daylight hours are not; bars keep their colour.
      const frame = forecast.locator(".wl-chart-frame");
      // Weather uses Home's corners (docs/HOME-REFINE.md): an inner tile is 12px.
      expect(await frame.evaluate((el) => { const s = getComputedStyle(el); return [s.borderTopLeftRadius, s.backdropFilter]; })).toEqual(["12px", "blur(28px) saturate(1.7)"]);
      const grounds = await frame.locator("svg rect[data-ground]").evaluateAll((all) => [...new Set(all.map((r) => getComputedStyle(r).fill))].sort());
      expect(grounds).toEqual(["rgba(0, 0, 0, 0)", "rgba(0, 0, 0, 0.28)"].sort());
      // The wind is one line at full strength over a soft area that fades down; data is never glass.
      const viz5 = await token(page, "viz-5");
      expect(await frame.locator("svg path[data-line]").evaluate((el) => { const c = getComputedStyle(el); return [c.stroke, c.strokeWidth, c.fill, c.opacity]; })).toEqual([viz5, "2.5px", "none", "1"]);
      expect(await frame.locator("svg path[data-area]").evaluate((el) => getComputedStyle(el).fill)).toMatch(/^url\(/);
      expect(await frame.locator("svg linearGradient stop").evaluateAll((all) => all.map((el) => { const c = getComputedStyle(el); return [c.stopColor, c.stopOpacity]; }))).toEqual([[viz5, "0.45"], [await token(page, "viz-1"), "0.05"]]);
      // Dashed grid lines at white 12%, each with its number; direction dials at white 8% with an 18% edge, every third hour, with the compass point.
      const grid = await frame.locator("svg line[data-grid]").evaluateAll((all) => all.map((el) => { const c = getComputedStyle(el); return [c.stroke, c.strokeDasharray]; }));
      expect(grid.length).toBeGreaterThan(0);
      for (const g of grid) expect(g).toEqual(["rgba(255, 255, 255, 0.12)", "2px, 4px"]);
      // Sizes are read at rest, not while a pressed control eases back.
      await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => (a.effect as KeyframeEffect | null)?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => null))));
      const dials = await frame.locator(".wl-dial").evaluateAll((all) => all.map((el) => { const c = getComputedStyle(el), b = el.getBoundingClientRect(); return { size: [b.width, b.height], fill: c.backgroundColor, edge: c.boxShadow, point: el.nextElementSibling?.textContent }; }));
      expect(dials).toHaveLength(8);
      for (const d of dials) { expect(d).toMatchObject({ size: [22, 22], fill: "rgba(255, 255, 255, 0.08)", point: "SW" }); expect(d.edge).toContain("rgba(255, 255, 255, 0.18)"); }
      await expect(frame.getByText("Wind by hour · mph", { exact: true })).toBeVisible();
      await expect(frame.locator("[data-peak]")).toHaveText(/^Peak \d+ at 11 PM$/);
      // Today there is no "your time": the legend lists Now and Night, and nothing on the screen is ember.
      await expect(frame.getByRole("list", { name: "Chart key" }).getByRole("listitem")).toHaveText(["Now", "Night"]);
      await expect(page.locator(".wl-ember-dot, .wl-ember-bar, .wl-ember-underline, .text-ember-text")).toHaveCount(0);
      // Hour cards are inner glass at 22px. The NOW card has the lume edge, a soft ring and a lume time; no other card has an accent.
      await expect(forecast.locator(".wl-hour[data-now] .wl-hour-time")).toHaveText("Now, 10 AM, the current hour");
      // Today the angler has chosen no hours, so there is no "During your time" card; the source pill is under the title.
      await expect(page.getByRole("region", { name: "During your time" })).toHaveCount(0);
      await expect(page.locator(".wl-chip-outline", { hasText: "Forecast · NWS" })).toBeVisible();
      const cards = await forecast.locator(".wl-hour").evaluateAll((all) => all.map((el) => { const s = getComputedStyle(el); return { now: el.hasAttribute("data-now"), radius: s.borderTopLeftRadius, edge: s.borderTopColor, ring: /0px 0px 0px 3px/.test(s.boxShadow), time: getComputedStyle(el.querySelector(".wl-hour-time")!).color }; }));
      expect(cards.filter((c) => c.now)).toHaveLength(1);
      const lume = rgb(await token(page, "lume")), ink2 = await token(page, "ink-2");
      for (const c of cards) {
        expect(c.radius).toBe("12px"); // Home's tile corner, as Home's own forecast draws it (docs/HOME-REFINE.md)
        if (c.now) { expect(c.edge).toMatch(new RegExp(`${lume.join(", ")}, 0\\.85\\)|color\\(srgb .* / 0\\.85\\)`)); expect(c.ring).toBe(true); expect(c.time).toBe(await token(page, "lume-text")); }
        else expect({ edge: c.edge, ring: c.ring, time: c.time }).toEqual({ edge: "rgba(255, 255, 255, 0.14)", ring: false, time: ink2 });
      }
      // "Show as a table" is a text link like Full conditions, 48px tall with lume words, and it still opens the table (docs/MOBILE-POLISH.md, 8).
      const toggle = forecast.locator("summary.wl-table-toggle");
      expect(await toggle.evaluate((el) => { const s = getComputedStyle(el), b = el.getBoundingClientRect(); return [Math.round(b.height), s.color, s.backgroundColor, b.width < 300]; })).toEqual([48, await token(page, "lume-text"), "rgba(0, 0, 0, 0)", true]);
      await toggle.click();
      await expect(forecast.getByRole("table", { name: "Forecast by hour" })).toBeVisible();
      // The sky key and every hour's own words are still there.
      await expect(forecast.getByRole("region", { name: "Sky key" }).getByRole("listitem")).toHaveCount(8);
      for (const card of await forecast.locator(".wl-hour").all()) { await expect(card.getByRole("img")).toHaveAttribute("aria-label", /\S/); await expect(card.locator("[data-field='rain']")).toHaveText(/^(\d+%|—)$/); }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    });

    test("small text on an hour card and in the chart frame passes AA over the glass", async ({ page }) => {
      await themedConditions(page, "night");
      const forecast = forecastPanel(page);
      // Everything small on glass is ink-2 at Night, including what Waterline sets in ink-3 elsewhere.
      const ink2 = await token(page, "ink-2");
      for (const [sel, ink] of [[".wl-hour:not([data-now]) [data-field='rain']", ink2], [".wl-chart-frame .wl-legend li", ink2], [".wl-sky-key li span", ink2], [".wl-collapse-head .text-small", ink2], [".wl-field .wl-label", ink2], [".wl-chart-frame .text-ink-3", ink2]] as const) {
        const line = forecast.locator(sel).first();
        expect(await line.evaluate((el) => getComputedStyle(el).color), sel).toBe(ink);
        expect(await contrastOver(line, ink), sel).toBeGreaterThanOrEqual(4.5);
      }
    });
  });

  test.describe("your time, in ember", () => {
    for (const theme of THEMES) {
      test(`${theme}: on another day the angler's hours are marked only by a dot, a 3px bar, an underline and the words`, async ({ page }) => {
        await themedConditions(page, theme, "2026-10-16");
        // Words on glass read the on-glass colour: the token itself, or a shade darker in Day.
        const ember = await token(page, "ember"), emberText = await token(page, "on-glass-ember-text");
        // Under the title: a pill with an ember dot and the hours.
        await rest(page);
        const pill = page.locator("[data-your-time]");
        await expect(pill).toHaveText(/^Your time \d{1,2}( [AP]M)?–\d{1,2} [AP]M$/);
        expect(await pill.locator(".wl-ember-dot").evaluate((el) => [el.getBoundingClientRect().width, getComputedStyle(el).backgroundColor])).toEqual([8, ember]);
        const forecast = forecastPanel(page), frame = forecast.locator(".wl-chart-frame");
        // The section leads with the angler's hours, and a card gives the range of wind, waves and rain across them.
        await expect(page.locator("[data-forecast-open] .wl-collapse-head")).toContainText(/^ForecastYour time: \d+(–\d+)? mph SW(, waves [\d.]+(–[\d.]+)? ft)?(, rain to \d+%)?$/);
        const during = page.getByRole("region", { name: "During your time" });
        await expect(during.getByRole("heading", { name: "During your time" })).toBeVisible();
        await expect(during.locator(".wl-chip")).toHaveText(/^\d{1,2}( [AP]M)?–\d{1,2} [AP]M$/);
        expect(await during.locator(".wl-chip .wl-ember-dot").evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(ember);
        expect(await during.locator(".wl-field").evaluateAll((all) => all.map((f) => f.querySelector(".wl-label")!.textContent))).toEqual(["Wind", "Waves", "Rain"]);
        await expect(during.locator(".wl-field", { hasText: "Wind" })).toContainText(/^Wind\d+(–\d+)?mphSW$/);
        await expect(during.locator(".wl-field", { hasText: "Rain" })).toContainText(/^Rain\d+(–\d+)?%(Steady|Highest at \d{1,2} [AP]M)$/);
        // Its ground is inner glass in every theme; never ember.
        expect(await during.evaluate((el) => { const c = getComputedStyle(el); return [c.backdropFilter !== "none", c.backgroundColor, c.borderTopLeftRadius]; })).toEqual([true, "rgba(0, 0, 0, 0)", "12px"]); // Home's tile corner
        // On the chart: a 3px ember bar along the top of those hours, the words under it, and no band behind them in Day or Red light.
        const bar = frame.locator(".relative > .wl-ember-bar");
        expect(await bar.evaluate((el) => { const b = el.getBoundingClientRect(), p = el.parentElement!.getBoundingClientRect(), s = getComputedStyle(el); return [Math.round(b.height), s.backgroundColor, Math.round(b.top - p.top), b.width > 20]; })).toEqual([3, ember, 0, true]);
        const words = frame.getByText("Your time", { exact: true }).first();
        expect(await words.evaluate((el) => { const s = getComputedStyle(el); return [s.color, s.textTransform, s.fontSize]; })).toEqual([emberText, "uppercase", "12px"]);
        expect(await frame.locator("svg rect[data-yours]").evaluate((r) => getComputedStyle(r).fill)).toBe({ night: "rgba(255, 255, 255, 0.05)", day: "rgba(5, 7, 10, 0.035)", red: "rgba(255, 122, 107, 0.05)" }[theme]);
        await expect(frame.getByRole("list", { name: "Chart key" }).getByRole("listitem")).toHaveText(["Your time", "Night"]);
        // On the strip: three hours carry a 22 by 3 underline under their time. No card is ember, and at Night none is lume.
        const yours = forecast.locator(".wl-hour[data-yours]");
        await expect(yours).toHaveCount(3);
        // A card that was just tapped is still easing back from its press; measure at rest.
        await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => (a.effect as KeyframeEffect | null)?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => null))));
        for (const card of await yours.all()) expect(await card.locator(".wl-ember-underline").evaluate((el) => { const b = el.getBoundingClientRect(); return [b.width, b.height, getComputedStyle(el).backgroundColor]; })).toEqual([22, 3, ember]);
        await expect(forecast.locator(".wl-hour:not([data-yours]) .wl-ember-underline")).toHaveCount(0);
        await expect(forecast.locator(".wl-hour[data-now]")).toHaveCount(0);
        // Nothing anywhere on the screen is filled, edged or ringed in ember beyond those marks.
        const stray = await page.evaluate(([e, soft]) => [...document.querySelectorAll("main *")].filter((el) => {
          const s = getComputedStyle(el);
          if (el.matches(".wl-ember-dot, .wl-ember-bar, .wl-ember-underline, .wl-chip-ember")) return false;
          // A border or outline counts only when it is drawn: with none, its colour is just the text colour.
          return [s.backgroundColor, s.borderTopStyle !== "none" && s.borderTopWidth !== "0px" ? s.borderTopColor : "", s.outlineStyle !== "none" ? s.outlineColor : ""].some((c) => c === e || c === soft) || s.boxShadow.includes(e!.replace("rgb", "").replace(")", ""));
        }).map((el) => el.className.toString()), [ember, await token(page, "ember-soft")]);
        expect(stray).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      });
    }
  });

  test("text that sits on the bare page, outside any glass, passes AA in every theme, on the phone and on a wide screen", async ({ page }) => {
    test.setTimeout(120_000);
    const low: string[] = [];
    for (const theme of ["day", "night", "red"] as const) {
      for (const [w, where] of [[390, "result"], [390, "conditions"], [1440, "result"]] as const) {
        await page.setViewportSize({ width: w, height: 900 });
        // Session storage too: Home keeps its answers there across a visit to Weather (src/lib/home-return.ts).
        await page.evaluate((seen) => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem("tern.setup", seen); }, SEEN_SETUP.origins[0]!.localStorage[0]!.value).catch(() => {});
        if (where === "conditions") await themedConditions(page, theme); else await themedResult(page, theme);
        // Pixels are sampled under each word: wait until nothing is fading or sliding.
        await expect(page.locator("[data-exiting]")).toHaveCount(0);
        await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => (a.effect as KeyframeEffect | null)?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => null))));
        const found = await page.evaluate(() => {
          const out: { sel: string; color: string; text: string }[] = [];
          const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          const seen = new Set<Element>();
          for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            const el = n.parentElement!; if (!n.textContent?.trim() || seen.has(el)) continue;
            if (el.closest(".wl-glass-panel, .wl-glass-inner, .wl-glass-control, .wl-topbar, .sr-only, .bg-alert-soft, .wl-btn-primary, [aria-pressed='true'], .wl-day, .wl-chip, option, script, style") || (el as HTMLElement).offsetParent === null) continue;
            seen.add(el); el.setAttribute("data-probe", String(out.length));
            out.push({ sel: `[data-probe="${out.length}"]`, color: getComputedStyle(el).color, text: n.textContent.trim().slice(0, 28) });
          }
          return out;
        });
        for (const f of found) { const g = await groundUnder(page.locator(f.sel), f.color); if (g.ratio < 4.5) low.push(`${theme} ${w} ${where}: "${f.text}" ${f.color} ${g.ratio.toFixed(2)} on ${g.pixel.join(",")}`); }
        expect(found.length, `${theme} ${w} ${where}`).toBeGreaterThan(2);
      }
    }
    expect(low).toEqual([]);
  });

  // The desktop dashboard was removed (DECISIONS, Dec 2026): from 1024px wide Home is the phone layout, centred.
  test.describe("wide screens", () => {
    test("at 1440px Home is the phone layout, centred, with nothing spilling", async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await themedResult(page, "night");
      await expect(page.locator("[data-answer-speed]")).toBeVisible();
      await expect(page.locator(".dash, [data-dash-grid]")).toHaveCount(0);
      const home = (await page.locator(".home-top").first().boundingBox())!;
      expect(home.width).toBeLessThanOrEqual(448);
      expect(Math.abs(home.x + home.width / 2 - 720)).toBeLessThanOrEqual(2);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);
    });

    test("there is no Left out section", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await themedResult(page, "night");
      await shown(page);
      for (const t of PANELS) {
        const head = page.getByRole("button", { name: new RegExp(`^${t}`) }).first();
        if ((await head.getAttribute("aria-expanded")) !== "true") await head.click();
      }
      await expect(page.getByText("Left out", { exact: true })).toHaveCount(0);
    });

    test("a lure's picture in its panel opens as a bottom sheet; Escape or a long pull closes it; Next steps through the spread", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await themedResult(page, "night");
      await shown(page);
      // The lure's panel opens in place under its row in Run this today (docs/LURE-IN-PLACE.md).
      const row = page.locator("[data-spread-row]").first();
      if ((await row.getAttribute("aria-expanded")) !== "true") await row.click();
      await expect(row).toHaveAttribute("aria-expanded", "true");
      const phoneOpen = page.locator("[data-lure-panel] [data-lure-zoom]").first();
      await phoneOpen.click();
      const sheet = page.getByRole("dialog");
      await expect(sheet).toBeVisible();
      // On a phone it is a bottom sheet: full width, its bottom on the window's bottom edge, with the colours as chips.
      await expect.poll(async () => { const b = (await sheet.boundingBox())!; return [Math.round(b.x), Math.round(b.width), Math.round(b.y + b.height)]; }).toEqual([0, 390, 844]);
      await expect(sheet.getByRole("list", { name: "Colors" }).or(sheet.getByText("Not confirmed yet"))).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(sheet).toBeHidden();
      // Pulling it down far enough closes it; a short pull lets it settle back.
      await phoneOpen.click();
      await expect(sheet).toBeVisible();
      // Measured once it has finished rising.
      await expect.poll(async () => Math.round((await sheet.boundingBox())!.y + (await sheet.boundingBox())!.height)).toBe(844);
      const handle = sheet.locator("[data-lure-zoom-handle]");
      const hb = (await handle.boundingBox())!;
      await page.mouse.move(hb.x + hb.width / 2, hb.y + 10);
      await page.mouse.down(); await page.mouse.move(hb.x + hb.width / 2, hb.y + 40, { steps: 4 }); await page.mouse.up();
      await expect(sheet).toBeVisible();
      await page.mouse.move(hb.x + hb.width / 2, hb.y + 10);
      await page.mouse.down(); await page.mouse.move(hb.x + hb.width / 2, hb.y + 220, { steps: 8 }); await page.mouse.up();
      await expect(sheet).toBeHidden();
      // With two or more lures, the sheet steps through the spread: Next, then a sideways swipe back.
      const all = await page.locator("[data-lure-panel] [data-lure-zoom]").count();
      if (all > 1) {
        await phoneOpen.click();
        await expect.poll(async () => Math.round((await sheet.boundingBox())!.y + (await sheet.boundingBox())!.height)).toBe(844);
        await expect(sheet.getByText(/^1 of \d+ in your spread$/)).toBeVisible();
        const first = await sheet.getByRole("heading", { level: 2 }).textContent();
        await expect(sheet.getByRole("button", { name: "Previous lure" })).toBeDisabled();
        await sheet.getByRole("button", { name: "Next lure" }).click();
        await expect(sheet.getByText(/^2 of \d+ in your spread$/)).toBeVisible();
        await expect(sheet.getByRole("heading", { level: 2 })).not.toHaveText(first!);
        const pic = (await sheet.locator("[data-lure-zoom-pic]").boundingBox())!;
        await page.mouse.move(pic.x + 60, pic.y + pic.height / 2);
        await page.mouse.down(); await page.mouse.move(pic.x + pic.width - 40, pic.y + pic.height / 2, { steps: 6 }); await page.mouse.up();
        await expect(sheet.getByText(/^1 of \d+ in your spread$/)).toBeVisible();
        await expect(sheet.getByRole("heading", { level: 2 })).toHaveText(first!);
        await page.keyboard.press("Escape");
      }
    });
  });

  test.describe("screens in Day and Red light", () => {
    const WANT = {
      day: { panel: "linear-gradient(rgba(255, 255, 255, 0.46), rgba(255, 255, 255, 0.24))", strip: "rgba(255, 255, 255, 0.28)", hair: "rgba(5, 7, 10, 0.1)", night: "rgba(5, 7, 10, 0.05)", grid: "rgba(5, 7, 10, 0.12)", dial: "rgba(5, 7, 10, 0.06)", control: "rgba(255, 255, 255, 0.45)" },
      red: { panel: "linear-gradient(rgba(34, 7, 6, 0.62), rgba(16, 3, 2, 0.55))", strip: "rgba(255, 122, 107, 0.04)", hair: "rgba(255, 122, 107, 0.16)", night: "rgba(0, 0, 0, 0.45)", grid: "rgba(255, 122, 107, 0.12)", dial: "rgba(255, 122, 107, 0.08)", control: "rgba(255, 122, 107, 0.08)" },
    } as const;
    for (const theme of ["day", "red"] as const) {
      test(`${theme}: the scene is behind the page and the surfaces are that theme's glass; the advisory, the data and the words stay solid`, async ({ page }) => {
        await themedConditions(page, theme);
        const w = WANT[theme];
        expect((await style(page, "body", ["background-image"]))["background-image"]).toMatch(/^radial-gradient\(.*radial-gradient\(.*radial-gradient\(.*radial-gradient\(.*radial-gradient\(/);
        const forecast = forecastPanel(page);
        expect(await forecast.evaluate((el, panel) => { const c = getComputedStyle(el); return [c.backgroundImage.includes(panel), c.backdropFilter, c.borderTopLeftRadius]; }, w.panel)).toEqual([true, "blur(28px) saturate(1.7)", "16px"]); // Home's card corner
        expect(await forecast.locator(".wl-collapse-head").evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(w.strip);
        expect(await forecast.locator(".wl-fields > .wl-field + .wl-field").first().evaluate((el) => getComputedStyle(el).borderLeftColor)).toBe(w.hair);
        // A warning is never see-through.
        expect(await page.locator("section.bg-alert-soft").first().evaluate((el) => { const c = getComputedStyle(el); return [c.backgroundColor, c.backgroundImage, c.backdropFilter]; })).toEqual([await token(page, "alert-soft"), "none", "none"]);
        // The chart: night hours shaded, daylight clear, the grid and dials in the theme's glass values, the line at full strength.
        const frame = forecast.locator(".wl-chart-frame");
        expect(await frame.locator("svg rect[data-ground]").evaluateAll((all) => [...new Set(all.map((r) => getComputedStyle(r).fill))].sort())).toEqual(["rgba(0, 0, 0, 0)", w.night].sort());
        expect(await frame.locator("svg line[data-grid]").first().evaluate((el) => getComputedStyle(el).stroke)).toBe(w.grid);
        expect(await frame.locator(".wl-dial").first().evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(w.dial);
        expect(await frame.locator("svg path[data-line]").evaluate((el) => { const c = getComputedStyle(el); return [c.stroke, c.opacity]; })).toEqual([await token(page, "viz-5"), "1"]);
        // Hour cards are inner glass at 22px. NOW alone has an edge: lume, or the ink edge on Day's white glass.
        const now = rgb(await token(page, theme === "day" ? "lume-edge" : "lume"));
        const cards = await forecast.locator(".wl-hour").evaluateAll((all) => all.map((el) => { const c = getComputedStyle(el); return { now: el.hasAttribute("data-now"), radius: c.borderTopLeftRadius, edge: c.borderTopColor, blur: c.backdropFilter }; }));
        // Home's tile corner (docs/HOME-REFINE.md).
        for (const c of cards) { expect(c.radius).toBe("12px"); expect(c.blur).toBe("blur(28px) saturate(1.7)"); if (c.now) expect(c.edge).toMatch(new RegExp(`${now.join(", ")}, 0\\.85\\)|color\\(srgb .* / 0\\.85\\)`)); }
        expect(cards.filter((c) => c.now)).toHaveLength(1);
        // Controls are glass, with Home's corners; the table toggle is a text link in the on-glass lume.
        const controls = await page.locator(".wl-chip.wl-glass-control, .wl-btn.wl-glass-control").evaluateAll((all) => all.map((el) => { const c = getComputedStyle(el); return [c.borderTopLeftRadius, c.backgroundColor]; }));
        expect(controls.length).toBeGreaterThan(0);
        for (const c of controls) expect(c).toEqual(["8px", w.control]); // Home's control corner (docs/HOME-REFINE.md)
        expect(await forecast.locator("summary.wl-table-toggle").evaluate((el) => { const c = getComputedStyle(el); return [c.color, Math.round(el.getBoundingClientRect().height), c.backgroundColor]; })).toEqual([await token(page, "on-glass-lume-text"), 48, "rgba(0, 0, 0, 0)"]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      });

      test(`${theme}: every kind of text on the Forecast passes AA over the glass as drawn`, async ({ page }) => {
        await themedConditions(page, theme);
        const forecast = forecastPanel(page);
        const ink = await token(page, "ink"), ink2 = await token(page, "ink-2"), lumeText = await token(page, "on-glass-lume-text");
        for (const [sel, colour] of [[".wl-hour:not([data-now]) [data-field='rain']", ink2], [".wl-chart-frame .wl-legend li", ink2], [".wl-sky-key li span", ink2], [".wl-collapse-head .text-small", ink2], [".wl-field .wl-label", ink2], [".wl-chart-frame .text-ink-3", ink2], [".wl-collapse-head .text-title-2", ink], ["summary.wl-table-toggle", lumeText], [".wl-hour[data-now] .wl-hour-time", lumeText]] as const) {
          const line = forecast.locator(sel).first();
          expect(await line.evaluate((el) => getComputedStyle(el).color), sel).toBe(colour);
          expect(await contrastOver(line, colour), sel).toBeGreaterThanOrEqual(4.5);
        }
      });
    }
  });
});

test.describe("lake model", () => {
  test.describe.configure({ mode: "serial" });
  // Pentwater gets modeled profiles for the fixture hour: warm to 40 ft, cold below. No other test uses that port.
  let db: pg.Client;
  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/conditions" });
    await db.connect();
    const port = (await db.query("select id from public.ports where name = 'Pentwater'")).rows[0].id;
    const bottoms = { near: 18.29, mid: 60.96, off: 76.2 };
    for (const [i, label] of (["near", "mid", "off"] as const).entries()) {
      const bottom = bottoms[label], breakM = Math.min(12.19, bottom * 0.8);
      const profile = Array.from({ length: 20 }, (_, k) => { const depth = Math.round(((k + 0.5) / 20) * bottom * 100) / 100; return { depth_m: depth, temp_c: depth < breakM ? 19.56 : 6 }; });
      const cold = profile.findIndex((p) => p.temp_c === 6), mid = Math.round(((profile[cold - 1]!.depth_m + profile[cold]!.depth_m) / 2) * 100) / 100;
      const point = (await db.query(
        `insert into public.model_points (port_id, label, lat, lon, node_index, bottom_depth_m) values ($1, $2, 43.78, $3, $4, $5)
         on conflict (port_id, label) do update set bottom_depth_m = excluded.bottom_depth_m returning id`,
        [port, label, -86.5 - i * 0.03, 200 + i, bottom],
      )).rows[0].id;
      await db.query(
        `insert into public.model_profiles (model_point_id, run_at, valid_at, is_forecast, profile, surface_temp_c, break_depth_m, band_depth_m)
         values ($1, '2026-10-14T11:00:00Z', '2026-10-14T14:00:00Z', false, $2, 19.56, $3, $3)
         on conflict (model_point_id, valid_at) do update set run_at = excluded.run_at, profile = excluded.profile, break_depth_m = excluded.break_depth_m, band_depth_m = excluded.band_depth_m`,
        [point, JSON.stringify(profile), mid],
      );
      // The model's forecast for the next three days at the same hour: the break sinks about 3 ft a day at the mid point.
      for (const day of [1, 2, 3]) {
        await db.query(
          `insert into public.model_profiles (model_point_id, run_at, valid_at, is_forecast, profile, surface_temp_c, break_depth_m, band_depth_m)
           values ($1, '2026-10-14T11:00:00Z', timestamptz '2026-10-14T14:00:00Z' + ($4 || ' days')::interval, true, $2, 19.56, $3, $3)
           on conflict (model_point_id, valid_at) do update set run_at = excluded.run_at, profile = excluded.profile, break_depth_m = excluded.break_depth_m, band_depth_m = excluded.band_depth_m`,
          [point, JSON.stringify(profile), Math.min(mid + day, bottom * 0.9), day],
        );
      }
    }
  });
  test.afterAll(async () => {
    await db.query("delete from public.model_points where port_id = (select id from public.ports where name = 'Pentwater')");
    await db.end();
  });

  async function toResult(page: Page) {
    await open(page, "Pentwater");
    // October has no depth default, but the model gives one, so depth is not asked.
    await expect(page.getByText("There is no depth default for this month")).toHaveCount(0);
    for (const [legend, option] of [["Water clarity", "Clear"], ["Sky", "Bright"], ["Wind", "Breezy or more"]] as const) if (await group(page, legend).count()) await choose(page, legend, option);
    await shown(page);
  }

  test("with the lake model on time, the top bar says Live data; modeled is said on the water card, not the top bar", async ({ page }) => {
    await toResult(page);
    await expect(page.locator("header.wl-topbar").getByRole("status")).toHaveText("Live data");
    await expect(page.locator(".wl-light.model")).toHaveCount(0);
  });

  test("with no buoy profile, depth comes from the model and is labeled modeled", async ({ page }) => {
    await toResult(page);
    await expect(page.getByText("Medium confidence")).toBeVisible();
    if (!HOME_HIDDEN.why) await expect(page.getByText("Depth comes from NOAA's lake model, run 3 hours ago. It is modeled, not measured.")).toBeVisible();
    if (!HOME_HIDDEN.why) await expect(basis(page, "Depth · modeled")).toBeVisible();
    if (!HOME_HIDDEN.why) await expect(basis(page, "Water 67.2 °F · modeled")).toBeVisible();
    if (!HOME_HIDDEN.why) await expect(page.getByText("Model run 3 h old")).toBeVisible();
    if (!HOME_HIDDEN.why) await expect(page.locator('[data-basis-text^="Water"][data-basis-text$="· buoy"]')).toHaveCount(0); // no buoy is credited with a modeled number
    await expect(page.locator("[data-answer-depth]")).toContainText("35–65"); // the break's 10 ft range, and 20 ft below it
    // The water column draws the model's profile and break beside the lures, and says it is modeled.
    const column = page.getByRole("group", { name: /^Lure depths against water temperature.*Break 35–45 feet\./ });
    await expect(column).toBeVisible();
    await expect(column.locator("[data-break]")).toHaveCount(1);
    await expect(column.getByText("BREAK 35–45")).toBeVisible();
    await expect(column.getByText("67.2 °F")).toBeVisible();
    await expect(column.locator("[data-break-line]")).toHaveCount(2); // the break crosses the lures as two dashed lines, never a fill
    await expect(page.getByText("Profile: NOAA lake model, mid point, run 3 h ago. Modeled, not measured.", { exact: true })).toBeVisible();
    // The break band stays inside the temperature zone: it ends before the first lure bar begins.
    const band = (await column.locator("[data-break]").boundingBox())!, lure = (await column.locator("[data-lure] rect.wc-bar").first().boundingBox())!;
    expect(band.x + band.width).toBeLessThan(lure.x);
    const depths = await column.locator("[data-lure]").evaluateAll((all) => all.map((g) => [g.getAttribute("data-min"), g.getAttribute("data-max")]));
    expect(depths[0]).toEqual(["35", "65"]);
    await shots(page, "modeled-profile");
  });

  test("the break is charted for today and the forecast days the cache holds", async ({ page }) => {
    await toResult(page);
    await page.getByRole("button", { name: /^(Full|View) conditions$/ }).first().click();
    const chart = page.getByRole("group", { name: /^Break depth for 4 days, deeper is lower, with your trip day marked/ });
    await expect(chart).toBeVisible();
    await expect(page.getByText("NOAA lake model, mid point. Today is modeled; later days are forecast. Not measured.", { exact: true })).toBeVisible();
    // Today is the trip day: it is the marked point, with its value. Deeper days sit lower on the chart.
    const table = chart.locator("xpath=ancestor::figure").locator("tbody tr");
    await expect(table).toHaveText([/^Today \(your trip\)35 ft45 ft$/, /^Thu, forecast\d+ ft\d+ ft$/, /^Fri, forecast\d+ ft\d+ ft$/, /^Sat, forecast\d+ ft\d+ ft$/]);
    await chart.focus();
    await page.keyboard.press("ArrowRight");
    await expect(chart.getByRole("status")).toHaveText("Today: break 35 to 45 ft, modeled");
    await page.keyboard.press("ArrowRight");
    await expect(chart.getByRole("status")).toHaveText(/^Thu: break \d+ to \d+ ft, forecast$/);
    const box = (await chart.locator("[data-tap]").boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(48);
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 390, height: 844 });
    await themed(page, "break-trend", chart.locator("xpath=ancestor::figure"));
  });

  test("the Conditions screen charts the profile at each sample point, with the break as a range", async ({ page }) => {
    await toResult(page);
    await page.getByRole("button", { name: /^(Full|View) conditions$/ }).first().click();
    const card = page.locator("section", { has: page.getByRole("heading", { name: "Temperature at depth" }) }).last();
    await expect(card.getByText("Modeled", { exact: true })).toBeVisible();
    await expect(card.getByText(/NOAA lake model, run 3 hours ago\. Modeled, not measured/)).toBeVisible();
    const tabs = card.getByRole("group", { name: "Sample point" }).getByRole("button");
    await expect(tabs).toHaveText([/Near shore\s*60 ft of water/, /Mid\s*200 ft of water/, /Offshore\s*250 ft of water/]);
    await expect(tabs.nth(1)).toHaveAttribute("aria-pressed", "true");
    await expect(card.getByText("Break 35 to 45 ft down. Surface 67.2 °F.")).toBeVisible();
    await expect(card.getByText("The model resolves about 10 ft here, so the break is a range.")).toBeVisible();
    await expect(card.getByRole("img", { name: /Modeled water temperature by depth, mid point, over 200 feet of water/ })).toBeVisible();
    // The near point has thinner layers, so its break is a tighter range.
    await tabs.first().click();
    await expect(card.getByText(/^Break \d+ to \d+ ft down\. Surface 67\.2 °F\.$/)).toBeVisible();
    await expect(card.getByText("The model resolves about 3 ft here, so the break is a range.")).toBeVisible();
    // The same numbers as a table, for anyone who cannot use the chart.
    await card.getByText("Show as a table").first().click();
    await expect(card.locator("table").first().locator("tbody tr")).toHaveCount(20);
  });

  test("the angler can say which water they fish, and the depth follows", async ({ page }) => {
    await toResult(page);
    await changeConditions(page);
    const row = page.getByRole("listitem").filter({ has: page.getByText("Water fished", { exact: true }) });
    await expect(row).toContainText("Mid, 200 ft of water");
    await expect(row).toContainText("Default");
    await expect(page.getByRole("listitem").filter({ has: page.getByText("Depth", { exact: true }) })).toContainText("Modeled");
    await page.getByRole("button", { name: "Change water fished" }).click();
    await choose(page, "Water fished", "Near shore, 60 ft");
    await expect(row).toContainText("Near shore, 60 ft of water");
    await expect(row).toContainText("Your answer");
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.locator("[data-answer-depth]")).not.toContainText("35–65");
  });
});

test.describe("fishing reports", () => {
  test.describe.configure({ mode: "serial" });
  // South Haven gets a DNR report dated the day before the fixture clock, with a stated temperature break.
  let db: pg.Client;
  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/conditions" });
    await db.connect();
    const report = (await db.query(
      `insert into public.reports (source_url, report_date, raw_text) values ('https://content.govdelivery.com/bulletins/gd/E2E-1', '2026-10-13', 'x')
       on conflict (source_url) do update set raw_text = 'x' returning id`)).rows[0].id;
    await db.query("delete from public.report_rows where report_id = $1", [report]);
    await db.query(
      `insert into public.report_rows (report_id, port_id, species, source_paragraph, water_depth_min_ft, water_depth_max_ft, lure_depth_min_ft, lure_depth_max_ft, lures, colors, break_depth_ft, passed_validation)
       select $1, id, 'chinook', 'x', 80, 120, 55, 75, '{plug,spoon}', '{glow}', 60, true from public.ports where name = 'South Haven'`, [report]);
  });
  test.afterAll(async () => {
    await db.query("delete from public.reports where source_url = 'https://content.govdelivery.com/bulletins/gd/E2E-1'");
    await db.end();
  });

  test("a recent report sets the depth when nothing better does, and is noted with its date and the DNR's name", async ({ page }) => {
    await open(page, "South Haven");
    // October at South Haven opens on lake trout from the charter logs; the report's depth is a Chinook one.
    await fishFor(page, "Chinook");
    // The pick asks again; wait for its questions before answering them.
    await expect(group(page, "Water clarity")).toBeVisible();
    // October has no depth default. The report's break depth means depth is not asked.
    await expect(page.getByText("There is no depth default for this month")).toHaveCount(0);
    for (const [legend, option] of [["Water clarity", "Clear"], ["Sky", "Bright"], ["Wind", "Breezy or more"]] as const) if (await group(page, legend).count()) await choose(page, legend, option);
    await shown(page);
    if (!HOME_HIDDEN.why) await expect(basis(page, "Depth · DNR report")).toBeVisible();
    if (!HOME_HIDDEN.why) await expect(page.getByText(/^Depth comes from the temperature break in the October 13 Michigan DNR report for South Haven, not a measurement taken today\./)).toBeVisible();
    await expect(page.locator("[data-answer-depth]")).toContainText("60–80");
    const notes = page.locator("section", { has: page.getByRole("heading", { name: /^Recent reports/, level: 3 }) });
    await expect(notes.getByText("Agrees", { exact: true })).toBeVisible();
    await expect(notes.getByText("Agrees", { exact: true }).locator("svg")).toHaveCount(1);
    await expect(notes.getByText(/The October 13 South Haven report had Chinook 55 to 75 ft down in 80 to 120 ft of water on plug, spoon, which agrees with this spread\./)).toBeVisible();
    await expect(notes.getByText("Michigan DNR, October 13.")).toBeVisible();
    await changeConditions(page);
    await expect(page.getByRole("listitem").filter({ has: page.getByText("Depth", { exact: true }) })).toContainText("Report");
  });

  test("with no report in 21 days the result says so", async ({ page }) => {
    await open(page, "Leland");
    for (const [legend, option] of [["Water clarity", "Clear"], ["Sky", "Bright"], ["Wind", "Breezy or more"]] as const) if (await group(page, legend).count()) await choose(page, legend, option);
    await choose(page, "What you know", "I know the break");
    await page.getByLabel("Break depth, in feet").fill("60");
    await shown(page);
    if (!HOME_HIDDEN.goodToKnow) await expect(page.getByText("No Michigan DNR fishing report for this port or its neighbors in the last 21 days.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Recent reports" })).toHaveCount(0);
  });
});

test.describe("port and location", () => {
  const portOrder = (page: Page) => page.getByLabel("Port", { exact: true }).locator("option").allTextContents();

  test("a first visit asks for a port once, with the one filled button", async ({ page }) => {
    await page.clock.setFixedTime(new Date(NOW));
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Get a starting setup" })).toBeVisible();
    await expect(page.getByLabel("Port", { exact: true })).toHaveValue("Muskegon");
    await page.getByLabel("Port", { exact: true }).selectOption("Holland");
    await page.getByRole("button", { name: "Get setup" }).click();
    await expect(page.locator("[data-port-name]")).toHaveText("Holland");
    // The port choice no longer takes a card: it opens from Change port, loads the port at once, and closes.
    await expect(page.getByLabel("Port", { exact: true })).toBeHidden();
    const change = page.locator("[data-port-button]");
    expect((await change.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await change.click();
    await page.getByLabel("Port", { exact: true }).selectOption("Muskegon");
    await expect(page.locator("[data-port-name]")).toHaveText("Muskegon");
    await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
    await expect(page.getByLabel("Port", { exact: true })).toHaveCount(0);
    await page.reload();
    await expect(page.locator("[data-port-name]")).toHaveText("Muskegon");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Run this today");
  });

  test("with location already allowed, the nearest port opens with no tap", async ({ page, context }) => {
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation({ latitude: 43.063, longitude: -86.228 }); // Grand Haven
    await page.clock.setFixedTime(new Date(NOW));
    await page.goto("/");
    await expect(page.locator("[data-port-name]")).toHaveText("Grand Haven");
    await page.locator("[data-port-button]").click();
    await expect(page.getByLabel("Port", { exact: true })).toHaveValue("Grand Haven");
    expect((await portOrder(page))[0]).toBe("Grand Haven, MI");
  });

  test("Use my location lists the nearest port first and opens it", async ({ page, context }) => {
    await open(page);
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation({ latitude: 43.063, longitude: -86.228 });
    await page.locator("[data-port-button]").click();
    await page.getByRole("button", { name: "Use my location" }).click();
    await expect(page.getByLabel("Port", { exact: true })).toHaveValue("Grand Haven");
    await expect(page.getByText("Nearest port: Grand Haven.")).toBeVisible();
    expect((await portOrder(page))[0]).toBe("Grand Haven, MI");
  });

  test("with location refused the list is unchanged and the app says so", async ({ page, context }) => {
    await context.clearPermissions();
    await page.clock.setFixedTime(new Date(NOW));
    await page.goto("/");
    await expect(page.getByLabel("Port", { exact: true })).toBeVisible();
    const before = await portOrder(page);
    await page.getByRole("button", { name: "Use my location" }).click();
    await expect(page.getByText("Location is off. Pick a port from the list.")).toBeVisible();
    expect(await portOrder(page)).toEqual(before);
    await expect(page.getByLabel("Port", { exact: true })).toHaveValue("Muskegon");
  });
});
