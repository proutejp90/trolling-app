"use client";
/**
 * Screen changes (docs/MOTION-SPEC.md, section 3), driven by the direction of travel: going deeper, the new screen
 * fades in and slides from the right by --shift-3 over --motion-slow while the old fades out over --motion-fast;
 * going back is mirrored; switching top-level tabs is a crossfade over --motion-base with no slide. Setup steps
 * use the same forward and back. Framer Motion carries the old screen out while the new comes in.
 */
import { AnimatePresence, motion, useIsPresent } from "framer-motion";
import type { ReactNode } from "react";

/** The leaving screen is inert while it fades: it takes no taps or focus, and screen readers skip it. */
function Screen({ id, dir, from, children, className }: { id: string; dir: Direction; from: number; children: ReactNode; className?: string }) {
  const present = useIsPresent();
  const s = (ms: number) => ms / 1000;
  return (
    <motion.div
      className={className} data-screen={id} data-dir={dir} data-exiting={present ? undefined : ""} inert={!present || undefined}
      initial={{ opacity: 0, x: from }}
      animate={{ opacity: 1, x: 0, transition: { duration: s(motionMs(dir === "tab" ? "base" : "slow")), ease: curve(dir === "tab" ? "standard" : "enter") } }}
      exit={{ opacity: 0, transition: { duration: s(motionMs(dir === "tab" ? "base" : "fast")), ease: curve("exit") } }}
    >
      {children}
    </motion.div>
  );
}
import { curve, motionMs, shiftPx } from "./prefs";

export type Direction = "forward" | "back" | "tab";

export function ScreenTransition({ id, dir, children, className }: { id: string; dir: Direction; children: ReactNode; className?: string }) {
  const x = typeof window === "undefined" ? 0 : shiftPx(3);
  const from = dir === "forward" ? x : dir === "back" ? -x : 0;
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <Screen key={id} id={id} dir={dir} from={from} className={className}>{children}</Screen>
    </AnimatePresence>
  );
}
