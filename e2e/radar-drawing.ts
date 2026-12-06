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

export interface Base { land: number; water: number; label: number; texts: number; paths: number }

/** The map under the radar: the relative luminance of its land, water and port label, and how many text and path
 *  elements it draws (a plain base: the lake's water, its shore, and the port's name, nothing else). */
export function base(map: Locator): Promise<Base> {
  return map.evaluate((root) => {
    const lum = (c: string) => {
      const [r, g, b] = (c.match(/[\d.]+/g) ?? ["0", "0", "0"]).slice(0, 3).map((v) => { const x = Number(v) / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const svg = root.querySelector("svg")!;
    return {
      land: lum(getComputedStyle(root).backgroundColor),
      water: lum(getComputedStyle(svg.querySelector(".radar-water")!).fill),
      label: lum(getComputedStyle(svg.querySelector(".radar-port-name")!).fill),
      texts: svg.querySelectorAll("text").length,
      paths: [...svg.querySelectorAll("path")].filter((p) => !p.closest("defs")).length,
    };
  });
}

/** The ramp the map is painted with, as `rgb(...)` strings, read from --map-rain-1 to --map-rain-7 inside `scope`. */
export function ramp(scope: Locator): Promise<string[]> {
  return scope.evaluate((el) => Array.from({ length: 7 }, (_, i) => {
    const p = document.createElement("span"); p.style.color = `var(--map-rain-${i + 1})`; el.append(p); const c = getComputedStyle(p).color; p.remove(); return c;
  }));
}

/** Every colour painted in the shown radar pictures inside `map`, with how many pixels each, read back from their
 *  (same-origin, blob:) URLs. */
export function painted(map: Locator): Promise<{ urls: string[]; colours: Record<string, number> }> {
  return map.evaluate(async (root) => {
    const imgs = [...root.querySelectorAll<SVGImageElement>("[data-radar-tile]")].filter((i) => getComputedStyle(i.closest("[data-radar-frame]") ?? i).opacity !== "0");
    const colours: Record<string, number> = {};
    for (const i of imgs) {
      const img = new Image(); img.src = i.href.baseVal; await img.decode();
      const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
      const x = c.getContext("2d")!; x.drawImage(img, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height).data;
      for (let p = 0; p < d.length; p += 4) if (d[p + 3]) { const k = `rgb(${d[p]}, ${d[p + 1]}, ${d[p + 2]})`; colours[k] = (colours[k] ?? 0) + 1; }
    }
    return { urls: imgs.map((i) => i.href.baseVal), colours };
  });
}
