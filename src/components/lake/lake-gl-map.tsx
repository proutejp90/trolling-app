"use client";
/**
 * The lake map in MapLibre GL JS (docs/PORT-MAP-REPORTS.md, 3.1). The style is local: no tile server and no glyph
 * server, so nothing is fetched to draw it. The water is Natural Earth's shoreline as GeoJSON, the land is the card's
 * own glass, and the colours are the theme's tokens. Ports, their leaders and their labels are drawn over the map in
 * screen space, in one column right of the shore, and follow it as it pans and zooms. Phones without WebGL get the
 * same map drawn in SVG (LakeMap in lake-view.tsx).
 */
import { motionMs, reducedNow } from "@/components/ui/motion";
import "maplibre-gl/dist/maplibre-gl.css";
import { Clock } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Map as GlMap } from "maplibre-gl";
import { ontarioMark } from "@/lib/border";
import { CARD_FOOT, MICHIGAN_LAKE, cardShape, glBounds, latDegrees, shoreRings, type MapLake } from "@/lib/lake-geo";
import { bandColor, breakBand, fieldImage, labelHit, layoutLabels, mapLabel, mercY, nearestCell, readout, surfaceGrid, tempBand, type LakeLayer, type SurfaceCell } from "@/lib/lake-map";
import type { LakeSurface } from "@/server/lake";
import type { PortSnapshot } from "@/server/lake";

/** Whether this browser can draw WebGL. Without it the SVG map is shown. */
export function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch { return false; }
}

const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim() || "transparent";

