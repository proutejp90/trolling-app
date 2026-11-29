"use client";

import { useRef, useState } from "react";
import { vizColor } from "./hatch";
import { TapLabel, useWidth } from "./tap";

export interface HeatCell { row: string; col: string; /** 1 to 5 on the ramp. */ step: number; /** Printed in the cell on a pill: "3/12". */ text: string; few?: boolean; tap: string }

/**
 * Cells on the viz ramp: more is a further step. Every filled cell prints its counts on a
 * surface-2 pill, a small sample is hatched as well as lighter, and an empty cell is surface-1
 * with no number. Rows and columns are labelled in words.
 */
export function HeatGrid({ rows, cols, cells, label, rowTitle, colTitle }: { rows: string[]; cols: string[]; cells: HeatCell[]; label: string; rowTitle: string; colTitle: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const grid = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<{ key: string; x: number; y: number } | null>(null);
  const at = new Map(cells.map((c) => [`${c.row}/${c.col}`, c]));
  const chosen = open ? at.get(open.key) : undefined;
  return (
    <div ref={ref} className="viz-plot" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(null); }}>
      <div className="overflow-x-auto">
        <div ref={grid} role="table" aria-label={label} className="relative grid gap-0.5" style={{ gridTemplateColumns: `minmax(56px, auto) repeat(${cols.length}, minmax(48px, 1fr))` }}>
          <div role="row" className="contents">
            <span role="columnheader" className="self-end pb-1 font-data text-label-sm text-ink-3">{rowTitle}</span>
            {cols.map((c) => <span key={c} role="columnheader" className="self-end pb-1 text-center font-data text-label-sm text-ink-3">{c}</span>)}
          </div>
          {rows.map((r) => (
            <div key={r} role="row" className="contents">
              <span role="rowheader" className="flex items-center font-data text-label-sm text-ink-3">{r}</span>
              {cols.map((c) => {
                const cell = at.get(`${r}/${c}`), key = `${r}/${c}`;
                if (!cell) return <span key={c} role="cell" aria-label="No passes" className="min-h-touch rounded-sm bg-surface-1" />;
                // A small sample is a step lighter as well as hatched.
                const color = vizColor(cell.few ? Math.max(1, cell.step - 1) : cell.step);
                return (
                  <span key={c} role="cell">
                    <button
                      type="button" className={`viz-cell w-full ${cell.few ? "viz-hatch" : ""}`} aria-pressed={open?.key === key} aria-label={cell.tap}
                      style={{ background: cell.few ? undefined : color, ["--hatch" as string]: color }}
                      onClick={(e) => { const b = e.currentTarget; setOpen(open?.key === key ? null : { key, x: b.offsetLeft + b.offsetWidth / 2 - (b.offsetParent?.parentElement?.scrollLeft ?? 0), y: b.offsetTop + b.offsetHeight + 2 }); }}
                    >
                      <span className="viz-pill">{cell.text}</span>
                    </button>
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <p className="pt-1 text-center font-data text-label-sm text-ink-3">{colTitle}</p>
      {open && chosen ? <TapLabel x={open.x} y={open.y} width={width}>{chosen.tap}</TapLabel> : null}
    </div>
  );
}
