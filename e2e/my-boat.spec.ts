/**
 * My boat, D2 (docs/MY-BOAT.md, section 11). Every test starts on a device with the boat it sets up, signed out, so
 * the boat lives in the device's storage; the account side is covered by setup.spec.ts.
 */
import { expect, test, type Page } from "@playwright/test";
import { contrastOver } from "./look";

const NOW = "2026-10-14T14:00:00Z";
type Rod = Record<string, unknown> & { rod_type: string; count: number };
const RIGGERS = (count: number): Rod => ({ rod_type: "downrigger", count, runs_sliders: false, has_probe: false });
const COPPER = (count: number, copper_ft = 300): Rod => ({ rod_type: "copper", count, copper_ft, on_board: true });
const setup = (name: string, rods: Rod[], is_default = false) => ({ id: null, name, is_default, people_fishing: 1, rods });
const boatWith = (setups: ReturnType<typeof setup>[], people = 1) => ({
  boat: { default_port: null, preferred_targets: [], people_fishing: people, setup_completed_at: NOW, setup_skipped_steps: [], setups },
  offered: true, pending: true, save_line_dismissed: true,
});
const TWO = [setup("Full", [RIGGERS(2), COPPER(1)], true), setup("Solo", [RIGGERS(1)])];

async function open(page: Page, device: unknown = null, theme = "night") {
  await page.clock.setFixedTime(new Date(NOW));
  await page.addInitScript(([d, t]) => {
    if (!sessionStorage.getItem("seeded")) { if (d) localStorage.setItem("tern.setup", JSON.stringify(d)); else localStorage.removeItem("tern.setup"); sessionStorage.setItem("seeded", "1"); }
    localStorage.setItem("theme", t as string);
  }, [device, theme] as const);
  await page.goto("/boat");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}
const card = (page: Page, key: string) => page.locator(`[data-rod-card="${key}"]`);
const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("tern.setup") ?? "null")?.boat);
const top = async (page: Page, sel: string) => (await page.locator(sel).first().boundingBox())!.y;

