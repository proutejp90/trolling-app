"use client";

import { LoadingLines } from "@/components/ui/motion";
import { X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { AdminRule, RuleVersion, TestRun } from "@/server/admin";
import { REASONS } from "@/lib/reasons";
import { call, day } from "./call";

const STAGE: Record<string, string> = { location: "Location", depth: "Depth", presentation: "Presentation", color: "Color", speed: "Speed", tip: "Tip" };
const TAG: Record<string, string> = { science: "Science", reports: "Reports", lore: "Experience" };
const CHANGE: Record<string, string> = { edited: "Edited", enabled: "Turned on", disabled: "Turned off", restored: "Restored", before: "As it was before" };
const TYPE: Record<string, string> = { spoon: "Spoon", flasher_fly: "Flasher and fly", meat_rig: "Meat rig", plug: "Plug" };
const TABS = ["Details", "Edit", "History", "Test"] as const;
type Tab = (typeof TABS)[number];
const pretty = (v: unknown) => JSON.stringify(v, null, 2);

interface Draft { priority: string; tags: string[]; source_note: string; when: string; recommend: string }
const draftOf = (r: AdminRule): Draft => ({ priority: String(r.priority), tags: [...r.tags], source_note: r.source_note, when: pretty(r.when), recommend: pretty(r.recommend) });
/** The form as the edit the server takes, or what is wrong with it. JSON is checked here; the engine's schema is checked on the server. */
function parseDraft(d: Draft): { ok: true; edit: { priority: number; tags: string[]; source_note: string; when: unknown; recommend: unknown } } | { ok: false; error: string } {
  let when: unknown, recommend: unknown;
  try { when = JSON.parse(d.when); } catch { return { ok: false, error: "When: this is not valid JSON. Check the braces, quotes and commas." }; }
  try { recommend = JSON.parse(d.recommend); } catch { return { ok: false, error: "Recommends: this is not valid JSON. Check the braces, quotes and commas." }; }
  return { ok: true, edit: { priority: d.priority.trim() === "" ? NaN : Number(d.priority), tags: d.tags, source_note: d.source_note, when, recommend } };
}

/** One rule: what it is, a form to change it, every version it has had, and a sample to run it against. */
export function RulePanel({ rule, onClose, onToggle, onSaved }: { rule: AdminRule; onClose: () => void; onToggle: (enabled: boolean) => void; onSaved: (rule: AdminRule, what: string) => void }) {
  const [tab, setTab] = useState<Tab>("Details");
  const [draft, setDraft] = useState<Draft>(() => draftOf(rule));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // A saved change replaces the form with what was saved.
  useEffect(() => { setDraft(draftOf(rule)); setError(null); }, [rule.version]);
  const saved = draftOf(rule);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const parsed = parseDraft(draft);
    if (!parsed.ok) { setError(parsed.error); return; }
    setBusy(true); setError(null);
    try {
      const res = await call(`/api/admin/rules/${encodeURIComponent(rule.code)}`, { method: "PATCH", body: JSON.stringify({ edit: parsed.edit }) });
      const body = (await res.json()) as { rule?: AdminRule; error?: string };
      if (!res.ok || !body.rule) setError(body.error ?? "Couldn't save. Try again."); else onSaved(body.rule, body.rule.version === rule.version ? `${rule.code}: nothing had changed.` : `${rule.code} saved as version ${body.rule.version}. The next recommendation uses it.`);
    } catch { setError("Couldn't save. Check your connection and try again."); } finally { setBusy(false); }
  }
  const set = (change: Partial<Draft>) => { setDraft((d) => ({ ...d, ...change })); setError(null); };

  return (
    <aside className="adm-panel" aria-label={`Rule ${rule.code}`}>
      <div className="adm-panel-head"><h2>{rule.code}</h2><button type="button" className="mr-btn mr-btn-ghost mr-btn-icon" aria-label="Close" onClick={onClose}><X aria-hidden="true" /></button></div>
      <div className="adm-tabs" role="tablist" aria-label={`Rule ${rule.code}`}>
        {TABS.map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} className="adm-tab" onClick={() => setTab(t)}>{t}{t === "Edit" && dirty ? <span className="adm-sr"> (unsaved changes)</span> : null}{t === "Edit" && dirty ? <span aria-hidden="true" className="mr-badge-dot" style={{ background: "var(--accent-text)" }} /> : null}</button>)}
      </div>

      {tab === "Details" ? (
        <div className="adm-panel-body" role="tabpanel" aria-label="Details">
          <p className="adm-note">{REASONS[rule.code] ?? rule.source_note}</p>
          <button type="button" className={`mr-btn ${rule.enabled ? "mr-btn-secondary" : "mr-btn-primary"}`} style={{ alignSelf: "flex-start" }} onClick={() => onToggle(!rule.enabled)}>
            {rule.enabled ? "Disable rule" : "Enable rule"} <kbd className="mr-kbd">E</kbd>
          </button>
          <dl className="adm-props">
            <dt>Status</dt><dd><span className={`mr-badge ${rule.enabled ? "mr-badge-success" : "mr-badge-warning"}`}><span className="mr-badge-dot" aria-hidden="true" />{rule.enabled ? "On" : "Off"}</span></dd>
            <dt>Stage</dt><dd>{STAGE[rule.stage] ?? rule.stage}</dd>
            <dt>Priority</dt><dd style={{ fontVariantNumeric: "tabular-nums" }}>{rule.priority}</dd>
            <dt>Evidence</dt><dd style={{ gap: "var(--space-1)" }}>{rule.tags.map((t) => <span key={t} className="mr-badge">{TAG[t] ?? t}</span>)}</dd>
            <dt>Version</dt><dd style={{ fontVariantNumeric: "tabular-nums" }}>{rule.version}</dd>
            <dt>Changed</dt><dd>{day(rule.updated_at)}</dd>
          </dl>
          <div><div className="mr-label" style={{ marginBottom: "var(--space-1)" }}>Source</div><p className="adm-note" style={{ fontSize: 13, lineHeight: "20px" }}>{rule.source_note}</p></div>
          <div><div className="mr-label" style={{ marginBottom: "var(--space-1)" }}>When</div><pre className="adm-code">{pretty(rule.when)}</pre></div>
          <div><div className="mr-label" style={{ marginBottom: "var(--space-1)" }}>Recommends</div><pre className="adm-code">{pretty(rule.recommend)}</pre></div>
        </div>
      ) : null}

      {tab === "Edit" ? (
        <form className="adm-panel-body" role="tabpanel" aria-label="Edit" onSubmit={save} noValidate>
          <p className="adm-note" style={{ fontSize: 13, lineHeight: "20px" }}>A rule&apos;s code and stage are fixed. Saving makes a new version; the old one stays in History.</p>
          <label className="mr-field" style={{ width: "auto" }}><span className="mr-label">Priority (higher wins within a stage)</span><input className="mr-input" inputMode="numeric" value={draft.priority} onChange={(e) => set({ priority: e.target.value })} /></label>
          <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="mr-label" style={{ padding: 0, marginBottom: "var(--space-1)" }}>Evidence (one or two)</legend>
            <div style={{ display: "flex", gap: "var(--space-4)" }}>
              {Object.entries(TAG).map(([id, name]) => (
                <label key={id} style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-2)", minHeight: "var(--control-md)" }}>
                  <input type="checkbox" checked={draft.tags.includes(id)} onChange={() => set({ tags: draft.tags.includes(id) ? draft.tags.filter((t) => t !== id) : [...draft.tags, id] })} /> {name}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="mr-field" style={{ width: "auto" }}><span className="mr-label">Source</span><textarea className="mr-input adm-area" rows={3} value={draft.source_note} onChange={(e) => set({ source_note: e.target.value })} /></label>
          <label className="mr-field" style={{ width: "auto" }}><span className="mr-label">When (JSON)</span><textarea className="mr-input adm-area adm-mono" rows={10} spellCheck={false} value={draft.when} onChange={(e) => set({ when: e.target.value })} /></label>
          <label className="mr-field" style={{ width: "auto" }}><span className="mr-label">Recommends (JSON)</span><textarea className="mr-input adm-area adm-mono" rows={8} spellCheck={false} value={draft.recommend} onChange={(e) => set({ recommend: e.target.value })} /></label>
          {error ? <p role="alert" className="adm-error" style={{ margin: 0 }}>{error}</p> : null}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)" }}>
            <button type="submit" className="mr-btn mr-btn-primary" disabled={busy || !dirty}><span key={busy ? "busy" : "idle"} className="m-value">{busy ? "Saving…" : "Save as new version"}</span></button>
            <button type="button" className="mr-btn mr-btn-secondary" disabled={!dirty} onClick={() => setTab("Test")}>Test this draft</button>
            <button type="button" className="mr-btn mr-btn-ghost" disabled={!dirty} onClick={() => { setDraft(saved); setError(null); }}>Discard</button>
          </div>
        </form>
      ) : null}

      {tab === "History" ? <History rule={rule} onRestored={onSaved} /> : null}
      {tab === "Test" ? <TestPanel rule={rule} draft={dirty ? draft : null} /> : null}
    </aside>
  );
}

