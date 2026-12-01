"use client";
/**
 * The app's motion context: Framer Motion follows the same reduced-motion choice as the CSS (it then drops every
 * transform and keeps fades), and loops pause while the tab is hidden (docs/MOTION-SPEC.md, section 7).
 */
import { MotionConfig } from "framer-motion";
import { useEffect, type ReactNode } from "react";
import { useReduced } from "./prefs";

export function MotionRoot({ children }: { children: ReactNode }) {
  const reduced = useReduced();
  useEffect(() => {
    const sync = () => { if (document.visibilityState === "hidden") document.documentElement.dataset.hiddenTab = ""; else delete document.documentElement.dataset.hiddenTab; };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);
  return <MotionConfig reducedMotion={reduced ? "always" : "user"}>{children}</MotionConfig>;
}
