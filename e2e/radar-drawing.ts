/**
 * How the radar layer is drawn, read from the page (docs/WEATHER-RADAR.md, Drawing the radar): shared by the card's
 * and the Radar side's tests.
 */
import type { Locator } from "@playwright/test";

export interface Drawing { blur: number; screenBlur: number; rendering: string[]; opacity: number }

/** The layer holding the radar pictures inside `map`: its blur (in the SVG's units and in screen pixels), each picture's
 *  image-rendering, and the layer's opacity. */
export function drawing(map: Locator): Promise<Drawing> {
  return map.evaluate((root) => {
    const layer = root.querySelector<SVGGElement>("[data-radar-layer]");
    if (!layer) throw new Error("no [data-radar-layer]");
    const ref = /url\("?#([^")]+)"?\)/.exec(layer.getAttribute("filter") ?? getComputedStyle(layer).filter)?.[1];
    const blurEl = ref ? document.getElementById(ref)?.querySelector("feGaussianBlur") : null;
    const blur = blurEl ? Number(blurEl.getAttribute("stdDeviation")) : 0;
    const svg = layer.ownerSVGElement!, vb = svg.viewBox.baseVal, r = svg.getBoundingClientRect();
    const scale = Math.max(r.width / vb.width, r.height / vb.height); // screen pixels per SVG unit (slice)
    const pics = [...layer.querySelectorAll("image, canvas")];
    return { blur, screenBlur: blur * scale, rendering: pics.map((p) => getComputedStyle(p).imageRendering), opacity: Number(getComputedStyle(layer).opacity) };
  });
}
