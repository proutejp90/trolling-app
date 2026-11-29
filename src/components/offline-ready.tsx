"use client";

import { useEffect } from "react";

/** Registers the service worker that lets the app open with no signal. Not in development, where it would serve stale code. */
export function OfflineReady() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => { /* the app works without it, only not offline */ });
  }, []);
  return null;
}
