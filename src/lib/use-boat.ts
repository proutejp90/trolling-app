"use client";

import { useEffect, useRef, useState } from "react";
import type { Position } from "./trip";

/**
 * The phone's position and speed over ground while a trip is active, read at the moment of a
 * tap. Nothing is stored or sent except on a pass. If location is refused the log still works.
 */
export function usePosition(active: boolean) {
  const last = useRef<{ where: Position; speed: number | null } | null>(null);
  useEffect(() => {
    if (!active || !("geolocation" in navigator)) return;
    const id = navigator.geolocation.watchPosition(
      (p) => { last.current = { where: { lat: Math.round(p.coords.latitude * 1e5) / 1e5, lon: Math.round(p.coords.longitude * 1e5) / 1e5 }, speed: p.coords.speed }; },
      () => { last.current = null; },
      { enableHighAccuracy: true, maximumAge: 15_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [active]);
  return last;
}

/** Keeps the screen awake during an active trip, where the browser allows it. */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null, gone = false;
    const take = () => { if (document.visibilityState === "visible") navigator.wakeLock.request("screen").then((l) => { if (gone) void l.release(); else lock = l; }).catch(() => { /* low battery or not allowed */ }); };
    take();
    document.addEventListener("visibilitychange", take);
    return () => { gone = true; document.removeEventListener("visibilitychange", take); void lock?.release().catch(() => {}); };
  }, [active]);
}

/** The time now, refreshed every second while something on screen is counting. */
export function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);
  return now;
}
