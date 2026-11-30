import { ArrowUp } from "lucide-react";
import type { HourRow, Span } from "@/lib/forecast-view";

/**
 * An addition to Waterline: the forecast hours as a meteogram. One bar per hour for the wind,
 * all in one colour: the chart shows the numbers, it does not rate them. Night hours sit on a
 * darker ground, a lume tick marks now, and the angler's chosen hours carry a 3px ember bar along
 * the top with "Your time" under it: ember means "this is yours" (docs/WATERLINE-2.md, B3).
 * At Night the chart sits in an inner-glass frame; daylight hours then have no fill at all.
 * The bars are an SVG that stretches to the panel; the words around them are text, so they
 * stay a readable size at any width. The same numbers are in the table under the chart.
 */
export function ForecastChart({ rows, top, now, window, label }: {
  rows: HourRow[]; /** The top of the wind scale, in mph. */ top: number;
  /** The moment "now", when the date is today. */ now: number | null;
  /** The angler's chosen hours. */ window: Span | null; label: string;
}) {
  const n = rows.length;
  if (!n) return null;
  const H = 96, hourMs = 3_600_000;
  const start = Date.parse(rows[0]!.valid_at);
  const x = (t: number) => Math.min(n, Math.max(0, (t - start) / hourMs));
  const peak = rows.reduce<number>((best, r, i) => ((r.wind_mph ?? -1) > (rows[best]!.wind_mph ?? -1) ? i : best), 0);
  const hasWaves = rows.some((r) => r.wave_ft !== null);
  const cols = { display: "grid", gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` } as const;
  const third = (i: number) => i % 3 === 0;
  const pct = (v: number) => `${(v / n) * 100}%`;
  const showNow = now !== null && now >= start && now <= start + n * hourMs;
  const band = window && x(window.to) > x(window.from) ? { left: pct(x(window.from)), width: pct(x(window.to) - x(window.from)) } : null;
  return (
    <div className="wl-chart-frame wl-glass-inner">
    <div role="img" aria-label={label} className="select-none">
      <div aria-hidden="true">
        {/* The highest bar's value, printed over it. */}
        <div className="relative h-5">
          {rows[peak]!.wind_mph !== null ? (
            <span className="absolute whitespace-nowrap font-data text-label-sm text-ink" style={peak < n / 2 ? { left: pct(peak) } : { right: pct(n - peak - 1) }}>{rows[peak]!.wind_mph} mph</span>
          ) : null}
        </div>
        {/* Every third hour, an arrow pointing where the wind blows. */}
        <div style={cols} className="h-5 text-ink-2">
          {rows.map((r, i) => (
            <span key={r.valid_at} className="flex justify-center overflow-visible">
              {third(i) && r.wind_dir_deg !== null ? <ArrowUp size={14} strokeWidth={2.5} className="shrink-0" style={{ transform: `rotate(${(r.wind_dir_deg + 180) % 360}deg)` }} /> : null}
            </span>
          ))}
        </div>
        <div className="relative" style={{ height: H }}>
          <svg viewBox={`0 0 ${n} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
            {rows.map((r, i) => <rect key={`g${r.valid_at}`} x={i} y={0} width={1} height={H} fill={r.daylight ? "var(--glass-day)" : "var(--glass-night)"} />)}
            {band ? <rect data-yours x={x(window!.from)} y={0} width={x(window!.to) - x(window!.from)} height={H} fill="var(--glass-yours)" /> : null}
            {rows.map((r, i) => {
              const h = r.wind_mph === null ? 0 : Math.max(1, (r.wind_mph / top) * (H - 4));
              return <rect key={r.valid_at} data-hour={r.hour} data-mph={r.wind_mph ?? ""} x={i + 0.15} y={H - h} width={0.7} height={h} fill="var(--ink-3)" />;
            })}
            <line x1={0} x2={n} y1={H} y2={H} stroke="var(--border-strong)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          </svg>
          {band ? <span className="wl-ember-bar absolute top-0" style={band} /> : null}
          {band ? <span className="absolute top-1.5 whitespace-nowrap font-data text-label-sm uppercase text-ember-text" style={x(window!.from) < n / 2 ? { left: band.left } : { right: pct(n - x(window!.to)) }}>Your time</span> : null}
          {showNow ? (
            <span className="absolute bottom-0 top-0 flex flex-col items-center" style={{ left: pct(x(now!)), width: 4, marginLeft: -2, background: "var(--lume)" }}>
              <span className="absolute -top-0.5 whitespace-nowrap rounded-sm bg-lume px-1 font-data text-label-sm text-lume-ink" style={x(now!) < n / 2 ? { left: 0 } : { right: 0 }}>Now</span>
            </span>
          ) : null}
        </div>
        {/* Forecast waves in feet, every third hour, when a source gave them. */}
        {hasWaves ? (
          <div style={cols} className="h-5 items-center border-b border-border">
            {rows.map((r, i) => <span key={r.valid_at} className="flex justify-center overflow-visible whitespace-nowrap font-data text-ink-2" style={{ fontSize: 13, lineHeight: "18px" }}>{third(i) && r.wave_ft !== null ? `${r.wave_ft} ft` : ""}</span>)}
          </div>
        ) : null}
        <div style={cols} className="h-5 items-center">
          {rows.map((r, i) => <span key={r.valid_at} className="flex justify-center overflow-visible whitespace-nowrap font-data text-label-sm text-ink-3">{third(i) ? r.hour : ""}</span>)}
        </div>
      </div>
    </div>
      {/* What the marks mean. Only the ones on this chart are listed. */}
      <ul className="wl-legend" aria-label="Chart key">
        {band ? <li><span className="wl-ember-bar" aria-hidden="true" />Your time</li> : null}
        {showNow ? <li><span className="now" aria-hidden="true" />Now</li> : null}
        {rows.some((r) => !r.daylight) ? <li><span className="night" aria-hidden="true" />Night</li> : null}
      </ul>
    </div>
  );
}
