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

/** The contrast of a text colour against the brightest pixel behind one line of text, with the words themselves hidden. */
export async function contrastOver(line: Locator, ink: string): Promise<number> {
  await line.scrollIntoViewIfNeeded();
  await line.evaluate((el) => { (el as HTMLElement).style.color = "transparent"; for (const n of el.querySelectorAll<HTMLElement | SVGElement>("*")) n.style.visibility = "hidden"; });
  const { data } = await sharp(await line.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let brightest = 0;
  for (let i = 0; i < data.length; i += 3) brightest = Math.max(brightest, lum([data[i]!, data[i + 1]!, data[i + 2]!]));
  return (lum(rgb(ink)) + 0.05) / (brightest + 0.05);
}
