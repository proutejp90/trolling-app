import type { ReactNode } from "react";

export interface ChartTable { caption: string; head: string[]; rows: (string | number | null)[][] }

/**
 * Every chart's frame: a title, the chart, one line saying where the numbers come from and how
 * old they are, and the same numbers as a table behind "Show as a table", closed until asked for.
 */
export function ChartFrame({ title, hint, source, table, children, empty, className = "" }: {
  title: string; /** A word of help on the right of the title, such as "Tap a lure". */ hint?: string;
  /** Where the numbers come from and their age. Modeled, forecast and measured are named in words. */ source: string;
  table?: ChartTable; children: ReactNode;
  /** With nothing to plot, one plain line is shown in place of the chart: no empty axes. */ empty?: string | null;
  /** A motion class, such as m-value when a filter changes what the chart counts. */ className?: string;
}) {
  return (
    <figure className={`viz-frame ${className}`.trim()}>
      <figcaption className="flex items-baseline justify-between gap-3">
        <span className="wl-label">{title}</span>
        {hint && !empty ? <span className="font-data text-label-sm text-ink-3">{hint}</span> : null}
      </figcaption>
      {empty ? <p className="py-2 text-ink-2">{empty}</p> : children}
      {empty ? null : <p className="text-small text-ink-3">{source}</p>}
      {table && !empty ? (
        <details>
          <summary className="wl-table-toggle wl-glass-control flex min-h-touch cursor-pointer items-center text-ink-2">Show as a table</summary>
          <div className="overflow-x-auto">
            <table className="w-full text-small tabular-nums text-ink-2">
              <caption className="sr-only">{table.caption}</caption>
              <thead><tr className="text-left text-ink-3">{table.head.map((h, i) => <th key={h} scope="col" className={`py-2 font-medium ${i ? "pl-3 text-right" : ""}`}>{h}</th>)}</tr></thead>
              <tbody>
                {table.rows.map((row, r) => (
                  <tr key={r} className="border-t border-border">
                    {row.map((cell, i) => (i === 0 ? <th key={i} scope="row" className="py-2 text-left font-normal">{cell}</th> : <td key={i} className="py-2 pl-3 text-right">{cell ?? "—"}</td>))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      ) : null}
    </figure>
  );
}
