"use client";
/**
 * The port last used on each lake (docs/LAKES-WALLEYE-SPEC.md, 2): kept on this phone, and on the account once
 * signed in. The picker highlights it when a lake's tab is tapped.
 */
import { rememberPort, type PickerPort } from "./port-picker";

const KEY = "waypoint.last-port-by-lake";
/** Set once this visit has moved from one lake to another, so the switch is announced once. */
const SWITCHED = "waypoint.lake-switch-said";

export function readLastPorts(): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}") as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === "string")) : {};
  } catch { return {}; }
}

/** Remembers the port for its lake. The account is told only when something changed. */
export function recordLastPort(port: PickerPort): Record<string, string> {
  const before = readLastPorts(), after = rememberPort(before, port);
  if (after === before) return before;
  try { localStorage.setItem(KEY, JSON.stringify(after)); } catch { /* kept for this page only */ }
  void (async () => {
    try {
      const { accessToken } = await import("@/lib/supabase");
      const token = await accessToken().catch(() => null);
      if (!token) return;
      await fetch("/api/account/choices", { method: "PUT", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify({ last_port_by_lake: after }) });
    } catch { /* the phone keeps it */ }
  })();
  return after;
}

/** True the first time this visit crosses to another lake; false after. */
export function firstSwitchThisVisit(): boolean {
  try { if (sessionStorage.getItem(SWITCHED)) return false; sessionStorage.setItem(SWITCHED, "1"); } catch { /* said every time */ }
  return true;
}