function History({ rule, onRestored }: { rule: AdminRule; onRestored: (rule: AdminRule, what: string) => void }) {
  const [history, setHistory] = useState<RuleVersion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await call(`/api/admin/rules/${encodeURIComponent(rule.code)}/history`);
      if (!res.ok) throw new Error(String(res.status));
      setHistory(((await res.json()) as { history: RuleVersion[] }).history);
    } catch { setError("Couldn't load the history. Try again."); }
  }, [rule.code]);
  useEffect(() => { void load(); }, [load, rule.version]);
  async function restore(version: number) {
    setError(null);
    try {
      const res = await call(`/api/admin/rules/${encodeURIComponent(rule.code)}`, { method: "PATCH", body: JSON.stringify({ restore: version }) });
      const body = (await res.json()) as { rule?: AdminRule; error?: string };
      if (!res.ok || !body.rule) setError(body.error ?? "Couldn't restore. Try again."); else onRestored(body.rule, `${rule.code}: version ${version} put back, as version ${body.rule.version}.`);
    } catch { setError("Couldn't restore. Check your connection and try again."); }
  }
  return (
    <div className="adm-panel-body" role="tabpanel" aria-label="History">
      {error ? <p role="alert" className="adm-error" style={{ margin: 0 }}>{error}</p> : null}
      {history === null && !error ? <LoadingLines label="Loading…" lines={3} /> : null}
      {history && !history.length ? <p className="adm-note">No changes recorded. This rule is at version {rule.version}, as it was first set up. Its history starts with the first change made here.</p> : null}
      {history?.length ? (
        <ol className="adm-list" aria-label={`Versions of ${rule.code}`}>
          {history.map((h) => (
            <li key={h.version} className="adm-version">
              <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", flexWrap: "wrap" }}>
                <strong style={{ fontWeight: 600 }}>Version {h.version}</strong>
                <span className="mr-badge">{CHANGE[h.change] ?? h.change}</span>
                {h.version === rule.version ? <span className="mr-badge mr-badge-accent">Current</span> : <button type="button" className="mr-btn mr-btn-secondary mr-btn-sm" style={{ marginLeft: "auto" }} onClick={() => void restore(h.version)}>Restore<span className="adm-sr"> version {h.version}</span></button>}
              </div>
              <div style={{ color: "var(--text-tertiary)", fontSize: 12 }}>{h.change === "before" ? "Before the first change made here" : `${day(h.changed_at)}${h.changed_by ? ` · ${h.changed_by}` : ""}`}</div>
              <div style={{ color: "var(--text-secondary)" }}>Priority {h.snapshot.priority} · {h.snapshot.tags.map((t) => TAG[t] ?? t).join(", ")} · {h.snapshot.enabled ? "On" : "Off"}</div>
              <details><summary style={{ cursor: "pointer", color: "var(--text-secondary)", minHeight: "var(--control-md)", display: "flex", alignItems: "center" }}>When and recommends</summary><pre className="adm-code">{pretty({ when: h.snapshot.when, recommend: h.snapshot.recommend })}</pre></details>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

const SELECTS: { key: "sky" | "clarity" | "wind" | "mode"; label: string; options: [string, string][] }[] = [
  { key: "sky", label: "Sky", options: [["", "Not given"], ["bright", "Bright"], ["overcast", "Overcast"], ["low_light", "Low light"]] },
  { key: "clarity", label: "Water clarity", options: [["", "Not given"], ["clear", "Clear"], ["stained", "Stained"], ["murky", "Murky"]] },
  { key: "wind", label: "Wind", options: [["", "Not given"], ["calm", "Calm"], ["breezy", "Breezy or more"]] },
  { key: "mode", label: "Where (August)", options: [["", "Not given"], ["offshore", "Offshore"], ["staging", "Near the river mouth"]] },
];

/** A sample the owner types in, run through the engine: with the saved rules, and with the unsaved draft when there is one. */
function TestPanel({ rule, draft }: { rule: AdminRule; draft: Draft | null }) {
  const [sample, setSample] = useState({ date: "2026-07-15", sky: "bright", clarity: "clear", wind: "", mode: "", break_depth_ft: "", lines: "" });
  const [result, setResult] = useState<{ saved: TestRun; draft: TestRun | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (change: Partial<typeof sample>) => { setSample((s) => ({ ...s, ...change })); setResult(null); };
  async function run(e: React.FormEvent) {
    e.preventDefault();
    setError(null); setResult(null);
    let sent: { code: string; edit: unknown } | null = null;
    if (draft) { const parsed = parseDraft(draft); if (!parsed.ok) { setError(`Your draft cannot be run. ${parsed.error}`); return; } sent = { code: rule.code, edit: parsed.edit }; }
    setBusy(true);
    try {
      const body = {
        sample: {
          date: sample.date, ...(sample.sky ? { sky: sample.sky } : {}), ...(sample.clarity ? { clarity: sample.clarity } : {}), ...(sample.wind ? { wind_calm: sample.wind === "calm" } : {}), ...(sample.mode ? { mode: sample.mode } : {}),
          ...(sample.break_depth_ft.trim() ? { break_depth_ft: Number(sample.break_depth_ft) } : {}), ...(sample.lines.trim() ? { lines_available: Number(sample.lines) } : {}),
        }, draft: sent, focus: rule.code,
      };
      const res = await call("/api/admin/test", { method: "POST", body: JSON.stringify(body) });
      const got = (await res.json()) as { saved?: TestRun; draft?: TestRun | null; error?: string };
      if (!res.ok || !got.saved) setError(got.error ?? "Couldn't run that sample."); else setResult({ saved: got.saved, draft: got.draft ?? null });
    } catch { setError("Couldn't run that sample. Check your connection and try again."); } finally { setBusy(false); }
  }
  const spread = (r: TestRun) => JSON.stringify([r.depth_ft, r.spread_speed_mph, r.setups]);
  return (
    <div className="adm-panel-body" role="tabpanel" aria-label="Test">
      <p className="adm-note" style={{ fontSize: 13, lineHeight: "20px" }}>Runs conditions you type through the engine. No live data is read, and nothing is saved.{draft ? " Your unsaved draft is run beside the saved rules." : ""}</p>
      <form onSubmit={run} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: "var(--space-3)" }} noValidate>
        <label className="mr-field" style={{ width: "auto", gridColumn: "1 / -1" }}><span className="mr-label">Date</span><input className="mr-input" type="date" value={sample.date} onChange={(e) => set({ date: e.target.value })} /></label>
        {SELECTS.map((f) => (
          <label key={f.key} className="mr-field" style={{ width: "auto" }}><span className="mr-label">{f.label}</span>
            <select className="mr-input" value={sample[f.key]} onChange={(e) => set({ [f.key]: e.target.value })}>{f.options.map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select>
          </label>
        ))}
        <label className="mr-field" style={{ width: "auto" }}><span className="mr-label">Break depth, ft</span><input className="mr-input" inputMode="decimal" placeholder="Not given" value={sample.break_depth_ft} onChange={(e) => set({ break_depth_ft: e.target.value })} /></label>
        <label className="mr-field" style={{ width: "auto" }}><span className="mr-label">Lines</span><input className="mr-input" inputMode="numeric" placeholder="Default" value={sample.lines} onChange={(e) => set({ lines: e.target.value })} /></label>
        <button type="submit" className="mr-btn mr-btn-primary" style={{ gridColumn: "1 / -1", justifySelf: "start" }} disabled={busy}><span key={busy ? "busy" : "idle"} className="m-value">{busy ? "Running…" : "Run sample"}</span></button>
      </form>
      {error ? <p role="alert" className="adm-error" style={{ margin: 0 }}>{error}</p> : null}
      {result ? (
        <div role="status" style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
          {result.draft ? <p className="adm-note" style={{ fontSize: 13, lineHeight: "20px" }}><strong style={{ fontWeight: 600 }}>{spread(result.saved) === spread(result.draft) ? "Your draft gives the same spread for this sample." : "Your draft changes the spread for this sample."}</strong></p> : null}
          <Run title={result.draft ? "With the saved rules" : "Result"} run={result.saved} />
          {result.draft ? <Run title="With your draft" run={result.draft} /> : null}
        </div>
      ) : null}
    </div>
  );
}

function Run({ title, run }: { title: string; run: TestRun }) {
  const range = (r: { min: number; max: number } | null, unit: string, digits = 0) => (r ? `${r.min.toFixed(digits)} to ${r.max.toFixed(digits)} ${unit}` : "None");
  return (
    <section aria-label={title} className="adm-run">
      <h3 style={{ margin: 0, fontSize: 13, lineHeight: "20px", fontWeight: 600 }}>{title}</h3>
      {run.rule ? <p style={{ margin: 0 }}><span className={`mr-badge ${run.rule.fired ? "mr-badge-success" : "mr-badge-warning"}`}><span className="mr-badge-dot" aria-hidden="true" />{run.rule.code} {run.rule.fired ? "fired" : "did not fire"}</span>{run.rule.why ? <span style={{ color: "var(--text-secondary)" }}> {run.rule.why}</span> : null}</p> : null}
      {run.status !== "ok" ? <p style={{ margin: 0, color: "var(--text-secondary)" }}>{"The engine needs a depth: give a break depth."}</p> : null}
      <dl className="adm-props">
        <dt>Depth</dt><dd>{range(run.depth_ft, "ft")}</dd>
        <dt>Speed</dt><dd>{range(run.spread_speed_mph, "mph", 1)}</dd>
        <dt>Lines</dt><dd style={{ fontVariantNumeric: "tabular-nums" }}>{run.setups.length} of {run.lines}</dd>
      </dl>
      {run.setups.length ? <ol style={{ margin: 0, paddingLeft: "var(--space-5)", color: "var(--text-secondary)" }}>{run.setups.map((s) => <li key={s.rank}>{TYPE[s.lure_type] ?? s.lure_type}: {s.finish_name}</li>)}</ol> : null}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-1)" }} aria-label="Rules that fired">{run.fired.map((c) => <span key={c} className="mr-badge">{c}</span>)}</div>
    </section>
  );
}
