"use client";
/**
 * Motion preferences (docs/MOTION-SPEC.md, sections 6 and Open questions 3 and 4). Reduced motion comes from the
 * phone's setting or from the app's own Reduce motion switch, kept on this device. The switch sets
 * data-motion="reduce" on the root, which the tokens read. Durations and curves for JavaScript are read from the
 * same tokens, so a timer can never disagree with the CSS.
 */
import { useEffect, useState } from "react";

import { MOTION_KEY } from "./classes";
const EVENT = "tern:motion";

/** The angler's own switch: true when they turned Reduce motion on in the app. */
export function storedReduce(): boolean {
  try { return localStorage.getItem(MOTION_KEY) === "reduce"; } catch { return false; }
}
/** Whether motion is reduced right now, by the switch or by the phone. */
export function reducedNow(): boolean {
  if (typeof window === "undefined") return false;
  return document.documentElement.dataset.motion === "reduce" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** The switch: on, off, and kept on this device. Every hook sees a change at once. */
export function useReduceMotion(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(false);
  useEffect(() => {
    setOn(storedReduce());
    const sync = () => setOn(storedReduce());
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, []);
  const set = (next: boolean) => {
    try { if (next) localStorage.setItem(MOTION_KEY, "reduce"); else localStorage.removeItem(MOTION_KEY); } catch { /* private mode: lasts for this page */ }
    if (next) document.documentElement.dataset.motion = "reduce"; else delete document.documentElement.dataset.motion;
    setOn(next);
    window.dispatchEvent(new Event(EVENT));
  };
  return [on, set];
}

/** Whether motion is reduced, as a hook that follows both the phone and the switch. */
export function useReduced(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(reducedNow());
    sync();
    mq.addEventListener("change", sync);
    window.addEventListener(EVENT, sync);
    return () => { mq.removeEventListener("change", sync); window.removeEventListener(EVENT, sync); };
  }, []);
  return reduced;
}

/** A duration token in milliseconds, as the CSS has it now (so reduced motion shortens it here too). */
export type Duration = "fast" | "base" | "slow" | "max" | "attn" | "height" | "height-close" | "quiet";
export function motionMs(name: Duration): number {
  if (typeof window === "undefined") return 0;
  const v = getComputedStyle(document.documentElement).getPropertyValue(`--motion-${name}`).trim();
  const n = parseFloat(v);
  return Number.isFinite(n) ? (v.endsWith("ms") ? n : n * 1000) : 0;
}
/** A length token (--shift-1 to --shift-3) in pixels. */
export function shiftPx(n: 1 | 2 | 3): number {
  if (typeof window === "undefined") return 0;
  return parseFloat(getComputedStyle(document.documentElement).getPropertyValue(`--shift-${n}`)) || 0;
}
/** --scale-enter or --scale-press as a number (1 under reduced motion). */
export function scaleToken(name: "enter" | "press"): number {
  if (typeof window === "undefined") return 1;
  return parseFloat(getComputedStyle(document.documentElement).getPropertyValue(`--scale-${name}`)) || 1;
}
/** An easing token as the four numbers of its cubic-bezier, for Framer Motion. */
export function curve(name: "standard" | "enter" | "exit"): [number, number, number, number] {
  const fallback: Record<string, [number, number, number, number]> = { standard: [0.25, 0.1, 0.25, 1], enter: [0.16, 1, 0.3, 1], exit: [0.4, 0, 1, 1] };
  if (typeof window === "undefined") return fallback[name]!;
  const m = /cubic-bezier\(([^)]+)\)/.exec(getComputedStyle(document.documentElement).getPropertyValue(`--ease-${name}`));
  const nums = m?.[1]!.split(",").map(Number);
  return nums && nums.length === 4 && nums.every(Number.isFinite) ? (nums as [number, number, number, number]) : fallback[name]!;
}

/**
 * A short vibration on the two moments the owner chose (Open questions 4): a catch logged, and voice starting.
 * Only where the phone supports it; never more than these two.
 */
export function haptic(moment: "catch" | "voice"): void {
  try { if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate(moment === "catch" ? 20 : 12); } catch { /* not supported */ }
}
