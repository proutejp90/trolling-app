"use client";
/**
 * The offers for the lures on screen (docs/PRICES.md, phase C), asked from the app's own `/api/prices/offers` and kept
 * for the visit. The whole spread is asked for in one request when the result is drawn, so a chip and the Where to buy
 * panel read the same answer. The phone never calls a store.
 */
import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { LureOffers } from "@/server/prices/offers-data";
import type { DayLow } from "@/server/prices/offers";

/** Loading, the lure's offers (null when it has no confirmed listing), or a failed ask. */
export type OffersState = { status: "loading" } | { status: "ready"; lure: LureOffers | null } | { status: "error" };

const known = new Map<string, LureOffers | null>();
const failed = new Set<string>();
const asking = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;
const changed = () => { version++; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

function ask(keys: string[]) {
  const need = [...new Set(keys)].filter((k) => !known.has(k) && !asking.has(k) && !failed.has(k));
  if (!need.length) return;
  need.forEach((k) => asking.add(k));
  fetch(`/api/prices/offers?lures=${encodeURIComponent(need.join(","))}`)
    .then(async (r) => { if (!r.ok) throw new Error(String(r.status)); return (await r.json()) as { lures: Record<string, LureOffers> }; })
    .then((b) => { for (const k of need) known.set(k, b.lures[k] ?? null); })
    .catch(() => { for (const k of need) failed.add(k); })
    .finally(() => { need.forEach((k) => asking.delete(k)); changed(); });
}

/** Asks for these lures' offers once, and reads any lure's state. `retry` asks again for the ones that failed. */
export function useOffers(keys: readonly string[]): { of: (key: string) => OffersState; retry: () => void } {
  useSyncExternalStore(subscribe, () => version, () => 0);
  const joined = keys.join(",");
  useEffect(() => { if (joined) ask(joined.split(",")); }, [joined]);
  const of = useCallback((key: string): OffersState => (known.has(key) ? { status: "ready", lure: known.get(key) ?? null } : failed.has(key) ? { status: "error" } : { status: "loading" }), []);
  const retry = useCallback(() => { const again = joined.split(",").filter((k) => failed.has(k)); again.forEach((k) => failed.delete(k)); changed(); ask(again); }, [joined]);
  return { of, retry };
}

export type HistoryState = { status: "loading" } | { status: "ready"; today: string; days: DayLow[] } | { status: "error" };
const histories = new Map<string, Promise<{ today: string; days: DayLow[] }>>();
/** One lure's daily lows, asked for when the Price history sheet opens. */
export function askHistory(key: string): Promise<{ today: string; days: DayLow[] }> {
  let hit = histories.get(key);
  if (!hit) {
    hit = fetch(`/api/prices/history?lure=${encodeURIComponent(key)}`).then(async (r) => { if (!r.ok) throw new Error(String(r.status)); return (await r.json()) as { today: string; days: DayLow[] }; });
    histories.set(key, hit);
    hit.catch(() => { histories.delete(key); });
  }
  return hit;
}

/** Tells the lure drawer that holds this lure to open at its Where to buy panel (the offer chip's tap). */
export const OPEN_PRICES = "waypoint:lure-prices";
export const openPrices = (key: string) => window.dispatchEvent(new CustomEvent(OPEN_PRICES, { detail: key }));
