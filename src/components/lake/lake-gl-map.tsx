"use client";
/**
 * The lake map in MapLibre GL JS (docs/PORT-MAP-REPORTS.md, 3.1). The style is local: no tile server and no glyph
 * server, so nothing is fetched to draw it. The water is Natural Earth's shoreline as GeoJSON, the land is the card's
 * own glass, and the colours are the theme's tokens. Ports, their leaders and their labels are drawn over the map in
 * screen space, in one column right of the shore, and follow it as it pans and zooms. Phones without WebGL get the
 * same map drawn in SVG (LakeMap in lake-view.tsx).
 */
import "maplibre-gl/dist/maplibre-gl.css";
import { Clock } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Map as GlMap } from "maplibre-gl";
import { LAKE_OUTLINE } from "@/lib/lake-outline";
import { lakeGeoJSON, layoutLabels, mapLabel, surfaceSquares, type LakeLayer } from "@/lib/lake-map";
import type { LakeSurface } from "@/server/lake";
import type { PortSnapshot } from "@/server/lake";

/** Whether this browser can draw WebGL. Without it the SVG map is shown. */
export function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch { return false; }
}

const LAKE_BOUNDS: [[number, number], [number, number]] = [[-88.15, 41.6], [-84.7, 46.15]];
const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim() || "transparent";

/** The surface grid as GeoJSON squares, or none. */
const surfaceData = (s: LakeSurface | null) => (s ? surfaceSquares(s.cells, s.cell_deg, s.min_f, s.max_f, s.break_ft) : { type: "FeatureCollection" as const, features: [] });
/** Each square's step (1 to 5) painted in the viz ramp, read from the theme so it follows Night, Day and Red light. */
const rampPaint = () => ["step", ["get", "s"], token("viz-1"), 2, token("viz-2"), 3, token("viz-3"), 4, token("viz-4"), 5, token("viz-5")] as unknown as string;

const breakPaint = () => ["step", ["get", "b"], token("ink-3"), 1, token("viz-1"), 2, token("viz-2"), 3, token("viz-3"), 4, token("viz-4"), 5, token("viz-5")] as unknown as string;

/** Latitude lines at whole degrees across the lake, as GeoJSON. */
const LAT_LINES = { type: "FeatureCollection" as const, features: [42, 43, 44, 45].map((lat) => ({ type: "Feature" as const, properties: { label: `${lat}°N` }, geometry: { type: "LineString" as const, coordinates: [[-89, lat], [-84, lat]] } })) };

function star(cx: number, cy: number) {
  const pts = Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? 2.6 : 6, a = -Math.PI / 2 + (i * Math.PI) / 5; return `${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`; });
  return `M${pts.join(" L")} Z`;
}

