/**
 * The conditions brief and the reports digest on screen (docs/AI-SUMMARIES.md). The run has no AI key, so
 * the app's own answer is the template; the AI's answer is stood in for by routing /api/summaries.
 * Fixtures and clock as in quiz.spec.ts: autumn, 2026-10-14 14:00 UTC.
 */
import { expect, test, type Page } from "@playwright/test";
import { screens } from "./screens";

const NOW = "2026-10-14T14:00:00Z";

async function open(page: Page, port = "Muskegon") {
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto("/");
  await page.getByLabel("Port").selectOption(port);
  await page.getByRole("button", { name: "Get setup" }).click();
  await expect(page.getByText(/Today, now\./)).toBeAttached();
}
const group = (page: Page, name: string) => page.getByRole("group", { name, exact: true });
const choose = (page: Page, name: string, option: string) => group(page, name).getByText(option, { exact: true }).click();
async function answerAll(page: Page) {
  for (const [legend, option] of [["Water clarity", "Clear"], ["Sky", "Bright"], ["Wind", "Breezy or more"], ["What you know", "I know the break"]] as const) if (await group(page, legend).count()) await choose(page, legend, option);
  if (await page.getByLabel("Break depth, in feet").count()) await page.getByLabel("Break depth, in feet").fill("60");
  await expect(page.locator("[data-answer-speed], [data-dash-grid]").first()).toBeVisible();
}
const brief = (page: Page) => page.getByRole("region", { name: "Conditions brief" });

/** What the AI would send back, with the rule codes the setup fired. */
const AGENT_BRIEF = {
  id: "11111111-1111-4111-8111-111111111111", source: "agent", headline: "North wind is cooling the shallows",
  brief: "Three days of north wind have pushed cold water toward shore. Surface is 58 °F, and the break sits near 60 ft.",
  what_changed: "Surface is 2 degrees colder than yesterday.",
  fishing_meaning: { text: "With the break near 60 ft, the depth range starts where the water cools and runs below it.", rules: [{ code: "R05", tag: "science" }] },
  label_time: "2026-10-14T13:40:00.000Z", label_kind: "reading", old_hours: null, prompt_version: "test",
};
const AGENT_DIGEST = {
  id: "22222222-2222-4222-8222-222222222222", source: "agent",
  digest: "Reports over the last three weeks put Chinook 60 to 110 ft down, mostly on spoons and flasher and fly.",
  species: ["chinook", "lake_trout"], depth_ft: { min: 60, max: 110 }, lure_types: ["spoon", "flasher_fly"], report_count: 7, newest_report: "2026-10-12", sources: ["Michigan DNR", "Anglers on this app"],
};
async function agent(page: Page, opts: { place?: "home" | "setup" } = {}) {
  const votes: unknown[] = [];
  await page.route("**/api/summaries", async (route) => {
    const body = route.request().postDataJSON();
    const meaning = (opts.place ?? body.place) === "setup" ? AGENT_BRIEF.fishing_meaning : null;
    await route.fulfill({ json: { brief: { ...AGENT_BRIEF, fishing_meaning: meaning }, digest: body.want.includes("digest") ? AGENT_DIGEST : null } });
  });
  await page.route("**/api/summaries/vote", async (route) => { votes.push(route.request().postDataJSON()); await route.fulfill({ json: { saved: true } }); });
  return votes;
}

