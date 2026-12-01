"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { clampLabel } from "@/lib/chart-math";

/** The drawn width of a chart, measured, so its SVG is drawn at real pixels and its text is never scaled down. */
export function useWidth<T extends HTMLElement>(fallback = 326): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(fallback);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => { const w = Math.round(el.getBoundingClientRect().width); if (w > 0) setWidth(w); };
    read();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return [ref, width];
}

/**
 * Tap to read: which mark is chosen. One at a time; a second tap on it, a tap anywhere else, or
 * Escape closes it. Arrow keys step through the marks, so nothing here needs a pointer.
 */
export function useTap(count: number) {
  const [at, setAt] = useState<number | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (at === null) return;
    const away = (e: PointerEvent) => { if (root.current && !root.current.contains(e.target as Node)) setAt(null); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [at]);
  const pick = useCallback((i: number) => setAt((now) => (now === i || i < 0 ? null : i)), []);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") { setAt(null); return; }
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step || !count) return;
    e.preventDefault();
    setAt((now) => (now === null ? (step > 0 ? 0 : count - 1) : Math.min(count - 1, Math.max(0, now + step))));
  };
  return { at: at !== null && at < count ? at : null, pick, close: () => setAt(null), root, onKeyDown };
}

/**
 * The tap-to-read label: the exact value, its unit and its time, in a small box over the chart.
 * It is centred on its mark and pushed back inside the chart at either edge. It is announced
 * to a screen reader when it changes.
 */
export function TapLabel({ x, y = 0, width, children }: { /** The mark's position across the chart, in px. */ x: number; /** The label's top, in px. */ y?: number; /** The chart's width. */ width: number; children: ReactNode }) {
  const LABEL = Math.min(200, width);
  return (
    <div role="status" className="viz-tap" style={{ left: clampLabel(x, LABEL, width), top: y, width: LABEL }}>
      {/* Keyed by the mark, so each new reading fades in (the tooltip pattern). */}
      <span key={x}>{children}</span>
    </div>
  );
}

/** What a chart says when nothing is chosen, for a screen reader, and how to read it. */
export const TAP_HINT = "Tap a mark, or use the arrow keys, to read its value.";
