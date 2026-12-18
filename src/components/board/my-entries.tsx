"use client";
/**
 * My board entries (docs/PORT-BOARD.md, 2.4): every fish the angler has sent, its status in words, the reason when
 * one was turned down, and Delete, which removes the entry and both photos at once whatever its status.
 */
import { Check, Clock, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Dialog } from "@/components/ui/motion";
import { accessToken } from "@/lib/supabase";

interface Entry { id: string; species_name: string; port: string; caught_on: string; weight_lb: number; released: boolean; board_name: string; status: "pending" | "approved" | "rejected"; weighed: boolean; reject_reason: string | null; fish_url: string | null }
const STATUS = { pending: { word: "Waiting for review", Icon: Clock }, approved: { word: "On the board", Icon: Check }, rejected: { word: "Not approved", Icon: X } } as const;
const authed = async (init: RequestInit = {}) => ({ ...init, headers: { ...(init.headers ?? {}), authorization: `Bearer ${(await accessToken()) ?? ""}` } });
const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });

export function MyEntries() {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState<Entry | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    (async () => {
      const res = await fetch("/api/board/entries", await authed()).catch(() => null);
      const body = res ? ((await res.json().catch(() => null)) as { entries?: Entry[]; error?: string } | null) : null;
      if (!res?.ok || !body?.entries) setError(body?.error ?? "Couldn't load your entries. Check your signal and try again."); else setEntries(body.entries);
    })();
  }, []);
  const remove = async (e: Entry) => {
    setBusy(true);
    const res = await fetch(`/api/board/entries/${e.id}`, { method: "DELETE", ...(await authed()) }).catch(() => null);
    setBusy(false); setAsking(null);
    if (res?.ok) setEntries((x) => x?.filter((y) => y.id !== e.id) ?? null); else setError("Couldn't delete it. Try again.");
  };
  return (
    <section className="flex flex-col gap-4" data-my-board>
      <Link href="/log" className="lg-board-link">Back to the log</Link>
      <h1 className="text-title-2">My board entries</h1>
      <p className="text-small text-ink-2">Fish you sent to a port board. Nothing shows on a board until it&apos;s approved. Delete removes the entry and its photos.</p>
      {error ? <p role="alert" className="bf-problem">{error}</p> : null}
      {entries === null && !error ? <p role="status" className="text-ink-2">Loading…</p> : null}
      {entries && !entries.length ? <p className="wl-panel wl-glass-panel bf-note text-ink-2">No entries yet. Open a landed fish in your log and choose Send to the port board.</p> : null}
      {entries?.length ? (
        <ul className="be-list">
          {entries.map((e) => {
            const s = STATUS[e.status];
            return (
              <li key={e.id} className="wl-panel wl-glass-panel be-item" data-board-entry={e.status}>
                <Thumb url={e.fish_url} alt={`${e.species_name} photo`} />
                <div className="be-main">
                  <span className="be-title"><span>{e.species_name} · {e.port}</span><span className="font-data">{e.weight_lb.toFixed(1)} lb</span></span>
                  <span className="be-sub">{day(e.caught_on)} · {e.released ? "Released" : "Kept"} · as {e.board_name}{e.weighed ? " · Weighed" : ""}</span>
                  <span className="be-status" data-status={e.status}><s.Icon size={14} strokeWidth={2.6} aria-hidden="true" />{s.word}</span>
                  {e.status === "rejected" && e.reject_reason ? <span className="be-why">Reason: {e.reject_reason}</span> : null}
                  <button type="button" className="be-delete" onClick={() => setAsking(e)}>Delete</button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
      <Dialog open={!!asking} onClose={() => setAsking(null)} className="bf-dialog" aria-label="Delete this entry?">
        <p className="bf-dialog-title">Delete this entry?</p>
        <p className="text-ink-2">It comes off any board and both photos are deleted. This can&apos;t be undone. The fish stays in your log.</p>
        <div className="bf-dialog-buttons">
          <button type="button" className="wl-btn wl-glass-control" onClick={() => setAsking(null)}>Keep it</button>
          <button type="button" className="wl-btn wl-glass-control bf-discard" disabled={busy} onClick={() => asking && void remove(asking)} data-board-delete>{busy ? "Deleting…" : "Delete"}</button>
        </div>
      </Dialog>
    </section>
  );
}

/** The fish photo, or a plain box when it won't load (an address that has run out, or no signal). */
function Thumb({ url, alt }: { url: string | null; alt: string }) {
  const [broken, setBroken] = useState(false);
  return url && !broken ? <img src={url} alt={alt} onError={() => setBroken(true)} /> : <span className="bf-thumb-none be-thumb">No photo</span>;
}
