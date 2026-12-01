"use client";
/**
 * Mounts and unmounts its child with an enter and an exit pattern (docs/MOTION-SPEC.md, sections 3 and 5). It uses
 * Framer Motion, the one place besides ScreenTransition that may, so an element can animate out before it leaves.
 * Every number is a token: durations, curves and shifts are read from the CSS, so reduced motion applies here too.
 */
import { AnimatePresence, motion } from "framer-motion";
import type { ReactNode } from "react";
import { curve, motionMs, scaleToken, shiftPx } from "./prefs";

export type PresencePattern = "fade" | "rise" | "pop" | "toast" | "panel";

function variants(p: PresencePattern) {
  const s = (ms: number) => ms / 1000;
  const enter = { duration: s(motionMs(p === "fade" || p === "pop" ? "base" : "slow")), ease: curve("enter") };
  const exit = { duration: s(motionMs(p === "pop" ? "fast" : "base")), ease: curve("exit") };
  const from = p === "rise" ? { y: shiftPx(1) } : p === "toast" ? { y: shiftPx(2) } : p === "panel" ? { x: shiftPx(3) } : p === "pop" ? { scale: scaleToken("enter") } : {};
  return {
    initial: { opacity: 0, ...from },
    animate: { opacity: 1, x: 0, y: 0, scale: 1, transition: enter },
    // Exits are a fade only (the spec's menus, toasts and dialogs), except a side panel, which slides back out.
    exit: { opacity: 0, ...(p === "panel" ? { x: shiftPx(3) } : {}), transition: exit },
  };
}

export function Presence({ show, pattern = "fade", children, className, id, onExited }: {
  show: boolean; pattern?: PresencePattern; children: ReactNode; className?: string; id?: string; onExited?: () => void;
}) {
  const v = typeof window === "undefined" ? undefined : variants(pattern);
  return (
    <AnimatePresence initial={false} onExitComplete={onExited}>
      {show ? <motion.div key="presence" id={id} className={className} {...v}>{children}</motion.div> : null}
    </AnimatePresence>
  );
}
