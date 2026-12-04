"use client";

/**
 * Edit rods mid-trip (docs/TRIP-EDIT-RODS.md): the rod drawings and the Rods on this trip sheet. Nothing changes until
 * Done; Cancel, Escape and a tap outside drop the changes.
 */
import Link from "next/link";
import { Plus, Ship, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Sheet } from "@/components/ui/motion";
import { rodIconFor, rodStatus, sheetChanges, type RodKind, type SheetRod } from "@/lib/edit-rods";

/** One small drawing a rod type, in the current colour. */
export function RodIcon({ kind, size = 20 }: { kind: RodKind; size?: number }) {
  const p = { fill: "none", stroke: "currentColor", strokeWidth: 2.25, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" data-rod-icon={kind}>
      <path d="M3 5h10" {...p} />
      {kind === "rigger" ? <><path d="M11 5v13" {...p} /><circle cx="11" cy="19.5" r="2" {...p} /><path d="M15 5l-2 13" {...p} /></> : null}
      {kind === "diver" ? <><path d="M11 5l3 9" {...p} /><circle cx="15.5" cy="17" r="3.5" {...p} /></> : null}
      {kind === "board" ? <><path d="M11 5l6 4" {...p} /><rect x="16" y="8" width="5" height="9" rx="1.5" {...p} /></> : null}
      {kind === "weighted" ? <path d="M11 5c0 6 3 11 10 14" {...p} /> : null}
      {kind === "flat" ? <path d="M11 5c3 1 7 1 10 4" {...p} /> : null}
    </svg>
  );
}

export function EditRodsSheet({ open, rods, now, onCancel, onDone }: {
  open: boolean; rods: SheetRod[]; now: number; onCancel: () => void; onDone: (change: { off: string[]; on: string[] }) => void;
}) {
  return (
    <Sheet open={open} onClose={onCancel} className="lg-sheet lg-sheet-float" aria-labelledby="edit-rods-title" data-edit-rods>
      {open ? <Body rods={rods} now={now} onCancel={onCancel} onDone={onDone} /> : <span />}
    </Sheet>
  );
}

function Body({ rods, now, onCancel, onDone }: { rods: SheetRod[]; now: number; onCancel: () => void; onDone: (change: { off: string[]; on: string[] }) => void }) {
  const [want, setWant] = useState<Record<string, boolean>>({});
  const isOn = (r: SheetRod) => want[r.name] ?? r.on;
  const count = rods.filter(isOn).length;
  return (
    <div className="lg-sheet-in er-in">
      <div className="lg-sheet-top er-head lg-grid" data-sheet-handle>
        <span className="lg-grab lg-span-6" aria-hidden="true" />
        <div className="lg-span-4 min-w-0">
          <h2 id="edit-rods-title" className="text-title-3">Rods on this trip</h2>
          <p className="text-small er-count"><b className="text-lume-text" data-rods-count>{count}</b> of {rods.length} on · <span className="text-ember-text er-yours"><Ship size={14} strokeWidth={2.5} aria-hidden="true" />your boat</span></p>
        </div>
        <button type="button" className="er-cancel lg-span-2 text-ink-2" onClick={onCancel}>Cancel</button>
      </div>
      <div className="er-bar" aria-hidden="true">{rods.map((r) => <i key={r.name} className={isOn(r) ? "on" : undefined} />)}</div>
      <p className="text-small text-ink-2">Turn a rod on to give it a Fish on button. Turning one off pulls it; what you logged on it stays.</p>
      <ul className="er-list lg-card" aria-label="Rods">
        {rods.map((r) => {
          const on = isOn(r);
          const st = rodStatus(r, on, now);
          return (
            <li key={r.name} className="er-row lg-grid" data-rod={r.name}>
              <span className={`er-tile lg-span-1 ${on ? "text-ink-2" : "text-ink-3"}`}><RodIcon kind={rodIconFor(r.name)} /></span>
              <div className="lg-span-4 min-w-0">
                <p className={`er-name ${on ? "text-ink" : "text-ink-2"}`}>{r.name}</p>
                <p className={`text-small er-status text-${st.tone === "lume" ? "lume-text" : st.tone}`} data-status>
                  {st.icon === "warn" ? <TriangleAlert size={14} strokeWidth={2.5} aria-hidden="true" /> : st.icon === "plus" ? <Plus size={14} strokeWidth={2.5} aria-hidden="true" /> : null}
                  {st.text}
                </p>
              </div>
              <label className="er-switch lg-span-1">
                <span className="sr-only">{r.name}</span>
                <input type="checkbox" role="switch" className="ai-switch" checked={on} aria-checked={on} disabled={r.hit}
                  onChange={(e) => setWant((w) => ({ ...w, [r.name]: e.target.checked }))} />
              </label>
            </li>
          );
        })}
      </ul>
      <p className="er-boat text-small text-ink-3">Add or rename rods in <Link href="/boat" className="text-ember-text er-boat-link"><Ship size={14} strokeWidth={2.5} aria-hidden="true" />My boat</Link></p>
      <button type="button" className="wl-btn wl-btn-primary er-done" onClick={() => onDone(sheetChanges(rods, want))}>Done</button>
    </div>
  );
}
