"use client";

import { lineSegments, nearestIndex, niceTicks, scale } from "@/lib/chart-math";
import { AxisX, AxisY } from "./axis";
import { TAP_HINT, TapLabel, useTap, useWidth } from "./tap";

export interface LinePoint { x: number; y: number | null; /** A band around the line at this point, such as a range. */ lo?: number | null; hi?: number | null; tap: string }

/**
 * A trend: one 2px line, broken wherever a reading is missing rather than joined across the gap.
 * The latest value is a dot with its figure printed; one other point can be marked in lume as
 * the thing to look at. Tap anywhere in the plot to read the nearest reading.
 */
export function Line({ points, label, height = 140, xTicks, format = String, unit, invert = false, maxGap, mark, endLabel = true, yStep }: {
  points: LinePoint[]; label: string; height?: number; xTicks: { x: number; label: string }[]; format?: (v: number) => string; unit?: string;
  /** True for a depth axis: more is lower down. */ invert?: boolean; /** Readings further apart than this are not joined. */ maxGap?: number;
  /** The index of the one point to mark in lume, with its value. */ mark?: number | null; endLabel?: boolean; yStep?: number;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const real = points.map((p, i) => ({ ...p, i })).filter((p): p is LinePoint & { y: number; i: number } => p.y !== null);
  const tap = useTap(real.length);
  if (!real.length) return null;
  const M = { left: 36, right: 12, top: 18, bottom: 22 };
  const values = real.flatMap((p) => [p.y, p.lo ?? p.y, p.hi ?? p.y]);
  const ticks = niceTicks(Math.min(...values), Math.max(...values), 4, yStep);
  const lo = ticks[0]!, hi = ticks.at(-1)!;
  const y = scale([lo, hi], invert ? [M.top, height - M.bottom] : [height - M.bottom, M.top]);
  const xs = points.map((p) => p.x);
  const x = scale([Math.min(...xs), Math.max(...xs)], [M.left + 4, width - M.right - 4]);
  const segments = lineSegments(points, maxGap);
  const bands = lineSegments(points.map((p) => ({ ...p, y: p.lo != null && p.hi != null ? p.y : null })), maxGap).filter((s) => s.length > 1);
  const last = real.at(-1)!, marked = mark != null ? real.find((p) => p.i === mark) : undefined;
  const text = { fontSize: 12, fontWeight: 600, fill: "var(--ink)", fontFamily: "var(--font-data)" } as const;
  const chosen = tap.at !== null ? real[tap.at]! : null;
  return (
    <div ref={(el) => { ref.current = el; tap.root.current = el; }} className="viz-plot" role="group" tabIndex={0} aria-label={`${label}. ${TAP_HINT}`} onKeyDown={tap.onKeyDown}>
      <svg viewBox={`0 0 ${width} ${height}`} height={height}>
        <AxisY ticks={ticks} y={y} left={M.left} right={width - M.right} format={format} unit={unit} />
        {bands.map((s, k) => <path key={k} d={`M${s.map((p) => `${x(p.x)},${y(p.lo!)}`).join("L")}L${[...s].reverse().map((p) => `${x(p.x)},${y(p.hi!)}`).join("L")}Z`} fill="var(--surface-3)" />)}
        {segments.map((s, k) => (s.length > 1
          ? <path key={k} className="viz-draw" pathLength={1} d={`M${s.map((p) => `${x(p.x)},${y(p.y!)}`).join("L")}`} fill="none" stroke="var(--ink-2)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          : <circle key={k} cx={x(s[0]!.x)} cy={y(s[0]!.y!)} r="2.5" fill="var(--ink-2)" />))}
        {endLabel && (!marked || marked.i !== last.i) ? (
          <>
            <circle cx={x(last.x)} cy={y(last.y)} r="4" fill="var(--ink)" />
            <text x={x(last.x) - 8} y={Math.max(M.top - 4, y(last.y) - 8)} textAnchor="end" {...text}>{format(last.y)}</text>
          </>
        ) : null}
        {marked ? (
          <>
            <circle cx={x(marked.x)} cy={y(marked.y)} r="5" fill="var(--lume)" stroke="var(--lume-edge)" strokeWidth="1.5" />
            <text x={x(marked.x) + (x(marked.x) > width / 2 ? -9 : 9)} y={Math.max(M.top - 4, y(marked.y) - 8)} textAnchor={x(marked.x) > width / 2 ? "end" : "start"} {...text}>{format(marked.y)}</text>
          </>
        ) : null}
        {chosen ? <line x1={x(chosen.x)} x2={x(chosen.x)} y1={M.top} y2={height - M.bottom} stroke="var(--ink-3)" strokeWidth="1" /> : null}
        <AxisX ticks={xTicks.map((t) => ({ x: x(t.x), label: t.label }))} y={height - 5} />
        <rect data-tap x={M.left} y={0} width={Math.max(48, width - M.left)} height={Math.max(48, height - M.bottom)} fill="transparent"
          onClick={(e) => { const box = e.currentTarget.getBoundingClientRect(); tap.pick(nearestIndex(real.map((p) => x(p.x) - M.left), e.clientX - box.left)); }} />
      </svg>
      {chosen ? <TapLabel x={x(chosen.x)} width={width}>{chosen.tap}</TapLabel> : null}
    </div>
  );
}
