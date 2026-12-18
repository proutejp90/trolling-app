"use client";
/**
 * The port board review queue (docs/PORT-BOARD.md, 6): one pending entry at a time, flagged ones first, the fish
 * photo and the scale photo side by side at full size. Keys: A approves, W approves and marks Weighed, R opens the
 * reasons (1 to 7 picks one), J and K move, Z undoes. Every action is also in the command menu. The board name,
 * the numbers and anything written in a photo are the angler's: shown, never acted on.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { LoadingLines } from "@/components/ui/motion";
import { REJECT_REASONS, type RejectReason } from "@/lib/board";
import type { ReviewItem, ReviewQueue, ReviewResult } from "@/server/board/admin";
import { call } from "./call";
import type { AdminCommand } from "./prices-tab";

const DID: Record<string, string> = { approve: "Approved", weighed: "Approved and marked Weighed", reject: "Rejected" };
const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
type Act = { action: "approve" | "weighed"; id: string } | { action: "reject"; id: string; reason: RejectReason } | { action: "undo" };

export function BoardTab({ say, commands, paused }: { say: (text: string, undo?: () => void) => void; commands: (c: AdminCommand[]) => void; paused: boolean }) {
  const [data, setData] = useState<ReviewQueue | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  const [reasons, setReasons] = useState(false);
  const [done, setDone] = useState(0);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const stage = useRef<HTMLDivElement>(null);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) { setData(null); setError(null); }
    try {
      const r = await call("/api/admin/board");
      if (!r.ok) throw new Error(String(r.status));
      const q = (await r.json()) as ReviewQueue;
      setData(q); setAt((i) => Math.min(i, Math.max(0, q.items.length - 1)));
    } catch { if (!quiet) setError("Couldn't load. Check your connection and try again."); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const send = useCallback((a: Act, after?: () => void) => {
    chain.current = chain.current.then(async () => {
      try {
        const r = await call("/api/admin/board", { method: "POST", body: JSON.stringify(a) });
        const out = (await r.json().catch(() => null)) as ReviewResult | null;
        if (!out || !out.ok) { say(out && !out.ok ? out.error : "Couldn't save. Try again."); await load(true); return; }
        after?.();
      } catch { say("Couldn't save. Check your connection and try again."); await load(true); }
    });
  }, [say, load]);

  const undo = useCallback(() => { send({ action: "undo" }, () => { say("Undone: the entry is back in the queue."); setDone((d) => Math.max(0, d - 1)); void load(true); }); }, [send, say, load]);
  const item = data?.items[at] ?? null;
  const decide = useCallback((a: Exclude<Act, { action: "undo" }>) => {
    setData((d) => (d ? { ...d, items: d.items.filter((i) => i.id !== a.id), pending: Math.max(0, d.pending - 1), can_undo: true } : d));
    setAt((i) => Math.max(0, Math.min(i, (data?.items.length ?? 1) - 2)));
    setReasons(false); setDone((d) => d + 1);
    stage.current?.focus();
    send(a, () => say(`${DID[a.action]}${a.action === "reject" ? `: ${REJECT_REASONS.find((r) => r.key === a.reason)!.label.toLowerCase()}` : ""}.`, undo));
  }, [data, send, say, undo]);
  const move = useCallback((by: number) => { setReasons(false); setAt((i) => Math.max(0, Math.min((data?.items.length ?? 1) - 1, i + by))); }, [data]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (paused || e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const run = (fn: () => void) => { e.preventDefault(); e.stopPropagation(); fn(); };
      if (k === "z") return run(undo);
      if (k === "j") return run(() => move(1));
      if (k === "k") return run(() => move(-1));
      if (!item) return;
      if (reasons) {
        const n = Number(k);
        if (n >= 1 && n <= REJECT_REASONS.length) return run(() => decide({ action: "reject", id: item.id, reason: REJECT_REASONS[n - 1]!.key }));
        if (k === "Escape") return run(() => setReasons(false));
        return;
      }
      if (k === "a") return run(() => decide({ action: "approve", id: item.id }));
      if (k === "w") return run(() => decide({ action: "weighed", id: item.id }));
      if (k === "r") return run(() => setReasons(true));
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [paused, item, reasons, decide, move, undo]);

  useEffect(() => {
    const c: AdminCommand[] = [];
    if (item) {
      c.push(
        { key: "board:approve", label: "Approve this board entry", hint: "A", run: () => decide({ action: "approve", id: item.id }) },
        { key: "board:weighed", label: "Approve and mark Weighed", hint: "W", run: () => decide({ action: "weighed", id: item.id }) },
        ...REJECT_REASONS.map((r, n) => ({ key: `board:reject:${r.key}`, label: `Reject: ${r.label.toLowerCase()}`, hint: `R ${n + 1}`, run: () => decide({ action: "reject", id: item.id, reason: r.key }) })),
        { key: "board:next", label: "Next board entry", hint: "J", run: () => move(1) }, { key: "board:prev", label: "Previous board entry", hint: "K", run: () => move(-1) },
      );
    }
    c.push({ key: "board:undo", label: "Undo the last board review", hint: "Z", run: undo });
    commands(c);
    return () => commands([]);
  }, [item, decide, move, undo, commands]);

  return (
    <div className="adm-prices" data-admin-board>
      <div ref={stage} tabIndex={-1} className="adm-prices-panel">
        {error ? <div className="adm-empty" role="alert"><h2>Couldn&apos;t load</h2><p>{error}</p><button type="button" className="mr-btn mr-btn-secondary" onClick={() => void load()}>Try again</button></div> : null}
        {!error && !data ? <LoadingLines label="Loading the board queue" lines={4} /> : null}
        {!error && data ? (item ? (
          <Entry key={item.id} item={item} at={at} of={data.items.length} reasons={reasons} canUndo={data.can_undo}
            onApprove={() => decide({ action: "approve", id: item.id })} onWeighed={() => decide({ action: "weighed", id: item.id })}
            onReasons={() => setReasons((r) => !r)} onReject={(reason) => decide({ action: "reject", id: item.id, reason })} onMove={move} onUndo={undo} />
        ) : (
          <div className="adm-empty" data-board-clear>
            <h2>Board queue clear</h2>
            <p>{done ? `${done} reviewed this session.` : "No fish are waiting."} Entries arrive as anglers send landed fish from their logs.</p>
            {data.can_undo ? <button type="button" className="mr-btn mr-btn-secondary" onClick={undo}>Undo the last review <kbd className="mr-kbd">Z</kbd></button> : null}
          </div>
        )) : null}
      </div>
    </div>
  );
}

function Entry(p: { item: ReviewItem; at: number; of: number; reasons: boolean; canUndo: boolean; onApprove: () => void; onWeighed: () => void; onReasons: () => void; onReject: (r: RejectReason) => void; onMove: (by: number) => void; onUndo: () => void }) {
  const { item: i } = p;
  return (
    <section className="adm-review adm-board" aria-label="Board entry" data-board-review={i.id}>
      <div className="adm-group">
        <span data-position>{p.at + 1} of {p.of}</span> · flagged first, then oldest · <kbd className="mr-kbd">J</kbd><kbd className="mr-kbd">K</kbd> move · <kbd className="mr-kbd">⌘K</kbd> every action
      </div>
      {i.flags.length ? (
        <ul className="adm-board-flags" aria-label="Flags">
          {i.flags.map((f) => <li key={f.flag} className="mr-badge mr-badge-warning" data-flag={f.flag}>Flag: {f.words}</li>)}
        </ul>
      ) : null}
      <div className="adm-board-photos">
        <Photo label="Fish photo" url={i.fish_url} none="Couldn't load the photo" />
        <Photo label="Scale photo" url={i.scale_url} none="None sent" />
      </div>
      <dl className="adm-board-facts">
        <div><dt>Fish</dt><dd>{i.species_name} · {i.port}</dd></div>
        <div><dt>Weight</dt><dd className="adm-num" data-weight>{i.weight_lb.toFixed(1)} lb{i.length_in ? ` · ${i.length_in} in` : ""}</dd></div>
        <div><dt>Kept</dt><dd>{i.released ? "Released" : "Kept"}</dd></div>
        <div><dt>Board name</dt><dd>{i.board_name}</dd></div>
        <div><dt>Caught</dt><dd>{when(i.caught_at)}</dd></div>
        <div><dt>Photo taken</dt><dd>{i.photo_taken_at ? when(i.photo_taken_at) : "Not in the photo"}</dd></div>
        <div><dt>Angler</dt><dd>{i.prior_approved ? `${i.prior_approved} approved before` : "First entry"}</dd></div>
        <div><dt>Sent</dt><dd>{when(i.created_at)}</dd></div>
      </dl>
      <div className="adm-actions" role="toolbar" aria-label="Decide">
        <button type="button" className="mr-btn mr-btn-primary" onClick={p.onApprove} data-board-approve>Approve <kbd className="mr-kbd">A</kbd></button>
        <button type="button" className="mr-btn mr-btn-secondary" onClick={p.onWeighed}>Approve, Weighed <kbd className="mr-kbd">W</kbd></button>
        <button type="button" className="mr-btn mr-btn-secondary" aria-expanded={p.reasons} onClick={p.onReasons}>Reject <kbd className="mr-kbd">R</kbd></button>
        <span className="adm-actions-end">
          <button type="button" className="mr-btn mr-btn-ghost" disabled={p.at === 0} onClick={() => p.onMove(-1)}>Previous <kbd className="mr-kbd">K</kbd></button>
          <button type="button" className="mr-btn mr-btn-ghost" disabled={p.at >= p.of - 1} onClick={() => p.onMove(1)}>Next <kbd className="mr-kbd">J</kbd></button>
          <button type="button" className="mr-btn mr-btn-ghost" disabled={!p.canUndo} onClick={p.onUndo}>Undo <kbd className="mr-kbd">Z</kbd></button>
        </span>
      </div>
      {p.reasons ? (
        <div className="adm-board-reasons" role="group" aria-label="Why reject it">
          {REJECT_REASONS.map((r, n) => <button key={r.key} type="button" className="mr-btn mr-btn-secondary" onClick={() => p.onReject(r.key)} data-reason={r.key}><kbd className="mr-kbd">{n + 1}</kbd> {r.label}</button>)}
        </div>
      ) : null}
    </section>
  );
}

function Photo({ label, url, none }: { label: string; url: string | null; none: string }) {
  const [broken, setBroken] = useState(false);
  return (
    <figure>
      <figcaption className="adm-match-label">{label}</figcaption>
      {url && !broken ? <img src={url} alt={`The angler's ${label.toLowerCase()}`} onError={() => setBroken(true)} /> : <span className="adm-match-none">{url ? "Couldn't load the photo" : none}</span>}
    </figure>
  );
}
