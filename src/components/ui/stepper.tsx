"use client";

import { Minus, Plus } from "lucide-react";

/** A number changed by two touch-sized buttons, so nothing has to be typed on a moving boat. */
export function Stepper({ label, value, onChange, step, min, max, unit, digits = 0, empty = "Not set", start }: {
  label: string; value: number | null; onChange: (v: number) => void; step: number; min: number; max: number; unit: string; digits?: number;
  /** Shown when there is no value yet. */
  empty?: string;
  /** Where the first tap lands when there is no value yet. */
  start?: number;
}) {
  const move = (dir: 1 | -1) => {
    const from = value ?? (start !== undefined ? start - dir * step : min);
    // Steps of a tenth do not add up exactly in binary, so the result is trimmed back to a clean number.
    onChange(Math.min(max, Math.max(min, Math.round(Math.round((from + dir * step) / step) * step * 1e4) / 1e4)));
  };
  const button = "flex h-touch min-w-touch shrink-0 items-center justify-center rounded-sm border border-border bg-surface-3 text-fg hover:border-border-strong hover:bg-surface-4 disabled:cursor-not-allowed disabled:border-border-subtle disabled:bg-surface-1 disabled:text-fg-disabled";
  const shown = value === null ? empty : `${value.toFixed(digits)} ${unit}`;
  return (
    <div role="group" aria-label={label} className="flex items-center justify-between gap-3">
      <span className="text-fg-secondary">{label}</span>
      <span className="flex items-center gap-2">
        <button type="button" className={button} aria-label={`Less ${label.toLowerCase()}`} disabled={value !== null && value <= min} onClick={() => move(-1)}><Minus size={16} aria-hidden /></button>
        <output className={`w-20 text-center tabular-nums ${value === null ? "text-fg-tertiary" : "text-t3"}`}>{shown}</output>
        <button type="button" className={button} aria-label={`More ${label.toLowerCase()}`} disabled={value !== null && value >= max} onClick={() => move(1)}><Plus size={16} aria-hidden /></button>
      </span>
    </div>
  );
}
