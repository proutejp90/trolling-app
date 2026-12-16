"use client";

import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useRef, useState, type PointerEvent } from "react";
import { Sheet } from "@/components/ui/motion";
import { LurePicture, type Picture } from "@/components/ui/lure-picture";
import { lookChips } from "@/lib/swatch";

/** How far, in px, a sideways swipe on the picture has to go to step to the next or previous lure. */
const SWIPE_STEP_PX = 56;

/** One lure the sheet can show. */
export interface ZoomItem { picture: Picture; name: string; lure: string; marks?: string[]; kicker?: string }

/**
 * A lure's picture that opens large when tapped, so the angler can see the pattern (docs/LURE-SHEET.md).
 * On a phone it is a bottom sheet: a grabber, the name, one picture well (the photo or the drawn swatch, with its
 * source, the count and the step buttons on it), then the lure, its colours and its marks as three plain lines. Pull it down, press Escape, tap Close or tap outside to
 * close it, and focus goes back to the picture. With the spread passed in, it steps through every lure: swipe the picture
 * sideways, or use Previous and Next (or the arrow keys). From 1024px wide the same contents sit in a centred card.
 */
export function LureZoom({ picture, name, lure, marks = [], kicker, size = 44, spread, at = 0 }: {
  picture: Picture; name: string; lure: string; marks?: string[];
  /** A short line over the name, such as "Body bait · top pick". */ kicker?: string; size?: number;
  /** Every lure in the spread, in order. With two or more, the sheet steps through them; `at` is this lure's place. */ spread?: ZoomItem[]; at?: number;
}) {
  // The sheet (src/components/ui/motion): its contents are built only while it is open or closing.
  const [open, setOpen] = useState(false);
  const items: ZoomItem[] = spread && spread.length > 1 ? spread : [{ picture, name, lure, marks, kicker }];
  const [i, setI] = useState(0);
  const item = items[Math.min(i, items.length - 1)]!;
  const many = items.length > 1;
  const photo = item.picture.photo;
  const colours = lookChips(item.picture.look);
  const show = () => { setI(spread && spread.length > 1 ? at : 0); setOpen(true); };
  const step = (by: number) => setI((n) => Math.max(0, Math.min(items.length - 1, n + by)));
  // A sideways swipe on the picture steps to the next or previous lure.
  const sx = useRef<number | null>(null);
  const picDown = (e: PointerEvent) => { if (many) sx.current = e.clientX; };
  const picUp = (e: PointerEvent) => { if (sx.current === null) return; const dx = e.clientX - sx.current; sx.current = null; if (Math.abs(dx) > SWIPE_STEP_PX) step(dx < 0 ? 1 : -1); };
  const close = () => setOpen(false);
  return (
    <>
      <button type="button" className="lure-zoom-open" aria-label={`See the pattern: ${name}`} aria-haspopup="dialog" onClick={show} data-lure-zoom>
        <LurePicture picture={picture} size={size} />
      </button>
      <Sheet
        open={open} onClose={close} className="lure-zoom" aria-label={item.name}
        // The left and right arrow keys step through the spread.
        onKeyDown={(e) => { if (!many) return; if (e.key === "ArrowRight") { e.preventDefault(); step(1); } else if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); } }}
      >
        <>
          <div className="lure-zoom-top" data-sheet-handle data-lure-zoom-handle>
            <span className="lure-zoom-grab" aria-hidden="true" />
            <div className="lure-zoom-head">
              <div className="min-w-0">
                {item.kicker ? <p className="wl-label">{item.kicker}</p> : null}
                <h2 className="lure-zoom-title" aria-live="polite">{item.name}</h2>
              </div>
              <button type="button" className="lure-zoom-close wl-glass-control" aria-label="Close" onClick={close}><X aria-hidden="true" size={20} strokeWidth={2.5} /></button>
            </div>
          </div>
          {/* Drawer A (docs/LURE-SHEET.md, 2026-12-15): one picture well on a neutral ground, with what it is and how to step
              written on it; then the lure, its colours and its marks as three plain lines. */}
          <div className="lure-zoom-pic" data-photo={photo ? "" : undefined} onPointerDown={picDown} onPointerUp={picUp} onPointerCancel={() => { sx.current = null; }} data-lure-zoom-pic>
            {photo
              ? <img key={item.name} src={photo.full ?? photo.card} alt={`${item.name}, ${item.lure}`} className="lure-zoom-photo m-img" loading="lazy" draggable={false} onLoad={(e) => { e.currentTarget.dataset.loaded = ""; }} />
              : <span className="lure-zoom-drawn"><LurePicture key={item.name} picture={item.picture} size={160} /></span>}
            <span className="lure-zoom-source">{photo ? photo.credit ?? "Photo: the app's own." : "Drawn from the color record, not the exact pattern"}</span>
            {many ? (
              <>
                <button type="button" className="lure-zoom-step lure-zoom-prev wl-glass-control" aria-label="Previous lure" disabled={i === 0} onClick={() => step(-1)}><ChevronLeft aria-hidden="true" size={20} strokeWidth={2.5} /></button>
                <span className="lure-zoom-count" aria-live="polite">{i + 1} of {items.length} in your spread</span>
                <button type="button" className="lure-zoom-step lure-zoom-next wl-glass-control" aria-label="Next lure" disabled={i === items.length - 1} onClick={() => step(1)}><ChevronRight aria-hidden="true" size={20} strokeWidth={2.5} /></button>
              </>
            ) : null}
          </div>
          <div className="lure-zoom-body">
            <dl className="lure-zoom-facts">
              <dt>Lure</dt><dd>{item.lure}</dd>
              <dt>Colors</dt>
              <dd>
                {colours.length ? (
                  <ul className="lure-zoom-colours" aria-label="Colors">
                    {colours.map((c) => <li key={c.label} className="lure-zoom-colour"><span className="lure-zoom-sw" style={{ background: c.color }} aria-hidden="true" />{c.label}</li>)}
                  </ul>
                ) : <span className="text-ink-2">Not confirmed yet</span>}
              </dd>
              {item.marks?.length ? <><dt>Marks</dt><dd>{item.marks.join(" · ")}</dd></> : null}
            </dl>
            <p className="lure-zoom-hint text-small text-ink-3" aria-hidden="true">{many ? "Swipe the picture for the next lure" : "Swipe down to close"}</p>
          </div>
        </>
      </Sheet>
    </>
  );
}
