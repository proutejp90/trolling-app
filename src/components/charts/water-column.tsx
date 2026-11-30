"use client";

import { useId } from "react";
import { scale } from "@/lib/chart-math";
import type { WaterColumn as Column } from "@/lib/water-column";
import { ChartFrame } from "./frame";
import { TAP_HINT, TapLabel, useTap, useWidth } from "./tap";

const range = (min: number, max: number) => (min === max ? `${min}` : `${min}–${max}`);

/**
 * Where the spread sits in the lake. Two zones side by side on one depth scale: the water's
 * temperature on the left, the lures on the right. They never overlap, so the break band cannot
 * be taken for part of a lure. The break crosses the lure zone only as two dashed lines.
 */
export function WaterColumnChart({ column, onLure }: { column: Column; /** Called with a lure type when its bar is tapped. */ onLure?: (type: string) => void }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const tap = useTap(column.lures.length);
  const clip = useId().replace(/[^a-zA-Z0-9]/g, "");
  const AXIS = 28, GUTTER = 10, TOP = 36, PLOT = 240, FOOT = 20;
  // Each lane is wide enough to tap. With many lanes the lure zone takes room from the temperature zone.
  const lureW = Math.min(width - AXIS - GUTTER - 96, Math.max(116, column.lanes * 52));
  const tempW = width - AXIS - GUTTER - lureW, tempX = AXIS, lureX = AXIS + tempW + GUTTER;
  const y = scale([0, column.max_depth], [TOP, TOP + PLOT]);
  const laneW = (lureW - (column.lanes - 1) * 2) / column.lanes;
  const text = { fontSize: 12, fontFamily: "var(--font-data)" } as const;
  const tx = column.temp_axis ? scale([column.temp_axis.min, column.temp_axis.max], [tempX + 8, tempX + tempW - 8]) : null;
  const brk = column.break_ft;
  const bars = column.lures.map((l) => {
    const x = lureX + l.lane * (laneW + 2), barTop = y(l.min) + 1, h = Math.max(6, y(l.max) - y(l.min) - 2);
    // "Top pick" goes under its bar when nothing sits there, otherwise inside the bar's foot.
    const crowded = column.lures.some((o) => o !== l && o.lane === l.lane && y(o.min) - y(l.max) < 18 && o.min >= l.max);
    const words = l.name.length * 7.4 + 14 > laneW ? l.name.split(" ").reduce<string[]>((out, w) => (out.length && `${out.at(-1)} ${w}`.length * 7.4 + 14 <= laneW ? [...out.slice(0, -1), `${out.at(-1)} ${w}`] : [...out, w]), []) : [l.name];
    // The words start below a break line that would otherwise run through them, when the bar has the room.
    const block = words.length * 14 + 14, line = brk ? [brk.min, brk.max].map(y).find((ly) => ly > barTop && ly < barTop + block + 6) : undefined;
    const textTop = line !== undefined && line + 4 + block <= barTop + h ? line + 4 : barTop;
    return { ...l, x, barTop, h, crowded, words, textTop, room: barTop + h - textTop };
  });
  return (
    <ChartFrame
      title="Where your spread sits" hint="Tap a lure" source={column.source_line} empty={column.lures.length ? null : "No setup to draw."}
      table={{
        caption: "Lure depths and water temperature by depth", head: ["", "From", "To"],
        rows: [
          ...column.lures.map((l) => [`${l.name}${l.top ? " (top pick)" : ""}`, `${l.min} ft`, `${l.max} ft`]),
          ...(brk ? [["Break", `${brk.min} ft`, `${brk.max} ft`]] : []),
          ...(column.profile ?? []).map((p) => [`Water at ${p.depth_ft} ft`, `${p.temp_f} °F`, ""]),
        ],
      }}
    >
      <div
        ref={(el) => { ref.current = el; tap.root.current = el; }} className="viz-plot" role="group" tabIndex={0} onKeyDown={tap.onKeyDown}
        aria-label={`Lure depths against water temperature. ${column.lures.map((l) => `${l.name} ${l.min} to ${l.max} feet${l.top ? ", the top pick" : ""}`).join(". ")}.${brk ? ` Break ${range(brk.min, brk.max)} feet.` : ""} ${TAP_HINT}`}
      >
        <svg viewBox={`0 0 ${width} ${TOP + PLOT + FOOT}`} height={TOP + PLOT + FOOT}>
          <text x={tempX} y={11} fontSize="13" fontWeight="600" letterSpacing="0.06em" fill="var(--ink-2)" fontFamily="var(--font-data)">WATER TEMP</text>
          <text x={lureX} y={11} fontSize="13" fontWeight="600" letterSpacing="0.06em" fill="var(--ink-2)" fontFamily="var(--font-data)">LURE DEPTH</text>
          {/* The depth axis, with its grid lines across both zones. */}
          {column.depth_ticks.map((t) => (
            <g key={t} aria-hidden="true">
              <line x1={AXIS} x2={width} y1={y(t)} y2={y(t)} stroke="var(--glass-hair)" strokeWidth="1" />
              <text x={AXIS - 6} y={y(t) + 4} textAnchor="end" fill="var(--ink-3)" {...text}>{t}</text>
            </g>
          ))}
          <text x={AXIS - 6} y={TOP + PLOT + 16} textAnchor="end" fill="var(--ink-3)" {...text}>FT</text>

          {/* The temperature zone. */}
          {column.profile && tx && column.temp_axis ? (
            <g aria-hidden="true">
              <text x={tempX} y={TOP - 8} fill="var(--ink-3)" {...text}>{column.temp_axis.min}°</text>
              <text x={tempX + tempW} y={TOP - 8} textAnchor="end" fill="var(--ink-3)" {...text}>{column.temp_axis.max} °F</text>
              {brk ? (
                <>
                  <rect data-break x={tempX} y={y(brk.min)} width={tempW} height={Math.max(3, y(brk.max) - y(brk.min))} fill="var(--lume-soft)" />
                  <text x={tempX + 6} y={Math.max(y(brk.min) + 13, (y(brk.min) + y(brk.max)) / 2 + 4)} fontWeight="600" fill="var(--lume-text)" {...text}>BREAK {range(brk.min, brk.max)}</text>
                </>
              ) : null}
              <path d={`M${column.profile.map((p) => `${tx(p.temp_f)},${y(p.depth_ft)}`).join("L")}`} fill="none" stroke="var(--ink-2)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
              <circle cx={tx(column.profile[0]!.temp_f)} cy={y(column.profile[0]!.depth_ft)} r="4" fill="var(--ink-2)" />
              <text x={tx(column.profile[0]!.temp_f) - 8} y={y(column.profile[0]!.depth_ft) + 15} textAnchor="end" fontWeight="600" fill="var(--ink)" {...text}>{column.surface_f} °F</text>
            </g>
          ) : (
            <foreignObject x={tempX} y={TOP} width={tempW} height={PLOT}>
              <p className="flex h-full items-center justify-center px-2 text-center text-small text-ink-2">No temperature profile for this date</p>
            </foreignObject>
          )}

          {/* The lure zone: one bar per lure type, never one over another. */}
          {bars.map((l, i) => (
            <g key={l.type} data-lure={l.type} data-min={l.min} data-max={l.max}>
              <clipPath id={`${clip}${i}`}><rect x={l.x} y={l.barTop} width={laneW} height={l.h} rx="5" /></clipPath>
              <rect className="wc-bar" x={l.x} y={l.barTop} width={laneW} height={l.h} rx="5" stroke={l.top ? "var(--lume)" : tap.at === i ? "var(--ink)" : "none"} strokeWidth={l.top ? 2.5 : 1.5} />
              <g clipPath={`url(#${clip}${i})`} fill="var(--lume-ink)" aria-hidden="true">
                {/* In a narrow lane a long name takes a line per word, so it is not cut off. */}
                {l.room >= 18 ? l.words.slice(0, Math.max(1, Math.floor((l.room - 4) / 14))).map((w, k) => <text key={k} x={l.x + 7} y={l.textTop + 15 + k * 14} fontSize="13" fontWeight="700" fontFamily="var(--font-ui)">{w}</text>) : null}
                {l.room >= 20 + l.words.length * 14 ? <text x={l.x + 7} y={l.textTop + 15 + l.words.length * 14} fontWeight="600" {...text}>{range(l.min, l.max)} FT</text> : null}
                {l.top && l.crowded && l.h >= 48 ? <text x={l.x + 7} y={l.barTop + l.h - 6} fontWeight="700" {...text}>▲ TOP PICK</text> : null}
              </g>
              {l.top && !(l.crowded && l.h >= 48) ? <text data-top-pick x={l.x + 2} y={l.barTop + l.h + 14} fontWeight="700" fill="var(--lume-text)" aria-hidden="true" {...text}>▲ TOP PICK</text> : null}
            </g>
          ))}
          {/* The break carried across the lures as two dashed lines, never a fill. */}
          {brk ? [...new Set([brk.min, brk.max])].map((d) => <line key={d} data-break-line x1={lureX} x2={lureX + lureW} y1={y(d)} y2={y(d)} stroke="var(--lume)" strokeWidth="1.5" strokeDasharray="5 4" aria-hidden="true" />) : null}
          {bars.map((l, i) => {
            const h = Math.max(48, l.h), top = Math.max(0, l.barTop + l.h / 2 - h / 2);
            return <rect key={l.type} data-tap x={l.x - (48 - Math.min(48, laneW)) / 2} y={top} width={Math.max(48, laneW)} height={h} fill="transparent" onClick={() => { tap.pick(i); onLure?.(l.type); }} />;
          })}
        </svg>
        {tap.at !== null ? (
          <TapLabel x={bars[tap.at]!.x + laneW / 2} y={Math.max(0, bars[tap.at]!.barTop - 30)} width={width}>
            {bars[tap.at]!.name}: {bars[tap.at]!.min} to {bars[tap.at]!.max} ft down, {bars[tap.at]!.lines} {bars[tap.at]!.lines === 1 ? "line" : "lines"}
          </TapLabel>
        ) : null}
      </div>
    </ChartFrame>
  );
}
