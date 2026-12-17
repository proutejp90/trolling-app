"use client";
/**
 * Live radar tiles, recoloured on the phone (docs/WEATHER-RADAR.md, Drawing the radar, 6). Each tile is fetched once
 * (the Mesonet sends Access-Control-Allow-Origin: *, so its pixels can be read), drawn to a canvas, read back to dBZ,
 * stripped of returns below radar_light_dbz, painted with the theme's ramp (--map-rain-1 to --map-rain-7 on `scope`)
 * and handed to the map as a blob URL. A theme change repaints from the tiles already fetched, so nothing loads twice.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { buildLut, recolor, RAMP_STEPS, type Rgb } from "@/lib/radar-recolor";

export type TileState = { url: string; failed?: undefined } | { url?: undefined; failed: true };

/** The thresholds' seeded values, for a port whose radar facts don't carry them. */
const LIGHT_DBZ = 20, HEAVY_DBZ = 45;

/** A CSS colour as the browser resolves it, to RGB. */
function rgb(css: string, ctx: CanvasRenderingContext2D): Rgb {
  ctx.fillStyle = "black"; // a known start, so a value the canvas rejects reads as black, not the last colour
  ctx.fillStyle = css;
  const v = String(ctx.fillStyle);
  if (v.startsWith("#")) { const n = parseInt(v.slice(1, 7), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  const [r = 0, g = 0, b = 0] = (v.match(/[\d.]+/g) ?? []).map(Number);
  return [r, g, b];
}

export function useRadarTiles(scope: RefObject<Element | null>, light?: number | null, heavy?: number | null) {
  const raw = useRef(new Map<string, Promise<Blob>>());
  const out = useRef(new Map<string, TileState & { ramp: string }>());
  const working = useRef(new Set<string>());
  const [ramp, setRamp] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  // The ramp as the theme draws it, read again whenever the theme changes.
  useEffect(() => {
    const read = () => {
      const el = scope.current;
      if (!el) return;
      const cs = getComputedStyle(el);
      setRamp(Array.from({ length: RAMP_STEPS }, (_, i) => cs.getPropertyValue(`--map-rain-${i + 1}`).trim()).join("|"));
    };
    read();
    const mo = new MutationObserver(read);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => mo.disconnect();
  }, [scope]);

  const lut = useMemo(() => {
    if (!ramp || typeof document === "undefined") return null;
    const ctx = document.createElement("canvas").getContext("2d");
    if (!ctx) return null;
    return buildLut(ramp.split("|").map((c) => rgb(c, ctx)), light ?? LIGHT_DBZ, heavy ?? HEAVY_DBZ);
  }, [ramp, light, heavy]);
  const key = `${ramp}|${light ?? LIGHT_DBZ}|${heavy ?? HEAVY_DBZ}`;

  // Blob URLs go when the map does.
  useEffect(() => () => { for (const t of out.current.values()) if (t.url) URL.revokeObjectURL(t.url); }, []);

  const load = useCallback((href: string) => {
    if (!lut) return;
    const have = out.current.get(href);
    if ((have && (have.failed || have.ramp === key)) || working.current.has(`${key} ${href}`)) return;
    working.current.add(`${key} ${href}`);
    let blob = raw.current.get(href);
    if (!blob) {
      blob = fetch(href, { mode: "cors", credentials: "omit" }).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))));
      raw.current.set(href, blob);
    }
    blob
      .then(createImageBitmap)
      .then((bmp) => {
        const c = document.createElement("canvas");
        c.width = bmp.width; c.height = bmp.height;
        const ctx = c.getContext("2d", { willReadFrequently: true })!;
        ctx.drawImage(bmp, 0, 0);
        bmp.close();
        const img = ctx.getImageData(0, 0, c.width, c.height);
        recolor(img.data, lut);
        ctx.putImageData(img, 0, 0);
        return new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("toBlob"))), "image/png"));
      })
      .then((b): TileState => ({ url: URL.createObjectURL(b) }), (): TileState => ({ failed: true }))
      .then((t) => {
        working.current.delete(`${key} ${href}`);
        const old = out.current.get(href);
        if (old?.url && old.url !== t.url) URL.revokeObjectURL(old.url);
        out.current.set(href, { ...t, ramp: key });
        setVersion((v) => v + 1);
      });
  }, [lut, key]);

  /** The tile as drawn now: its URL once painted (the last theme's until the new one is ready), or failed. */
  const get = useCallback((href: string): TileState | undefined => out.current.get(href), []);

  /** Forget a tile that failed, so the next load fetches it again (the radar card's Retry). */
  const forget = useCallback((href: string) => {
    if (!out.current.get(href)?.failed) return;
    out.current.delete(href);
    raw.current.delete(href);
    setVersion((v) => v + 1);
  }, []);

  return { load, get, forget, ready: lut !== null, version, key };
}
