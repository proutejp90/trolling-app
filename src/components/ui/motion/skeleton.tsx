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

/** One skeleton block. Give it the final content's size so the swap does not shift the layout. */
export function Skeleton({ className = "", style, label = "Loading" }: { className?: string; style?: CSSProperties; label?: string }) {
  return <span role="status" aria-label={label} className={`m-skeleton block ${className}`} style={style} />;
}

/** Loading, then content: nothing, then a skeleton, then the content crossfading in. */
export function Loading({ loading, skeleton, children }: { loading: boolean; skeleton: ReactNode; children: ReactNode }) {
  const shown = useLoadingShown(loading);
  if (loading) return shown ? <>{skeleton}</> : null;
  return <div className="m-value">{children}</div>;
}