export function LakeGlMap({ ports, selected, home, updated, onPick, surface = null, layer = "temp" }: { ports: PortSnapshot[]; selected: string | null; home: string | null; updated: string | null; onPick: (name: string) => void; surface?: LakeSurface | null; layer?: LakeLayer }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<GlMap | null>(null);
  // Bumped whenever the map moves, so the overlay is drawn again from the new projection.
  const [tick, setTick] = useState(0);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [size, setSize] = useState({ w: 366, h: 470 });

  useEffect(() => {
    let gone = false;
    let observer: MutationObserver | null = null;
    (async () => {
      try {
        const maplibregl = (await import("maplibre-gl")).default;
        if (gone || !box.current) return;
        const m = new maplibregl.Map({
          container: box.current,
          style: {
            version: 8,
            sources: { lake: { type: "geojson", data: lakeGeoJSON(LAKE_OUTLINE) }, lat: { type: "geojson", data: LAT_LINES }, surface: { type: "geojson", data: surfaceData(surface) } },
            layers: [
              { id: "land", type: "background", paint: { "background-color": token("bg"), "background-opacity": 0 } },
              { id: "lat", type: "line", source: "lat", paint: { "line-color": token("ink-3"), "line-opacity": 0.25, "line-width": 1 } },
              { id: "water", type: "fill", source: "lake", paint: { "fill-color": token("sonar"), "fill-opacity": 0.12 } },
              // The modeled surface temperature, on the viz ramp's five steps, under the shoreline.
              { id: "surface", type: "fill", source: "surface", layout: { visibility: layer === "temp" ? "visible" : "none" }, paint: { "fill-color": rampPaint(), "fill-opacity": 0.85, "fill-antialias": false } },
              // The break's depth, shallow to deep on the same ramp; mixed water in a quiet grey.
              { id: "break", type: "fill", source: "surface", layout: { visibility: layer === "break" ? "visible" : "none" }, paint: { "fill-color": breakPaint(), "fill-opacity": 0.85, "fill-antialias": false } },
              { id: "shore", type: "line", source: "lake", paint: { "line-color": token("sonar"), "line-opacity": 0.6, "line-width": 1.4 } },
            ],
          },
          bounds: LAKE_BOUNDS,
          fitBoundsOptions: { padding: { top: 24, bottom: 36, left: 8, right: 8 } },
          maxBounds: [[-91, 40.5], [-82, 47.5]],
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
        m.on("error", () => { if (!gone && !m.loaded()) setFailed(true); });
        // The theme can change while the map is open: its colours follow.
        observer = new MutationObserver(() => {
          if (!m.isStyleLoaded()) return;
          m.setPaintProperty("water", "fill-color", token("sonar"));
          m.setPaintProperty("shore", "line-color", token("sonar"));
          m.setPaintProperty("lat", "line-color", token("ink-3"));
          m.setPaintProperty("surface", "fill-color", rampPaint());
          m.setPaintProperty("break", "fill-color", breakPaint());
        });
        observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
      } catch {
        if (!gone) setFailed(true);
      }
    })();
    return () => { gone = true; observer?.disconnect(); map.current?.remove(); map.current = null; };
  }, []);

  // The layer switch shows one fill or the other.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    m.setLayoutProperty("surface", "visibility", layer === "temp" ? "visible" : "none");
    m.setLayoutProperty("break", "visibility", layer === "break" ? "visible" : "none");
  }, [layer, ready]);

  // A newer grid replaces the fill in place.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    (m.getSource("surface") as { setData?: (d: unknown) => void } | undefined)?.setData?.(surfaceData(surface));
  }, [surface, ready]);

  // The selected port is kept in view: the map pans to it when it is off the screen.
  useEffect(() => {
    const m = map.current, p = ports.find((x) => x.name === selected);
    if (!m || !p || !ready) return;
    if (!m.getBounds().contains([p.lon, p.lat])) m.easeTo({ center: [p.lon, p.lat], duration: 300 });
  }, [selected, ports, ready]);

  const placed = useMemo(() => {
    const m = map.current;
    if (!m || !ready) return [];
    const pts = ports.map((p) => { const xy = m.project([p.lon, p.lat]); return { ...p, x: Math.round(xy.x * 10) / 10, y: Math.round(xy.y * 10) / 10 }; })
      .filter((p) => p.x > -40 && p.x < size.w + 40 && p.y > -40 && p.y < size.h + 40);
    return layoutLabels(pts, { minLabelX: size.w * 0.436, height: size.h });
    // tick is how the overlay hears that the map moved.
  }, [ports, ready, size, tick]);
  const lat = useMemo(() => {
    const m = map.current;
    if (!m || !ready) return [];
    return [42, 43, 44, 45].map((l) => ({ label: `${l}°N`, y: m.project([-86.5, l]).y })).filter((l) => l.y > 8 && l.y < size.h - 8);
  }, [ready, size, tick]);

  if (failed) return null;
  return (
    <div className="wl-panel wl-glass-panel lake-map lake-gl" data-lake-map data-engine="maplibre" data-surface-cells={surface?.cells.length ?? 0} data-layer={layer}>
      <div ref={box} className="lake-gl-canvas" role="img" aria-label={mapLabel(ports.length, selected, surface, layer)} />
      <svg className="lake-gl-overlay" width={size.w} height={size.h} viewBox={`0 0 ${size.w} ${size.h}`}>
        {/* Latitude labels at the left edge, over Wisconsin, so they never meet a port's label in the right column. */}
        {lat.map((l) => <text key={l.label} x={8} y={l.y - 3} className="lake-lat-label" aria-hidden="true">{l.label}</text>)}
        <text x={8} y={22} className="lake-state" aria-hidden="true">WISCONSIN</text>
        {placed.map((p) => {
          const on = p.name === selected;
          return (
            <g key={p.name} className="lake-port" data-port={p.name} data-selected={on ? "" : undefined} role="button" tabIndex={0} aria-label={`${p.name}${p.surface_f !== null ? `, surface ${p.surface_f} °F` : ""}${home === p.name ? ", your home port" : ""}`} aria-pressed={on}
              onClick={() => onPick(p.name)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(p.name); } }}>
              <rect x={p.x - 10} y={Math.min(p.y, p.labelY) - 10} width={Math.max(40, size.w - p.x)} height={Math.abs(p.labelY - p.y) + 20} className="lake-hit" />
              <path d={p.leader} className="lake-leader" />
              {on ? <circle cx={p.x} cy={p.y} r={11} className="lake-ring" /> : null}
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
      {updated ? <span className="wl-chip wl-glass-control lake-chip"><Clock size={14} strokeWidth={2.5} aria-hidden="true" />Surface temps · {updated}</span> : null}
    </div>
  );
}
