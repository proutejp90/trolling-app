"use client";
/**
 * The lake map and its list (docs/PORT-MAP-REPORTS.md, 3; the owner's boards "Lake map · a port selected" and
 * "Lake map · list view"). The lake is Natural Earth's shoreline; each port sits at its own position, its label in
 * one column right of the shore. The list is the map's accessible version: every port, in the same order.
 */
import { AlignLeft, ChevronRight, Clock, List, Map as MapIcon, Star } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useHomePort } from "@/lib/home-port";
import { LAKE_OUTLINE } from "@/lib/lake-outline";
import { MAP, latLines, layoutLabels, mapLabel, project, scaleBarPx, surfaceRects, type LakeLayer } from "@/lib/lake-map";
import type { LakeSurface, PortSnapshot } from "@/server/lake";
import { LakeGlMap, webglAvailable } from "./lake-gl-map";

const time = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/Detroit" }) : null);

export function LakeView() {
  const params = useSearchParams();
  const router = useRouter();
  const view = params.get("view") === "list" ? "list" : "map";
  const [data, setData] = useState<{ ports: PortSnapshot[]; updated_at: string | null; surface?: LakeSurface | null } | null>(null);
  const [failed, setFailed] = useState(false);
  const [home, setHome] = useHomePort();
  const [picked, setPicked] = useState<string | null>(null);
  const [gl, setGl] = useState(false);
  // Which fill the water shows: surface temperature, or how deep the break is.
  const [layer, setLayer] = useState<LakeLayer>("temp");
  useEffect(() => setGl(webglAvailable()), []);
  useEffect(() => {
    fetch("/api/lake").then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then(setData).catch(() => setFailed(true));
  }, []);
  const selected = data?.ports.find((p) => p.name === (picked ?? home)) ?? data?.ports.find((p) => p.name === "Muskegon") ?? data?.ports[0] ?? null;
  const shown: LakeLayer = data?.surface?.has_breaks ? layer : "temp";
  const show = (v: "map" | "list") => router.replace(v === "list" ? "/map?view=list" : "/map", { scroll: false });

  return (
    <div className="home-top lake-page">
      <h1 className="sr-only">Lake map</h1>
      <div role="tablist" aria-label="View" className="lake-tabs">
        <button type="button" role="tab" aria-selected={view === "map"} className="lake-tab" onClick={() => show("map")}><MapIcon size={16} strokeWidth={2.5} aria-hidden="true" />Map</button>
        <button type="button" role="tab" aria-selected={view === "list"} className="lake-tab" onClick={() => show("list")}><List size={16} strokeWidth={2.5} aria-hidden="true" />List</button>
      </div>
      {failed ? <p role="alert" className="rounded-md bg-alert-soft p-3 text-alert">The lake couldn&apos;t load. Try again.</p> : null}
      {!data && !failed ? <p role="status" className="text-ink-2">Loading the lake…</p> : null}
      {data && view === "map" ? (
        <>
          {/* MapLibre where the phone can draw WebGL; the same map in SVG where it can't. */}
          {gl ? <LakeGlMap ports={data.ports} selected={selected?.name ?? null} home={home} updated={time(data.updated_at)} onPick={setPicked} surface={data.surface ?? null} layer={shown} />
            : <LakeMap ports={data.ports} selected={selected?.name ?? null} home={home} updated={time(data.updated_at)} onPick={setPicked} surface={data.surface ?? null} layer={shown} />}
          {data.surface ? <SurfaceLegend surface={data.surface} layer={shown} onLayer={setLayer} /> : null}
          {selected ? <PortSheet port={selected} home={home === selected.name} onHome={() => setHome(home === selected.name ? null : selected.name)} /> : null}
        </>
      ) : null}
      {data && view === "list" ? <PortList ports={data.ports} home={home} updated={time(data.updated_at)} /> : null}
    </div>
  );
}

/**
 * The fill's key (docs/PORT-MAP-REPORTS.md, 3.1): which layer is shown, its ramp, its two ends and that the numbers are
 * modeled, with the run's time. Where the grid carries breaks, a switch between surface temperature and break depth.
 */
