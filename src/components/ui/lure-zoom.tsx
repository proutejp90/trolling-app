"use client";

import { X } from "lucide-react";
import { useRef, useState } from "react";
import { Chip } from "@/components/ui/chip";
import { LurePicture, type Picture } from "@/components/ui/lure-picture";
import { lookWords } from "@/lib/swatch";

/**
 * A lure's picture that opens large when tapped, so the angler can see the pattern: the photo at
 * its biggest size, or the drawn swatch, with the colour's name, the lure, its colours in words
 * and the photo's credit. A native dialog: Escape, the Close button or a tap outside closes it,
 * and focus goes back to the picture.
 */
export function LureZoom({ picture, name, lure, marks = [], size = 44 }: { picture: Picture; name: string; lure: string; marks?: string[]; size?: number }) {
  const dialog = useRef<HTMLDialogElement>(null);
  // Its contents are built only while it is open, so nothing hidden in it is read or found on the page.
  const [open, setOpen] = useState(false);
  const photo = picture.photo;
  const show = () => { setOpen(true); requestAnimationFrame(() => dialog.current?.showModal()); };
  return (
    <>
      <button type="button" className="lure-zoom-open" aria-label={`See the pattern: ${name}`} aria-haspopup="dialog" onClick={show} data-lure-zoom>
        <LurePicture picture={picture} size={size} />
      </button>
      <dialog
        ref={dialog} className="lure-zoom wl-panel" aria-label={name} onClose={() => setOpen(false)}
        // A tap on the dimmed page around the panel lands on the dialog itself, and closes it.
        onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}
      >
        {open ? <><div className="flex items-center justify-between gap-3 border-b border-border px-4 py-2">
          <h2 className="text-ui text-ink">{name}</h2>
          <button type="button" className="wl-btn wl-btn-ghost -mr-2" onClick={() => dialog.current?.close()}><X aria-hidden="true" size={20} strokeWidth={2.5} /> Close</button>
        </div>
        <div className="flex flex-col gap-3 p-4">
          {photo
            ? <img src={photo.full ?? photo.card} alt={`${name}, ${lure}`} className="lure-zoom-photo" loading="lazy" />
            : <span className="flex justify-center"><LurePicture picture={picture} size={240} /></span>}
          <div className="flex flex-col gap-1">
            <p className="text-ink">{lure}</p>
            <p className="text-small text-ink-2">{lookWords(picture.look)}</p>
            {marks.length ? <span className="mt-1 flex flex-wrap gap-1">{marks.map((m) => <Chip key={m} kind="source">{m}</Chip>)}</span> : null}
          </div>
          <p className="text-small text-ink-3">{photo ? photo.credit ?? "Photo: the app's own." : "No photo yet. Drawn from the colour's record, so it shows the colours, not the exact pattern."}</p>
        </div></> : null}
      </dialog>
    </>
  );
}
