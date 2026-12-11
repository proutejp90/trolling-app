"use client";

import { Sheet } from "@/components/ui/motion";
import { Check, CloudOff, CloudUpload, Mic, MoreHorizontal, Pin, TriangleAlert } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { addNote, type LogState } from "@/lib/trip";
import type { SyncState } from "@/lib/use-log";

type Apply = (step: (s: LogState) => LogState) => void;
const newId = () => crypto.randomUUID();
const stamp = () => new Date().toISOString();

/** The sync word: where the log is, said in words with an icon, never by colour alone. */
export function syncWord(sync: SyncState, waiting: number): string {
  if (sync === "not_stored") return "Not saved";
  if (sync === "synced") return "Synced";
  return `Saved on this phone (${waiting})`;
}
export function SyncWord({ sync, waiting, className = "" }: { sync: SyncState; waiting: number; className?: string }) {
  const offline = typeof navigator !== "undefined" && !navigator.onLine;
  const Icon = sync === "not_stored" ? TriangleAlert : sync === "synced" ? Check : offline ? CloudOff : CloudUpload;
  const tone = sync === "not_stored" ? "text-alert" : sync === "synced" ? "text-ink-2" : "text-warn";
  return <span className={`lg-sync ${tone} ${className}`}><Icon size={16} strokeWidth={2.5} aria-hidden="true" /><span>{syncWord(sync, waiting)}</span></span>;
}

/**
 * The More button and its drawer (a bottom sheet, so nothing on the page moves): 56px rows, a tap on the scrim, the
 * handle or Escape closes it. `note` items are a line of words, not a choice (Signed in as …).
 */
export function MoreMenu({ items, label = "More", title = "More" }: { items: { label: ReactNode; onSelect?: () => void; tone?: "alert"; key: string; note?: boolean }[]; label?: string; title?: string }) {
  const [open, setOpen] = useState(false);
  const menu = useId();
  return (
    <>
      <button type="button" className="lg-more wl-glass-control" aria-label={label} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        <MoreHorizontal size={22} strokeWidth={2.5} aria-hidden="true" />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} className="lg-sheet" aria-label={title}>
        <div className="lg-sheet-in" data-more-sheet>
          <div className="lg-sheet-top" data-sheet-handle><span className="lg-grab" aria-hidden="true" /></div>
          <h2 id={`${menu}-t`} className="text-title-3 m-0">{title}</h2>
          <div role="menu" aria-labelledby={`${menu}-t`} className="lg-drawer-list">
            {items.map((it) => (it.note
              ? <p key={it.key} role="none" className="lg-menu-note">{it.label}</p>
              : <button key={it.key} type="button" role="menuitem" className={`lg-drawer-item${it.tone === "alert" ? " text-alert" : ""}`} onClick={() => { setOpen(false); it.onSelect?.(); }}>{it.label}</button>))}
          </div>
          <button type="button" className="wl-btn wl-glass-control" onClick={() => setOpen(false)}>Close</button>
        </div>
      </Sheet>
    </>
  );
}

/**
 * A water column in miniature: the surface at the top, the break as a dashed sonar line, and the lure as a dot.
 * `max` is the depth at the bottom of the column.
 */
export function MiniColumn({ depth = null, brk = null, max, label }: { depth?: number | null; brk?: number | null; max: number; label?: string }) {
  const H = 40, y = (d: number) => 3 + (Math.min(d, max) / max) * (H - 6);
  return (
    <svg className="lg-mini" viewBox={`0 0 14 ${H}`} width="14" height={H} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <rect x="5" y="1" width="4" height={H - 2} rx="2" fill="var(--glass-track)" />
      {brk !== null ? <line x1="0" x2="14" y1={y(brk)} y2={y(brk)} stroke="var(--sonar)" strokeWidth="2" strokeDasharray="3 2" /> : null}
      {depth !== null ? <circle cx="7" cy={y(depth)} r="3.5" fill="var(--ink)" /> : null}
    </svg>
  );
}

