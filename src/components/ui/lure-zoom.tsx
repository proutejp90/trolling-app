"use client";

import { X } from "lucide-react";
import { useRef, useState, type PointerEvent } from "react";
import { Chip } from "@/components/ui/chip";
import { LurePicture, type Picture } from "@/components/ui/lure-picture";
import { lookChips } from "@/lib/swatch";
import { DESK_QUERY } from "@/lib/use-desk";

/** How far, in px, the sheet has to be pulled down before letting go closes it. */
const SWIPE_CLOSE_PX = 96;

/**
 * A lure's picture that opens large when tapped, so the angler can see the pattern (docs/LURE-SHEET.md).
 * On a phone it is a bottom sheet: a grabber, the name, the photo (or the drawn swatch), the lure, its colours
 * as swatch chips, its finishes and the photo's credit. Pull it down, press Escape, tap Close or tap outside to
 * close it, and focus goes back to the picture. From 1024px wide the same contents sit in a centred card.
 */
export function LureZoom({ picture, name, lure, marks = [], kicker, size = 44 }: {
  picture: Picture; name: string; lure: string; marks?: string[];
  /** A short line over the name, such as "Body bait · top pick". */ kicker?: string; size?: number;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  // Its contents are built only while it is open, so nothing hidden in it is read or found on the page.
  const [open, setOpen] = useState(false);
  const [drag, setDrag] = useState(0);
  const start = useRef<number | null>(null);
  const pulled = useRef(0);
  const photo = picture.photo;
  const colours = lookChips(picture.look);
  const show = () => { setOpen(true); setDrag(0); requestAnimationFrame(() => dialog.current?.showModal()); };
  const close = () => dialog.current?.close();
  // Pulling the sheet down from its top strip moves it with the finger; far enough, and letting go closes it.
  // A press on a button (Close) is left to the button, and there is no pulling from 1024px, where it is a centred card.
  const down = (e: PointerEvent) => {
    if ((e.target as Element).closest("button") || window.matchMedia(DESK_QUERY).matches) return;
    start.current = e.clientY; (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  };
  const move = (e: PointerEvent) => { if (start.current === null) return; pulled.current = Math.max(0, e.clientY - start.current); setDrag(pulled.current); };
  const up = () => { if (start.current === null) return; start.current = null; const far = pulled.current > SWIPE_CLOSE_PX; pulled.current = 0; setDrag(0); if (far) close(); };
  return (
    <>
      <button type="button" className="lure-zoom-open" aria-label={`See the pattern: ${name}`} aria-haspopup="dialog" onClick={show} data-lure-zoom>
        <LurePicture picture={picture} size={size} />
      </button>
      <dialog
        ref={dialog} className="lure-zoom" aria-label={name} onClose={() => { setOpen(false); setDrag(0); }}
        style={drag ? { transform: `translateY(${drag}px)`, transition: "none" } : undefined}
        // A tap on the dimmed page around the sheet lands on the dialog itself, and closes it.
        onClick={(e) => { if (e.target === e.currentTarget) close(); }}
      >
        {open ? <>
          <div className="lure-zoom-top" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} data-lure-zoom-handle>
            <span className="lure-zoom-grab" aria-hidden="true" />
            <div className="lure-zoom-head">
              <div className="min-w-0">
                {kicker ? <p className="wl-label">{kicker}</p> : null}
                <h2 className="lure-zoom-title">{name}</h2>
              </div>
              <button type="button" className="lure-zoom-close wl-glass-control" aria-label="Close" onClick={close}><X aria-hidden="true" size={20} strokeWidth={2.5} /></button>
            </div>
          </div>
          <div className="lure-zoom-pic">
            {photo
              ? <img src={photo.full ?? photo.card} alt={`${name}, ${lure}`} className="lure-zoom-photo" loading="lazy" />
              : <span className="lure-zoom-drawn"><span className="wl-chip wl-glass-control lure-zoom-drawn-tag">Drawn, no photo yet</span><LurePicture picture={picture} size={200} /></span>}
          </div>
          <div className="lure-zoom-body">
            <p className="text-ink">{lure}</p>
            {colours.length ? (
              <ul className="lure-zoom-colours" aria-label="Colours">
                {colours.map((c) => <li key={c.label} className="lure-zoom-colour"><span className="lure-zoom-sw" style={{ background: c.color }} aria-hidden="true" />{c.label}</li>)}
              </ul>
            ) : <p className="text-small text-ink-2">Colour not confirmed yet.</p>}
            {marks.length ? <span className="flex flex-wrap gap-2">{marks.map((m) => <Chip key={m} kind="source">{m}</Chip>)}</span> : null}
            <div className="lure-zoom-foot">
              <p className="text-small text-ink-2">{photo ? photo.credit ?? "Photo: the app's own." : "Drawn from the colour's record. It shows the colours, not the exact pattern."}</p>
              <p className="lure-zoom-hint text-small text-ink-3" aria-hidden="true">Swipe down to close</p>
            </div>
          </div>
        </> : null}
      </dialog>
    </>
  );
}
