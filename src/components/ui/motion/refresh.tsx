"use client";
/**
 * Value refresh (docs/MOTION-SPEC.md, section 3): when a value that is already on screen changes, the old value
 * crossfades to the new over --motion-base and the cell tints with lume-soft, fading back over --motion-attn. The
 * first value just appears. Numbers never count up and never move.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";

/** A counter that goes up each time `value` changes after the first render. 0 means it has not changed yet. */
export function useRefreshed(value: unknown): number {
  const [n, setN] = useState(0);
  const last = useRef(value);
  useEffect(() => {
    if (Object.is(last.current, value)) return;
    last.current = value;
    setN((x) => x + 1);
  }, [value]);
  return n;
}

export function Refresh({ value, children, className = "", as: Tag = "span" }: { value: unknown; children: ReactNode; className?: string; as?: "span" | "div" }) {
  const n = useRefreshed(typeof value === "object" ? JSON.stringify(value) : value);
  return <Tag key={n} className={`${n ? "m-value m-tint " : ""}${className}`.trim()} data-refreshed={n || undefined}>{children}</Tag>;
}
