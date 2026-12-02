"use client";

import { Check } from "lucide-react";
import type { CSSProperties } from "react";
import { fishColor } from "@/lib/fish";
import { PREFS, type Pref } from "@/lib/boat";

const SQUARE: Record<Pref, string> = { salmon: "chinook", steelhead: "steelhead", brown_trout: "brown_trout", lake_trout: "lake_trout" };

/** Four toggles (docs/SETUP-FLOW-SPEC.md, step 3). Each says on or off by its check as well as its edge. */
export function TargetToggles({ value, onChange }: { value: readonly Pref[]; onChange: (next: Pref[]) => void }) {
  return (
    <div className="boat-targets" role="group" aria-label="Targets" data-target-toggles>
      {PREFS.map((p) => {
        const on = value.includes(p.value);
        return (
          <button key={p.value} type="button" aria-pressed={on} className="target-chip wl-glass-control boat-target" data-pref={p.value}
            onClick={() => onChange(on ? value.filter((v) => v !== p.value) : PREFS.map((x) => x.value).filter((v) => v === p.value || value.includes(v)))}>
            {on ? <Check aria-hidden="true" size={14} strokeWidth={3} className="target-check" /> : <span aria-hidden="true" className="fish-square" style={{ "--fish": fishColor(SQUARE[p.value]) ?? "var(--ink-2)" } as CSSProperties} />}
            <span className="target-name">{p.label}</span>
          </button>
        );
      })}
    </div>
  );
}
