import type { Page } from "@playwright/test";

/**
 * With SHOT_DIR set, saves the whole screen at 390px and 1440px in Night, Day and Red light, for a
 * pull request. Without it, this does nothing.
 */
export async function screens(page: Page, name: string, widths: number[] = [390, 1440]) {
  const dir = process.env.SHOT_DIR;
  if (!dir) return;
  const size = page.viewportSize() ?? { width: 390, height: 844 };
  // Steady pictures: no fades caught halfway, and every sideways strip back at its start.
  const was = await page.evaluate(() => ({ y: window.scrollY, strips: [...document.querySelectorAll(".wl-days")].map((el) => el.scrollLeft) }));
  const still = await page.addStyleTag({ content: "*, *::before, *::after { transition: none !important; animation: none !important; }" });
  const theme = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
  for (const width of widths) {
    for (const t of ["night", "day", "red"]) {
      // The window is made as tall as the page and photographed whole. A full-page capture stitches the page
      // from pieces, and now and then leaves a frosted surface unpainted in one of them.
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate((v) => { document.documentElement.setAttribute("data-theme", v); window.scrollTo(0, 0); for (const strip of document.querySelectorAll(".wl-days")) strip.scrollLeft = 0; }, t);
      const tall = await page.evaluate(() => document.documentElement.scrollHeight);
      await page.setViewportSize({ width, height: Math.min(Math.max(tall, 900), 12_000) });
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(null)))));
      await page.screenshot({ path: `${dir}/${name}-${width}-${t}.png`, animations: "disabled" });
    }
  }
  await page.evaluate((v) => document.documentElement.setAttribute("data-theme", v ?? "night"), theme);
  await still.evaluate((el) => (el as Element).remove());
  await page.setViewportSize(size);
  // Everything back where it was, so the test that asked for pictures carries on undisturbed.
  await page.evaluate((w) => { document.querySelectorAll(".wl-days").forEach((el, i) => { el.scrollLeft = w.strips[i] ?? 0; }); window.scrollTo(0, w.y); }, was);
  await page.setViewportSize(size);
}
