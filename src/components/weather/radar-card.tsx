"use client";
/**
 * The closed radar card (docs/WEATHER-RADAR.md, 3): right after the water card on Home and the port page. One line
 * from the data with its icon, the source under it, and a still of the newest live radar with the port marked and the
 * frame's time. Nothing moves. Tapping it opens Weather on Radar.
 *
 * The still is recoloured on the phone like the Radar side's map (Drawing the radar, 6): returns below
 * radar_light_dbz dropped, the rest in the theme's ramp.
 *
 * Cost on the water (section 6): nothing loads until the card scrolls into view; then one small time file and the few
 * tiles of one frame, which the browser caches for 5 minutes as the Mesonet sends them.
 */
import Link from "next/link";
import { CloudLightning, CloudRain, CloudSnow, Radar, Sun, TriangleAlert } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { radarLine, type RadarFacts, type RadarIcon } from "@/lib/radar";
import { blurFor } from "@/lib/radar-draw";
import { stillFrame } from "@/lib/radar-still";
import { liveLayer, TILE } from "@/lib/radar-tiles";
import { weatherHref } from "@/lib/weather-view";
import { useRadarTiles } from "./use-radar-tiles";

const ICONS: Record<RadarIcon, typeof Sun> = { sun: Sun, rain: CloudRain, storm: CloudLightning, snow: CloudSnow };
const W = 360, H = 160, Z = 9;
/** How long the card stays in view before its still loads. */
const DWELL_MS = 300;
/** The phone's radar host: the Mesonet, or the made-up host the end-to-end build answers itself. */
const BASE = process.env.NEXT_PUBLIC_RADAR_URL || "https://mesonet.agron.iastate.edu";
const clock = (iso: string, timeZone: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone });

export interface RadarAlert { event: string; ends_at: string | null }

