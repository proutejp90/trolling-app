"use client";
/**
 * Open and close, with motion (docs/HOME-REFINE.md, transitions). The content grows from nothing and fades in
 * on open, and shrinks and fades on close, then leaves the page: closed content is never rendered, or is
 * `hidden`, as before, so nothing closed can be read or tabbed to. With reduced motion it is instant.
 */
import { useEffect, useState, type ReactNode } from "react";

export const REVEAL_MS = 220;
const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Whether the content is on the page (`mounted`) and whether it is drawn open (`shown`), one frame apart on open and REVEAL_MS apart on close. */
export function useReveal(open: boolean, ms = REVEAL_MS): { mounted: boolean; shown: boolean } {
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(open);
  useEffect(() => {
    if (open) {
      setMounted(true);
      if (reduced()) { setShown(true); return; }
      let inner = 0;
      const outer = requestAnimationFrame(() => { inner = requestAnimationFrame(() => setShown(true)); });
      return () => { cancelAnimationFrame(outer); cancelAnimationFrame(inner); };
    }
    setShown(false);
    if (reduced()) { setMounted(false); return; }
    const t = setTimeout(() => setMounted(false), ms);
    return () => clearTimeout(t);
  }, [open, ms]);
  return { mounted, shown };
}

/**
 * The wrapper. `keep` keeps the children on the page while closed, with `hidden` (for content the screen
 * holds state in, such as a collapsible panel's body); otherwise they are rendered only while open or closing.
 */
export function Reveal({ open, children, id, className = "", keep = false }: { open: boolean; children: ReactNode; id?: string; className?: string; keep?: boolean }) {
  const { mounted, shown } = useReveal(open);
  if (!mounted && !keep) return null;
  return (
    <div id={id} className={`wl-reveal ${className}`} data-open={shown ? "" : undefined} hidden={!mounted}>
      <div className="wl-reveal-inner">{children}</div>
    </div>
  );
}
