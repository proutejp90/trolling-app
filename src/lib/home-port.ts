"use client";
/**
 * The angler's home port (docs/PORT-MAP-REPORTS.md, 2.1): set from a port page or the map's port sheet, kept on
 * this phone, and on the account once signed in. Home opens on it, and the brief there is for it.
 */
import { useCallback, useEffect, useState } from "react";

const KEY = "fathom.home-port";
const EVENT = "fathom:home-port";

export function readHomePort(): string | null {
  try { return localStorage.getItem(KEY); } catch { return null; }
}

/** The home port's name, and a setter; null clears it. Every hook on the page follows a change. */
export function useHomePort(): [string | null, (name: string | null) => void] {
  const [home, setHome] = useState<string | null>(null);
  useEffect(() => {
    const read = () => setHome(readHomePort());
    read();
    window.addEventListener(EVENT, read);
    window.addEventListener("storage", read);
    return () => { window.removeEventListener(EVENT, read); window.removeEventListener("storage", read); };
  }, []);
  const set = useCallback((name: string | null) => {
    try { if (name) localStorage.setItem(KEY, name); else localStorage.removeItem(KEY); } catch { /* kept for this page only */ }
    setHome(name);
    window.dispatchEvent(new Event(EVENT));
    void syncHomePort(name);
  }, []);
  return [home, set];
}

/** Signed in, the home port is saved on the account too. Signed out, or offline, the phone keeps it. */
async function syncHomePort(name: string | null) {
  try {
    const { accessToken } = await import("@/lib/supabase");
    const token = await accessToken().catch(() => null);
    if (!token) return;
    await fetch("/api/account/choices", { method: "PUT", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify({ home_port: name }) });
  } catch { /* the phone keeps it */ }
}

/** Sets the home port on this phone only: the boat's default port, which the account already holds. */
export function setHomePortHere(name: string) {
  try { if (localStorage.getItem(KEY) === name) return; localStorage.setItem(KEY, name); } catch { return; }
  window.dispatchEvent(new Event(EVENT));
}
