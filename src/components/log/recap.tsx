"use client";
/**
 * The trip recap (docs/VOICE-AND-RECAP.md, part 2): a short written summary under a trip's totals, on the End trip
 * screen and in trip history. It is asked for once the trip has reached the server; until then, or if no recap
 * passes the checks, the plain totals stand alone. The angler can edit or delete the words, vote, share an image,
 * and turn recaps off in My data.
 */
import { LoadingLines, Stagger } from "@/components/ui/motion";
import { AlignLeft, Share2, ThumbsDown, ThumbsUp } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { shareLines } from "@/lib/recap-share";
import { accessToken } from "@/lib/supabase";
import type { RecapFacts } from "@/server/recap/facts";
import type { Recap, RecapFields } from "@/server/recap/make";

const authed = async (init: RequestInit = {}) => {
  const token = await accessToken().catch(() => null);
  return token ? { ...init, headers: { ...(init.headers ?? {}), authorization: `Bearer ${token}`, "content-type": "application/json" } } : null;
};

/** The share image, drawn on a canvas from the theme's colours: headline, totals and port; times and lure names only when switched on. */
async function shareImage(fields: RecapFields, facts: RecapFacts, o: { lures: boolean; times: boolean }): Promise<"shared" | "saved" | "failed"> {
  const { title, lines } = shareLines(fields, facts, o);
  const css = getComputedStyle(document.documentElement);
  const token = (n: string) => css.getPropertyValue(`--${n}`).trim();
  const canvas = document.createElement("canvas");
  canvas.width = 1080; canvas.height = 1080;
  const g = canvas.getContext("2d");
  if (!g) return "failed";
  g.fillStyle = token("bg") || token("surface-1"); g.fillRect(0, 0, 1080, 1080);
  g.fillStyle = token("ink");
  g.font = "700 64px system-ui, sans-serif";
  // Wrap the headline to the width.
  const words = title.split(" "); let line = "", y = 380;
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (g.measureText(next).width > 920 && line) { g.fillText(line, 80, y); y += 80; line = w; } else line = next;
  }
  g.fillText(line, 80, y);
  g.fillStyle = token("ink-2"); g.font = "500 40px system-ui, sans-serif";
  lines.forEach((l, i) => g.fillText(l, 80, y + 110 + i * 60));
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/png"));
  if (!blob) return "failed";
  const file = new File([blob], "trip.png", { type: "image/png" });
  try {
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title }); return "shared"; }
  } catch { /* cancelled: fall through to a download */ }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = "trip.png"; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  return "saved";
}

