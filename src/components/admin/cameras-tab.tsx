"use client";
/**
 * The admin Cameras tab (docs/PORT-CAMERAS.md): every port's cameras with add, edit, move up or down, retire and
 * bring back. A camera shows as an embed only with the operator's written permission noted; until then it is a link.
 */
import { useCallback, useEffect, useState } from "react";
import { LoadingLines } from "@/components/ui/motion";
import { cardEntries, EMBED_KINDS, MAX_PER_PORT, type Webcam } from "@/lib/webcams";
import { call, day } from "./call";

interface Draft { id?: string; port: string; name: string; operator: string; operator_type: string; view: string; url: string; embed_kind: string; embed_ref: string; permission_note: string; sort: number; active: boolean }
const KIND_WORD: Record<string, string> = { youtube: "YouTube", noaa_still: "NOAA still", link: "Link" };
const blank = (port: string): Draft => ({ port, name: "", operator: "", operator_type: "local", view: "", url: "https://", embed_kind: "link", embed_ref: "", permission_note: "", sort: 0, active: true });
const toDraft = (c: Webcam): Draft => ({ id: c.id, port: c.port, name: c.name, operator: c.operator, operator_type: c.operator_type, view: c.view, url: c.url, embed_kind: c.embed_kind, embed_ref: c.embed_ref ?? "", permission_note: c.permission_note ?? "", sort: c.sort, active: c.active });

