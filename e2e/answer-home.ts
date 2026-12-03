import { expect, type Page } from "@playwright/test";

/**
 * Answers whatever Home asks until the answer card shows. A question can be added after the others are answered
 * (Sky follows Water clarity once the readings settle), so the answers are tried again until the setup is there.
 */
export async function answerHome(page: Page) {
  await expect(async () => {
    for (const [legend, option] of [["Water clarity", "Clear"], ["Sky", "Bright"], ["Wind", "Breezy or more"], ["What you know", "I know the break"]] as const) {
      const choice = page.getByRole("group", { name: legend, exact: true }).getByRole("radio", { name: option, exact: true });
      if ((await choice.count()) && !(await choice.isChecked())) await choice.check({ force: true });
    }
    const depth = page.getByLabel("Break depth, in feet");
    if ((await depth.count()) && !(await depth.inputValue())) { await depth.fill("60"); await depth.blur(); }
    await expect(page.locator("[data-answer-speed]")).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 20_000 });
}
