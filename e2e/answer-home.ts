import { expect, type Page } from "@playwright/test";

/**
 * Answers whatever Home asks until the answer card shows. A question can be added after the others are answered
 * (Sky follows Water clarity once the readings settle), so the answers are tried again until the setup is there.
 */
export async function answerHome(page: Page) {
  const speed = page.locator("[data-answer-speed]");
  await expect(async () => {
    if (await speed.isVisible()) return;
    for (const [legend, option] of [["Water clarity", "Clear"], ["Sky", "Bright"], ["Wind", "Breezy or more"], ["What you know", "I know the break"]] as const) {
      const choice = page.getByRole("group", { name: legend, exact: true }).getByRole("radio", { name: option, exact: true });
      // A question folds away once answered, so a check can land on a radio that is already leaving.
      // Tap the option's words, as an angler would: a forced check on the hidden input can land beside it.
      if ((await choice.count()) && !(await choice.isChecked())) await page.getByRole("group", { name: legend, exact: true }).getByText(option, { exact: true }).click({ timeout: 2000 }).catch(() => null);
    }
    const depth = page.getByLabel("Break depth, in feet");
    // The question can fold away as soon as the depth is in, so the blur may find nothing left to leave.
    if ((await depth.count()) && !(await depth.inputValue())) { await depth.fill("60"); await depth.blur({ timeout: 1000 }).catch(() => null); }
    await expect(speed).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 20_000 });
}
