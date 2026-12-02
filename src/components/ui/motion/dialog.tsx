"use client";
/**
 * Modal dialog and bottom sheet (docs/MOTION-SPEC.md, section 3), on the native <dialog>: the browser traps focus,
 * closes on Escape and gives focus back to the trigger. The patterns are in motion.css: the dialog fades and rises
 * --shift-1 over --motion-slow and leaves over --motion-base; a sheet slides up from the bottom edge over
 * --motion-max and down over --motion-slow. A tap on the scrim closes either. Every way of closing (Escape, the
 * scrim, a button, the back button) goes through `onClose`, so each one gets the exit animation.
 */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { motionMs, reducedNow } from "./prefs";

type Props = {
  open: boolean; onClose: () => void; children: ReactNode; className?: string;
  "aria-labelledby"?: string; "aria-label"?: string; id?: string;
};

/** The contents are on the page from the render that opens it, and stay while the exit runs, then leave. */
function usePresent(open: boolean, exit: "base" | "slow"): boolean {
  const [closing, setClosing] = useState(false);
  const was = useRef(open);
  useEffect(() => {
    if (open) { was.current = true; setClosing(false); return; }
    if (!was.current) return;
    was.current = false;
    setClosing(true);
    const t = setTimeout(() => setClosing(false), reducedNow() ? motionMs("base") : motionMs(exit));
    return () => clearTimeout(t);
  }, [open, exit]);
  return open || closing;
}

/** Steps back the app took itself, to take a closed dialog's history entry off; their popstate is not a close. */
let ownBacks = 0;
if (typeof window !== "undefined") window.addEventListener("popstate", () => { if (ownBacks > 0 && !document.querySelector("dialog[open]")) ownBacks--; });

function useNativeDialog(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  // The back button closes an open dialog instead of leaving the screen. Closing it another way takes its history entry
  // back off; that step back arrives a moment later, and must not close a dialog opened again in the meantime.
  useEffect(() => {
    if (!open) return;
    history.pushState({ ternDialog: true }, "");
    const onPop = () => { if (ownBacks > 0) { ownBacks--; return; } onClose(); };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      if ((history.state as { ternDialog?: boolean } | null)?.ternDialog) { ownBacks++; history.back(); }
    };
    // onClose is the latest closer; the history entry belongs to this opening.
  }, [open]);
  const handlers = {
    onCancel: (e: React.SyntheticEvent) => { e.preventDefault(); onClose(); },
    // A tap on the scrim lands on the dialog element itself, outside its content box.
    onClick: (e: React.MouseEvent<HTMLDialogElement>) => { if (e.target === e.currentTarget) onClose(); },
  };
  return { ref, handlers };
}

export function Dialog({ open, onClose, children, className = "", ...rest }: Props) {
  const { ref, handlers } = useNativeDialog(open, onClose);
  const present = usePresent(open, "base");
  return <dialog ref={ref} className={className} {...handlers} {...rest}>{present ? children : null}</dialog>;
}

/**
 * The bottom sheet. Any element inside marked `data-sheet-handle` drags it: the sheet follows the finger 1:1;
 * letting go past 30% of its height, or a quick downward flick, closes it; otherwise it returns over --motion-base.
 */
export function Sheet({ open, onClose, children, className = "", ...rest }: Props & { onKeyDown?: React.KeyboardEventHandler<HTMLDialogElement> }) {
  const { ref, handlers } = useNativeDialog(open, onClose);
  const present = usePresent(open, "slow");
  const drag = useRef<{ y0: number; t0: number; y: number; t: number } | null>(null);
  // A drag ends with a click; that click is not a tap on the scrim.
  const dragged = useRef(false);
  const onPointerDown = (e: ReactPointerEvent<HTMLDialogElement>) => {
    // A press on a control inside the handle (a button, a switch) is left to it; from 1024px the sheet is a centred card, with no pulling.
    const t = e.target as Element;
    if (!t.closest("[data-sheet-handle]") || t.closest("button, input, label, select, a") || !ref.current || window.matchMedia("(min-width: 1024px)").matches) return;
    drag.current = { y0: e.clientY, t0: e.timeStamp, y: e.clientY, t: e.timeStamp };
    ref.current.dataset.dragging = "";
    // Captured on the handle, so the click that ends a drag lands on the handle, not on the dialog (the scrim).
    t.closest("[data-sheet-handle]")!.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDialogElement>) => {
    const d = drag.current, el = ref.current;
    if (!d || !el) return;
    d.y = e.clientY; d.t = e.timeStamp;
    el.style.setProperty("--m-drag", `${Math.max(0, e.clientY - d.y0)}px`);
  };
  const onPointerUp = (e: ReactPointerEvent<HTMLDialogElement>) => {
    const d = drag.current, el = ref.current;
    if (!d || !el) return;
    drag.current = null;
    delete el.dataset.dragging;
    const dy = Math.max(0, e.clientY - d.y0), speed = dy / Math.max(1, e.timeStamp - d.t0);
    if (dy > 3) dragged.current = true;
    // Past 30% of its height, or a quick downward flick of a real distance (a short nudge settles back).
    if (dy > el.getBoundingClientRect().height * 0.3 || (dy >= 64 && speed > 0.6)) {
      // Closing starts from where the finger left it.
      onClose();
      setTimeout(() => el.style.removeProperty("--m-drag"), motionMs("slow"));
      return;
    }
    el.dataset.returning = "";
    el.style.setProperty("--m-drag", "0px");
    setTimeout(() => { delete el.dataset.returning; el.style.removeProperty("--m-drag"); }, motionMs("base"));
  };
  return (
    <dialog ref={ref} className={`m-sheet ${className}`} {...handlers}
      onClick={(e) => { if (dragged.current) { dragged.current = false; return; } handlers.onClick(e); }}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} {...rest}>
      {present ? children : null}
    </dialog>
  );
}
