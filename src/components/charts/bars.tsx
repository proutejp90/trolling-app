"use client";

import { useEffect, useId, useState } from "react";
import { niceTicks, nearestIndex, scale } from "@/lib/chart-math";
import { AxisX, AxisY } from "./axis";
import { HatchDefs, hatchId, vizColor } from "./hatch";
import { TAP_HINT, TapLabel, useTap, useWidth } from "./tap";

export interface Bar {
  key: string; label: string; value: number;
  /** A second count on the same axis, drawn as a narrower bar inside the first (hits inside passes). */
  inner?: number;
  /** Built on few passes: hatched, on a lighter step, and said in words by the caller. */
  few?: boolean;
  /** What the tap label says: the exact value, its unit, its time. */
  tap: string;
  /** Printed above the bar. Give it to the few bars that matter, never to all. */
  mark?: string;
}

/**
 * Vertical bars on one axis: a comparison. Rounded at the data end, a 2px gap between
 * neighbours, one colour. Tap anywhere in the plot to read the nearest bar.
 */
export function Bars({ items, label, height = 160, step = 4, innerStep = 5, xLabels, format = String, onPick }: {
  items: Bar[]; /** What the chart shows, for a screen reader. */ label: string; height?: number;
  /** The ramp step every bar is drawn in. */ step?: number; innerStep?: number;
  /** Labels under the bars; an empty string hides one. Defaults to every bar's own label. */ xLabels?: string[];
  format?: (v: number) => string; /** Told which bar is being read, by its key, or null when none is. */ onPick?: (key: string | null) => void;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const tap = useTap(items.length);
  const chosenKey = tap.at === null ? null : items[tap.at]?.key ?? null;
  useEffect(() => { onPick?.(chosenKey); }, [chosenKey, onPick]);
  const id = hatchId(useId());
  const M = { left: 32, right: 4, top: 20, bottom: 20 };
  const ticks = niceTicks(0, Math.max(1, ...items.map((b) => b.value)), 4);
  const y = scale([0, ticks.at(-1)!], [height - M.bottom, M.top]);
  const slot = (width - M.left - M.right) / Math.max(1, items.length);
  const w = Math.max(2, Math.min(40, slot - 2));
  const cx = (i: number) => M.left + slot * (i + 0.5);
  const bar = (x: number, bw: number, v: number) => { const top = y(v), h = Math.max(0, height - M.bottom - top), r = Math.min(4, bw / 2, h); return `M${x},${height - M.bottom}v${-(h - r)}q0,${-r} ${r},${-r}h${bw - 2 * r}q${r},0 ${r},${r}v${h - r}z`; };
  return (
    <div ref={(el) => { ref.current = el; tap.root.current = el; }} className="viz-plot" role="group" tabIndex={0} aria-label={`${label}. ${TAP_HINT}`} onKeyDown={tap.onKeyDown}>
      <svg viewBox={`0 0 ${width} ${height}`} height={height}>
        <HatchDefs id={id} color={vizColor(Math.max(1, step - 2))} />
        <AxisY ticks={ticks} y={y} left={M.left} right={width - M.right} format={format} />
        {items.map((b, i) => (
          <g key={b.key}>
            <path d={bar(cx(i) - w / 2, w, b.value)} fill={b.few ? `url(#${id})` : vizColor(step)} />
            {b.inner ? <path d={bar(cx(i) - w / 4, w / 2, b.inner)} fill={vizColor(innerStep)} /> : null}
            {tap.at === i ? <rect x={cx(i) - w / 2 - 2} y={M.top - 2} width={w + 4} height={height - M.bottom - M.top + 4} fill="none" stroke="var(--ink)" strokeWidth="1.5" rx="3" /> : null}
            {b.mark ? <text x={Math.min(width - M.right, Math.max(M.left, cx(i)))} y={y(b.value) - 5} textAnchor={i === items.length - 1 ? "end" : "middle"} fontSize="12" fontWeight="600" fill="var(--ink)" fontFamily="var(--font-data)">{b.mark}</text> : null}
          </g>
        ))}
        <AxisX ticks={items.map((b, i) => ({ x: cx(i), label: (xLabels ?? items.map((x) => x.label))[i] ?? "" }))} y={height - 5} />
        {/* The whole plot takes the tap, so the target is far larger than any one bar. */}
        <rect data-tap x={M.left} y={0} width={Math.max(48, width - M.left - M.right)} height={Math.max(48, height - M.bottom)} fill="transparent"
          onClick={(e) => { const box = e.currentTarget.getBoundingClientRect(); const i = nearestIndex(items.map((_, k) => cx(k) - M.left), e.clientX - box.left); tap.pick(i); }} />
      </svg>
      {tap.at !== null ? <TapLabel x={cx(tap.at)} width={width}>{items[tap.at]!.tap}</TapLabel> : null}
    </div>
  );
}

export interface RankedBar { key: string; /** Printed over the bar, in full: the name and its counts. */ label: string; value: number; few?: boolean; /** Printed after the bar. */ figure: string; tap: string }

/**
 * Ranked horizontal bars, longest first as given. Each row prints its own words above its bar,
 * so nothing is read off an axis. A row is a button: tapping it shows the exact figure.
 */
export function RankedBars({ items, label, step = 4 }: { items: RankedBar[]; label: string; step?: number }) {
  const [open, setOpen] = useState<string | null>(null);
  const max = Math.max(0, ...items.map((b) => b.value));
  return (
    <ul className="m-0 flex list-none flex-col p-0" aria-label={label}>
      {items.map((b) => (
        <li key={b.key}>
          <button type="button" className="viz-row" aria-expanded={open === b.key} onClick={() => setOpen(open === b.key ? null : b.key)}>
            <span className="text-small text-ink">{b.label}{b.few ? <span className="text-ink-2"> · few passes</span> : null}</span>
            <span className="flex items-center gap-2">
              <span className="block h-3 flex-1">
                <span className={`block h-3 rounded-r-sm ${b.few ? "viz-hatch" : ""}`} style={{ width: `${max > 0 ? Math.max(b.value > 0 ? 1 : 0, (b.value / max) * 100) : 0}%`, background: b.few ? undefined : vizColor(step), ["--hatch" as string]: vizColor(Math.max(1, step - 2)) }} />
              </span>
              <span className="w-20 shrink-0 text-right font-data text-label-sm text-ink-2">{b.figure}</span>
            </span>
            {open === b.key ? <span role="status" className="wl-enter text-small text-ink-2">{b.tap}</span> : null}
          </button>
        </li>
      ))}
    </ul>
  );
}
