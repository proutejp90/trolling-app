"use client";
/**
 * Loading (docs/MOTION-SPEC.md, section 3): nothing for the first 300ms; after that a skeleton the shape of the
 * final layout, pulsing between 0.6 and 1 on a 1.2s loop (still under reduced motion). The real content then
 * crossfades in over --motion-base, in the same box, so nothing shifts.
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { motionMs } from "./prefs";

/** True once something has been loading for 300ms. */
export function useLoadingShown(loading: boolean): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!loading) { setShown(false); return; }
    const t = setTimeout(() => setShown(true), motionMs("quiet"));
    return () => clearTimeout(t);
  }, [loading]);
  return shown;
}

/** One skeleton block, decorative: say what is loading in words beside it. Give it the final content's size so the swap does not shift the layout. */
export function Skeleton({ className = "", style }: { className?: string; style?: CSSProperties }) {
  return <span aria-hidden="true" className={`m-skeleton block ${className}`} style={style} />;
}

/** Loading, then content: nothing, then a skeleton, then the content crossfading in. */
export function Loading({ loading, skeleton, children }: { loading: boolean; skeleton: ReactNode; children: ReactNode }) {
  const shown = useLoadingShown(loading);
  if (loading) return shown ? <>{skeleton}</> : null;
  return <div className="m-value">{children}</div>;
}

/**
 * The loading pattern for a block of text or a list: nothing for 300ms, then skeleton lines in its place, with the
 * words (Loading reports…) kept for screen readers. `lines` sets how many rows, `className` the box, so the swap to
 * real content does not shift the layout.
 */
export function LoadingLines({ label, lines = 3, className = "" }: { label: string; lines?: number; className?: string }) {
  const shown = useLoadingShown(true);
  return (
    <div className={`flex flex-col gap-2 ${className}`} aria-busy="true" data-loading>
      <p role="status" className="sr-only">{label}</p>
      {shown ? Array.from({ length: lines }, (_, i) => <Skeleton key={i} className={i === 0 ? "h-5 w-3/4" : i === lines - 1 ? "h-4 w-1/2" : "h-4 w-full"} />) : null}
    </div>
  );
}
