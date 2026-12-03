"use client";

import { clampLabel, niceTicks, scale, type Range } from "@/lib/chart-math";
import { AxisX } from "./axis";
import { TAP_HINT, TapLabel, useTap, useWidth } from "./tap";

export interface RangeRow extends Range { key: string; label: string; tap: string }

/**
 * A low-to-high bar per row on one shared axis. Where the rows overlap can be marked with a
 * lume-soft band behind them all, labelled in words. Rows are told apart by their labels, never by colour.
 */
export function RangeBars({ rows, label, band, bandLabel, digits = 1, unit, step = 3 }: {
  rows: RangeRow[]; label: string; /** The overlap to mark. */ band?: Range | null; bandLabel?: string; digits?: number; unit: string; step?: number;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const tap = useTap(rows.length);
  const ROW = 48, M = { left: 4, right: 12, top: band ? 22 : 4, bottom: 22 };
  const height = M.top + rows.length * ROW + M.bottom;
  // The axis fits everything drawn on it, the band included, so nothing runs past the card (docs/MOBILE-POLISH.md, 3).
  const lo = Math.min(...rows.map((r) => r.min), band?.min ?? Infinity), hi = Math.max(...rows.map((r) => r.max), band?.max ?? -Infinity);
  // The band's label, about 7px a character at 12px, centred on the band and kept inside the chart.
  const bandLabelW = (bandLabel?.length ?? 0) * 7;
  let ticks = niceTicks(lo, hi, 5);
  // Never two ticks that print the same: a step finer than the digits shown is widened to the digits.
  if (new Set(ticks.map((t) => t.toFixed(digits))).size < ticks.length) { let step = 10 ** -digits; ticks = niceTicks(lo, hi, 99, step); while (ticks.length > 5) { step *= 2; ticks = niceTicks(lo, hi, 99, step); } }
  const x = scale([ticks[0]!, ticks.at(-1)!], [M.left, width - M.right]);
  return (
    <div ref={(el) => { ref.current = el; tap.root.current = el; }} className="viz-plot" role="group" tabIndex={0} aria-label={`${label}. ${TAP_HINT}`} onKeyDown={tap.onKeyDown}>
      <svg viewBox={`0 0 ${width} ${height}`} height={height}>
        {ticks.map((t) => <line key={t} x1={x(t)} x2={x(t)} y1={M.top} y2={height - M.bottom} stroke="var(--glass-hair)" strokeWidth="1" />)}
        {band ? (
          <>
            <rect x={x(band.min)} y={M.top} width={Math.max(2, x(band.max) - x(band.min))} height={rows.length * ROW} fill="var(--lume-soft)" />
            {bandLabel ? <text x={clampLabel((x(band.min) + x(band.max)) / 2, bandLabelW, width - M.right) + M.left} y={14} textAnchor="start" fontSize="12" fontWeight="600" fill="var(--ink)" fontFamily="var(--font-data)">{bandLabel}</text> : null}
          </>
        ) : null}
        {rows.map((r, i) => {
          const top = M.top + i * ROW;
          return (
            <g key={r.key}>
              <text x={M.left} y={top + 16} fontSize="13" fontWeight="600" fill="var(--ink)" fontFamily="var(--font-ui)">{r.label}</text>
              <text x={width - M.right} y={top + 16} textAnchor="end" fontSize="12" fill="var(--ink-2)" fontFamily="var(--font-data)">{r.min.toFixed(digits)}–{r.max.toFixed(digits)} {unit}</text>
              <rect x={x(r.min)} y={top + 24} width={Math.max(8, x(r.max) - x(r.min))} height={12} rx="4" fill={`var(--viz-${step})`} stroke={tap.at === i ? "var(--ink)" : "none"} strokeWidth="1.5" />
              <rect data-tap x={0} y={top} width={Math.max(48, width)} height={ROW} fill="transparent" onClick={() => tap.pick(i)} />
            </g>
          );
        })}
        <AxisX ticks={ticks.map((t) => ({ x: x(t), label: t.toFixed(digits) }))} y={height - 6} />
      </svg>
      {tap.at !== null ? <TapLabel x={(x(rows[tap.at]!.min) + x(rows[tap.at]!.max)) / 2} y={M.top + tap.at * ROW + 38} width={width}>{rows[tap.at]!.tap}</TapLabel> : null}
    </div>
  );
}
