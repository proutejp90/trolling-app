"use client";

import { PRESS } from "./motion/classes";
import { Check } from "lucide-react";
import { useId, type ReactNode } from "react";

interface Option<T extends string> { value: T; label: string }

/**
 * Waterline's ChoiceTile: big radio tiles for the quick questions, two across on a phone. The
 * chosen tile is lume-soft with a lume edge and a filled check, so it reads by shape as well as colour.
 */
export function Choice<T extends string>({ legend, tag, hint, options, value, onChange }: {
  legend: string; tag?: ReactNode; hint?: string; options: readonly Option<T>[]; value: T | null; onChange: (v: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className="flex flex-col gap-2" aria-label={legend}>
      <div className="flex items-center gap-2">
        <span className="wl-label">{legend}</span>
        {tag}
      </div>
      {hint ? <p className="text-small text-ink-2">{hint}</p> : null}
      <div className="wl-choices">
        {options.map((o) => (
          <label key={o.value} className={`${PRESS} m-select wl-choice`}>
            <input type="radio" name={name} value={o.value} checked={o.value === value} onChange={() => onChange(o.value)} />
            <span aria-hidden="true" className="mark m-mark"><Check strokeWidth={3} /></span>
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** One tile that is on or off: the same tile as a choice, with a square mark, around a real checkbox. */
export function CheckTile({ checked, onChange, children }: { checked: boolean; onChange: () => void; children: ReactNode }) {
  return (
    <label className={`${PRESS} m-select wl-choice`}>
      <input type="checkbox" checked={checked} onChange={onChange} />
      <span aria-hidden="true" className="mark m-mark" style={{ borderRadius: "var(--radius-sm)" }}><Check strokeWidth={3} /></span>
      <span>{children}</span>
    </label>
  );
}
