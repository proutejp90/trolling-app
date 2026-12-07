"use client";
/**
 * The lake map and its list (docs/PORT-MAP-REPORTS.md, 3; the owner's boards "Lake map · a port selected" and
 * "Lake map · list view"). The lake is Natural Earth's shoreline; each port sits at its own position, its label in
 * one column right of the shore. The list is the map's accessible version: every port, in the same order.
 */
import { Disclosure, LoadingLines } from "@/components/ui/motion";
import { AlignLeft, Check, ChevronDown, ChevronRight, Clock, List, Map as MapIcon, Star } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useHomePort } from "@/lib/home-port";
import { ontarioMark } from "@/lib/border";
import { CARD_FOOT, MICHIGAN_LAKE, frameFor, latDegrees, outlinePath, viewingLine, type MapLake } from "@/lib/lake-geo";
import { BREAK_BANDS, bandColor, breakBand, breakStops, labelHit, layoutLabels, mapLabel, readout, surfaceRects, tempStops, type LakeLayer } from "@/lib/lake-map";
import { recordLastPort } from "@/lib/last-ports";
import { pickerPort } from "@/lib/port-picker";
import type { LakeSurface, PortSnapshot } from "@/server/lake";
import { LakeGlMap, webglAvailable } from "./lake-gl-map";

const time = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/Detroit" }) : null);

const LAST_PORT = "last-port";
interface LakeData { ports: PortSnapshot[]; updated_at: string | null; surface?: LakeSurface | null; lake?: MapLake; lakes?: MapLake[]; port_lake?: string | null }

