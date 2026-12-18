"use client";
/**
 * The lake map's List view (docs/LAKE-LIST.md, the owner's board "Lake map · List view, redesigned"): the whole lake
 * as one strip of the ports' surface temperatures in the map's colours, the lake's ranges, the home port on its own,
 * then every port on a shore rail, north to south, or re-sorted warmest or calmest first. Only what /api/lake returns.
 */
import { ChevronRight, Star } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, type CSSProperties } from "react";
import { compassDeg, glanceLine, lakeRanges, sortPorts, sourceLine, SORTS, type ListSort } from "@/lib/lake-list";
import { bandColor, tempBand, tempScale, type TempScale } from "@/lib/lake-map";
import type { PortSnapshot } from "@/server/lake";

const tone = (t: number | null, s: TempScale | null): CSSProperties | undefined =>
  t === null || !s ? undefined : ({ "--port-temp": `var(--temp-${bandColor(tempBand(t, s), s.bands)})` } as CSSProperties);

export function PortList({ ports, home, updated, scale, lakeName }: { ports: PortSnapshot[]; home: string | null; updated: string | null; scale: TempScale | null; lakeName: string }) {
  const [by, setBy] = useState<ListSort>("north");
  // The map's own scale when the lake grid is in; else one fitted to the ports' readings, so the strip still reads.
  const s = useMemo(() => {
    if (scale) return scale;
    const temps = ports.flatMap((p) => (p.surface_f === null ? [] : [p.surface_f]));
    return temps.length ? tempScale(temps) : null;
  }, [scale, ports]);
  const shown = useMemo(() => sortPorts(ports, by), [ports, by]);
  const mine = ports.find((p) => p.name === home) ?? null;
  const anyAi = ports.some((p) => p.brief_source === "agent");
  return (
    <div className="lake-list-view" data-lake-list-view>
      <Glance ports={ports} home={home} scale={s} lakeName={lakeName} />
      {mine ? (
        <section className="lake-section" aria-label="Your home port" data-home-port-card>
          <p className="lake-label wl-label">Your home port</p>
          <div className="wl-panel wl-glass-panel"><ul className="lake-list"><PortRow p={mine} home scale={s} id="home" /></ul></div>
        </section>
      ) : null}
      <section className="lake-section" aria-labelledby="lake-list-title">
        <div className="lake-sorts" role="group" aria-label="Sort the ports" data-lake-sorts>
          {SORTS.map((o) => <button key={o.key} type="button" className="lake-sort m-select" aria-pressed={by === o.key} onClick={() => setBy(o.key)}>{o.label}</button>)}
        </div>
        <h2 id="lake-list-title" className="lake-label wl-label">{by === "north" ? "Ports, north to south" : by === "warm" ? "Warmest water first" : "Lightest wind first"}<span className="lake-label-count">{ports.length} ports</span></h2>
        <div className="wl-panel wl-glass-panel" data-lake-list>
          <ul className={`lake-list ${by === "north" ? "lake-list-rail" : ""}`}>
            {shown.map((p) => <PortRow key={p.name} p={p} home={home === p.name} scale={s} />)}
          </ul>
          <div className="ai-foot"><span className="text-small text-ink-2">{anyAi ? "Headlines written by AI from each port's readings" : "Headlines filled in straight from each port's readings"}{updated ? ` · ${updated}` : ""}</span></div>
        </div>
      </section>
    </div>
  );
}

/** Lake Michigan now: one line, the strip of every port's surface north to south, and the lake's ranges. */
function Glance({ ports, home, scale, lakeName }: { ports: PortSnapshot[]; home: string | null; scale: TempScale | null; lakeName: string }) {
  const r = lakeRanges(ports);
  const line = glanceLine(ports);
  const span = (x: { min: number; max: number } | null) => (x ? (x.min === x.max ? `${x.min}` : `${x.min}–${x.max}`) : "—");
  const first = ports[0]?.name, last = ports.at(-1)?.name;
  return (
    <section className="lake-section" aria-label={`${lakeName} now`} data-lake-glance>
      <p className="lake-label wl-label">{lakeName} now</p>
      <div className="wl-panel wl-glass-panel lake-glance">
        {line ? <p className="lake-glance-line" data-glance-line>{line}</p> : null}
        {/* The strip repeats the rows below in colour; the rows carry the numbers for screen readers. */}
        <div className="lake-strip" aria-hidden="true">
          {ports.map((p) => (
            <span key={p.name} className={`lake-strip-cell ${p.surface_f === null ? "lake-strip-none" : ""}`} style={tone(p.surface_f, scale)} data-strip-port={p.name}>
              {p.name === home ? <span className="lake-strip-home" /> : null}
            </span>
          ))}
        </div>
        {first && last && first !== last ? <p className="lake-strip-ends" aria-hidden="true"><span>North · {first}</span><span>{last} · South</span></p> : null}
        <div className="lake-ranges">
          <Range label="Surface" value={span(r.surface)} unit={r.surface ? "°F" : ""} />
          <Range label="Wind" value={span(r.wind)} unit={r.wind ? "mph" : ""} />
          <Range label="Break" value={r.break === "mixed" ? "Mixed" : span(r.break)} unit={r.break === "mixed" ? "" : "ft"} />
        </div>
      </div>
    </section>
  );
}

function Range({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <div className="lake-range" data-range={label.toLowerCase()}>
      <span className="lake-range-label">{label}</span>
      <span className="lake-range-value font-data">{value}{unit ? <span className="lake-range-unit">{unit}</span> : null}</span>
    </div>
  );
}

function PortRow({ p, home, scale, id }: { p: PortSnapshot; home: boolean; scale: TempScale | null; id?: string }) {
  const deg = compassDeg(p.wind_from);
  return (
    <li>
      <Link href={`/port/${p.slug}`} className="lake-row" {...(id ? { "data-home-row": p.name } : { "data-port": p.name })}>
        <span className="lake-temp-tile" style={tone(p.surface_f, scale)} data-temp-tile>
          {p.surface_f !== null ? <><span className="lake-temp-num font-data">{Math.round(p.surface_f)}</span><span className="lake-temp-unit">°F</span></> : <span className="lake-temp-unit">No reading</span>}
        </span>
        <span className="min-w-0">
          <span className="lake-row-name">{p.name}{home ? <><Star size={14} strokeWidth={2.5} aria-hidden="true" className="lake-row-star" /><span className="sr-only">, your home port</span></> : null}</span>
          <span className="lake-row-head">{p.headline}</span>
          <span className="lake-row-src">{sourceLine(p)}</span>
        </span>
        <span className="lake-row-wind">
          {p.wind_mph !== null ? (
            <>
              <span className="lake-wind-num">
                {deg !== null ? <svg width="16" height="16" viewBox="-8 -8 16 16" aria-hidden="true" style={{ transform: `rotate(${deg + 180}deg)` }}><path d="M0,-6.5 L4.5,5 L0,2.2 L-4.5,5 Z" fill="currentColor" /></svg> : null}
                <span className="font-data">{p.wind_mph}</span><span className="lake-wind-unit">mph</span>
              </span>
              <span className="lake-wind-from">{p.wind_from ? `from ${p.wind_from}` : "Wind"}</span>
            </>
          ) : <span className="lake-wind-from">No wind reading</span>}
        </span>
        <ChevronRight size={16} strokeWidth={2.5} aria-hidden="true" className="text-ink-2" />
      </Link>
    </li>
  );
}
