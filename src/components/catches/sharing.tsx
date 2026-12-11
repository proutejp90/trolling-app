"use client";
/**
 * Turning on sharing (docs/PORT-MAP-REPORTS.md, 5.3): what is shared and what never is, the three rules, and the
 * Sharing settings card with the "Share my catches" switch and "Delete what I shared before". The card is also in
 * My data (src/components/log/history.tsx).
 */
import { Sheet } from "@/components/ui/motion";
import { Check, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { accessToken } from "@/lib/supabase";

export interface SharingState { on: boolean; shared: number }
type Read = { state: "loading" } | { state: "signed_out" } | { state: "ready"; sharing: SharingState } | { state: "failed" };

const authed = async (init: RequestInit = {}) => {
  const token = await accessToken().catch(() => null);
  return token ? { ...init, headers: { ...(init.headers ?? {}), authorization: `Bearer ${token}`, "content-type": "application/json" } } : null;
};

/** The angler's sharing switch and share count, and the two ways to change them. Signed out, there is nothing to change. */
export function useSharing() {
  const [read, setRead] = useState<Read>({ state: "loading" });
  const load = useCallback(async () => {
    const init = await authed();
    if (!init) { setRead({ state: "signed_out" }); return; }
    try {
      const res = await fetch("/api/account/sharing", init);
      setRead(res.ok ? { state: "ready", sharing: (await res.json()) as SharingState } : res.status === 401 ? { state: "signed_out" } : { state: "failed" });
    } catch { setRead({ state: "failed" }); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const change = useCallback(async (method: "PUT" | "DELETE", body?: object): Promise<boolean> => {
    const init = await authed({ method, ...(body ? { body: JSON.stringify(body) } : {}) });
    if (!init) return false;
    try {
      const res = await fetch("/api/account/sharing", init);
      if (!res.ok) return false;
      setRead({ state: "ready", sharing: (await res.json()) as SharingState });
      return true;
    } catch { return false; }
  }, []);
  return { read, setOn: (on: boolean) => change("PUT", { on }), deleteShared: () => change("DELETE") };
}

const SHARED = ["Port and zone", "Date and time window", "Species", "Depth, in 20 ft bands", "Lure type, pattern and colour", "Speed, in 0.2 mph bands"];
const NEVER = ["GPS position or track", "Exact time", "Your name, boat name or photo", "Exact depth", "Your notes", "Probe readings"];

/** What is shared and what never is, and the three rules, in plain words. */
export function WhatIsShared() {
  return (
    <>
      <table className="share-table">
        <caption className="sr-only">What is shared and what is never shared</caption>
        <thead><tr><th scope="col">Shared</th><th scope="col">Never shared</th></tr></thead>
        <tbody>
          {SHARED.map((s, i) => (
            <tr key={s}>
              <td><Check size={14} strokeWidth={2.5} aria-hidden="true" className="share-yes" />{s}</td>
              <td><X size={14} strokeWidth={2.5} aria-hidden="true" className="share-no" />{NEVER[i]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="share-rules">
        <li>Catches show 24 hours after you log them.</li>
        <li>A port shows catches only once 5 or more anglers shared there in 7 days.</li>
        <li>You can stop sharing or delete what you shared at any time.</li>
      </ul>
    </>
  );
}

/** The opt-in itself (5.3). Share my catches is the screen's one lume button while this is open. */
export function ShareExplainer({ signedIn, onNotNow, onShare, busy, failed }: { signedIn: boolean; onNotNow: () => void; onShare: () => void; busy: boolean; failed: boolean }) {
  return (
    <section className="wl-panel wl-glass-panel" aria-labelledby="share-title" data-share-explainer>
      <div className="dash-head"><h2 id="share-title" className="wl-panel-title" tabIndex={-1}>Share your catches</h2></div>
      <div className="share-body">
        <p className="text-ink">
          When you log a fish, the app can add it to this port&apos;s catch totals, so other anglers see what is working and you see their patterns and speeds. Only rough terms are shared, and never anything that points to you.
        </p>
        <WhatIsShared />
        {failed ? <p role="alert" className="rounded-md bg-alert-soft p-3 text-alert">Couldn&apos;t turn on sharing. Try again.</p> : null}
        <div className="share-buttons">
          <button type="button" className="wl-btn wl-glass-control" onClick={onNotNow}>Not now</button>
          {signedIn
            ? <button type="button" className="wl-btn wl-btn-primary" onClick={onShare} disabled={busy}><span key={busy ? "busy" : "idle"} className="m-value">{busy ? "Turning on…" : "Share my catches"}</span></button>
            : <Link href="/log" className="wl-btn wl-btn-primary">Sign in to share</Link>}
        </div>
      </div>
    </section>
  );
}

/** The Sharing settings card: the switch, off by default, and deleting past shares after a confirmation. */
export function SharingCard({ sharing, setOn, deleteShared, explain = false }: {
  sharing: SharingState; setOn: (on: boolean) => Promise<boolean>; deleteShared: () => Promise<boolean>;
  /** In My data, where the explainer isn't on the screen: a "What is shared" button above the switch that opens it in a drawer, so the page doesn't move. */ explain?: boolean;
}) {
  const [confirm, setConfirm] = useState(false);
  const [status, setStatus] = useState<"idle" | "busy" | "deleted" | "failed">("idle");
  const [open, setOpen] = useState(false);
  const flip = async (on: boolean) => { setStatus("busy"); setStatus((await setOn(on)) ? "idle" : "failed"); };
  const remove = async () => { setStatus("busy"); const ok = await deleteShared(); setConfirm(false); setStatus(ok ? "deleted" : "failed"); };
  return (
    <section className="wl-panel wl-glass-panel" aria-labelledby="sharing-title" data-sharing-card>
      <div className="dash-head share-head"><h2 id="sharing-title" className="wl-panel-title">Sharing</h2></div>
      <div className="share-body">
        {explain ? (
          <>
            <button type="button" className="wl-btn wl-glass-control share-what" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>What is shared</button>
            <Sheet open={open} onClose={() => setOpen(false)} className="lg-sheet" aria-label="What is shared">
              <div className="lg-sheet-in" data-what-shared>
                <div className="lg-sheet-top" data-sheet-handle><span className="lg-grab" aria-hidden="true" /></div>
                <h2 className="text-title-3 m-0">What is shared</h2>
                <WhatIsShared />
                <button type="button" className="wl-btn wl-glass-control" onClick={() => setOpen(false)}>Close</button>
              </div>
            </Sheet>
          </>
        ) : null}
        <label className="ai-switch-row share-switch-row">
          <span className="flex min-w-0 flex-col">
            <span className="font-semibold text-ink">Share my catches</span>
            <span className="text-small text-ink-2">Off stops new shares at once.</span>
          </span>
          <input type="checkbox" role="switch" className="ai-switch share-switch" checked={sharing.on} aria-checked={sharing.on} disabled={status === "busy"} onChange={(e) => void flip(e.target.checked)} />
        </label>
        {/* The ask and the button crossfade into each other (Destructive confirm, inline: DECISIONS.md, Motion). */}
        {confirm ? (
          <div role="group" aria-labelledby="share-delete-ask" className="share-confirm m-value">
            <p id="share-delete-ask" className="text-ink">Delete the {sharing.shared === 1 ? "catch" : `${sharing.shared} catches`} you shared? They leave every port&apos;s totals at once. This can&apos;t be undone.</p>
            <div className="share-buttons">
              <button type="button" className="wl-btn wl-glass-control" onClick={() => setConfirm(false)}>Keep them</button>
              <button type="button" className="wl-btn wl-glass-control share-delete" onClick={() => void remove()} disabled={status === "busy"}>Delete</button>
            </div>
          </div>
        ) : (
          <button type="button" className="wl-btn wl-glass-control share-delete m-value" disabled={!sharing.shared} onClick={() => { setStatus("idle"); setConfirm(true); }}>
            Delete what I shared before
          </button>
        )}
        <p className="text-small text-ink-2" role="status">
          {(() => { const t = status === "deleted" ? "Your shared catches are deleted." : sharing.shared ? `You have shared ${sharing.shared === 1 ? "1 catch" : `${sharing.shared} catches`}.` : "You haven't shared any catches."; return <span key={t} className="m-value">{t}</span>; })()}
        </p>
        {status === "failed" ? <p role="alert" className="rounded-md bg-alert-soft p-3 text-alert">Couldn&apos;t change sharing. Try again.</p> : null}
      </div>
    </section>
  );
}