export function RadarCard({ facts, port, lat, lon, timeZone, alert }: { facts: RadarFacts; port: string; lat: number; lon: number; timeZone: string; alert?: RadarAlert | null }) {
  const ref = useRef<HTMLElement>(null);
  const soft = `radar-soft-${useId().replace(/:/g, "")}`;
  const [seen, setSeen] = useState(false);
  const [frameAt, setFrameAt] = useState<string | null>(null);
  const still = useRef<HTMLSpanElement>(null);
  const radar = useRadarTiles(still, facts.light_dbz, facts.heavy_dbz);
  const words = radarLine(facts, timeZone);
  const Icon = ICONS[words.icon];
  const storm = words.icon === "storm";

  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    if (typeof IntersectionObserver === "undefined") { setSeen(true); return; }
    // In view for a moment, not just passing: while Home lays out its answer, the card can sit near the top for a
    // frame or two before the content above it arrives, and a fast scroll carries it past. Neither should load radar.
    let timer: number | undefined;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) timer ??= window.setTimeout(() => { setSeen(true); io.disconnect(); }, DWELL_MS);
      else { window.clearTimeout(timer); timer = undefined; }
    }, { rootMargin: "120px" });
    io.observe(el);
    return () => { window.clearTimeout(timer); io.disconnect(); };
  }, [seen]);

  // The newest live frame's time, so the still and its label always match; the job's last frame if that can't be read.
  useEffect(() => {
    if (!seen) return;
    let live = true;
    fetch(`${BASE}/data/gis/images/4326/USCOMP/n0q_0.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j: { meta?: { valid?: string } }) => { const v = j.meta?.valid; if (live) setFrameAt(v && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : facts.live_at); })
      .catch(() => { if (live) setFrameAt(facts.live_at); });
    return () => { live = false; };
  }, [seen, facts.live_at]);

  const frame = stillFrame(lat, lon, { width: W, height: H, z: Z });
  const layer = frameAt ? liveLayer(new Date(frameAt)) : null;
  const at = frameAt ? clock(frameAt, timeZone) : null;
  const tileHref = (t: { z: number; x: number; y: number }) => `${BASE}/cache/tile.py/1.0.0/${layer}/${t.z}/${t.x}/${t.y}.png`;
  const hrefs = layer ? frame.tiles.map(tileHref) : [];
  // The frame's few tiles, fetched once and recoloured (Drawing the radar, 6); again when the theme changes.
  const want = hrefs.join(" ");
  useEffect(() => {
    if (!radar.ready || !want) return;
    for (const h of want.split(" ")) radar.load(h);
  }, [want, radar.ready, radar.load]);
  const mapFailed = hrefs.some((h) => radar.get(h)?.failed);

  return (
    <section ref={ref} aria-label="Radar" className="h1c-section" data-radar-card={facts.kind}>
      {/* The label sits outside the card, like every section label (docs/SPACING.md); the section's own name reads it. */}
      <div className="h1c-label" aria-hidden="true"><span className="wl-label radar-label"><Radar size={14} strokeWidth={2.5} />Radar</span></div>
      <Link href={weatherHref({ port, side: "radar" })} className="wl-panel wl-glass-panel radar-card">
        {alert ? (
          <span className="radar-alert" data-radar-alert>
            <TriangleAlert size={18} strokeWidth={2.5} aria-hidden="true" className="shrink-0" />
            <span className="min-w-0">
              <span className="radar-alert-event">{alert.event}{alert.ends_at ? ` until ${clock(alert.ends_at, timeZone)}` : ""}</span>
              <span className="text-small radar-alert-from">National Weather Service · from the weather section</span>
            </span>
          </span>
        ) : null}
        <span className={`text-title-2 radar-line${storm ? " radar-line-storm" : ""}`} data-radar-line>
          <Icon size={20} strokeWidth={2.5} aria-hidden="true" className="shrink-0" />
          <span>{words.line}</span>
        </span>
        <span className="text-small radar-source" data-radar-source>{words.source}</span>
        {/* The still keeps its place when a picture fails, so nothing below moves; it says so rather than look clear. */}
        <span ref={still} className="radar-still" data-radar-still={mapFailed ? "unavailable" : "shown"}>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" role="img" aria-label={at && !mapFailed ? `Radar ${at}, ${port} marked` : `Map of the lake around ${port}`}>
            <defs><filter id={soft}><feGaussianBlur stdDeviation={blurFor(TILE)} /></filter></defs>
            <path d={frame.lake} className="radar-water" fillRule="evenodd" />
            {layer && !mapFailed ? (
              <g className="radar-layer" filter={`url(#${soft})`} data-radar-layer>
                {frame.tiles.map((t, n) => {
                  const url = radar.get(hrefs[n]!)?.url;
                  return url ? <image key={`${t.x}/${t.y}`} href={url} x={t.left} y={t.top} width={TILE} height={TILE} data-radar-tile data-radar-src={hrefs[n]} /> : null;
                })}
              </g>
            ) : null}
            <path d={frame.lake} className="radar-shore" fillRule="evenodd" />
            <circle cx={frame.port.x} cy={frame.port.y} r={4.5} className="radar-port" />
            <text x={frame.port.x + 10} y={frame.port.y + 4} className="radar-port-name">{port}</text>
          </svg>
          {mapFailed ? <span className="text-small radar-time" data-radar-unavailable>Radar picture unavailable</span>
            : at ? <span className="text-small radar-time" data-radar-time>Radar {at}</span> : null}
        </span>
      </Link>
    </section>
  );
}

/**
 * The card for a recommendation's port, on its day: today only, since the line looks 18 hours ahead from now.
 * `showAlert` is off on Home, whose red advisory row already says it: the warning is said once on a screen.
 */
export function RadarForRec({ c, showAlert = true }: { showAlert?: boolean; c: { port: { name: string; lat: number; lon: number }; radar?: RadarFacts | null; forecast_panel: { is_today: boolean; time_zone: string; alerts: { event: string; ends_at: string | null }[] } } }) {
  if (!c.radar || !c.forecast_panel.is_today) return null;
  const a = c.forecast_panel.alerts[0];
  return <RadarCard facts={c.radar} port={c.port.name} lat={c.port.lat} lon={c.port.lon} timeZone={c.forecast_panel.time_zone} alert={a && showAlert ? { event: a.event, ends_at: a.ends_at } : null} />;
}
