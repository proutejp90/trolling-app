import type { Page } from "@playwright/test";

/**
 * With SHOT_DIR set, saves the whole screen at 390px and 1440px in Night, Day and Red light, for a
 * pull request. Without it, this does nothing.
 */
export async function screens(page: Page, name: string) {
  const dir = process.env.SHOT_DIR;
  if (!dir) return;
  const size = page.viewportSize() ?? { width: 390, height: 844 };
  const theme = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const t of ["night", "day", "red"]) {
      await page.evaluate((v) => document.documentElement.setAttribute("data-theme", v), t);
      await page.screenshot({ path: `${dir}/${name}-${width}-${t}.png`, fullPage: true });
    }
  }
  await page.evaluate((v) => document.documentElement.setAttribute("data-theme", v ?? "night"), theme);
  await page.setViewportSize(size);
}
