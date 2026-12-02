"use client";
/**
 * My boat on the phone (docs/SETUP-FLOW-SPEC.md). Before sign-in the setup lives on the device under one key; once
 * signed in it is the account's. At sign-in a setup made on the device is written to an account that has none; an
 * account that has one keeps it, and the angler is told in one line. A setup carried in the sign-in link (opened on
 * another device) counts as the device's. Every hook on the page follows a change.
 */
import { useCallback, useEffect, useState } from "react";
import { clearDeviceBoat, decodeSetupParam, emptyBoat, hasBoat, mergeAtSignIn, readDeviceBoat, writeDeviceBoat, type Boat, type DeviceBoat } from "./boat";
import { setHomePortHere } from "./home-port";

const EVENT = "tern:boat";
const store = () => (typeof window === "undefined" ? null : window.localStorage);

/** Keeps the boat on the device and tells every hook. The home port follows the boat's default port. */
function keep(value: DeviceBoat) {
  const s = store();
  if (!s) return;
  writeDeviceBoat(s, value);
  if (value.boat.default_port) setHomePortHere(value.boat.default_port);
  window.dispatchEvent(new Event(EVENT));
}

async function token(): Promise<string | null> {
  try { const { accessToken } = await import("./supabase"); return await accessToken(); } catch { return null; }
}
async function call(method: "GET" | "PUT", t: string, body?: Boat, onlyIfEmpty = false): Promise<{ written: boolean; boat: Boat } | null> {
  try {
    const res = await fetch(`/api/account/boat${onlyIfEmpty ? "?only_if_empty=1" : ""}`, { method, headers: { authorization: `Bearer ${t}`, ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    if (!res.ok) return null;
    const json = await res.json();
    return method === "GET" ? { written: false, boat: json as Boat } : json;
  } catch { return null; }
}

export interface MyBoat {
  /** Null until the device (and the account, when signed in) has been read. */
  boat: Boat | null;
  device: DeviceBoat | null;
  signedIn: boolean;
  /** One line when the account's setup won over the device's. */
  told: string | null;
  /** The account has been read (or there is no sign-in): whether the angler is signed in is known. */
  synced: boolean;
  save: (next: Boat, extra?: Partial<Omit<DeviceBoat, "boat">>) => Promise<boolean>;
  dismissSaveLine: () => void;
}

/** Read once a page: the sign-in link's setup, the device, and the account. */
let syncing: Promise<{ told: string | null; signedIn: boolean }> | null = null;
function syncOnce(): Promise<{ told: string | null; signedIn: boolean }> {
  syncing ??= (async () => {
    const s = store();
    if (!s) return { told: null, signedIn: false };
    // A setup in the address (the emailed link) is the device's, made before sign-in. The address is tidied.
    const url = new URL(window.location.href), param = url.searchParams.get("setup");
    if (param) {
      const carried = decodeSetupParam(param);
      if (carried) keep({ boat: carried, offered: true, pending: true, save_line_dismissed: true });
      url.searchParams.delete("setup");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    }
    const t = await token();
    if (!t) return { told: null, signedIn: false };
    const device = readDeviceBoat(s);
    const account = await call("GET", t);
    if (!account) return { told: null, signedIn: true };
    const plan = mergeAtSignIn(device?.pending ? device.boat : null, account.boat);
    if (plan.write) {
      const done = await call("PUT", t, plan.use, true);
      if (done) keep({ boat: done.boat, offered: true, pending: false, save_line_dismissed: true });
      return { told: done && !done.written ? "Your account's setup is used. The one made on this phone was set aside." : null, signedIn: true };
    }
    if (hasBoat(account.boat)) keep({ boat: account.boat, offered: true, pending: false, save_line_dismissed: true });
    else if (device) keep({ ...device, pending: false });
    return { told: plan.told, signedIn: true };
  })();
  return syncing;
}

export function useMyBoat(): MyBoat {
  const [device, setDevice] = useState<DeviceBoat | null>(null);
  const [ready, setReady] = useState(false);
  const [synced, setSynced] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [told, setTold] = useState<string | null>(null);
  useEffect(() => {
    const read = () => { const s = store(); setDevice(s ? readDeviceBoat(s) : null); };
    window.addEventListener(EVENT, read);
    read();
    // The device's copy is used at once; the account's replaces it once read.
    setReady(true);
    let live = true;
    void syncOnce().then((r) => { if (!live) return; setSignedIn(r.signedIn); setTold(r.told); read(); setSynced(true); });
    return () => { live = false; window.removeEventListener(EVENT, read); };
  }, []);
  const save = useCallback(async (next: Boat, extra: Partial<Omit<DeviceBoat, "boat">> = {}) => {
    const s = store();
    const was = s ? readDeviceBoat(s) : null;
    const t = await token();
    keep({ offered: true, save_line_dismissed: was?.save_line_dismissed ?? false, ...extra, boat: next, pending: !t });
    if (!t) return true;
    const done = await call("PUT", t, next);
    if (done) keep({ offered: true, save_line_dismissed: true, ...extra, boat: done.boat, pending: false });
    return Boolean(done);
  }, []);
  const dismissSaveLine = useCallback(() => {
    const s = store(), d = s ? readDeviceBoat(s) : null;
    keep({ boat: d?.boat ?? emptyBoat(), offered: true, pending: d?.pending ?? false, save_line_dismissed: true });
  }, []);
  return { boat: ready ? device?.boat ?? emptyBoat() : null, device, signedIn, told, synced, save, dismissSaveLine };
}

/** Forgets the device's copy (signing out, deleting the account). */
export function forgetDeviceBoat() { const s = store(); if (s) clearDeviceBoat(s); }
