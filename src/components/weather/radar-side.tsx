"use client";
/**
 * The Radar side of Weather (docs/WEATHER-RADAR.md, 3, build step 3): the summary line and its source, the map around
 * the port with the ring the line samples, the frame's time, the slider with its play button, and the legend.
 *
 * Step 3 plays the past hour of live radar: the newest frame and six more, ten minutes apart, each a timestamped
 * layer so a cached tile always shows the time it says. Forecast frames join the slider in step 4.
 *
 * The tiles are recoloured on the phone (Drawing the radar, 6, src/components/weather/use-radar-tiles.ts): returns
 * below radar_light_dbz dropped, the rest in the theme's ramp, which the legend shows.
 *
 * Cost on the water (section 6): nothing loads until the side is shown; then the shown frame first and the rest
 * outward from it, one frame at a time. Hidden, it loads nothing more and keeps what it has, so switching back
 * fetches no frame twice.
 */
import { CloudLightning, CloudRain, CloudSnow, Pause, Play, Sun } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useReduced } from "@/components/ui/motion";
import { radarLine, type RadarFacts, type RadarIcon } from "@/lib/radar";
import { blurFor } from "@/lib/radar-draw";
import { useRadarTiles } from "./use-radar-tiles";
import {
  frameCaption, initialView, lakeBounds, lakePath, liveFrames, loadOrder, MAP_H, MAP_W, nearestStop, panView, sliderLabels,
  sliderStops, stepText, tilesForView, viewBox, zoomView, LOOP_Z, type View,
} from "@/lib/radar-loop";
import { liveLayer, pxPerMile, worldPx } from "@/lib/radar-tiles";

const ICONS: Record<RadarIcon, typeof Sun> = { sun: Sun, rain: CloudRain, storm: CloudLightning, snow: CloudSnow };
/** The phone's radar host: the Mesonet, or the made-up host the end-to-end build answers itself. */
const BASE = process.env.NEXT_PUBLIC_RADAR_URL || "https://mesonet.agron.iastate.edu";
/** How long each frame shows while the loop plays; the last (Now) holds a little longer before it starts again. */
const FRAME_MS = 700, HOLD_MS = 1400;
const tileHref = (layer: string, t: { z: number; x: number; y: number }) => `${BASE}/cache/tile.py/1.0.0/${layer}/${t.z}/${t.x}/${t.y}.png`;