test.describe("My boat", () => {
  test("a first visit shows Add your rods; Use a typical boat saves it as the default setup, My rods", async ({ page }) => {
    await open(page);
    await expect(page.locator("[data-first-visit]")).toContainText("Add your rods");
    await expect(page.locator("[data-first-visit]")).toContainText("Most boats here run 2 riggers, 4 divers and 2 coppers.");
    await expect(page.locator("[data-rods-on]")).toHaveCount(0);
    await page.getByRole("button", { name: "Use a typical boat" }).click();
    await expect(page.locator("[data-rod-card]")).toHaveCount(5);
    const boat = await stored(page);
    expect(boat.setups).toHaveLength(1);
    expect(boat.setups[0]).toMatchObject({ name: "My rods", is_default: true });
    expect(boat.setups[0].rods.map((r: Rod) => [r.rod_type, r.count])).toEqual([["downrigger", 2], ["diver", 2], ["diver", 2], ["lead_core", 1], ["copper", 1]]);
    // One setup: no setups control, and New setup sits under the rods.
    await expect(page.getByRole("radiogroup", { name: "Setup" })).toHaveCount(0);
    expect(await top(page, ".mb-new-setup")).toBeGreaterThan((await page.locator("[data-rod-card]").last().boundingBox())!.y);
  });

  test("the page runs head, home port, People and Rods on, rod cards, Add a rod, the limit, fish, More, Privacy", async ({ page }) => {
    await open(page, boatWith(TWO));
    const order = ["h1", "[data-home-port]", "[data-mb-stats]", ".mb-segs", "[data-rod-card]", ".mb-add", ".mb-limit", "[data-target-toggles]", "nav[aria-label='More']", "footer a[href='/privacy']"];
    const ys = [];
    for (const sel of order) ys.push(await top(page, sel));
    expect(ys).toEqual([...ys].sort((a, b) => a - b));
    await expect(page.locator(".mb-limit")).toHaveText("Michigan allows up to 3 lines per angler. Check the current rules before you fish.");
    await expect(page.getByRole("link", { name: /^Run setup again/ })).toHaveAttribute("href", "/?run-setup=1");
    await expect(page.getByRole("link", { name: /^My data/ })).toHaveAttribute("href", "/log#my-data");
  });

  test("the home port says Not picked yet, then its name with an ember pin; it is kept", async ({ page }) => {
    await open(page, boatWith(TWO));
    await expect(page.locator("[data-port-name]")).toHaveText("Not picked yet");
    await expect(page.locator("[data-home-port]")).toContainText("Pick one and the app opens on its water and reports.");
    await page.getByRole("combobox", { name: "Home port" }).selectOption("Pentwater");
    await expect(page.locator("[data-port-name]")).toHaveText("Pentwater");
    await expect(page.locator("[data-home-port]")).toContainText("Opens on this port's water and reports.");
    const pin = page.locator("[data-home-port] .mb-icon");
    const ember = await page.evaluate(() => { const d = document.createElement("div"); d.style.color = "var(--on-glass-ember-text, var(--ember-text))"; document.querySelector(".mb-page")!.append(d); const c = getComputedStyle(d).color; d.remove(); return c; });
    expect(await pin.evaluate((el) => getComputedStyle(el).color)).toBe(ember);
    await page.reload();
    await expect(page.locator("[data-port-name]")).toHaveText("Pentwater");
  });

  test("tiles show what the chosen setup runs, by edge and mark; a tap changes only that setup", async ({ page }) => {
    await open(page, boatWith(TWO));
    const riggers = card(page, "downrigger");
    await expect(riggers.locator("[data-tile]")).toHaveCount(2);
    await expect(riggers.getByRole("button", { name: "Port rigger", exact: true })).toHaveText("Port");
    await expect(riggers.getByRole("button", { name: "Starboard rigger", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("[data-rods-on] .mb-num")).toHaveText("3");
    // Solo runs one rigger and no copper: the copper card stays, off.
    await page.getByRole("radio", { name: /^Solo/ }).click();
    await expect(page.locator("[data-rods-on] .mb-num")).toHaveText("1");
    const starboard = riggers.getByRole("button", { name: "Starboard rigger", exact: true });
    await expect(starboard).toHaveAttribute("aria-pressed", "false");
    expect(await starboard.evaluate((el) => getComputedStyle(el).borderTopStyle)).toBe("dashed");
    await expect(starboard.locator(".mb-circle")).toHaveCount(1);
    await expect(riggers.getByRole("button", { name: "Port rigger", exact: true }).locator(".mb-check")).toHaveCount(1);
    await card(page, "copper:300").getByRole("button", { name: "Copper 300" }).click();
    await expect(page.locator("[data-rods-on] .mb-num")).toHaveText("2");
    // Full is as it was.
    await page.getByRole("radio", { name: /^Full/ }).click();
    await expect(page.locator("[data-rods-on] .mb-num")).toHaveText("3");
    const boat = await stored(page);
    expect(boat.setups.map((s: { rods: Rod[] }) => s.rods.map((r) => `${r.rod_type}×${r.count}`))).toEqual([["downrigger×2", "copper×1"], ["downrigger×1", "copper×1"]]);
    // Taking out the last rod of a row another setup still has keeps its card.
    await page.getByRole("radio", { name: /^Solo/ }).click();
    await card(page, "copper:300").getByRole("button", { name: "Copper 300" }).click();
    await expect(card(page, "copper:300")).toBeVisible();
  });

  test("rods allowed is people × 3; over it the tile says Over by N with the warn icon", async ({ page }) => {
    await open(page, boatWith([setup("My rods", [RIGGERS(2), COPPER(2)], true)]));
    await expect(page.locator("[data-people]")).toContainText("3 rods allowed");
    await expect(page.locator("[data-over]")).toHaveText("Over by 1");
    await expect(page.locator("[data-over] svg")).toHaveCount(1);
    await expect(page.locator("[data-rods-on] .mb-bar i.over")).toHaveCount(1);
    await page.locator("[data-people]").click();
    const sheet = page.locator("[data-people-sheet]");
    await expect(sheet.getByRole("heading", { name: "People fishing" })).toBeVisible();
    await sheet.getByRole("button", { name: "More: People fishing" }).click();
    await expect(sheet).toContainText("6 rods allowed");
    await sheet.getByRole("button", { name: "Done" }).click();
    await expect(page.locator("[data-rods-on]")).toContainText("of 6 allowed");
    await expect(page.locator("[data-over]")).toHaveCount(0);
    expect((await stored(page)).people_fishing).toBe(2);
  });

  test("six people run 18 rods: 12 is not a limit, and How many goes past it", async ({ page }) => {
    await open(page, boatWith([{ ...setup("My rods", [RIGGERS(12), COPPER(6)], true), people_fishing: 6 }], 6));
    await expect(page.locator("[data-people]")).toContainText("18 rods allowed");
    await expect(page.locator("[data-rods-on] .mb-num")).toHaveText("18");
    await expect(page.locator("[data-rods-on]")).toContainText("of 18 allowed");
    await expect(page.locator("[data-over]")).toHaveCount(0);
    await card(page, "downrigger").locator(".mb-rod-head").click();
    const many = page.locator("[data-rod-settings]").getByRole("group", { name: "How many" });
    await expect(many.locator("output")).toHaveText("12");
    await many.getByRole("button", { name: "More: How many" }).click();
    await expect(many.locator("output")).toHaveText("13");
    await page.getByRole("button", { name: "Save rod" }).click();
    await expect(page.locator("[data-rods-on] .mb-num")).toHaveText("19");
    await expect(page.locator("[data-over]")).toHaveText("Over by 1");
    expect((await stored(page)).setups[0].rods[0].count).toBe(13);
  });

  test("the quick sheet changes a copper's length in every setup; Yours until Back to default", async ({ page }) => {
    await open(page, boatWith([setup("Full", [RIGGERS(2), COPPER(2)], true), setup("Solo", [COPPER(1)])]));
    await expect(card(page, "copper:300").locator("[data-tag]")).toHaveAttribute("data-tag", "default");
    await card(page, "copper:300").locator(".mb-rod-head").click();
    const sheet = page.locator("[data-quick-sheet]");
    await expect(sheet.getByRole("heading", { name: "Coppers" })).toBeVisible();
    await expect(sheet).toContainText("Both sides");
    // Only the trip-to-trip field: no board choice here.
    await expect(sheet.getByRole("group", { name: "On a board" })).toHaveCount(0);
    await sheet.getByText("200 ft", { exact: true }).click();
    await expect(sheet.locator("[data-tag]")).toHaveAttribute("data-tag", "yours");
    await sheet.getByRole("button", { name: "Save" }).click();
    const yours = card(page, "copper:200");
    await expect(yours.locator("[data-details]")).toHaveText("200 ft · on a board");
    await expect(yours.locator("[data-tag]")).toHaveAttribute("data-tag", "yours");
    await expect(yours.locator(".mb-dot")).toHaveCount(1);
    expect((await stored(page)).setups.map((s: { rods: Rod[] }) => s.rods.find((r) => r.rod_type === "copper")?.copper_ft)).toEqual([200, 200]);
    await yours.locator(".mb-rod-head").click();
    await sheet.getByRole("button", { name: "Back to default" }).click();
    await sheet.getByRole("button", { name: "Save" }).click();
    await expect(card(page, "copper:300").locator("[data-tag]")).toHaveAttribute("data-tag", "default");
  });

  test("a downrigger opens More settings: every field, How many, Save rod; Remove rod asks first", async ({ page }) => {
    await open(page, boatWith([setup("My rods", [RIGGERS(2), COPPER(1)], true)]));
    await card(page, "downrigger").locator(".mb-rod-head").click();
    const view = page.locator("[data-rod-settings]");
    await expect(view.getByRole("heading", { level: 1, name: "Downriggers" })).toBeVisible();
    await expect(view).toContainText("Only what this kind of rod needs.");
    await expect(view.getByRole("group", { name: "Runs sliders or stackers" })).toBeVisible();
    await expect(view.getByRole("group", { name: "Probe on one" })).toBeVisible();
    await expect(view.getByRole("group", { name: "How many" }).locator("output")).toHaveText("2");
    await view.getByRole("group", { name: "Probe on one" }).getByText("Yes").click();
    await view.getByRole("button", { name: "Save rod" }).click();
    await expect(card(page, "downrigger").locator("[data-details]")).toHaveText("Probe on one");
    await expect(card(page, "downrigger").locator("[data-tag]")).toHaveAttribute("data-tag", "yours");
    // Remove rod confirms inline; Keep leaves it.
    await card(page, "downrigger").locator(".mb-rod-head").click();
    await view.getByRole("button", { name: "Remove rod" }).click();
    await expect(view.getByRole("group", { name: "Remove rod" })).toContainText("Take downriggers out of My rods?");
    await view.getByRole("button", { name: "Keep" }).click();
    await view.getByRole("button", { name: "Remove rod" }).click();
    await view.getByRole("button", { name: "Remove", exact: true }).click();
    await expect(card(page, "downrigger")).toHaveCount(0);
    await expect(page.locator("[data-rods-on] .mb-num")).toHaveText("1");
  });

  test("Add a rod: a type, then More settings, added to the chosen setup", async ({ page }) => {
    await open(page, boatWith([setup("My rods", [RIGGERS(2)], true)]));
    await page.getByRole("button", { name: "Add a rod" }).click();
    await page.getByRole("button", { name: "More types" }).click();
    await page.getByRole("group", { name: "More rod types" }).getByRole("button", { name: /Flat line/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Flat line" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Remove rod" })).toHaveCount(0);
    await page.getByRole("button", { name: "Save rod" }).click();
    await expect(card(page, "flat_line")).toBeVisible();
    await expect(page.locator("[data-rods-on] .mb-num")).toHaveText("3");
  });

  test("fish you're after: ember checks when on, dashed and empty when off", async ({ page }) => {
    await open(page, boatWith(TWO));
    const lake = page.locator("[data-target-toggles] [data-pref='lake_trout']");
    await expect(lake.locator(".mb-circle")).toHaveCount(1);
    expect(await lake.evaluate((el) => getComputedStyle(el).borderTopStyle)).toBe("dashed");
    await lake.click();
    await expect(lake).toHaveAttribute("aria-pressed", "true");
    const ember = await page.evaluate(() => { const d = document.createElement("div"); d.style.color = "var(--on-glass-ember-text, var(--ember-text))"; document.querySelector(".mb-page")!.append(d); const c = getComputedStyle(d).color; d.remove(); return c; });
    expect(await lake.locator(".mb-ember-check").evaluate((el) => getComputedStyle(el).color)).toBe(ember);
    expect((await stored(page)).preferred_targets).toEqual(["lake_trout"]);
  });

  test("nothing the boards show that the data doesn't have", async ({ page }) => {
    await open(page, boatWith([setup("My rods", [RIGGERS(2), { rod_type: "diver", count: 2, line_type: "wire", diver_size: "standard", diver_position: "low" }, COPPER(2)], true)]));
    const banned = /\bMono\b|Line weight|Model and size|\bSide\b|\bCenter\b|\btoday\b|\bSetting\b|Rod type/;
    expect(await page.locator("main").innerText()).not.toMatch(banned);
    await card(page, "copper:300").locator(".mb-rod-head").click();
    expect(await page.locator("[data-quick-sheet]").innerText()).not.toMatch(banned);
    await page.getByRole("button", { name: "More settings" }).click();
    // It opens at its top, its title in view below the bar and focused.
    const title = page.getByRole("heading", { level: 1, name: "Coppers" });
    await expect(title).toBeFocused();
    // After the closed sheet's history step lands too.
    await page.waitForTimeout(800);
    expect((await title.boundingBox())!.y).toBeGreaterThan((await page.locator("header.wl-topbar").boundingBox())!.y + (await page.locator("header.wl-topbar").boundingBox())!.height - 1);
    expect(await page.locator("main").innerText()).not.toMatch(banned);
  });

  for (const [theme, width] of [["night", 390], ["day", 360], ["red", 390], ["day", 390], ["night", 360], ["red", 360]] as const) {
    test(`${theme} at ${width}px: blocks on the grid, 48px controls, AA text`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await open(page, boatWith([setup("Full", [RIGGERS(2), { rod_type: "diver", count: 2, line_type: "braid", diver_size: "standard", diver_position: "high" }, COPPER(3)], true), setup("Solo", [RIGGERS(1)])]), theme);
      for (const sel of ["[data-home-port]", "[data-mb-stats]", ".mb-segs", "[data-rod-card]", ".mb-add", "section:has([data-target-toggles])", "nav[aria-label='More']"]) {
        const b = (await page.locator(sel).first().boundingBox())!;
        expect(Math.round(b.x), `${sel} left`).toBe(12);
        expect(Math.round(width - b.x - b.width), `${sel} right`).toBe(12);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      const reads = async (sel: string) => {
        const line = page.locator(sel).first();
        const ink = await line.evaluate((el) => getComputedStyle(el).color);
        expect(await contrastOver(line, ink), `${sel} in ${theme}`).toBeGreaterThanOrEqual(4.5);
      };
      // Full is over the limit; then Solo, so some tiles are off.
      await reads("[data-over]");
      await page.getByRole("radio", { name: /^Solo/ }).click();
      for (const el of await page.locator("main :is(button, a, select):visible").all()) {
        const b = (await el.boundingBox())!;
        expect(b.height, (await el.getAttribute("aria-label")) ?? (await el.innerText())).toBeGreaterThanOrEqual(48);
      }
      for (const t of await page.locator("[data-tile]").all()) expect(Math.round((await t.boundingBox())!.height)).toBeGreaterThanOrEqual(56);
      for (const sel of ["[data-details]", ".mb-tag", ".mb-limit", "[data-port-name]", "[data-home-port] p", ".mb-seg-sub", "[data-tile][aria-pressed='false']"]) await reads(sel);
    });
  }

  test("at 150% zoom (a 390px phone at 260px) nothing spills sideways on the page, the sheet or More settings", async ({ page }) => {
    await page.setViewportSize({ width: 260, height: 700 });
    await open(page, boatWith(TWO));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(260);
    await card(page, "copper:300").locator(".mb-rod-head").click();
    const sheet = page.locator("[data-quick-sheet]");
    await expect(sheet).toBeVisible();
    expect(await sheet.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await sheet.getByRole("button", { name: "More settings" }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(260);
  });
});

/** Walleye rods and the setup target (docs/LAKES-WALLEYE-SPEC.md, section 6, build step 5). */
test.describe("My boat: walleye setups", () => {
  const BOARDS = (count: number, behind_board = "flat", more: Record<string, unknown> = {}): Rod => ({ rod_type: "inline_board", count, behind_board, side: "either", ...more });
  const WALLEYE = { ...setup("Walleye rods", [BOARDS(2, "snap_weight", { weight_oz: 2 }), BOARDS(2)], true), target: "walleye" };

  test("with no walleye port offered and no walleye setup, the page has no target choice and the rod types are the salmon ones", async ({ page }) => {
    await open(page, boatWith(TWO));
    await expect(page.locator("[data-setup-target]")).toHaveCount(0);
    await page.getByRole("button", { name: "Add a rod" }).click();
    await expect(page.locator("[data-add-rod]")).not.toContainText("Inline board rod");
  });

  test("a boat with a walleye setup has the choice: each side lists its own setups and rods, and keeps its own default", async ({ page }) => {
    await open(page, boatWith([...TWO, WALLEYE]));
    const choice = page.locator("[data-setup-target]");
    await expect(choice.getByRole("radio", { name: "Salmon and trout" })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("radio", { name: /^Full/ })).toBeVisible();
    await expect(page.getByRole("radio", { name: /^Walleye rods/ })).toHaveCount(0);
    await expect(page.locator("[data-rod-card^='inline_board']")).toHaveCount(0);

    await choice.getByRole("radio", { name: "Walleye" }).click();
    await expect(page.locator("[data-rod-card]")).toHaveCount(2);
    await expect(card(page, "inline_board:snap_weight:2:either")).toContainText("2 oz snap weight");
    await expect(page.locator("[data-rods-on]")).toContainText("4");
    await expect(page.getByRole("radio", { name: /^Full/ })).toHaveCount(0);
    // One tile off: the walleye setup changes, the salmon setups do not.
    await card(page, "inline_board:flat::either").locator("[data-tile]").last().click();
    const boat = await stored(page);
    expect(boat.setups.map((s: { name: string; is_default: boolean }) => [s.name, s.is_default])).toEqual([["Full", true], ["Solo", false], ["Walleye rods", true]]);
    expect(boat.setups[2].rods.map((r: Rod) => r.count)).toEqual([2, 1]);
    expect(boat.setups[0].rods.map((r: Rod) => r.count)).toEqual([2, 1]);
  });

  test("Add a rod on the walleye side offers inline board, diver and downrigger, with mast line, bottom bouncer and flat line under More; an inline board asks what is behind it, its size and its side", async ({ page }) => {
    await open(page, boatWith([...TWO, WALLEYE]));
    await page.locator("[data-setup-target]").getByRole("radio", { name: "Walleye" }).click();
    await page.getByRole("button", { name: "Add a rod" }).click();
    expect((await page.getByRole("group", { name: "Rod types" }).getByRole("button").allInnerTexts()).map((t) => t.trim())).toEqual(["Inline board rod", "Diver", "Downrigger"]);
    await page.getByRole("button", { name: "More types" }).click();
    await expect(page.getByRole("group", { name: "More rod types" }).getByRole("button")).toHaveCount(3);
    await expect(page.getByRole("group", { name: "More rod types" })).toContainText("Bottom bouncer rod");
    await page.getByRole("group", { name: "Rod types" }).getByRole("button").first().click();
    const settings = page.locator("[data-rod-settings]");
    await settings.getByText("Lead core segment", { exact: true }).click();
    await settings.getByRole("group", { name: "Colors" }).getByText("3", { exact: true }).click();
    await settings.getByRole("group", { name: "Side" }).getByText("Port", { exact: true }).click();
    await settings.getByRole("button", { name: "Save rod" }).click();
    await expect(card(page, "inline_board:leadcore_segment:3:port")).toBeVisible();
    const kept = (await stored(page)).setups[2].rods.at(-1);
    expect(kept).toMatchObject({ rod_type: "inline_board", behind_board: "leadcore_segment", leadcore_colors: 3, side: "port", count: 1 });
  });

  test("My depths is on the walleye side only, and signed out it asks for a sign-in and nothing else", async ({ page }) => {
    const asked: string[] = [];
    page.on("request", (r) => { if (r.url().includes("/api/account/depths")) asked.push(r.url()); });
    await open(page, boatWith([...TWO, WALLEYE]));
    await expect(page.locator("[data-my-depths]")).toHaveCount(0);
    await page.locator("[data-setup-target]").getByRole("radio", { name: "Walleye" }).click();
    const card = page.locator("[data-my-depths]");
    await expect(card.getByRole("heading", { name: "My depths" })).toBeVisible();
    await expect(card.locator("[data-depths-sign-in]")).toHaveText("Sign in to keep your depths.");
    await expect(card.getByRole("button")).toHaveCount(0);
    expect(asked).toEqual([]);
  });

  for (const theme of ["night", "day", "red"]) {
    test(`${theme}: the walleye side fits the phone, every control is 48px tall and the text reads`, async ({ page }) => {
      await open(page, boatWith([...TWO, WALLEYE]), theme);
      await page.locator("[data-setup-target]").getByRole("radio", { name: "Walleye" }).click();
      const width = page.viewportSize()!.width;
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      for (const el of await page.locator("main :is(button, a, select):visible").all()) {
        const b = (await el.boundingBox())!;
        expect(b.height, (await el.getAttribute("aria-label")) ?? (await el.innerText())).toBeGreaterThanOrEqual(48);
      }
      for (const sel of ["[data-details]", "[data-setup-target] [aria-checked='false']", "[data-setup-target] [aria-checked='true']", "[data-my-depths] p", "[data-depths-sign-in]"]) {
        const line = page.locator(sel).first();
        const ink = await line.evaluate((el) => getComputedStyle(el).color);
        expect(await contrastOver(line, ink), `${sel} in ${theme}`).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});
