"use client";
/**
 * Toast (docs/MOTION-SPEC.md, section 3): rises --shift-2 and fades in over --motion-slow, stays four seconds,
 * pauses while touched or hovered, and fades out over --motion-base.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { motionMs } from "./prefs";

const STAY_MS = 4000;

export function Toast({ children, onDone, className = "", role = "status" }: { children: ReactNode; onDone: () => void; className?: string; role?: "status" | "alert" }) {
  const [leaving, setLeaving] = useState(false);
  const [held, setHeld] = useState(false);
  const left = useRef(STAY_MS);
  useEffect(() => {
    if (held || leaving) return;
    const started = Date.now();
    const t = setTimeout(() => setLeaving(true), left.current);
    return () => { clearTimeout(t); left.current = Math.max(0, left.current - (Date.now() - started)); };
  }, [held, leaving]);
  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(onDone, motionMs("base"));
    return () => clearTimeout(t);
  }, [leaving, onDone]);
  return (
    <div role={role} className={`m-toast ${className}`} data-leaving={leaving ? "" : undefined}
      onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onPointerDown={() => setHeld(true)} onPointerUp={() => setHeld(false)}>
      {children}
    </div>
  );
}
