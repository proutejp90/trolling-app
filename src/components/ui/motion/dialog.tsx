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
import { pullCloses, pullStarts } from "@/lib/sheet-pull";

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
    // React lets a dialog's cancel bubble, which the browser does not: a sheet opened inside this one closes alone.
    onCancel: (e: React.SyntheticEvent) => { if (e.target !== e.currentTarget) return; e.preventDefault(); onClose(); },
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
 * The bottom sheet. It follows the finger 1:1; letting go past 30% of its height, or a quick downward flick, closes
 * it; otherwise it returns over --motion-base. Any element marked `data-sheet-handle` drags it with a finger or a mouse.
 * A finger can also pull it down from anywhere else on it, when the content under the finger is at its top and the
 * move is downward (`pullStarts` in src/lib/sheet-pull.ts): a scroll, a swipe across, or a press on a text field is
 * left alone. From 1024px the sheet is a centred card, with no pulling.
 */
export function Sheet({ open, onClose, children, className = "", ...rest }: Props & { onKeyDown?: React.KeyboardEventHandler<HTMLDialogElement> }) {
  const { ref, handlers } = useNativeDialog(open, onClose);
  const present = usePresent(open, "slow");
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  const drag = useRef<{ y0: number; t0: number } | null>(null);
  // A drag ends with a click; that click is not a tap on the scrim.
  const dragged = useRef(false);
  const wide = () => window.matchMedia("(min-width: 1024px)").matches;
  const move = (el: HTMLDialogElement, dy: number) => el.style.setProperty("--m-drag", `${Math.max(0, dy)}px`);
  const release = (el: HTMLDialogElement, dy: number, ms: number) => {
    delete el.dataset.dragging;
    if (pullCloses({ dy, height: el.getBoundingClientRect().height, ms })) {
      // Closing starts from where the finger left it.
      close.current();
      setTimeout(() => el.style.removeProperty("--m-drag"), motionMs("slow"));
      return;
    }
    el.dataset.returning = "";
    el.style.setProperty("--m-drag", "0px");
    setTimeout(() => { delete el.dataset.returning; el.style.removeProperty("--m-drag"); }, motionMs("base"));
  };

  // The handle: pointer events, so a mouse can drag it too. A press on a control inside it is left to the control.
  const onPointerDown = (e: ReactPointerEvent<HTMLDialogElement>) => {
    const t = e.target as Element;
    if (!t.closest("[data-sheet-handle]") || t.closest("button, input, label, select, a") || !ref.current || wide()) return;
    drag.current = { y0: e.clientY, t0: e.timeStamp };
    ref.current.dataset.dragging = "";
    // Captured on the handle, so the click that ends a drag lands on the handle, not on the dialog (the scrim).
    t.closest("[data-sheet-handle]")!.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDialogElement>) => {
    const d = drag.current, el = ref.current;
    if (d && el) move(el, e.clientY - d.y0);
  };
  const onPointerUp = (e: ReactPointerEvent<HTMLDialogElement>) => {
    const d = drag.current, el = ref.current;
    if (!d || !el) return;
    drag.current = null;
    const dy = Math.max(0, e.clientY - d.y0);
    // Only a pointer drag is followed by a click (a cancelled touchmove has none).
    if (dy > 3) dragged.current = true;
    release(el, dy, e.timeStamp - d.t0);
  };

  // Anywhere else: touch events, because only a cancelled touchmove keeps the browser from taking the move as a scroll.
  useEffect(() => {
    const el = ref.current;
    if (!el || !present) return;
    let touch: { x0: number; y0: number; t0: number; target: Element; state: "wait" | "pull" | "leave" } | null = null;
    /** Content between the finger and the sheet that has been scrolled down: the pull is its scroll. */
    const scrolled = (from: Element) => {
      for (let n: Element | null = from; n; n = n.parentElement) {
        if (n.scrollTop > 0) return true;
        if (n === el) return false;
      }
      return false;
    };
    const onStart = (e: TouchEvent) => {
      const t = e.target as Element;
      touch = null;
      if (e.touches.length !== 1 || wide() || t.closest("[data-sheet-handle], input, textarea, select, [contenteditable]")) return;
      const f = e.touches[0];
      if (!f) return;
      touch = { x0: f.clientX, y0: f.clientY, t0: e.timeStamp, target: t, state: "wait" };
    };
    const onMove = (e: TouchEvent) => {
      const f = e.touches[0];
      if (!touch || touch.state === "leave" || !f) return;
      const dx = f.clientX - touch.x0, dy = f.clientY - touch.y0;
      if (touch.state === "wait") {
        const isScrolled = scrolled(touch.target);
        // A downward move on content at its top is taken early, before the browser can claim it as a scroll.
        if (dy > 0 && dy >= Math.abs(dx) && !isScrolled && e.cancelable) e.preventDefault();
        touch.state = pullStarts({ dx, dy, scrolled: isScrolled });
        if (touch.state !== "pull") return;
        // Measured from here, so the sheet does not jump by the slop.
        touch.y0 = f.clientY; touch.t0 = e.timeStamp;
        el.dataset.dragging = "";
      }
      if (e.cancelable) e.preventDefault();
      move(el, f.clientY - touch.y0);
    };
    const onEnd = (e: TouchEvent) => {
      const t = touch;
      touch = null;
      if (!t || t.state !== "pull") return;
      const y = e.changedTouches[0]?.clientY ?? t.y0;
      release(el, Math.max(0, y - t.y0), e.timeStamp - t.t0);
    };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
    };
  }, [present]);
  return (
    <dialog ref={ref} className={`m-sheet ${className}`} {...handlers}
      onClick={(e) => { if (dragged.current) { dragged.current = false; return; } handlers.onClick(e); }}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} {...rest}>
      {present ? children : null}
    </dialog>
  );
}
