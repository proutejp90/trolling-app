"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";
import { fishColor } from "@/lib/fish";
import { DNR_CREDIT } from "@/lib/sources";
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

/**
 * What the DNR's charter logs say about the fish shown (docs/CHARTER-MONTHS.md): why it was pre-picked, or a fish the
 * boats caught more of. With the DNR's credit and the rates named as Waypoint's own, as the DNR asked.
 */
export function TargetNote({ line }: { line: string | null | undefined }) {
  if (!line) return null;
  return (
    <div className="target-note" data-target-line>
      <p className="m-0 text-small text-ink-2">{line}</p>
      <p className="m-0 text-small text-ink-2">{DNR_CREDIT} The rates are Waypoint&apos;s calculation. <Link href="/sources" className="inline-flex h-touch items-center text-lume-text underline underline-offset-2" data-sources-link>About this data</Link></p>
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