test.describe("AI summaries", () => {
  test("with no AI, the brief is the template line, badged From the readings, with no thumbs; before a setup the readings sit under it", async ({ page }) => {
    await open(page);
    const card = brief(page);
    await expect(card).toBeVisible();
    await expect(card.getByText("From the readings", { exact: true })).toBeVisible();
    await expect(card.getByText("AI summary", { exact: true })).toHaveCount(0);
    await expect(card.getByRole("heading", { level: 2 })).toHaveText(/^Surface \d+ °F\./);
    await expect(card.getByText("The AI summary isn't available, so this line is filled in straight from the readings.")).toBeVisible();
    await expect(card.getByRole("button", { name: /This summary/ })).toHaveCount(0);
    await expect(card.getByRole("button", { name: "See the readings" })).toBeVisible();
    // Questions are open, so this is Home before a setup: no For the spread, and the readings tiles below.
    await expect(card.getByText("For the spread")).toHaveCount(0);
    await expect(page.getByRole("region", { name: "The readings" }).locator(".ai-tile")).toHaveCount(3);
    // The answer stays below the brief.
    const order = await page.evaluate(() => [...document.querySelectorAll("[aria-label='Conditions brief'], [data-answer], .home-top section")].map((el) => el.getAttribute("aria-label")).filter(Boolean));
    expect(order[0]).toBe("Conditions brief");
  });

  test("an AI brief on the setup: badge, headline, What changed, For the spread with a rule chip that opens Why, and thumbs", async ({ page }) => {
    const votes = await agent(page);
    await open(page);
    await answerAll(page);
    const card = brief(page);
    await expect(card.getByText("AI summary", { exact: true })).toBeVisible();
    await expect(card.getByRole("heading", { level: 2, name: "North wind is cooling the shallows" })).toBeVisible();
    await expect(card.getByText("What changed")).toBeVisible();
    await expect(card.getByText("For the spread")).toBeVisible();
    await expect(card.getByText(/^Summary written by AI from the readings below · \d+:\d\d [AP]M$/)).toBeVisible();
    // The brief sits above the answer.
    const top = async (sel: string) => (await page.locator(sel).first().boundingBox())!.y;
    expect(await top("[aria-label='Conditions brief']")).toBeLessThan(await top("[data-answer-speed]"));
    // Every tappable thing is 48px.
    for (const b of await card.getByRole("button").all()) expect((await b.boundingBox())!.height, await b.textContent() ?? "").toBeGreaterThanOrEqual(48);
    // The rule chip opens its reason in Why the app thinks so.
    await card.getByRole("button", { name: /Rule R05, Science/ }).click();
    await expect(page.locator("[data-panel='why']")).toBeVisible();
    // A thumbs tap is saved with the summary; the other thumb changes it.
    const up = card.getByRole("button", { name: "This summary helped" }), down = card.getByRole("button", { name: "This summary was wrong or unhelpful" });
    await up.click();
    await expect(up).toHaveAttribute("aria-pressed", "true");
    await expect(card.getByRole("status").filter({ hasText: "Thanks. Your answer was saved with this summary." })).toBeVisible();
    await down.click();
    await expect(down).toHaveAttribute("aria-pressed", "true");
    await expect(up).toHaveAttribute("aria-pressed", "false");
    expect(votes.map((v) => (v as { vote: string }).vote)).toEqual(["up", "down"]);
    await screens(page, "ai-brief-setup", [390]);
  });

  test("On Home before a setup the AI brief has no For the spread row", async ({ page }) => {
    await agent(page);
    await open(page);
    const card = brief(page);
    await expect(card.getByText("AI summary", { exact: true })).toBeVisible();
    await expect(card.getByText("For the spread")).toHaveCount(0);
    await screens(page, "ai-brief-home", [390]);
  });

  test("Show AI summaries off: neither card renders, and the readings still do", async ({ page }) => {
    await agent(page);
    await open(page);
    await expect(brief(page)).toBeVisible();
    await page.getByRole("button", { name: /^Theme:/ }).click();
    const item = page.getByRole("menuitemcheckbox", { name: /Show AI summaries/ });
    await expect(item).toHaveAttribute("aria-checked", "true");
    expect((await item.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await item.click();
    await expect(brief(page)).toHaveCount(0);
    await expect(page.getByRole("region", { name: "The readings" })).toBeVisible();
    // The choice is kept on this phone.
    await page.reload();
    await expect(page.getByText(/Today, now\./)).toBeAttached();
    await expect(brief(page)).toHaveCount(0);
  });

  test("desktop Plan: the brief spans 8 columns and the digest 4, above Run this today, edges on the grid", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await agent(page);
    await open(page, "Ludington");
    await answerAll(page);
    const grid = (await page.locator("[data-dash-grid]").boundingBox())!;
    const col = (grid.width - 11 * 16) / 12;
    const spanOf = async (name: string) => { const b = (await page.getByRole("region", { name }).boundingBox())!; return { span: Math.round((b.width + 16) / (col + 16)), left: b.x, right: b.x + b.width, y: b.y, bottom: b.y + b.height }; };
    const b = await spanOf("Conditions brief"), d = await spanOf("Reports digest");
    expect([b.span, d.span]).toEqual([8, 4]);
    const lefts = Array.from({ length: 12 }, (_, i) => grid.x + i * (col + 16));
    const onEdge = (v: number, edges: number[]) => edges.some((e) => Math.abs(e - v) <= 1);
    expect(onEdge(b.left, lefts) && onEdge(d.left, lefts)).toBe(true);
    expect(Math.abs(b.bottom - d.bottom)).toBeLessThanOrEqual(1);
    const run = (await page.locator("[data-dash-grid] > [data-card]").filter({ hasText: "Run this today" }).first().boundingBox())!;
    expect(b.bottom).toBeLessThan(run.y);
    // Side by side on the desktop: What changed and For the spread.
    await expect(page.locator(".ai-pair .ai-row")).toHaveCount(2);
    const digest = page.getByRole("region", { name: "Reports digest" });
    await expect(digest.getByText("60–110")).toBeVisible();
    await expect(digest.getByRole("img", { name: "Reports put fish from 60 to 110 feet, on a scale from the surface to 150 feet" })).toBeVisible();
    await expect(digest.getByText("7 reports · newest Oct 12 · Michigan DNR, Anglers on this app")).toBeVisible();
    await screens(page, "ai-desktop", [1440]);
  });

  test("old readings get a warn chip with a clock; another day's label gives the model run", async ({ page }) => {
    await page.route("**/api/summaries", (route) => route.fulfill({ json: { brief: { ...AGENT_BRIEF, fishing_meaning: null, old_hours: 7, brief: "These readings are 7 hours old. Surface was 58 °F." }, digest: null } }));
    await open(page);
    const card = brief(page);
    await expect(card.getByText(/^Readings from \d+:\d\d [AP]M$/)).toBeVisible();
    await expect(card.locator(".wl-chip-warn svg")).toHaveCount(1);
    await expect(card.getByText(/· readings from \d+:\d\d [AP]M$/)).toBeVisible();
  });

  test("no default port: the lake card asks for one", async ({ page }) => {
    await page.clock.setFixedTime(new Date(NOW));
    await page.goto("/");
    const card = page.getByRole("region", { name: "Conditions brief" });
    await expect(card.getByText("Today on the lake")).toBeVisible();
    await expect(card.getByText("Pick your home port to see what the lake is doing there today.")).toBeVisible();
    await card.getByRole("button", { name: "Choose a port" }).click();
    await expect(page.getByLabel("Port")).toBeFocused();
  });
});
