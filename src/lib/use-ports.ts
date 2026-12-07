"use client";
/**
 * The ports and lakes this visitor is offered. A page arrives with the public list; an admin who is signed in is then
 * given the lakes in testing too (docs/LAKES-WALLEYE-SPEC.md, 1). Nobody else's list changes, and nobody else asks.
 */
import { useEffect, useState } from "react";
import type { PickerLake, PickerPort } from "./port-picker";

export function useOfferedPorts<P extends PickerPort>(listed: P[], lakes: PickerLake[], order: "north" | "south" = "north"): { ports: P[]; lakes: PickerLake[]; testing: boolean } {
  const [offered, setOffered] = useState<{ ports: P[]; lakes: PickerLake[]; testing: boolean }>({ ports: listed, lakes, testing: false });
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const { accessToken } = await import("@/lib/supabase");
        const token = await accessToken().catch(() => null);
        if (!token) return;
        const res = await fetch("/api/ports", { headers: { authorization: `Bearer ${token}` } });
        if (!res.ok) return;
        const body = (await res.json()) as { ports: P[]; lakes: PickerLake[]; admin: boolean };
        if (!live || !body.admin || body.ports.length <= listed.length) return;
        setOffered({ ports: order === "south" ? [...body.ports].reverse() : body.ports, lakes: body.lakes, testing: true });
      } catch { /* the public list stands */ }
    })();
    return () => { live = false; };
  }, [listed, order]);
  return offered;
}
