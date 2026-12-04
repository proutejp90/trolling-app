"use client";

import { useEffect, useSyncExternalStore } from "react";
import { currentStatus, reportStatus, STATUS_WORD, subscribeStatus, type Status } from "@/lib/status";

const SHAPE: Record<Status, string> = { live: "", model: "model", stale: "warn", failed: "alert", offline: "off" };

/** The light itself: a shape and a word. Round for live, a ring in sonar for the lake model, a rounded square for stale, a diamond for a failed sync, an empty ring for offline. */
export function Light({ status }: { status: Status }) {
  return <span className={`wl-light ${SHAPE[status]}`}><i aria-hidden="true" />{STATUS_WORD[status]}</span>;
}

/**
 * Waterline's StatusLight, in the top bar. One at a time: the most serious state any screen has
 * reported. It watches the phone's connection itself; screens report the rest.
 */
export function StatusLight() {
  const status = useSyncExternalStore(subscribeStatus, currentStatus, () => null);
  useEffect(() => {
    const read = () => reportStatus("network", navigator.onLine ? null : "offline");
    read();
    window.addEventListener("online", read);
    window.addEventListener("offline", read);
    return () => { window.removeEventListener("online", read); window.removeEventListener("offline", read); reportStatus("network", null); };
  }, []);
  // Live, Stale, Sync failed and Offline crossfade into each other (Value refresh, no tint).
  return <span role="status">{status ? <span key={status} className="m-value inline-flex"><Light status={status} /></span> : null}</span>;
}