/** A ring that fills clockwise from the top. */
export function Ring({ fraction, size = 40, stroke = 4, tone = "lume", children, label }: { fraction: number; size?: number; stroke?: number; tone?: "lume" | "ink" | "warn"; children?: ReactNode; label?: string }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return (
    <span className="lg-ring" style={{ width: size, height: size }} role={label ? "img" : undefined} aria-label={label}>
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--glass-track)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={tone === "lume" ? "var(--lume)" : tone === "warn" ? "var(--warn)" : "var(--ink-3)"} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={`${c * Math.min(1, Math.max(0, fraction))} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      {children ? <span className="lg-ring-in">{children}</span> : null}
    </span>
  );
}

export interface NoteAbout { key: string; label: string; about: Parameters<typeof addNote>[1]["about"]; pinnable: boolean }

/**
 * The note sheet (docs/LOG-SCREENS.md, 6.2): a bottom sheet over whatever is open. Dragging it down, tapping the
 * dim or Back closes it without saving. The first subject is chosen when it opens; Pin shows only for a subject
 * that can be pinned. The mic button puts the cursor in the text box, so the keyboard's dictation is one tap away.
 */
export function NoteSheet({ open, options, apply, onClose }: { open: boolean; options: NoteAbout[]; apply: Apply; onClose: (saved: boolean) => void }) {
  return (
    <Sheet open={open} onClose={() => onClose(false)} className="lg-sheet" aria-labelledby="note-sheet-title">
      {open ? <NoteSheetBody options={options} apply={apply} onClose={onClose} /> : <span />}
    </Sheet>
  );
}

function NoteSheetBody({ options, apply, onClose }: { options: NoteAbout[]; apply: Apply; onClose: (saved: boolean) => void }) {
  const [body, setBody] = useState("");
  const [key, setKey] = useState(options[0]!.key);
  const [pinned, setPinned] = useState(false);
  const text = useRef<HTMLTextAreaElement>(null);
  const field = useId();
  const chosen = options.find((o) => o.key === key) ?? options[0]!;
  useEffect(() => { text.current?.focus({ preventScroll: true }); }, []);
  const save = () => { apply((s) => addNote(s, { about: chosen.about, body, pinned: pinned && chosen.pinnable }, stamp(), newId)); onClose(true); };
  return (
    <div className="lg-sheet-in">
      <div className="lg-sheet-top" data-sheet-handle>
        <span className="lg-grab" aria-hidden="true" />
        <div className="lg-sheet-head">
          <h2 id="note-sheet-title" className="text-title-2">Note</h2>
          {chosen.pinnable ? (
            <label className="lg-pin">
              <Pin size={16} strokeWidth={2.5} aria-hidden="true" className="text-ember-text" /><span>Pin</span>
              <input type="checkbox" role="switch" className="ai-switch lg-switch-ember" checked={pinned} aria-checked={pinned} aria-describedby={`${field}-pin`} onChange={(e) => setPinned(e.target.checked)} />
            </label>
          ) : null}
        </div>
      </div>
      {chosen.pinnable ? <p id={`${field}-pin`} className="sr-only">Show it with my setups at {chosen.label}.</p> : null}
      <label htmlFor={field} className="sr-only">Your note</label>
      <textarea ref={text} id={field} value={body} onChange={(e) => setBody(e.target.value)} rows={3} maxLength={4000} className="lg-note-text wl-glass-control" placeholder="Type it, or use the microphone on the keyboard." />
      <div role="radiogroup" aria-label="About" className="lg-about">
        {options.map((o) => (
          <button key={o.key} type="button" role="radio" aria-checked={o.key === chosen.key} className={`lg-chip${o.key === chosen.key ? " lg-chip-on" : ""}`} onClick={() => { setKey(o.key); if (!o.pinnable) setPinned(false); }}>{o.label}</button>
        ))}
      </div>
      <div className="lg-sheet-actions">
        <button type="button" className="wl-btn wl-glass-control lg-span-2" aria-label="Dictate" onClick={() => text.current?.focus()}><Mic size={22} strokeWidth={2.5} aria-hidden="true" /></button>
        <button type="button" className="wl-btn wl-btn-primary lg-span-4" disabled={!body.trim()} onClick={save}>Save note</button>
      </div>
    </div>
  );
}
