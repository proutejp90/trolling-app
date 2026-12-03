"use client";

import { Check } from "lucide-react";
import type { CSSProperties } from "react";
import { fishColor } from "@/lib/fish";
import { TARGETS, type Target } from "@/lib/target";

/**
 * Which fish the setup is for: a segmented control that works as radio buttons (docs/HOME-H1C.md, 2).
 * Unselected: ink-2 text and the fish's square. Selected: a light fill, ink text and an ember check in the
 * square's place, so it reads by shape as well as colour. Never lume: lime belongs to Start a trip.
 * Pre-picked by month; the angler can change it.
 */
export function TargetPicker({ value, onChange }: { value: Target; onChange: (t: Target) => void }) {
  return (
    <div className="target-seg" role="radiogroup" aria-label="Fishing for" data-target-picker>
      {TARGETS.map((t) => {
        const on = t.value === value;
        return (
          <button key={t.value} type="button" role="radio" aria-checked={on} data-target={t.value} className="target-seg-btn" onClick={() => onChange(t.value)}>
            {on ? <Check aria-hidden="true" size={14} strokeWidth={3} className="target-check" /> : <span aria-hidden="true" className="fish-square" style={{ "--fish": fishColor(t.value) } as CSSProperties} />}
            <span className="target-name">{t.label}</span>
          </button>
        );
      })}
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