export function LakeView() {
  const params = useSearchParams();
  const router = useRouter();
  const view = params.get("view") === "list" ? "list" : "map";
  const [data, setData] = useState<LakeData | null>(null);
  // The lake picked on the chip (null: the current port's lake), and the port used last, which is the current port.
  const [asked, setAsked] = useState<string | null>(null);
  const [current, setCurrent] = useState<string | null | undefined>(undefined);
  const [menu, setMenu] = useState(false);
  const [failed, setFailed] = useState(false);
  const [home, setHome] = useHomePort();
  const [picked, setPicked] = useState<string | null>(null);
  const [gl, setGl] = useState(false);
  // Which fill the water shows: surface temperature, or how deep the break is.
  const [layer, setLayer] = useState<LakeLayer>("temp");
  useEffect(() => setGl(webglAvailable()), []);
  useEffect(() => { let last: string | null = null; try { last = localStorage.getItem(LAST_PORT); } catch { /* no current port */ } setCurrent(last); }, []);
  useEffect(() => {
    if (current === undefined) return;
    let live = true;
    (async () => {
      try {
        const qs = new URLSearchParams();
        if (asked) qs.set("lake", asked);
        if (current) qs.set("port", current);
        // A signed-in admin is shown a lake in testing; nobody else's map changes.
        const token = await import("@/lib/supabase").then((m) => m.accessToken()).catch(() => null);
        const res = await fetch(`/api/lake${qs.size ? `?${qs}` : ""}`, token ? { headers: { authorization: `Bearer ${token}` } } : undefined);
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as LakeData;
        if (live) setData(body);
      } catch { if (live) setFailed(true); }
    })();
    return () => { live = false; };
  }, [asked, current]);
  const lake = data?.lake ?? MICHIGAN_LAKE, lakes = data?.lakes ?? [];
  const mine = [picked ?? home, lake.id === "michigan" ? null : current];
  const selected = mine.map((name) => data?.ports.find((p) => p.name === name)).find(Boolean) ?? data?.ports.find((p) => p.name === "Muskegon") ?? data?.ports[0] ?? null;
  const viewing = data ? viewingLine(lake, data.port_lake ?? null) : null;
  /** A tap on a pin selects it. On a lake the current port is not on, it also becomes the current port (2). */
  const pick = (name: string) => {
    setPicked(name);
    const p = data?.ports.find((x) => x.name === name);
    if (!viewing || !p) return;
    try { localStorage.setItem(LAST_PORT, name); } catch { /* kept for this page only */ }
    recordLastPort(pickerPort({ name: p.name, state: p.state, lat: p.lat, lon: p.lon, lake: lake.id }));
    setCurrent(name);
  };
  const view_lake = (id: string) => { setMenu(false); if (id !== lake.id) { setPicked(null); setAsked(id); } };
  // The layers this lake has data for (docs/LAKES-WALLEYE-SPEC.md, 2). Lake Michigan offers the break whenever its grid
  // carries one, as before; another lake offers it only when some water has a break to show.
  const surface = data?.surface ? { ...data.surface, has_breaks: data.surface.has_breaks && (lake.id === "michigan" || data.surface.break_ft !== null) } : null;
  const shown: LakeLayer = surface?.has_breaks ? layer : "temp";
  const show = (v: "map" | "list") => router.replace(v === "list" ? "/map?view=list" : "/map", { scroll: false });

  return (
    <div className="home-top lake-page">
      <h1 className="sr-only">Lake map</h1>
      {/* The lake chip (docs/LAKES-WALLEYE-SPEC.md, 2): shown only when there is more than one lake to look at. */}
      {lakes.length > 1 ? (
        <div className="lake-pick" data-lake-pick>
          <button type="button" className="wl-chip wl-glass-control lake-pick-chip m-select" data-lake-chip aria-haspopup="true" aria-expanded={menu} aria-controls="lake-menu" onClick={() => setMenu(!menu)}>
            {lake.name}<ChevronDown size={16} strokeWidth={2.5} aria-hidden="true" />
          </button>
          <Disclosure open={menu} id="lake-menu">
            <ul className="lake-pick-menu" aria-label="Lake shown on the map">
              {lakes.map((l) => (
                <li key={l.id}>
                  <button type="button" className="lake-pick-item m-select" data-lake={l.id} aria-pressed={l.id === lake.id} onClick={() => view_lake(l.id)}>
                    {l.name}{l.id === lake.id ? <Check size={16} strokeWidth={2.5} aria-hidden="true" /> : null}
                  </button>
                </li>
              ))}
            </ul>
          </Disclosure>
        </div>
      ) : null}
      <div role="tablist" aria-label="View" className="lake-tabs">
        <button type="button" role="tab" aria-selected={view === "map"} className="lake-tab m-select" onClick={() => show("map")}><MapIcon size={16} strokeWidth={2.5} aria-hidden="true" />Map</button>
        <button type="button" role="tab" aria-selected={view === "list"} className="lake-tab m-select" onClick={() => show("list")}><List size={16} strokeWidth={2.5} aria-hidden="true" />List</button>
      </div>
      {failed ? <p role="alert" className="rounded-md bg-alert-soft p-3 text-alert">The lake couldn&apos;t load. Try again.</p> : null}
      {!data && !failed ? <LoadingLines label="Loading the lake…" lines={4} /> : null}
      {/* Map and List are top-level views of the same thing: a crossfade, no slide. */}
      {data && view === "map" ? (
        <div key="map" className="m-crossfade flex flex-col gap-3">
          {/* MapLibre where the phone can draw WebGL; the same map in SVG where it can't. */}
          {gl ? <LakeGlMap key={lake.id} lake={lake} ports={data.ports} selected={selected?.name ?? null} home={home} updated={time(data.updated_at)} onPick={pick} surface={surface} layer={shown} />
            : <LakeMap key={lake.id} lake={lake} ports={data.ports} selected={selected?.name ?? null} home={home} updated={time(data.updated_at)} onPick={pick} surface={surface} layer={shown} />}
          {viewing ? <p className="wl-panel wl-glass-panel lake-viewing" role="status" data-viewing-bar>{viewing}</p> : null}
          {surface ? <SurfaceLegend surface={surface} layer={shown} onLayer={setLayer} /> : null}
          {selected ? <div key={selected.name} className="m-value"><PortSheet port={selected} home={home === selected.name} onHome={() => setHome(home === selected.name ? null : selected.name)} /></div> : null}
        </div>
      ) : null}
      {data && view === "list" ? <div key="list" className="m-crossfade"><PortList ports={data.ports} home={home} updated={time(data.updated_at)} /></div> : null}
    </div>
  );
}

/**
 * The fill's key (docs/PORT-MAP-REPORTS.md, 3.1 and 3.3): which layer is shown, its bands with a number at every
 * boundary, and that the numbers are modeled, with the run's time. Where the grid carries breaks, a switch between
 * surface temperature and break depth.
 */
