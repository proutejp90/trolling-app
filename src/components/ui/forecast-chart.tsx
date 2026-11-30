import { ArrowUp } from "lucide-react";
import { useId } from "react";
import { lineSegments, niceTicks, smoothPath } from "@/lib/chart-math";
import type { HourRow, Span } from "@/lib/forecast-view";
import { compassPoint } from "@/lib/format";
import { SkyIcon } from "./sky-icon";

/**
 * An addition to Waterline: the forecast hours as a meteogram, after the owner's board
 * "Forecast · liquid glass, less orange". The wind is one line over a soft area, in one colour:
 * the chart shows the numbers, it does not rate them. Above it, every third hour, a dial points
 * where the wind blows, with the compass point under it. Night hours are shaded, a lume line
 * marks now, and the angler's chosen hours carry a 3px ember bar with "Your time" under it:
 * ember means "this is yours" (docs/WATERLINE-2.md, B3).
 * The plot is an SVG that stretches to the panel; the words around it are text, so they stay a
 * readable size at any width. The same numbers are in the table under the chart.
 */
export function ForecastChart({ rows, top, now, window, label, peak: peakNote, desk = false }: {
  /**
   * On the desktop dashboard: no frame of its own (the card is the frame), a 72px gutter on the left for row
   * labels, and four rows under the hours, one value an hour: sky, rain, waves and wind. They stand in for the
   * hour strip there, so the wind is not shown three times.
   */
  desk?: boolean;
  /** The day's highest wind and its hour, as the summary field above the chart gives them, so the two always agree. */ peak?: { mph: number; hour: string } | null;
  rows: HourRow[]; /** The top of the wind scale, in mph. */ top: number;
  /** The moment "now", when the date is today. */ now: number | null;
  /** The angler's chosen hours. */ window: Span | null; label: string;
}) {
  const gradient = useId();
  const n = rows.length;
  if (!n) return null;
  const H = 116, hourMs = 3_600_000;
  const start = Date.parse(rows[0]!.valid_at);
  const x = (t: number) => Math.min(n, Math.max(0, (t - start) / hourMs));
  const y = (mph: number) => H - (mph / top) * (H - 6);
  const hasWaves = rows.some((r) => r.wave_ft !== null);
  const cols = { display: "grid", gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` } as const;
  const third = (i: number) => i % 3 === 0;
  const pct = (v: number) => `${(v / n) * 100}%`;
  const showNow = now !== null && now >= start && now <= start + n * hourMs;
  const band = window && x(window.to) > x(window.from) ? { left: pct(x(window.from)), width: pct(x(window.to) - x(window.from)) } : null;
  // Each hour's reading sits in the middle of its column. A gap in the forecast breaks the line.
  const runs = lineSegments(rows.map((r, i) => ({ x: i + 0.5, y: r.wind_mph === null ? null : y(r.wind_mph) })));
  const ticks = niceTicks(0, top, 3).filter((t) => t > 0 && t < top);
  return (
    <div className={desk ? "wl-chart-desk" : "wl-chart-frame wl-glass-inner"}>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <span className="wl-label">Wind by hour · mph</span>
        {peakNote ? <span className="wl-label" data-peak>Peak {peakNote.mph} at {peakNote.hour}</span> : null}
      </div>
      <div role="img" aria-label={label} className="select-none">
        <div aria-hidden="true" className={desk ? "wl-chart-gutter" : undefined}>
          {/* Every third hour, a dial pointing where the wind blows, and the compass point it comes from. */}
          <div style={cols} className="h-11">
            {rows.map((r, i) => (
              <span key={r.valid_at} className="flex flex-col items-center gap-0.5 overflow-visible">
                {third(i) && r.wind_dir_deg !== null ? (
                  <>
                    <span className="wl-dial"><ArrowUp size={14} strokeWidth={2.5} style={{ transform: `rotate(${(r.wind_dir_deg + 180) % 360}deg)` }} /></span>
                    <span className="whitespace-nowrap font-data text-label-sm text-ink-2">{compassPoint(r.wind_dir_deg)}</span>
                  </>
                ) : null}
              </span>
            ))}
          </div>
          <div className="relative" style={{ height: H }}>
            <svg viewBox={`0 0 ${n} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
              <defs>
                <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" style={{ stopColor: "var(--viz-5)", stopOpacity: 0.45 }} />
                  <stop offset="1" style={{ stopColor: "var(--viz-1)", stopOpacity: 0.05 }} />
                </linearGradient>
              </defs>
              {rows.map((r, i) => <rect key={`g${r.valid_at}`} data-ground={r.daylight ? "day" : "night"} x={i} y={0} width={1} height={H} fill={r.daylight ? "var(--glass-day)" : "var(--glass-night)"} />)}
              {band ? <rect data-yours x={x(window!.from)} y={0} width={x(window!.to) - x(window!.from)} height={H} fill="var(--glass-yours)" /> : null}
              {ticks.map((t) => <line key={t} data-grid x1={0} x2={n} y1={y(t)} y2={y(t)} stroke="var(--glass-grid)" strokeWidth={1} strokeDasharray="2 4" vectorEffect="non-scaling-stroke" />)}
              {runs.map((run, k) => {
                const d = smoothPath(run.map((p) => ({ x: p.x, y: p.y! })));
                return (
                  <g key={k}>
                    <path data-area d={`${d} L${run[run.length - 1]!.x} ${H} L${run[0]!.x} ${H} Z`} fill={`url(#${gradient})`} />
                    <path data-line d={d} fill="none" stroke="var(--viz-5)" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                  </g>
                );
              })}
              {/* One column an hour, carrying its number: what the strip and the table are checked against. */}
              {rows.map((r, i) => <rect key={r.valid_at} data-hour={r.hour} data-mph={r.wind_mph ?? ""} x={i} y={0} width={1} height={H} fill="transparent" />)}
              <line x1={0} x2={n} y1={H} y2={H} stroke="var(--border-strong)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            </svg>
            {ticks.map((t) => <span key={t} className="absolute left-0.5 font-data text-label-sm text-ink-3" style={{ top: y(t) - 15 }}>{t}</span>)}
            {band ? <span className="wl-ember-bar absolute top-0" style={band} /> : null}
            {band ? <span className="absolute top-1.5 whitespace-nowrap font-data text-label-sm uppercase text-ember-text" style={x(window!.from) < n / 2 ? { left: band.left } : { right: pct(n - x(window!.to)) }}>Your time</span> : null}
            {showNow ? (
              <span className="absolute bottom-0 top-0 flex flex-col items-center" style={{ left: pct(x(now!)), width: 4, marginLeft: -2, background: "var(--lume)" }}>
                <span className="absolute -top-0.5 whitespace-nowrap rounded-sm bg-lume px-1 font-data text-label-sm text-lume-ink" style={x(now!) < n / 2 ? { left: 0 } : { right: 0 }}>Now</span>
              </span>
            ) : null}
          </div>
          {/* Forecast waves in feet, every third hour, when a source gave them. */}
          {hasWaves && !desk ? (
            <div style={cols} className="h-5 items-center border-b border-border">
              {rows.map((r, i) => <span key={r.valid_at} className="flex justify-center overflow-visible whitespace-nowrap font-data text-ink-2" style={{ fontSize: 13, lineHeight: "18px" }}>{third(i) && r.wave_ft !== null ? `${r.wave_ft} ft` : ""}</span>)}
            </div>
          ) : null}
          <div style={cols} className="h-5 items-center">
            {rows.map((r, i) => <span key={r.valid_at} className="flex justify-center overflow-visible whitespace-nowrap font-data text-label-sm text-ink-3">{third(i) ? r.hour : ""}</span>)}
          </div>
        </div>
      </div>
      {desk ? (
        <div className="wl-chart-gutter wl-chart-rows">
          {([
            ["Sky", (r) => <SkyIcon kind={r.sky.icon} size={18} label={`${r.hour}, ${r.sky.label}`} />, ""],
            ["Rain %", (r) => (r.rain_pct === null ? "" : r.rain_pct), "text-sonar"],
            ...(hasWaves ? [["Waves ft", (r: HourRow) => (r.wave_ft === null ? "" : r.wave_ft), "text-ink-2"] as const] : []),
            ["Wind mph", (r) => (r.wind_mph === null ? "" : r.wind_mph), "text-ink"],
          ] as readonly (readonly [string, (r: HourRow) => React.ReactNode, string])[]).map(([name, cell, tone]) => (
            <div key={name} style={cols} className="wl-chart-row" role="group" aria-label={`${name} by hour`} data-row={name}>
              <span className="wl-chart-row-label font-data text-label-sm uppercase text-ink-2" aria-hidden="true">{name}</span>
              {rows.map((r) => <span key={r.valid_at} data-hour={r.hour} className={`flex items-center justify-center overflow-visible whitespace-nowrap font-data text-label-sm ${tone}`}><span className="sr-only">{name === "Sky" ? "" : `${r.hour}: `}</span>{cell(r)}</span>)}
            </div>
          ))}
        </div>
      ) : null}
      {/* What the marks mean. Only the ones on this chart are listed. */}
      <ul className="wl-legend" aria-label="Chart key">
        {band ? <li><span className="wl-ember-bar" aria-hidden="true" />Your time</li> : null}
        {showNow ? <li><span className="now" aria-hidden="true" />Now</li> : null}
        {rows.some((r) => !r.daylight) ? <li><span className="night" aria-hidden="true" />Night</li> : null}
      </ul>
    </div>
  );
}
