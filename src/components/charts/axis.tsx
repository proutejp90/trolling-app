/**
 * Axes for an SVG chart: ticks and labels in label-sm ink-3, grid lines in border. A caller
 * passes at most five ticks (niceTicks sees to that); more are refused here rather than crowded in.
 */
const TEXT = { fontSize: 12, fill: "var(--ink-3)", fontFamily: "var(--font-data)" } as const;

/** A value axis down the left, with grid lines across the plot. */
export function AxisY({ ticks, y, left, right, format = String, unit }: { ticks: number[]; y: (v: number) => number; /** Where the plot starts and ends, in px. */ left: number; right: number; format?: (v: number) => string; unit?: string }) {
  const shown = ticks.slice(0, 5);
  return (
    <g aria-hidden="true">
      {shown.map((t) => (
        <g key={t}>
          <line x1={left} x2={right} y1={y(t)} y2={y(t)} stroke="var(--glass-hair)" strokeWidth="1" />
          <text x={left - 6} y={y(t) + 4} textAnchor="end" {...TEXT}>{format(t)}</text>
        </g>
      ))}
      {/* The unit sits above the topmost tick, clear of the labels along the bottom. */}
      {unit ? <text x={left - 6} y={Math.min(...shown.map(y)) - 8} textAnchor="end" {...TEXT}>{unit}</text> : null}
    </g>
  );
}

/** Labels along the bottom. A label that is an empty string is skipped, which is how every other one is hidden. The first and last are kept inside the chart. */
export function AxisX({ ticks, y, anchor = "middle" }: { ticks: { x: number; label: string }[]; y: number; anchor?: "start" | "middle" | "end" }) {
  return (
    <g aria-hidden="true">
      {ticks.filter((t) => t.label).map((t, i, all) => (
        <text key={`${t.x}${t.label}`} x={t.x} y={y} textAnchor={anchor === "middle" && i === 0 && t.x < t.label.length * 3.6 ? "start" : anchor === "middle" && i === all.length - 1 ? "end" : anchor} {...TEXT}>{t.label}</text>
      ))}
    </g>
  );
}