function SurfaceLegend({ surface, layer, onLayer }: { surface: LakeSurface; layer: LakeLayer; onLayer: (l: LakeLayer) => void }) {
  const mixed = layer === "break" && surface.cells.some((c) => c[3] === null);
  return (
    <div className="wl-panel wl-glass-panel lake-legend" data-surface-legend data-layer={layer}>
      {surface.has_breaks ? (
        <div className="lake-layers" role="group" aria-label="What the water shows">
          <button type="button" className="lake-tab" aria-pressed={layer === "temp"} onClick={() => onLayer("temp")}>Surface temp</button>
          <button type="button" className="lake-tab" aria-pressed={layer === "break"} onClick={() => onLayer("break")}>Break depth</button>
        </div>
      ) : null}
      <span className="wl-label">{layer === "break" ? "Break depth, ft" : "Surface temperature, °F"}</span>
      <span className="text-small text-ink-2 lake-legend-run">Modeled · run {time(surface.valid_at)}</span>
      {layer === "break" && !surface.break_ft ? (
        <p className="text-small text-ink lake-legend-note">The whole lake is mixed: no break anywhere.</p>
      ) : (
        <>
          <span className="lake-legend-ramp" aria-hidden="true">{[1, 2, 3, 4, 5].map((s) => <span key={s} style={{ background: `var(--viz-${s})` }} />)}</span>
          <span className="lake-legend-ends font-data">
            {layer === "break" ? <><span>{surface.break_ft!.min_ft} ft · shallow</span><span>deep · {surface.break_ft!.max_ft} ft</span></> : <><span>{surface.min_f}°</span><span>{surface.max_f}°</span></>}
          </span>
        </>
      )}
      {mixed ? <span className="lake-legend-mixed text-small text-ink"><span className="lake-legend-swatch" aria-hidden="true" />Mixed: no break</span> : null}
    </div>
  );
}

function LakeMap({ ports, selected, home, updated, onPick, surface = null, layer = "temp" }: { ports: PortSnapshot[]; selected: string | null; home: string | null; updated: string | null; onPick: (name: string) => void; surface?: LakeSurface | null; layer?: LakeLayer }) {
  const placed = useMemo(() => layoutLabels(ports.map((p) => ({ ...p, ...project(p.lat, p.lon) }))), [ports]);
  const bar = scaleBarPx(25);
  return (
    <div className="wl-panel wl-glass-panel lake-map" data-lake-map data-engine="svg" data-surface-cells={surface?.cells.length ?? 0} data-layer={layer}>
      <svg viewBox={`0 0 ${MAP.width} ${MAP.height}`} role="img" aria-label={mapLabel(ports.length, selected, surface, layer)} className="lake-svg">
        {latLines().map((l) => (
          <g key={l.label} aria-hidden="true">
            <line x1={0} x2={MAP.width} y1={l.y} y2={l.y} className="lake-lat" />
            <text x={MAP.width - 4} y={l.y - 3} textAnchor="end" className="lake-lat-label">{l.label}</text>
          </g>
        ))}
        <text x={8} y={28} className="lake-state" aria-hidden="true">WISCONSIN</text>
        <path d={LAKE_OUTLINE} className="lake-water" fillRule="evenodd" />
        {surface ? (
          <g aria-hidden="true">
            {/* The modeled surface temperature, clipped to the shoreline. */}
            <clipPath id="lake-clip"><path d={LAKE_OUTLINE} clipRule="evenodd" /></clipPath>
            <g clipPath="url(#lake-clip)" className="lake-surface">
              {surfaceRects(surface.cells, surface.cell_deg, surface.min_f, surface.max_f, surface.break_ft).map((r, i) => {
                const step = layer === "break" ? r.b : r.s;
                return <rect key={i} x={r.x} y={r.y} width={r.w + 0.3} height={r.h + 0.3} fill={step ? `var(--viz-${step})` : "var(--ink-3)"} fillOpacity={step ? undefined : 0.55} />;
              })}
            </g>
            <path d={LAKE_OUTLINE} className="lake-shore" fillRule="evenodd" />
          </g>
        ) : null}
        {placed.map((p) => {
          const on = p.name === selected;
          return (
            <g key={p.name} className="lake-port" data-port={p.name} data-selected={on ? "" : undefined} role="button" tabIndex={0} aria-label={`${p.name}${p.surface_f !== null ? `, surface ${p.surface_f} °F` : ""}${home === p.name ? ", your home port" : ""}`} aria-pressed={on}
              onClick={() => onPick(p.name)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(p.name); } }}>
              {/* A wide, invisible target from the dot to the end of its label. */}
              <rect x={p.x - 10} y={Math.min(p.y, p.labelY) - 10} width={MAP.width - p.x} height={Math.abs(p.labelY - p.y) + 20} className="lake-hit" />
              <path d={p.leader} className="lake-leader" />
              {on ? <circle cx={p.x} cy={p.y} r={11} className="lake-ring" /> : null}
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
        <p className="text-title-2 ai-headline" data-headline>{port.headline}</p>
        {chips.length ? <ul className="flex flex-wrap gap-2" aria-label="Readings">{chips.map((c) => <li key={c} className="wl-chip wl-glass-control">{c}</li>)}</ul> : null}
        <p className="text-small text-ink-2">{ai ? "Headline written by AI from the readings" : "Filled in straight from the readings"}{port.label_time ? ` · ${time(port.label_time)}` : ""}</p>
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
