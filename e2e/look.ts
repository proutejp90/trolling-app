/** What the browser actually drew: computed styles, token colours and contrast, for the Waterline 2 checks. */
import type { Locator, Page } from "@playwright/test";
import sharp from "sharp";

export const look = (page: Page, sel: string) => page.locator(sel).first().evaluate((el) => {
  const s = getComputedStyle(el), b = el.getBoundingClientRect();
  return { blur: s.backdropFilter || (s as unknown as Record<string, string>).webkitBackdropFilter, image: s.backgroundImage, color: s.backgroundColor, radius: s.borderTopLeftRadius, edge: s.borderTopColor, shadow: s.boxShadow, position: s.position, x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) };
});
export const token = (page: Page, name: string) => page.evaluate((n) => { const d = document.createElement("div"); d.style.background = `var(--${n})`; document.body.append(d); const c = getComputedStyle(d).backgroundColor; d.remove(); return c; }, name);
/** Chromium only: what the reader has asked their device for. */
export async function prefer(page: Page, name: string, value: string) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setEmulatedMedia", { features: [{ name, value }] });
}
export const lum = ([r, g, b]: number[]) => { const [x, y, z] = [r!, g!, b!].map((c) => c / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * x! + 0.7152 * y! + 0.0722 * z!; };
export const rgb = (css: string) => css.match(/[\d.]+/g)!.slice(0, 3).map(Number);


export const style = (page: Page, sel: string, props: string[]) => page.locator(sel).first().evaluate((el, ps) => Object.fromEntries(ps.map((p) => [p, getComputedStyle(el).getPropertyValue(p)])), props);

/**
 * The contrast of a text colour against what is behind one line of text, with the words themselves hidden.
 * The worst pixel is taken: the brightest behind light text, the darkest behind dark text.
 */
export async function contrastOver(line: Locator, ink: string): Promise<number> {
  return (await groundUnder(line, ink)).ratio;
}
/** The same, with the pixel that set it, for saying where a failure comes from. */
export async function groundUnder(line: Locator, ink: string): Promise<{ ratio: number; pixel: number[] }> {
  // Centred on screen: scrolled only "if needed", a line can stop under the floating top bar and be read against its glass.
  await line.evaluate((el) => el.scrollIntoView({ block: "center", inline: "nearest" }));
  // Whatever the scroll set moving (the Ask Waypoint button tucking away) finishes first: pixels are read at rest.
  // An animation whose element leaves the page never settles, so each wait is capped.
  await line.page().evaluate(() => Promise.all(document.getAnimations().filter((a) => (a.effect as KeyframeEffect | null)?.getComputedTiming().iterations !== Infinity)
    .map((a) => Promise.race([a.finished.catch(() => null), new Promise((r) => setTimeout(r, 2000))]))));
  // Only where the letters are: a pill's rounded ends and its edge are not ground that text sits on.
  const clip = await line.evaluate((el) => {
    // The words a reader sees: text meant only for screen readers is drawn nowhere.
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent?.trim() || node.parentElement?.closest(".sr-only")) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const r = range.getBoundingClientRect();
      left = Math.min(left, r.left); top = Math.min(top, r.top); right = Math.max(right, r.right); bottom = Math.max(bottom, r.bottom);
    }
    const b = Number.isFinite(left) ? { x: left, y: top, width: right - left, height: bottom - top } : el.getBoundingClientRect();
    // Controls fade their colour over --motion-fast (the hover pattern): hide the words at once, not over a fade.
    (el as HTMLElement).style.transition = "none";
    (el as HTMLElement).style.color = "transparent";
    for (const n of el.querySelectorAll<HTMLElement | SVGElement>("*")) n.style.visibility = "hidden";
    return { x: Math.floor(b.x), y: Math.floor(b.y), width: Math.max(1, Math.ceil(b.width)), height: Math.max(1, Math.ceil(b.height)) };
  });
  const { data } = await sharp(await line.page().screenshot({ clip })).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const text = lum(rgb(ink));
  let worst = Infinity, pixel = [0, 0, 0];
  for (let i = 0; i < data.length; i += 3) {
    const px = [data[i]!, data[i + 1]!, data[i + 2]!], ground = lum(px);
    const ratio = (Math.max(text, ground) + 0.05) / (Math.min(text, ground) + 0.05);
    if (ratio < worst) { worst = ratio; pixel = px; }
  }
  return { ratio: worst, pixel };
}
