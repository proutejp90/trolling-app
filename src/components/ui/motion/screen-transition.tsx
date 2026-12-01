"use client";
/**
 * Screen changes (docs/MOTION-SPEC.md, section 3), driven by the direction of travel: going deeper, the new screen
 * fades in and slides from the right by --shift-3 over --motion-slow; going back is mirrored; switching top-level
 * tabs is a crossfade over --motion-base with no slide. Setup steps use the same forward and back.
 *
 * CSS only, keyed by the screen: the old screen leaves at once rather than fading out over --motion-fast. A leaving
 * screen kept on the page could be stuck there, read twice or focused (DECISIONS.md, Motion).
 */
import { useEffect, useRef, type ReactNode } from "react";

export type Direction = "forward" | "back" | "tab";

export function ScreenTransition({ id, dir, children, className = "" }: { id: string; dir: Direction; children: ReactNode; className?: string }) {
  // The first screen is the page's first load, which <main> already brings in: only later changes move.
  const changed = useRef(false);
  const firstId = useRef(id);
  useEffect(() => { if (id !== firstId.current) changed.current = true; }, [id]);
  const moving = changed.current || id !== firstId.current;
  return <div key={id} className={`m-screen ${className}`.trim()} data-screen={id} data-dir={moving ? dir : undefined}>{children}</div>;
}
