"use client";
/**
 * A port's agency link, its lake's seasonal notices and its border reminder (docs/LAKES-WALLEYE-SPEC.md, 8 and 9),
 * asked for once per port. A Lake Michigan port has none of the three, so its screens are as they were.
 */
import { useEffect, useState } from "react";
import type { PortLimits } from "@/server/limits";

const asked = new Map<string, Promise<PortLimits | null>>();
const ask = (port: string) => {
  let hit = asked.get(port);
  if (!hit) {
    hit = fetch(`/api/ports/limits?port=${encodeURIComponent(port)}`).then((r) => (r.ok ? (r.json() as Promise<PortLimits>) : null)).catch(() => null);
    asked.set(port, hit);
    // A failed ask is asked again next time.
    void hit.then((v) => { if (!v) asked.delete(port); });
  }
  return hit;
};

export function usePortLimits(port: string | null | undefined): PortLimits | null {
  const [got, setGot] = useState<{ port: string; limits: PortLimits | null } | null>(null);
  useEffect(() => {
    if (!port) return;
    let live = true;
    void ask(port).then((limits) => { if (live) setGot({ port, limits }); });
    return () => { live = false; };
  }, [port]);
  return got && got.port === port ? got.limits : null;
}
