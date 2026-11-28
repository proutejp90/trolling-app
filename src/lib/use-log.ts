"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { loadLog, saveLog } from "./log-store";
import { accessToken } from "./supabase";
import { ackOps, emptyLog, type LogState, type Op } from "./trip";

export type SyncState = "synced" | "on_phone" | "not_stored";
const BATCH = 100, RETRY_MS = 20_000;

/**
 * The angler's log on this phone. Every change is written to the phone first, then the queue is
 * sent in order whenever there is a signal. An entry leaves the queue only on the server's word.
 */
export function useLog(userId: string) {
  const [state, setState] = useState<LogState | null>(null);
  const [stored, setStored] = useState(true);
  const [sentAt, setSentAt] = useState(0);
  const latest = useRef<LogState>(emptyLog());
  const sending = useRef(false);

  const commit = useCallback((next: LogState) => {
    latest.current = next;
    setState(next);
    void saveLog(userId, next).then(setStored);
  }, [userId]);

  const flush = useCallback(async () => {
    if (sending.current || !latest.current.outbox.length || !navigator.onLine) return;
    sending.current = true;
    let progressed = false;
    try {
      const sent: Op[] = latest.current.outbox.slice(0, BATCH);
      const token = await accessToken();
      if (!token) return;
      const res = await fetch("/api/log/sync", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify({ ops: sent }) });
      if (!res.ok) return; // still on the phone; sent again later
      const { results } = (await res.json()) as { results: { status: string; reason?: string }[] };
      commit(ackOps(latest.current, sent, results));
      setSentAt(Date.now());
      progressed = true;
    } catch { /* no signal after all: the queue is untouched */ } finally {
      sending.current = false;
      // More arrived while that request was out. After a failure the timer and the online event try again instead.
      if (progressed && latest.current.outbox.length) setTimeout(() => void flush(), 250);
    }
  }, [commit]);

  useEffect(() => {
    let alive = true;
    void loadLog(userId).then((s) => { if (alive) { latest.current = s; setState(s); void flush(); } });
    const retry = setInterval(() => void flush(), RETRY_MS);
    const online = () => void flush();
    window.addEventListener("online", online);
    return () => { alive = false; clearInterval(retry); window.removeEventListener("online", online); };
  }, [userId, flush]);

  /** Applies one step to the trip, stores it, and tries to send. */
  const apply = useCallback((step: (s: LogState) => LogState) => {
    const next = step(latest.current);
    if (next !== latest.current) commit(next);
    void flush();
  }, [commit, flush]);

  const sync: SyncState = !stored ? "not_stored" : state && state.outbox.length ? "on_phone" : "synced";
  return { state, apply, sync, waiting: state?.outbox.length ?? 0, sentAt };
}