/** A colour token as red, green and blue, from the theme so the picture follows Night, Day and Red light. */
function rgb(name: string): [number, number, number] | null {
  const v = token(name);
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v)?.[1];
  if (hex) {
    const h = hex.length === 3 ? hex.split("").map((c) => c + c).join("") : hex;
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  const m = /rgba?\(([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/.exec(v);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** A clear 1 × 1 picture, for a map with no grid yet. */
const BLANK = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
const NOWHERE: [[number, number], [number, number], [number, number], [number, number]] = [[-86.5, 43.01], [-86.49, 43.01], [-86.49, 43], [-86.5, 43]];
/** How fine the smooth picture is: one pixel per 0.01° of longitude, about half a mile. */
const PX_DEG = 0.01;

type Pictures = { temp: string; break: string; coordinates: typeof NOWHERE };
/**
 * The grid blended into two smooth pictures (docs/PORT-MAP-REPORTS.md, 3.3), one per layer, clipped to the shore so
 * the colour stops at the water's edge. Each pixel is blended from the squares around it, then coloured by its band,
 * so the bands' edges run as smooth lines where the squares made steps.
 */
function pictures(s: LakeSurface | null, rings: [number, number][][]): Pictures | null {
  if (!s || !s.cells.length) return null;
  const half = s.cell_deg / 2;
  const b = { west: Math.min(...s.cells.map((c) => c[1])) - half, east: Math.max(...s.cells.map((c) => c[1])) + half, south: Math.min(...s.cells.map((c) => c[0])) - half, north: Math.max(...s.cells.map((c) => c[0])) + half };
  const w = Math.ceil((b.east - b.west) / PX_DEG);
  const yN = mercY(b.north), yS = mercY(b.south);
  const h = Math.ceil((w * (yN - yS)) / (((b.east - b.west) * Math.PI) / 180));
  const grid = surfaceGrid(s.cells, s.cell_deg);
  const temps = Array.from({ length: 7 }, (_, i) => rgb(`temp-${i + 1}`));
  const breaks = Array.from({ length: 5 }, (_, i) => rgb(`viz-${i + 1}`));
  const grey = rgb("ink-3");
  // Mixed water at 0.55 in all: the layer is drawn at 0.85, so its pixels carry the rest.
  const greyA = grey ? ([...grey, 165] as const) : null;
  const draw = (value: (c: SurfaceCell) => number | null, color: (v: number | null) => readonly number[] | null) => {
    const px = fieldImage(grid, b, w, h, value, color);
    const raw = document.createElement("canvas"); raw.width = w; raw.height = h;
    raw.getContext("2d")!.putImageData(new ImageData(px, w, h), 0, 0);
    const out = document.createElement("canvas"); out.width = w; out.height = h;
    const ctx = out.getContext("2d")!;
    ctx.beginPath();
    for (const ring of rings) ring.forEach(([lon, lat], i) => {
      const x = ((lon - b.west) / (b.east - b.west)) * w, y = ((yN - mercY(lat)) / (yN - yS)) * h;
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    });
    ctx.clip("evenodd");
    ctx.drawImage(raw, 0, 0);
    return out.toDataURL("image/png");
  };
  return {
    temp: draw((c) => c[2], (v) => (v === null ? null : temps[bandColor(tempBand(v, s.temp_scale), s.temp_scale.bands) - 1] ?? null)),
    break: draw((c) => c[3], (v) => { const band = breakBand(v === null ? null : Math.round(v), s.break_scale); return band ? breaks[band - 1] ?? null : greyA; }),
    coordinates: [[b.west, b.north], [b.east, b.north], [b.east, b.south], [b.west, b.south]],
  };
}

/** Latitude lines at whole degrees across the lake, as GeoJSON. Lake Michigan's run from 89°W to 84°W, as they always have. */
const latLinesOf = (lake: MapLake) => {
  const [west, east] = lake.id === "michigan" ? [-89, -84] : [lake.bounds.west - 1, lake.bounds.east + 1];
  return { type: "FeatureCollection" as const, features: latDegrees(lake).map((lat) => ({ type: "Feature" as const, properties: { label: `${lat}°N` }, geometry: { type: "LineString" as const, coordinates: [[west, lat], [east, lat]] } })) };
};
/** The lake's water as GeoJSON: its shore, with its islands as holes. */
const waterOf = (rings: [number, number][][]) => ({ type: "Feature" as const, properties: {}, geometry: { type: "Polygon" as const, coordinates: rings } });

function star(cx: number, cy: number) {
  const pts = Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? 2.6 : 6, a = -Math.PI / 2 + (i * Math.PI) / 5; return `${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`; });
  return `M${pts.join(" L")} Z`;
}

export function LakeGlMap({ lake = MICHIGAN_LAKE, ports, selected, home, updated, onPick, surface = null, layer = "temp" }: { lake?: MapLake; ports: PortSnapshot[]; selected: string | null; home: string | null; updated: string | null; onPick: (name: string) => void; surface?: LakeSurface | null; layer?: LakeLayer }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<GlMap | null>(null);
  // Bumped whenever the map moves, so the overlay is drawn again from the new projection.
  const [tick, setTick] = useState(0);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [size, setSize] = useState({ w: 366, h: 470 });
  // The newest grid, read by the map's own handlers; whether its pictures are drawn; and the tapped reading.
  const surfaceRef = useRef(surface);
  surfaceRef.current = surface;
  const [drawn, setDrawn] = useState(false);
  const [reading, setReading] = useState<{ text: string; lng: number; lat: number } | null>(null);
  /** Draws the grid's pictures again (a new grid, or a new theme) and puts them on the map. */
  // The map is made once for its lake; another lake is another map (the view keys it by lake).
  const rings = useMemo(() => shoreRings(lake), [lake]);
  const michigan = lake.id === "michigan";
  const repaint = (m: GlMap, g: LakeSurface | null) => {
    const pics = pictures(g, rings);
    for (const [id, url] of [["temp-field", pics?.temp], ["break-field", pics?.break]] as const) {
      (m.getSource(id) as { updateImage?: (o: { url: string; coordinates: typeof NOWHERE }) => void } | undefined)?.updateImage?.({ url: url ?? BLANK, coordinates: pics?.coordinates ?? NOWHERE });
    }
    setDrawn(Boolean(pics));
  };

  useEffect(() => {
    let gone = false;
    let observer: MutationObserver | null = null;
    (async () => {
      try {
        const maplibregl = (await import("maplibre-gl")).default;
        if (gone || !box.current) return;
        const pics = pictures(surfaceRef.current, rings);
        const fit = glBounds(lake);
        if (pics) setDrawn(true);
        const m = new maplibregl.Map({
          container: box.current,
          style: {
            version: 8,
            // Paint changes (the layer switch, a theme change) crossfade over --motion-base.
            transition: { duration: motionMs("base"), delay: 0 },
            sources: {
              lake: { type: "geojson", data: waterOf(rings) }, lat: { type: "geojson", data: latLinesOf(lake) },
              "temp-field": { type: "image", url: pics?.temp ?? BLANK, coordinates: pics?.coordinates ?? NOWHERE },
              "break-field": { type: "image", url: pics?.break ?? BLANK, coordinates: pics?.coordinates ?? NOWHERE },
            },
            layers: [
              { id: "land", type: "background", paint: { "background-color": token("bg"), "background-opacity": 0 } },
              { id: "lat", type: "line", source: "lat", paint: { "line-color": token("ink-3"), "line-opacity": 0.25, "line-width": 1 } },
              { id: "water", type: "fill", source: "lake", paint: { "fill-color": token("sonar"), "fill-opacity": 0.12 } },
              // The modeled surface temperature, smooth, in the temperature ramp's bands, under the shoreline.
              { id: "surface", type: "raster", source: "temp-field", paint: { "raster-opacity": layer === "temp" ? 0.85 : 0, "raster-resampling": "linear", "raster-fade-duration": 0 } },
              // The break's depth to break_max_ft, shallow to deep on the viz ramp; mixed, or deeper, in a quiet grey.
              { id: "break", type: "raster", source: "break-field", paint: { "raster-opacity": layer === "break" ? 0.85 : 0, "raster-resampling": "linear", "raster-fade-duration": 0 } },
              { id: "shore", type: "line", source: "lake", paint: { "line-color": token("sonar"), "line-opacity": 0.6, "line-width": 1.4 } },
            ],
          },
          bounds: fit.fit,
          fitBoundsOptions: { padding: { top: 24, bottom: 36, left: 8, right: 8 } },
          maxBounds: fit.max,
          minZoom: 4.5, maxZoom: 11,
          dragRotate: false, pitchWithRotate: false, touchPitch: false,
          // Plain text, not the compact info button: that button is 24px and every tappable thing here is 48px.
          attributionControl: { compact: false, customAttribution: "Shoreline: Natural Earth" },
        });
        m.touchZoomRotate.disableRotation();
        map.current = m;
        const redraw = () => { if (box.current) setSize({ w: box.current.clientWidth, h: box.current.clientHeight }); setTick((t) => t + 1); };
        m.on("move", redraw);
        m.on("resize", redraw);
        m.on("load", () => { if (!gone) { setReady(true); redraw(); } });
        // A tap on the water reads the square under it; a tap off the grid clears the reading.
        m.on("click", (e) => {
          const g = surfaceRef.current;
          const cell = g ? nearestCell(g.cells, g.cell_deg, e.lngLat.lat, e.lngLat.lng) : null;
          setReading(cell && g ? { text: readout(cell, g.break_scale, g.has_breaks), lng: e.lngLat.lng, lat: e.lngLat.lat } : null);
        });
        m.on("error", () => { if (!gone && !m.loaded()) setFailed(true); });
        // The theme can change while the map is open: its colours follow.
        observer = new MutationObserver(() => {
          if (!m.isStyleLoaded()) return;
          m.setPaintProperty("water", "fill-color", token("sonar"));
          m.setPaintProperty("shore", "line-color", token("sonar"));
          m.setPaintProperty("lat", "line-color", token("ink-3"));
          repaint(m, surfaceRef.current);
        });
        observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
      } catch {
        if (!gone) setFailed(true);
      }
    })();
    return () => { gone = true; observer?.disconnect(); map.current?.remove(); map.current = null; };
  }, []);

  // The layer switch crossfades one fill into the other over --motion-base (Tabs and segmented control).
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    m.setPaintProperty("surface", "raster-opacity", layer === "temp" ? 0.85 : 0);
    m.setPaintProperty("break", "raster-opacity", layer === "break" ? 0.85 : 0);
  }, [layer, ready]);

  // A newer grid replaces the fill in place.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    repaint(m, surface);
    setReading(null);
    // repaint only reads the map and the grid it is handed, so it is not a dependency.
  }, [surface, ready]);

  // The selected port is kept in view: the map pans to it when it is off the screen.
  useEffect(() => {
    const m = map.current, p = ports.find((x) => x.name === selected);
    if (!m || !p || !ready) return;
    if (!m.getBounds().contains([p.lon, p.lat])) m.easeTo({ center: [p.lon, p.lat], duration: reducedNow() ? 0 : motionMs("slow") });
  }, [selected, ports, ready]);

  const placed = useMemo(() => {
    const m = map.current;
    if (!m || !ready) return [];
    const pts = ports.map((p) => { const xy = m.project([p.lon, p.lat]); return { ...p, x: Math.round(xy.x * 10) / 10, y: Math.round(xy.y * 10) / 10 }; })
      .filter((p) => p.x > -40 && p.x < size.w + 40 && p.y > -40 && p.y < size.h + 40);
    return layoutLabels(pts, { minLabelX: michigan ? size.w * 0.436 : 0, height: michigan ? size.h : size.h - CARD_FOOT });
    // tick is how the overlay hears that the map moved.
  }, [ports, ready, size, tick]);
  const lat = useMemo(() => {
    const m = map.current;
    if (!m || !ready) return [];
    return latDegrees(lake).map((l) => ({ label: `${l}°N`, y: m.project([(lake.bounds.west + lake.bounds.east) / 2, l]).y })).filter((l) => l.y > 8 && l.y < size.h - 8);
  }, [ready, size, tick]);

  const ontario = useMemo(() => {
    const m = map.current;
    if (!m || !ready || michigan) return null;
    return ontarioMark(lake, (lat, lon) => m.project([lon, lat]), { width: size.w, height: size.h });
    // tick is how the line hears that the map moved.
  }, [ready, size, tick, lake, michigan]);
  const readAt = useMemo(() => {
    const m = map.current;
    if (!m || !ready || !reading) return null;
    return m.project([reading.lng, reading.lat]);
    // tick is how the mark hears that the map moved.
  }, [reading, ready, tick]);

  if (failed) return null;
  return (
    <div className="wl-panel wl-glass-panel lake-map lake-gl" data-lake-map data-lake={lake.id} style={michigan ? undefined : { aspectRatio: cardShape(lake) }} data-engine="maplibre" data-surface-cells={surface?.cells.length ?? 0} data-layer={layer} data-field={drawn ? "smooth" : undefined}>
      <div ref={box} className="lake-gl-canvas" role="img" aria-label={mapLabel(ports.length, selected, surface, layer, lake.name)} />
      <svg className="lake-gl-overlay" width={size.w} height={size.h} viewBox={`0 0 ${size.w} ${size.h}`}>
        {/* Latitude labels at the left edge, over Wisconsin, so they never meet a port's label in the right column. */}
        {lat.map((l) => <text key={l.label} x={8} y={l.y - 3} className="lake-lat-label" aria-hidden="true">{l.label}</text>)}
        {michigan ? <text x={8} y={22} className="lake-state" aria-hidden="true">WISCONSIN</text> : null}
        {ontario ? (
          <g aria-hidden="true" data-ontario-line>
            <path d={ontario.d} className="lake-border" />
            <text x={ontario.label.x} y={ontario.label.y} className="lake-border-label">Ontario</text>
          </g>
        ) : null}
        {readAt ? <g key={`${reading!.lng},${reading!.lat}`} className="lake-reading-mark m-value" aria-hidden="true"><circle cx={readAt.x} cy={readAt.y} r={7} /><circle cx={readAt.x} cy={readAt.y} r={2.5} /></g> : null}
        {placed.map((p) => {
          const on = p.name === selected;
          return (
            <g key={p.name} className="lake-port" data-port={p.name} data-selected={on ? "" : undefined} role="button" tabIndex={0} aria-label={`${p.name}${p.surface_f !== null ? `, surface ${p.surface_f} °F` : ""}${home === p.name ? ", your home port" : ""}`} aria-pressed={on}
              onClick={() => onPick(p.name)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(p.name); } }}>
              {michigan ? <rect x={p.x - 10} y={Math.min(p.y, p.labelY) - 10} width={Math.max(40, size.w - p.x)} height={Math.abs(p.labelY - p.y) + 20} className="lake-hit" />
                : <><rect {...labelHit(p, size.w)} className="lake-hit" /><circle cx={p.x} cy={p.y} r={10} className="lake-hit" /></>}
              <path d={p.leader} className="lake-leader" />
              {on ? <circle cx={p.x} cy={p.y} r={11} className="lake-ring m-value" /> : null}
              <circle cx={p.x} cy={p.y} r={on ? 7 : 5} className={on ? "lake-dot lake-dot-on" : "lake-dot"} />
              <text x={p.labelX} y={p.labelY + 4} className={on ? "lake-name lake-name-on" : "lake-name"}>
                {p.name}
                {p.surface_f !== null ? <tspan dx={6} className="lake-temp">{p.surface_f}°</tspan> : null}
              </text>
              {home === p.name ? <path d={star(p.labelX + p.name.length * 7.6 + (p.surface_f !== null ? 30 : 4), p.labelY - 1)} className="lake-star" /> : null}
            </g>
          );
        })}
      </svg>
      {surface ? <span className="wl-chip wl-glass-control lake-reading" role="status" data-reading={reading ? "" : undefined}>{reading ? reading.text : "Tap the water for a reading"}</span> : null}
      {updated ? <span className="wl-chip wl-glass-control lake-chip"><Clock size={14} strokeWidth={2.5} aria-hidden="true" />Surface temps · {updated}</span> : null}
    </div>
  );
}
