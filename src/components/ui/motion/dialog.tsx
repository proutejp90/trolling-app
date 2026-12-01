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

/** The contents stay on the page while the exit runs, then leave, so nothing closed can be read or found. */
function usePresent(open: boolean, exit: "base" | "slow"): boolean {
  const [present, setPresent] = useState(open);
  useEffect(() => {
    if (open) { setPresent(true); return; }
    const ms = reducedNow() ? motionMs("base") : motionMs(exit);
    const t = setTimeout(() => setPresent(false), ms);
    return () => clearTimeout(t);
  }, [open, exit]);
  return present;
}

function useNativeDialog(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  // The back button closes an open dialog instead of leaving the screen.
  useEffect(() => {
    if (!open) return;
    history.pushState({ ternDialog: true }, "");
    const onPop = () => onClose();
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      if ((history.state as { ternDialog?: boolean } | null)?.ternDialog) history.back();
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
  const onPointerDown = (e: ReactPointerEvent<HTMLDialogElement>) => {
    // A press on a button inside the handle is left to the button; from 1024px the sheet is a centred card, with no pulling.
    const t = e.target as Element;
    if (!t.closest("[data-sheet-handle]") || t.closest("button") || !ref.current || window.matchMedia("(min-width: 1024px)").matches) return;
    drag.current = { y0: e.clientY, t0: e.timeStamp, y: e.clientY, t: e.timeStamp };
    ref.current.dataset.dragging = "";
    ref.current.setPointerCapture(e.pointerId);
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
    if (dy > el.getBoundingClientRect().height * 0.3 || (dy > 24 && speed > 0.6)) {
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
    <dialog ref={ref} className={`m-sheet ${className}`} {...handlers} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} {...rest}>
      {present ? children : null}
    </dialog>
  );
}
