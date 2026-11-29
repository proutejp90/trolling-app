"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * Which sections of a screen are open. The choice is kept for the session, so going back to the
 * result and returning finds them as they were left. A phone that will not store it still works:
 * the sections simply start at their defaults each time.
 */
export function useSections<K extends string>(key: string, defaults: Record<K, boolean>) {
  const [open, setOpen] = useState(defaults);
  // Read after the first paint, so the server's markup and the phone's agree.
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? "null") as Partial<Record<K, boolean>> | null;
      if (saved && typeof saved === "object") setOpen((now) => ({ ...now, ...Object.fromEntries(Object.entries(saved).filter(([k, v]) => k in now && typeof v === "boolean")) }));
    } catch { /* not remembered */ }
  }, [key]);
  const keep = useCallback((next: Record<K, boolean>) => {
    try { sessionStorage.setItem(key, JSON.stringify(next)); } catch { /* not remembered */ }
    return next;
  }, [key]);
  const toggle = useCallback((id: K) => setOpen((now) => keep({ ...now, [id]: !now[id] })), [keep]);
  const setAll = useCallback((value: boolean) => setOpen((now) => keep(Object.fromEntries(Object.keys(now).map((k) => [k, value])) as Record<K, boolean>)), [keep]);
  return { open, toggle, setAll };
}
