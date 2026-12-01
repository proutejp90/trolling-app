"use client";

import { Check } from "lucide-react";
import type { CSSProperties } from "react";
import { fishColor } from "@/lib/fish";
import { TARGETS, type Target } from "@/lib/target";

/**
 * Which fish the setup is for: three equal options that work as radio buttons (docs/HOME-REFINE.md, 4.4).
 * Neutral glass; the chosen one has a lume edge and a check, so it reads by shape as well as colour.
 * Pre-picked by month; the angler can change it.
 */
export function TargetPicker({ value, onChange }: { value: Target; onChange: (t: Target) => void }) {
  return (
    <div className="target-row" role="radiogroup" aria-label="Fishing for" data-target-picker>
      <span className="wl-label">Fishing for</span>
      <div className="target-chips">
        {TARGETS.map((t) => {
          const on = t.value === value;
          return (
            <button key={t.value} type="button" role="radio" aria-checked={on} data-target={t.value} className="target-chip wl-glass-control" onClick={() => onChange(t.value)}>
              {/* Chosen, the check takes the square's place, so the name always fits in its two columns. */}
              {on ? <Check aria-hidden="true" size={14} strokeWidth={3} className="target-check" /> : <span aria-hidden="true" className="fish-square" style={{ "--fish": fishColor(t.value) } as CSSProperties} />}
              <span className="target-name">{t.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** The season's fish as one quiet line: a square and a name each, no boxes. Screen readers hear them in the season row. */
export function TargetsLine({ targets }: { targets: readonly string[] }) {
  if (!targets.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-3" aria-hidden="true" data-home-targets>
      <span className="wl-label">Targets</span>
      <ul className="home-targets">
        {targets.map((t) => <li key={t}><span className="fish-square" style={{ "--fish": fishColor(t) ?? "var(--ink-2)" } as CSSProperties} />{t}</li>)}
      </ul>
    </div>
  );
}