export function RadarSide({ facts, port, lat, lon, timeZone, active }: { facts: RadarFacts | null; port: string; lat: number; lon: number; timeZone: string; active: boolean }) {
  const reduced = useReduced();
  const [valid, setValid] = useState<string | null>(null);
  const [index, setIndex] = useState<number | null>(null);
  const [view, setView] = useState<View>(() => initialView(lat, lon));
  const [requested, setRequested] = useState<number[]>([]);
  const [playing, setPlaying] = useState(false);
  const autoStarted = useRef(false);
  const soft = `radar-soft-${useId().replace(/:/g, "")}`;
  const bounds = useMemo(() => lakeBounds(), []);
  const shore = useMemo(() => lakePath(), []);
  const side = useRef<HTMLElement>(null);
  const radar = useRadarTiles(side, facts?.light_dbz, facts?.heavy_dbz);

  // A new port starts again at its own view.
  useEffect(() => { setView(initialView(lat, lon)); }, [lat, lon]);

  // The newest live frame's time, read once the side is first shown; the job's last frame if it can't be read.
  useEffect(() => {
    if (!active || valid) return;
    let live = true;
    fetch(`${BASE}/data/gis/images/4326/USCOMP/n0q_0.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j: { meta?: { valid?: string } }) => { const v = j.meta?.valid; if (live) setValid(v && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : facts?.live_at ?? null); })
      .catch(() => { if (live) setValid(facts?.live_at ?? null); });
    return () => { live = false; };
  }, [active, valid, facts?.live_at]);

  const frames = useMemo(() => (valid ? liveFrames(new Date(valid)) : []), [valid]);
  const stops = useMemo(() => sliderStops(frames, []), [frames]);
  const shown = index ?? stops.length - 1; // the slider opens at Now
  const tiles = useMemo(() => tilesForView(view), [view]);
  const hrefs = useCallback((i: number) => tiles.map((t) => tileHref(liveLayer(frames[i]!), t)), [tiles, frames]);
  // radar.version marks a tile painted, so readiness is worked out again.
  const ready = useCallback((i: number) => requested.includes(i) && hrefs(i).every((h) => radar.get(h) !== undefined), [requested, hrefs, radar.get, radar.version]);

  // Each requested frame's tiles, fetched once and recoloured; again from what was fetched when the theme changes.
  useEffect(() => {
    if (!radar.ready) return;
    for (const i of requested) for (const h of hrefs(i)) radar.load(h);
  }, [requested, hrefs, radar.ready, radar.load]);

  // One frame at a time, nearest the slider first, and only while the side is shown.
  useEffect(() => {
    if (!active || !frames.length) return;
    if (requested.some((i) => !ready(i))) return;
    const next = loadOrder(frames.length, shown).find((i) => !requested.includes(i));
    if (next !== undefined) setRequested((r) => [...r, next]);
  }, [active, frames.length, requested, ready, shown]);

  // Play starts by itself once the shown frame is in, unless motion is reduced; it never runs while hidden.
  useEffect(() => {
    if (autoStarted.current || !active || !frames.length || !ready(shown)) return;
    autoStarted.current = true;
    if (!reduced) setPlaying(true);
  }, [active, frames.length, ready, shown, reduced]);
  useEffect(() => {
    if (!playing || !active || frames.length < 2) return;
    const next = (shown + 1) % frames.length;
    // Waits on a frame still loading rather than show an empty map.
    const t = window.setTimeout(() => { if (ready(next)) setIndex(next); else setIndex(shown); }, shown === frames.length - 1 ? HOLD_MS : FRAME_MS);
    return () => window.clearTimeout(t);
  }, [playing, active, shown, frames.length, ready]);

  const choose = (i: number) => { setPlaying(false); setIndex(Math.max(0, Math.min(stops.length - 1, i))); };

  // Pinch and pan inside the lake's bounds; a mouse wheel zooms too.
  const svg = useRef<SVGSVGElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  /** Screen pixels per world pixel: the SVG fills its box by slicing, so the larger of the two scales. */
  const scaleOf = (v: View) => { const r = svg.current!.getBoundingClientRect(); return { r, s: Math.max(r.width / v.w, r.height / ((v.w * MAP_H) / MAP_W)) }; };
  const toWorld = (clientX: number, clientY: number, v: View) => {
    const { r, s } = scaleOf(v);
    return { x: v.cx + (clientX - r.left - r.width / 2) / s, y: v.cy + (clientY - r.top - r.height / 2) / s };
  };
  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => { e.currentTarget.setPointerCapture(e.pointerId); pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); };
  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const p = pointers.current, before = p.get(e.pointerId);
    if (!before) return;
    if (p.size === 1) {
      setView((v) => { const { s } = scaleOf(v); return panView(v, (before.x - e.clientX) / s, (before.y - e.clientY) / s, bounds); });
    } else if (p.size === 2) {
      const other = [...p.entries()].find(([id]) => id !== e.pointerId)![1];
      const d0 = Math.hypot(before.x - other.x, before.y - other.y), d1 = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      if (d0 > 0 && d1 > 0) setView((v) => zoomView(v, d0 / d1, toWorld((e.clientX + other.x) / 2, (e.clientY + other.y) / 2, v), bounds));
    }
    p.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const onPointerUp = (e: PointerEvent<SVGSVGElement>) => { pointers.current.delete(e.pointerId); };
  // A wheel over the map zooms it and leaves the page where it is, so the listener can't be a passive one.
  const wheel = useRef<(e: globalThis.WheelEvent) => void>(() => {});
  wheel.current = (e) => { e.preventDefault(); setView((v) => zoomView(v, e.deltaY > 0 ? 1.15 : 1 / 1.15, toWorld(e.clientX, e.clientY, v), bounds)); };
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const on = (e: globalThis.WheelEvent) => wheel.current(e);
    el.addEventListener("wheel", on, { passive: false });
    return () => el.removeEventListener("wheel", on);
  }, []);

  const words = facts ? radarLine(facts, timeZone) : null;
  const Icon = words ? ICONS[words.icon] : null;
  const stop = stops[shown];
  const caption = stop ? frameCaption(stop, timeZone, null) : null;
  const shownFailed = frames.length > 0 && requested.includes(shown) && hrefs(shown).some((h) => radar.get(h)?.failed);
  const port0 = worldPx(lat, lon, LOOP_Z), ppm = pxPerMile(lat, LOOP_Z), k = view.w / MAP_W;

  return (
    <section ref={side} aria-label="Radar" className="wl-panel wl-glass-panel radar-side" data-radar-side>
      {words && Icon ? (
        <>
          <p className={`text-title-2 radar-line${words.icon === "storm" ? " radar-line-storm" : ""}`} data-radar-line>
            <Icon size={20} strokeWidth={2.5} aria-hidden="true" className="shrink-0" /><span>{words.line}</span>
          </p>
          <p className="text-small radar-source" data-radar-source>{words.source}</p>
        </>
      ) : null}
      <div className="radar-map" data-radar-map={shownFailed ? "unavailable" : "shown"}>
        <svg
          ref={svg} viewBox={viewBox(view)} preserveAspectRatio="xMidYMid slice" role="img"
          aria-label={caption && !shownFailed ? `Radar map around ${port}, ${caption}. Pinch or drag to move it.` : `Map of the lake around ${port}`}
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
        >
          <defs><filter id={soft}><feGaussianBlur stdDeviation={blurFor(tiles[0]?.size)} /></filter></defs>
          <path d={shore} className="radar-water" fillRule="evenodd" />
          {!shownFailed ? (
            <g className="radar-layer" filter={`url(#${soft})`} data-radar-layer>
              {requested.map((i) => (
                <g key={frames[i]!.toISOString()} className="radar-frame" style={{ opacity: i === shown ? 1 : 0 }} data-radar-frame={i} aria-hidden="true">
                  {tiles.map((t, n) => {
                    const href = hrefs(i)[n]!, url = radar.get(href)?.url;
                    return url ? <image key={href} href={url} x={t.left} y={t.top} width={t.size} height={t.size} data-radar-tile data-radar-src={href} /> : null;
                  })}
                </g>
              ))}
            </g>
          ) : null}
          <path d={shore} className="radar-shore" fillRule="evenodd" vectorEffect="non-scaling-stroke" />
          {facts?.near_miles ? <circle cx={port0.x} cy={port0.y} r={facts.near_miles * ppm} className="radar-ring" vectorEffect="non-scaling-stroke" data-radar-ring /> : null}
          <circle cx={port0.x} cy={port0.y} r={4.5 * k} className="radar-port" />
          <text x={port0.x + 10 * k} y={port0.y + 4 * k} className="radar-port-name" style={{ fontSize: 12 * k }}>{port}</text>
        </svg>
      </div>
      <p className="text-small radar-frame-time" aria-live="polite" data-radar-frame-time>{shownFailed ? "Radar picture unavailable" : caption ?? " "}</p>
      {stops.length ? (
        <div className="radar-slider-row">
          <button type="button" className="wl-btn wl-glass-control radar-play" aria-label={playing ? "Pause the radar loop" : "Play the radar loop"} onClick={() => setPlaying((p) => !p)} data-radar-play={playing ? "playing" : "paused"}>
            {playing ? <Pause size={20} strokeWidth={2.5} aria-hidden="true" /> : <Play size={20} strokeWidth={2.5} aria-hidden="true" />}
          </button>
          <Slider stops={stops} index={shown} onChoose={choose} timeZone={timeZone} />
        </div>
      ) : null}
      <div className="radar-legend" data-radar-legend>
        <span className="radar-ramp" aria-hidden="true">{[1, 2, 3, 4, 5, 6, 7].map((n) => <span key={n} style={{ background: `var(--map-rain-${n})` }} data-radar-ramp={n} />)}</span>
        <span className="text-small radar-ramp-words"><span>Light</span><span>Moderate</span><span>Heavy</span></span>
        <p className="text-small radar-credit">Radar: NOAA, via Iowa Environmental Mesonet. Radar coverage is weaker far from shore.</p>
      </div>
    </section>
  );
}

/** The slider: observed frames solid on the left with Now marked; each step says its time and kind. */
function Slider({ stops, index, onChoose, timeZone }: { stops: ReturnType<typeof sliderStops>; index: number; onChoose: (i: number) => void; timeZone: string }) {
  const track = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const at = (clientX: number) => { const r = track.current!.getBoundingClientRect(); onChoose(nearestStop(stops, (clientX - r.left) / r.width)); };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
    if (step) { e.preventDefault(); onChoose(index + step); } else if (e.key === "Home") { e.preventDefault(); onChoose(0); } else if (e.key === "End") { e.preventDefault(); onChoose(stops.length - 1); }
  };
  const now = stops.filter((s) => s.kind === "observed").at(-1)!;
  const stop = stops[index]!;
  return (
    <div className="radar-slider">
      <div
        ref={track} className="radar-track" role="slider" tabIndex={0} aria-label="Radar time"
        aria-valuemin={0} aria-valuemax={stops.length - 1} aria-valuenow={index} aria-valuetext={stepText(stop, timeZone, null)}
        onKeyDown={onKey}
        onPointerDown={(e) => { dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); at(e.clientX); }}
        onPointerMove={(e) => { if (dragging.current) at(e.clientX); }}
        onPointerUp={() => { dragging.current = false; }} onPointerCancel={() => { dragging.current = false; }}
        data-radar-slider
      >
        <span className="radar-track-observed" style={{ width: `${now.pos * 100}%` }} aria-hidden="true"><span className="text-small">Observed</span></span>
        <span className="radar-track-now" style={{ left: `${now.pos * 100}%` }} aria-hidden="true" />
        <span className="radar-thumb" style={{ left: `${stop.pos * 100}%` }} aria-hidden="true" />
      </div>
      <div className="radar-track-labels" aria-hidden="true">
        {sliderLabels(stops).map((l) => <span key={l.text} className="text-small" style={{ left: `${l.pos * 100}%` }} data-at={l.pos === 0 ? "start" : l.pos === 1 ? "end" : "mid"}>{l.text}</span>)}
      </div>
    </div>
  );
}
