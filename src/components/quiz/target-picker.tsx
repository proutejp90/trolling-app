"use client";

import { Check } from "lucide-react";
import { TARGETS, type Target } from "@/lib/target";

/**
 * Which fish the setup is for: one row of three chips that work as radio buttons. The chosen one is
 * lume with a check, so it reads by shape as well as colour. Pre-picked by month; the angler can change it.
 */
export function TargetPicker({ value, onChange }: { value: Target; onChange: (t: Target) => void }) {
  return (
    <div className="target-row" role="radiogroup" aria-label="Fishing for" data-target-picker>
      <span className="wl-label">Fishing for</span>
      <div className="target-chips">
        {TARGETS.map((t) => {
          const on = t.value === value;
          return (
            <button
              key={t.value} type="button" role="radio" aria-checked={on} data-target={t.value}
              className={`wl-chip target-chip ${on ? "wl-chip-lume" : "wl-glass-control"}`}
              onClick={() => onChange(t.value)}
            >
              {on ? <Check aria-hidden="true" size={14} strokeWidth={3} /> : null}{t.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
