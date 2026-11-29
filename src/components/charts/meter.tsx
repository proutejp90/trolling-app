import { Check } from "lucide-react";
import type { ReactNode } from "react";

/**
 * A ratio against a limit: a surface-3 track with a viz-4 fill, and the figure printed beside
 * its name. When the limit is reached and that is the thing to act on, the fill is lume, with a
 * check and words, so it never depends on the colour. The bar alone never carries the number.
 */
export function Meter({ label, value, max, figure, sub, done = false, doneText, step = 4 }: {
  label: string; value: number; max: number; /** The number in words: "14 of 20 passes". */ figure: string; sub?: ReactNode;
  /** The limit is reached and it matters: lume. */ done?: boolean; doneText?: string; step?: number;
}) {
  const share = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <div className="grid gap-1" role="group" aria-label={`${label}: ${figure}${done && doneText ? `. ${doneText}` : ""}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-ui">{label}</span>
        <span className="font-data text-data-sm text-ink" style={{ fontSize: 15, lineHeight: "20px" }}>{figure}</span>
      </div>
      <span className="viz-track" aria-hidden="true">
        <span className="block h-full rounded-full" style={{ width: `${share * 100}%`, background: done ? "var(--lume)" : `var(--viz-${step})`, boxShadow: done ? "inset 0 0 0 1px var(--lume-edge)" : undefined }} />
      </span>
      {done && doneText ? <span className="flex items-center gap-1 text-small text-ink"><Check size={14} strokeWidth={3} aria-hidden="true" />{doneText}</span> : sub ? <span className="text-small text-ink-2">{sub}</span> : null}
    </div>
  );
}
