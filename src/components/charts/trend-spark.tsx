"use client";

import { lineSegments, nearestIndex, scale } from "@/lib/chart-math";
import { TAP_HINT, TapLabel, useTap, useWidth } from "./tap";

/**
 * A reading over 48 hours as a 56px trend, for the dashboard's station card: one line in viz-5
 * over a soft viz-1 area, a lume dot on the latest reading, and "No data" printed in any gap
 * where hours are missing, so a break in the line is never mistaken for a flat spell.
 * "48 h ago" and "Now" sit under it. Tap, or use the arrow keys, to read any hour.
 */
export function TrendSpark({ points, label, maxGap = 1.5 }: { points: { x: number; y: number | null; tap: string }[]; /** What it shows, in words, with the latest value. */ label: string; maxGap?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const real = points.filter((p): p is { x: number; y: number; tap: string } => p.y !== null);
  const tap = useTap(real.length);
  if (real.length < 2) return null;
  const H = 56, pad = 6;
  const ys = real.map((p) => p.y), lo = Math.min(...ys), hi = Math.max(...ys);
  const x = scale([-48, 0], [pad, width - pad]);
  // A flat line sits in the middle, not on the floor.
  const y = hi === lo ? () => H / 2 : scale([lo, hi], [H - pad, pad]);
  const runs = lineSegments(points, maxGap);
  // A gap worth naming: more than six hours with nothing, between two runs or before the first.
  const gaps: { from: number; to: number }[] = [];
  let before = -48;
  for (const run of runs) { if (run[0]!.x - before > 6) gaps.push({ from: before, to: run[0]!.x }); before = run[run.length - 1]!.x; }
  const last = real[real.length - 1]!, chosen = tap.at !== null ? real[tap.at]! : null;
  return (
    <div className="grid gap-1">
      <div ref={(el) => { ref.current = el; tap.root.current = el; }} className="viz-plot" role="group" tabIndex={0} aria-label={`${label}. ${TAP_HINT}`} onKeyDown={tap.onKeyDown}>
        <svg viewBox={`0 0 ${width} ${H}`} height={H}>
          {runs.map((run, i) => {
            const d = `M${run.map((p) => `${x(p.x).toFixed(1)},${y(p.y!).toFixed(1)}`).join("L")}`;
            return run.length > 1 ? (
              <g key={i}>
                <path data-area d={`${d}L${x(run[run.length - 1]!.x).toFixed(1)},${H}L${x(run[0]!.x).toFixed(1)},${H}Z`} fill="var(--viz-1)" fillOpacity={0.55} />
                <path data-line d={d} fill="none" stroke="var(--viz-5)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
              </g>
            ) : <circle key={i} cx={x(run[0]!.x)} cy={y(run[0]!.y!)} r="2" fill="var(--viz-5)" />;
          })}
          {gaps.map((g) => (x(g.to) - x(g.from) > 56 ? <text key={g.from} data-gap x={(x(g.from) + x(g.to)) / 2} y={H / 2 + 4} textAnchor="middle" style={{ fontSize: 12, fontWeight: 600, letterSpacing: "0.06em", fill: "var(--ink-2)", fontFamily: "var(--font-data)" }}>NO DATA</text> : null))}
          {chosen ? <line x1={x(chosen.x)} x2={x(chosen.x)} y1={0} y2={H} stroke="var(--ink-3)" strokeWidth="1" /> : null}
          <circle data-latest cx={x(last.x)} cy={y(last.y)} r="4" fill="var(--lume)" stroke="var(--lume-edge)" strokeWidth="1" />
          <rect data-tap x={0} y={0} width={width} height={H} fill="transparent"
            onClick={(e) => { const box = e.currentTarget.getBoundingClientRect(); tap.pick(nearestIndex(real.map((p) => x(p.x)), e.clientX - box.left)); }} />
        </svg>
        {chosen ? <TapLabel x={x(chosen.x)} width={width}>{chosen.tap}</TapLabel> : null}
      </div>
      <div className="flex justify-between font-data text-label-sm uppercase text-ink-2" aria-hidden="true"><span>48 h ago</span><span>Now</span></div>
    </div>
  );
}