function SurfaceLegend({ surface, layer, onLayer }: { surface: LakeSurface; layer: LakeLayer; onLayer: (l: LakeLayer) => void }) {
  const bs = surface.break_scale, ts = surface.temp_scale;
  const anyBreak = surface.cells.some((c) => breakBand(c[3], bs) > 0);
  const grey = layer === "break" && surface.cells.some((c) => breakBand(c[3], bs) === 0);
  const swatches = layer === "break" ? Array.from({ length: BREAK_BANDS }, (_, i) => `var(--viz-${i + 1})`) : Array.from({ length: ts.bands }, (_, i) => `var(--temp-${bandColor(i + 1, ts.bands)})`);
  const stops = layer === "break" ? breakStops(bs) : tempStops(ts);
  return (
    <div className="wl-panel wl-glass-panel lake-legend" data-surface-legend data-layer={layer}>
      {surface.has_breaks ? (
        <div className="lake-layers" role="group" aria-label="What the water shows">
          <button type="button" className="lake-tab m-select" aria-pressed={layer === "temp"} onClick={() => onLayer("temp")}>Surface temp</button>
          <button type="button" className="lake-tab m-select" aria-pressed={layer === "break"} onClick={() => onLayer("break")}>Break depth</button>
        </div>
      ) : null}
      <span key={layer} className="wl-label m-value">{layer === "break" ? "Break depth, ft" : "Surface temperature, °F"}</span>
      <span className="text-small text-ink-2 lake-legend-run">Modeled · run {time(surface.valid_at)}</span>
      {layer === "break" && !anyBreak ? (
        <p className="text-small text-ink lake-legend-note">No break above {bs.cap_ft} ft anywhere: the lake is mixed.</p>
      ) : (
        <>
          <span className="lake-legend-ramp" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${swatches.length}, 1fr)` }}>{swatches.map((c, i) => <span key={i} style={{ background: c }} />)}</span>
          <span className="lake-legend-ticks font-data" aria-label={layer === "break" ? `Steps of ${bs.step_ft} ft from 0 to ${bs.cap_ft} ft` : `Steps of ${ts.step} °F: ${stops.join(", ")}`}>
            {stops.map((t, i) => <span key={i} style={{ left: `${(i / (stops.length - 1)) * 100}%` }}>{t}</span>)}
          </span>
        </>
      )}
      {grey ? <span className="lake-legend-mixed text-small text-ink"><span className="lake-legend-swatch" aria-hidden="true" />Grey: mixed, or no break above {bs.cap_ft} ft</span> : null}
    </div>
  );
}

function LakeMap({ lake = MICHIGAN_LAKE, ports, selected, home, updated, onPick, surface = null, layer = "temp" }: { lake?: MapLake; ports: PortSnapshot[]; selected: string | null; home: string | null; updated: string | null; onPick: (name: string) => void; surface?: LakeSurface | null; layer?: LakeLayer }) {
  // The lake's own frame and shore: Lake Michigan's are the board's, another lake's are fitted from its bounds.
  const frame = useMemo(() => frameFor(lake), [lake]);
  const MAP = frame, LAKE_OUTLINE = useMemo(() => outlinePath(lake, frame), [lake, frame]);
  const michigan = lake.id === "michigan";
  const placed = useMemo(() => layoutLabels(ports.map((p) => ({ ...p, ...frame.project(p.lat, p.lon) })), michigan ? {} : { minLabelX: 0, height: frame.height - CARD_FOOT }), [ports, frame, michigan]);
  const bar = (25 / 69.05) * frame.pxPerLat;
  const ontario = useMemo(() => ontarioMark(lake, (lat, lon) => frame.project(lat, lon), { width: frame.width, height: frame.height }), [lake, frame]);
  const lats = useMemo(() => latDegrees(lake).map((lat) => ({ y: frame.project(lat, lake.bounds.west).y, label: `${lat}°N` })), [lake, frame]);
  const rects = useMemo(() => (surface ? surfaceRects(surface.cells, surface.cell_deg, surface.temp_scale, surface.break_scale, frame.project) : []), [surface, frame]);
  // A tap on a square reads it.
  const [reading, setReading] = useState<{ text: string; x: number; y: number } | null>(null);
  return (
    <div className="wl-panel wl-glass-panel lake-map" data-lake-map data-lake={lake.id} data-engine="svg" data-surface-cells={surface?.cells.length ?? 0} data-layer={layer}>
      <svg viewBox={`0 0 ${MAP.width} ${MAP.height}`} role="img" aria-label={mapLabel(ports.length, selected, surface, layer, lake.name)} className="lake-svg">
        {lats.map((l) => (
          <g key={l.label} aria-hidden="true">
            <line x1={0} x2={MAP.width} y1={l.y} y2={l.y} className="lake-lat" />
            <text x={MAP.width - 4} y={l.y - 3} textAnchor="end" className="lake-lat-label">{l.label}</text>
          </g>
        ))}
        {michigan ? <text x={8} y={28} className="lake-state" aria-hidden="true">WISCONSIN</text> : null}
        <path d={LAKE_OUTLINE} className="lake-water" fillRule="evenodd" />
        {surface ? (
          <g aria-hidden="true">
            {/* The modeled surface temperature, clipped to the shoreline. */}
            <clipPath id="lake-clip"><path d={LAKE_OUTLINE} clipRule="evenodd" /></clipPath>
            <g clipPath="url(#lake-clip)" className="lake-surface" onClick={(e) => {
              const i = Number((e.target as Element).getAttribute("data-i"));
              const r = rects[i], cell = surface.cells[i];
              setReading(r && cell ? { text: readout(cell, surface.break_scale, surface.has_breaks), x: r.x + r.w / 2, y: r.y + r.h / 2 } : null);
            }}>
              {rects.map((r, i) => layer === "break"
                ? <rect key={i} data-i={i} x={r.x} y={r.y} width={r.w + 0.3} height={r.h + 0.3} fill={r.b ? `var(--viz-${r.b})` : "var(--ink-3)"} fillOpacity={r.b ? undefined : 0.55} />
                : <rect key={i} data-i={i} x={r.x} y={r.y} width={r.w + 0.3} height={r.h + 0.3} fill={`var(--temp-${r.s})`} />)}
            </g>
            {reading ? <g key={`${reading.x},${reading.y}`} className="lake-reading-mark m-value"><circle cx={reading.x} cy={reading.y} r={7} /><circle cx={reading.x} cy={reading.y} r={2.5} /></g> : null}
            <path d={LAKE_OUTLINE} className="lake-shore" fillRule="evenodd" />
          </g>
        ) : null}
        {ontario ? (
          <g aria-hidden="true" data-ontario-line>
            <path d={ontario.d} className="lake-border" />
            <text x={ontario.label.x} y={ontario.label.y} className="lake-border-label">Ontario</text>
          </g>
        ) : null}
        {placed.map((p) => {
          const on = p.name === selected;
          return (
            <g key={p.name} className="lake-port" data-port={p.name} data-selected={on ? "" : undefined} role="button" tabIndex={0} aria-label={`${p.name}${p.surface_f !== null ? `, surface ${p.surface_f} °F` : ""}${home === p.name ? ", your home port" : ""}`} aria-pressed={on}
              onClick={() => onPick(p.name)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(p.name); } }}>
              {/* A wide, invisible target from the dot to the end of its label. */}
              {michigan ? <rect x={p.x - 10} y={Math.min(p.y, p.labelY) - 10} width={MAP.width - p.x} height={Math.abs(p.labelY - p.y) + 20} className="lake-hit" />
                : <><rect {...labelHit(p, MAP.width)} className="lake-hit" /><circle cx={p.x} cy={p.y} r={10} className="lake-hit" /></>}
              <path d={p.leader} className="lake-leader" />
              {on ? <circle cx={p.x} cy={p.y} r={11} className="lake-ring m-value" /> : null}
              <circle cx={p.x} cy={p.y} r={on ? 7 : 5} className={on ? "lake-dot lake-dot-on" : "lake-dot"} />
              <text x={p.labelX} y={p.labelY + 4} className={on ? "lake-name lake-name-on" : "lake-name"}>
                {p.name}
                {p.surface_f !== null ? <tspan dx={6} className="lake-temp">{p.surface_f}°</tspan> : null}
              </text>
              {home === p.name ? <path d={starPath(p.labelX + p.name.length * 7.6 + (p.surface_f !== null ? 30 : 4), p.labelY - 1)} className="lake-star" /> : null}
            </g>
          );
        })}
        <g aria-hidden="true">
          <line x1={16} x2={16 + bar} y1={MAP.height - 20} y2={MAP.height - 20} className="lake-scale" />
          <line x1={16} x2={16} y1={MAP.height - 24} y2={MAP.height - 16} className="lake-scale" />
          <line x1={16 + bar} x2={16 + bar} y1={MAP.height - 24} y2={MAP.height - 16} className="lake-scale" />
          <text x={22 + bar} y={MAP.height - 16} className="lake-lat-label">25 MI</text>
          <path d={`M${MAP.width - 22} ${MAP.height - 44} l6 16 l-6 -4 l-6 4 z`} className="lake-north" />
          <text x={MAP.width - 22} y={MAP.height - 14} textAnchor="middle" className="lake-lat-label">N</text>
        </g>
      </svg>
      {surface ? <span className="wl-chip wl-glass-control lake-reading" role="status" data-reading={reading ? "" : undefined}>{reading ? reading.text : "Tap the water for a reading"}</span> : null}
      {updated ? <span className="wl-chip wl-glass-control lake-chip"><Clock size={14} strokeWidth={2.5} aria-hidden="true" />Surface temps · {updated}</span> : null}
    </div>
  );
}

/** A five-point star, 12px, centred on (cx, cy). */
function starPath(cx: number, cy: number) {
  const pts = Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? 2.6 : 6, a = -Math.PI / 2 + (i * Math.PI) / 5; return `${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`; });
  return `M${pts.join(" L")} Z`;
}

/** The selected port: its brief's headline, three readings and the two ways on. It sits under the map, so it never covers the dot. */
function PortSheet({ port, home, onHome }: { port: PortSnapshot; home: boolean; onHome: () => void }) {
  const ai = port.brief_source === "agent";
  const chips = [
    port.surface_f !== null ? `Surface ${port.surface_f} °F` : null,
    port.wind_mph !== null ? `Wind ${port.wind_mph}${port.wind_from ? ` ${port.wind_from}` : ""}` : null,
    port.break_ft ? `Break ${port.break_ft.min === port.break_ft.max ? port.break_ft.min : `${port.break_ft.min}–${port.break_ft.max}`} ft` : null,
  ].filter((x): x is string => Boolean(x));
  return (
    <section className="wl-panel wl-glass-panel ai-card" aria-label={`${port.name} today`} data-port-sheet>
      <div className="dash-head"><h2 className="wl-panel-title">{port.name}</h2><span className="wl-chip wl-glass-control ai-badge"><AlignLeft size={13} strokeWidth={2.5} aria-hidden="true" />{ai ? "AI summary" : "From the readings"}</span></div>
      <div className="ai-body">
        {port.headline ? <p className="text-title-2 ai-headline" data-headline>{port.headline}</p> : null}
        {chips.length ? <ul className="flex flex-wrap gap-2" aria-label="Readings">{chips.map((c) => <li key={c} className="wl-chip wl-glass-control">{c}</li>)}</ul> : null}
        <p className="text-small text-ink-2">{ai ? "Headline written by AI from the readings" : port.headline ? "Filled in straight from the readings" : "Straight from the readings"}{port.label_time ? ` · ${time(port.label_time)}` : ""}</p>
      </div>
      <div className="lake-sheet-buttons">
        <Link href={`/port/${port.slug}`} className="wl-btn wl-glass-control">Open port</Link>
        <button type="button" className="wl-btn wl-glass-control" aria-pressed={home} onClick={onHome}><Star size={16} strokeWidth={2.5} aria-hidden="true" className={home ? "text-lume-text" : ""} />{home ? "Home port" : "Set as home"}</button>
      </div>
    </section>
  );
}

function PortList({ ports, home, updated }: { ports: PortSnapshot[]; home: string | null; updated: string | null }) {
  const anyAi = ports.some((p) => p.brief_source === "agent");
  return (
    <section className="wl-panel wl-glass-panel" aria-labelledby="lake-list-title" data-lake-list>
      <div className="dash-head"><h2 id="lake-list-title" className="wl-panel-title">Ports, north to south</h2><span className="wl-label">{ports.length} ports</span></div>
      <ul className="lake-list">
        {ports.map((p) => (
          <li key={p.name}>
            <Link href={`/port/${p.slug}`} className="lake-row" data-port={p.name}>
              <span className="min-w-0">
                <span className="flex items-center gap-1 font-semibold text-ink">{p.name}{home === p.name ? <><Star size={13} strokeWidth={2.5} aria-hidden="true" className="text-lume-text" /><span className="sr-only">, your home port</span></> : null}</span>
                <span className="block text-small text-ink-2">{p.headline}</span>
              </span>
              <span className="text-right">
                {p.surface_f !== null ? <span className="lake-row-num font-data">{p.surface_f}<span className="wl-label ml-0.5">°F</span></span> : <span className="text-small text-ink-2">No reading</span>}
                {p.wind_mph !== null ? <span className="block text-small text-ink-2">Wind {p.wind_mph}{p.wind_from ? ` ${p.wind_from}` : ""}</span> : null}
              </span>
              <ChevronRight size={16} strokeWidth={2.5} aria-hidden="true" className="text-ink-2" />
            </Link>
          </li>
        ))}
      </ul>
      <div className="ai-foot"><span className="text-small text-ink-2">{anyAi ? "Headlines written by AI from each port's readings" : "Headlines filled in straight from each port's readings"}{updated ? ` · ${updated}` : ""}</span></div>
    </section>
  );
}