/** `first`: the recap's first showing, after the trip ends, when its sections enter one after another. Reopened from the log, it shows at once. */
export function RecapCard({ tripId, ready, first = false }: { tripId: string; ready: boolean; first?: boolean }) {
  const [recap, setRecap] = useState<Recap | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "done">("idle");
  const [editing, setEditing] = useState<RecapFields | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [opts, setOpts] = useState({ lures: false, times: false });
  const [note, setNote] = useState<string | null>(null);
  const [making, setMaking] = useState(false);
  const asked = useRef(false);

  useEffect(() => {
    if (!ready || asked.current) return;
    asked.current = true;
    setState("loading");
    void (async () => {
      const init = await authed({ method: "POST", body: JSON.stringify({ trip_id: tripId }) });
      if (!init) { setState("done"); return; }
      try {
        const res = await fetch("/api/recap", init);
        const body = res.ok ? ((await res.json()) as { recap: Recap | null }) : { recap: null };
        setRecap(body.recap);
      } catch { asked.current = false; } finally { setState("done"); }
    })();
  }, [ready, tripId]);

  const send = async (method: "PATCH" | "DELETE", body: object) => {
    const init = await authed({ method, body: JSON.stringify({ trip_id: tripId, ...body }) });
    if (!init) return false;
    try { return (await fetch("/api/recap", init)).ok; } catch { return false; }
  };

  if (deleted) return <p role="status" className="text-small text-ink-2">Recap deleted.</p>;
  if (state === "loading") return <div data-recap-loading><LoadingLines label="Writing a recap of the trip…" lines={4} className="wl-panel wl-glass-panel ai-card p-4" /></div>;
  if (!recap) return null;
  const f = recap.fields;

  if (editing) {
    const set = (change: Partial<RecapFields>) => setEditing({ ...editing, ...change });
    return (
      <section className="wl-panel wl-glass-panel ai-card m-value" aria-label="Edit the recap" data-recap-edit>
        <div className="dash-head"><h3 className="wl-panel-title">Edit the recap</h3></div>
        <div className="ai-body recap-edit">
          <label className="recap-field"><span className="wl-label">Headline</span><input value={editing.headline} maxLength={80} onChange={(e) => set({ headline: e.target.value })} /></label>
          <label className="recap-field"><span className="wl-label">Summary</span><textarea value={editing.summary} maxLength={600} rows={4} onChange={(e) => set({ summary: e.target.value })} /></label>
          {editing.worked.map((w, i) => <label key={`w${i}`} className="recap-field"><span className="wl-label">What worked {i + 1}</span><input value={w.text} maxLength={200} onChange={(e) => set({ worked: editing.worked.map((x, k) => (k === i ? { ...x, text: e.target.value } : x)) })} /></label>)}
          {editing.did_not.map((d, i) => <label key={`d${i}`} className="recap-field"><span className="wl-label">What did not {i + 1}</span><input value={d.text} maxLength={200} onChange={(e) => set({ did_not: editing.did_not.map((x, k) => (k === i ? { ...x, text: e.target.value } : x)) })} /></label>)}
          {editing.against_plan ? <label className="recap-field"><span className="wl-label">Against the plan</span><textarea value={editing.against_plan} maxLength={400} rows={2} onChange={(e) => set({ against_plan: e.target.value })} /></label> : null}
          {editing.next_time.map((n, i) => <label key={`n${i}`} className="recap-field"><span className="wl-label">Next time {i + 1}</span><input value={n.text} maxLength={200} onChange={(e) => set({ next_time: editing.next_time.map((x, k) => (k === i ? { ...x, text: e.target.value } : x)) })} /></label>)}
          <p className="text-small text-ink-2">The numbers above the recap are the trip's own and can't be changed here.</p>
          <div className="recap-buttons">
            <button type="button" className="wl-btn wl-glass-control" onClick={() => setEditing(null)}>Cancel</button>
            <button type="button" className="wl-btn wl-glass-control" disabled={!editing.headline.trim() || !editing.summary.trim()} onClick={async () => {
              const ok = await send("PATCH", { fields: editing });
              if (ok) { setRecap({ ...recap, fields: editing, edited: true }); setEditing(null); setNote("Saved."); } else setNote("Couldn't save. Try again.");
            }}>Save</button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="wl-panel wl-glass-panel ai-card m-block" aria-labelledby="recap-title" data-recap>
      <div className="dash-head">
        <h3 id="recap-title" className="wl-label">Trip recap</h3>
        <span className="wl-chip wl-glass-control ai-badge"><AlignLeft size={13} strokeWidth={2.5} aria-hidden="true" />{recap.edited ? "Edited by you" : "AI summary"}</span>
      </div>
      {/* List entrance, once: the sections rise in one after another the first time the recap opens. */}
      <Stagger as="div" play={first} className="ai-body">
        <p className="text-title-2 ai-headline" data-recap-headline>{f.headline}</p>
        <p className="text-ink">{f.summary}</p>
        {f.worked.length ? <div><h4 className="wl-label">What worked</h4><ul className="recap-list">{f.worked.map((w) => <li key={w.text}>{w.text}</li>)}</ul></div> : null}
        {f.did_not.length ? <div><h4 className="wl-label">What did not</h4><ul className="recap-list">{f.did_not.map((d) => <li key={d.text}>{d.text}</li>)}</ul></div> : null}
        {f.against_plan ? <div><h4 className="wl-label">Against the plan</h4><p className="text-ink">{f.against_plan}</p></div> : null}
        {f.next_time.length ? (
          <div><h4 className="wl-label">Next time</h4>
            <ul className="recap-list">{f.next_time.map((n) => <li key={n.text}>{n.text} {n.rule_codes.map((c) => <span key={c} className="wl-chip wl-glass-control recap-code">{c}</span>)}</li>)}</ul>
          </div>
        ) : null}
        {/* The angler's own notes, as written. They were never a source of the numbers above. */}
        {recap.notes.length ? <div><h4 className="wl-label">Your notes</h4><ul className="recap-list" data-recap-notes>{recap.notes.map((n, i) => <li key={i}>{n}</li>)}</ul></div> : null}
      </Stagger>
      {sharing ? (
        <div className="ai-body recap-share m-hint" role="group" aria-label="Share an image" data-recap-share>
          <p className="text-small text-ink-2">The image shows the headline, the totals and the port. Never where you fished.</p>
          <label className="recap-check"><input type="checkbox" checked={opts.lures} onChange={(e) => setOpts({ ...opts, lures: e.target.checked })} />Include lure names</label>
          <label className="recap-check"><input type="checkbox" checked={opts.times} onChange={(e) => setOpts({ ...opts, times: e.target.checked })} />Include times</label>
          <div className="recap-buttons">
            <button type="button" className="wl-btn wl-glass-control" onClick={() => setSharing(false)}>Cancel</button>
            <button type="button" className="wl-btn wl-glass-control" disabled={making} onClick={async () => { setMaking(true); const r = await shareImage(f, recap.facts, opts); setMaking(false); setNote(r === "failed" ? "Couldn't make the image." : r === "saved" ? "Image saved." : null); setSharing(false); }}>Share image</button>
          </div>
          {/* The image is drawn on the phone: the loading pattern while it is made. */}
          {making ? <LoadingLines label="Making the image…" lines={1} /> : null}
        </div>
      ) : null}
      {confirm ? (
        <div className="ai-body m-hint" role="group" aria-labelledby="recap-del-q">
          <p id="recap-del-q" className="text-ink">Delete this recap? The trip and its numbers stay. A new one won&apos;t be written.</p>
          <div className="recap-buttons">
            <button type="button" className="wl-btn wl-glass-control" onClick={() => setConfirm(false)}>Keep it</button>
            <button type="button" className="wl-btn wl-glass-control recap-delete" onClick={async () => { if (await send("DELETE", {})) setDeleted(true); else setNote("Couldn't delete. Try again."); }}>Delete</button>
          </div>
        </div>
      ) : null}
      <div className="ai-foot">
        <span className="text-small text-ink-2">{recap.edited ? "Your words, from the AI's draft" : "Written by AI from this trip's log"}</span>
        <span className="recap-actions">
          <button type="button" className="ai-thumb" aria-label="This recap helped" aria-pressed={recap.vote === "up"} onClick={async () => { if (await send("PATCH", { vote: "up" })) setRecap({ ...recap, vote: "up" }); }}><ThumbsUp size={18} strokeWidth={2.5} aria-hidden="true" /></button>
          <button type="button" className="ai-thumb" aria-label="This recap was wrong or unhelpful" aria-pressed={recap.vote === "down"} onClick={async () => { if (await send("PATCH", { vote: "down" })) setRecap({ ...recap, vote: "down" }); }}><ThumbsDown size={18} strokeWidth={2.5} aria-hidden="true" /></button>
        </span>
      </div>
      <div className="recap-buttons recap-bar">
        <button type="button" className="wl-btn wl-glass-control" onClick={() => { setNote(null); setEditing(structuredClone(f)); }}>Edit</button>
        <button type="button" className="wl-btn wl-glass-control" onClick={() => { setNote(null); setSharing(true); }}><Share2 size={16} strokeWidth={2.5} aria-hidden="true" />Share</button>
        <button type="button" className="wl-btn wl-glass-control" onClick={() => { setNote(null); setConfirm(true); }}>Delete</button>
      </div>
      {note ? <p role="status" className="px-4 pb-3 text-small text-ink-2">{note}</p> : null}
    </section>
  );
}

/** Trip recaps on or off, in My data. Off, no recap is written and nothing is sent to the AI. */
/** `bare` sits it in a card of switches (My data) instead of its own panel. */
export function RecapSetting({ bare = false }: { bare?: boolean } = {}) {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    void (async () => {
      const init = await authed();
      if (!init) return;
      try { const res = await fetch("/api/account/choices", init); if (res.ok) setOn(((await res.json()) as { recaps?: string | null }).recaps !== "off"); } catch { /* shown once there is a signal */ }
    })();
  }, []);
  if (on === null) return null;
  return (
    <label className={bare ? "ai-switch-row lg-switch-row" : "ai-switch-row wl-panel wl-glass-panel"} data-recap-setting>
      <span className="flex min-w-0 flex-col">
        <span className="font-semibold text-ink">Trip recaps</span>
        <span className="text-small text-ink-2">A short summary written by AI when a trip ends, from your trip&apos;s numbers. Off, nothing is sent.</span>
      </span>
      <input type="checkbox" role="switch" className="ai-switch" checked={on} aria-checked={on} onChange={async (e) => {
        const next = e.target.checked;
        setOn(next);
        const init = await authed({ method: "PUT", body: JSON.stringify({ recaps: next ? "on" : "off" }) });
        if (!init) return;
        try { if (!(await fetch("/api/account/choices", init)).ok) setOn(!next); } catch { setOn(!next); }
      }} />
    </label>
  );
}
