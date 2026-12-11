"use client";

/**
 * Where the trip and its queue live on the phone: IndexedDB, one record per angler, so a
 * closed tab, a dead battery or a day with no signal loses nothing. If the browser refuses
 * IndexedDB (some private modes), localStorage stands in.
 */
import type { Look } from "./swatch";
import { emptyLog, type LogState } from "./trip";

const DB = "trolling-log", STORE = "state";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
const run = async <T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode), req = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
};
const fallbackKey = (key: string) => `${DB}:${key}`;

export async function loadLog(userId: string): Promise<LogState> {
  try {
    const stored = await run<LogState | undefined>("readonly", (s) => s.get(userId));
    if (stored) return { ...emptyLog(), ...stored };
  } catch { /* fall through to localStorage */ }
  try {
    const raw = localStorage.getItem(fallbackKey(userId));
    if (raw) return { ...emptyLog(), ...(JSON.parse(raw) as LogState) };
  } catch { /* nothing stored, or storage is closed to us */ }
  return emptyLog();
}

/** Resolves once the state is on disk. False when the phone would not store it at all. */
export async function saveLog(userId: string, state: LogState): Promise<boolean> {
  try { await run("readwrite", (s) => s.put(state, userId)); return true; } catch { /* try localStorage */ }
  try { localStorage.setItem(fallbackKey(userId), JSON.stringify(state)); return true; } catch { return false; }
}

type CatalogLures = { id: string; lure_type: string; name: string; finishes: { id: string; name: string; look?: Look }[] }[];
/** The log's lists. `walleye` is there only when this angler is offered a walleye port: those ports, and the walleye lures. */
export interface Catalog { ports: string[]; lures: CatalogLures; walleye?: { ports: string[]; lures: CatalogLures } }
const CATALOG_KEY = "catalog";

/** The last catalog this phone fetched, for a day with no signal. */
export function cachedCatalog(): Catalog | null {
  try { const raw = localStorage.getItem(CATALOG_KEY); return raw ? (JSON.parse(raw) as Catalog) : null; } catch { return null; }
}
export async function fetchCatalog(): Promise<Catalog | null> {
  try {
    // Signed in, the request says who is asking: an admin is also offered the ports of a lake in testing.
    let token: string | null = null;
    try { token = await (await import("@/lib/supabase")).accessToken(); } catch { /* signed out, or no sign-in on this build */ }
    const res = await fetch("/api/catalog", token ? { headers: { authorization: `Bearer ${token}` } } : undefined);
    if (!res.ok) return cachedCatalog();
    const catalog = (await res.json()) as Catalog;
    try { localStorage.setItem(CATALOG_KEY, JSON.stringify(catalog)); } catch { /* not remembered */ }
    return catalog;
  } catch { return cachedCatalog(); }
}

/** Forgets this angler's log on this phone: the trip, its queue and the stand-in copy. */
export async function forgetLog(userId: string): Promise<void> {
  try { await run("readwrite", (s) => s.delete(userId)); } catch { /* nothing stored there */ }
  try { localStorage.removeItem(fallbackKey(userId)); } catch { /* storage closed to us */ }
}