export function CamerasTab() {
  const [cams, setCams] = useState<Webcam[] | null>(null);
  const [ports, setPorts] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(() => {
    call("/api/admin/webcams").then(async (r) => { if (!r.ok) throw new Error(String(r.status)); const d = (await r.json()) as { cameras: Webcam[]; ports: string[] }; setCams(d.cameras); setPorts(d.ports); })
      .catch(() => setError("Couldn't load. Check your connection and try again."));
  }, []);
  useEffect(() => { load(); }, [load]);

  const save = async (d: Draft, done: string) => {
    const r = await call("/api/admin/webcams", { method: "POST", body: JSON.stringify(d) }).catch(() => null);
    if (!r) { setProblems(["Couldn't save. Check your connection and try again."]); return false; }
    const out = (await r.json().catch(() => ({}))) as { problems?: string[] };
    if (!r.ok) { setProblems(out.problems ?? ["Couldn't save. Try again."]); return false; }
    setProblems([]); setNote(done); load(); return true;
  };

  /** Swaps a camera's place with its neighbour within the port, writing each one's sort as its new position. */
  const move = async (list: Webcam[], i: number, by: -1 | 1) => {
    const j = i + by; if (j < 0 || j >= list.length) return;
    const order = [...list]; [order[i], order[j]] = [order[j]!, order[i]!];
    for (const [k, c] of order.entries()) if (c.sort !== k + 1) await save({ ...toDraft(c), sort: k + 1 }, `Moved ${list[i]!.name}.`);
  };

  if (error) return <div className="adm-empty" role="alert"><h2>Couldn&apos;t load</h2><p>{error}</p></div>;
  if (!cams) return <LoadingLines label="Loading cameras" />;
  const byPort = new Map<string, Webcam[]>();
  for (const c of cams) byPort.set(c.port, [...(byPort.get(c.port) ?? []), c]);

  return (
    <div className="adm-cams" data-admin-cameras>
      <p className="adm-note">A port shows at most {MAX_PER_PORT} cameras: NOAA stills first, then YouTube, then links. A camera is embedded only with the operator&apos;s written permission recorded in DECISIONS.md.</p>
      {note ? <p className="adm-note" role="status">{note}</p> : null}
      {draft ? <CameraForm draft={draft} ports={ports} problems={problems} onChange={setDraft} onCancel={() => { setDraft(null); setProblems([]); }}
        onSave={async () => { if (await save(draft, `Saved ${draft.name.trim()}.`)) setDraft(null); }} /> : (
        <button type="button" className="mr-btn mr-btn-primary" onClick={() => { setNote(null); setDraft(blank(ports[0] ?? "")); }}>Add a camera</button>
      )}
      {byPort.size ? [...byPort].map(([port, list]) => {
        const shown = new Set(cardEntries(list).map((c) => c.id));
        return (
          <section key={port} aria-label={port}>
            <div className="adm-group">{port}: {shown.size} on the card</div>
            <ul className="adm-list">
              {list.map((c, i) => (
                <li key={c.id} className="mr-listrow" data-cam-row={c.name}>
                  <span className="mr-id">{i + 1}</span>
                  <span className="mr-title">{c.name}<span className="adm-audit-observed">{c.view} · {c.operator}</span></span>
                  <span className="mr-meta">
                    <span className="mr-badge">{KIND_WORD[c.embed_kind]}</span>
                    <span className="mr-badge">{c.active ? (shown.has(c.id) ? "On the card" : "Over the limit") : "Retired"}</span>
                    {c.checked_at ? <span className="mr-badge">Checked {day(c.checked_at)}</span> : null}
                    <button type="button" className="mr-btn mr-btn-ghost mr-btn-sm" aria-label={`Move ${c.name} up`} disabled={i === 0} onClick={() => move(list, i, -1)}>Up</button>
                    <button type="button" className="mr-btn mr-btn-ghost mr-btn-sm" aria-label={`Move ${c.name} down`} disabled={i === list.length - 1} onClick={() => move(list, i, 1)}>Down</button>
                    <button type="button" className="mr-btn mr-btn-secondary mr-btn-sm" onClick={() => { setNote(null); setProblems([]); setDraft(toDraft(c)); }}>Edit</button>
                    <button type="button" className={`mr-btn mr-btn-sm ${c.active ? "mr-btn-danger" : "mr-btn-secondary"}`}
                      onClick={() => save({ ...toDraft(c), active: !c.active }, c.active ? `Retired ${c.name}.` : `Brought back ${c.name}.`)}>{c.active ? "Retire" : "Bring back"}</button>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        );
      }) : <div className="adm-empty"><h2>No cameras yet</h2><p>Add one to show a Look at the lake card on its port.</p></div>}
    </div>
  );
}

function CameraForm({ draft, ports, problems, onChange, onCancel, onSave }: { draft: Draft; ports: string[]; problems: string[]; onChange: (d: Draft) => void; onCancel: () => void; onSave: () => void }) {
  const set = (p: Partial<Draft>) => onChange({ ...draft, ...p });
  const text = (key: "name" | "operator" | "view" | "url" | "embed_ref" | "permission_note", label: string) => (
    <label className="mr-field"><span className="mr-label">{label}</span><input className="mr-input" value={draft[key]} onChange={(e) => set({ [key]: e.target.value })} /></label>
  );
  return (
    <form className="adm-cam-form" aria-label={draft.id ? `Edit ${draft.name}` : "Add a camera"} onSubmit={(e) => { e.preventDefault(); onSave(); }} style={{ display: "grid", gap: "var(--space-3)", maxWidth: 560 }}>
      <label className="mr-field"><span className="mr-label">Port</span>
        <select className="mr-input" value={draft.port} onChange={(e) => set({ port: e.target.value })}>{ports.map((p) => <option key={p}>{p}</option>)}</select></label>
      {text("name", "Name")}
      {text("operator", "Who runs it")}
      <label className="mr-field"><span className="mr-label">Operator is</span>
        <select className="mr-input" value={draft.operator_type} onChange={(e) => set({ operator_type: e.target.value })}>
          <option value="federal">Federal</option><option value="local">Local</option><option value="commercial">Commercial</option></select></label>
      {text("view", "What it shows")}
      {text("url", "The camera's page (https)")}
      <label className="mr-field"><span className="mr-label">Shows as</span>
        <select className="mr-input" value={draft.embed_kind} onChange={(e) => set({ embed_kind: e.target.value })}>{EMBED_KINDS.map((k) => <option key={k} value={k}>{KIND_WORD[k]}</option>)}</select></label>
      {draft.embed_kind === "youtube" ? text("embed_ref", "YouTube channel or video id") : null}
      {draft.embed_kind === "noaa_still" ? text("embed_ref", "Address of NOAA's latest image") : null}
      {draft.embed_kind === "youtube" ? text("permission_note", "Permission (where it is in DECISIONS.md)") : null}
      {problems.length ? <ul role="alert" className="adm-note">{problems.map((p) => <li key={p}>{p}</li>)}</ul> : null}
      <div style={{ display: "flex", gap: "var(--space-2)" }}>
        <button type="submit" className="mr-btn mr-btn-primary">Save</button>
        <button type="button" className="mr-btn mr-btn-ghost" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
