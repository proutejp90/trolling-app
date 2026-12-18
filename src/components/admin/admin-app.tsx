"use client";

import { LoadingLines } from "@/components/ui/motion";
import { ArrowLeft, Camera, ClipboardList, MessageCircleQuestion, GitCompareArrows, Inbox, ListChecks, Menu, Moon, Search, SlidersHorizontal, Store, Sun, Tags, TriangleAlert, Trophy, Waves, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AdminAudit, AdminConflict, AdminModel, AdminRule, AdminSubmission, AdminThreshold } from "@/server/admin";
import { REASONS } from "@/lib/reasons";
import { supabase } from "@/lib/supabase";
import { call, day } from "./call";
import { RulePanel } from "./rule-panel";
import { AskTab } from "./ask-tab";
import { CamerasTab } from "./cameras-tab";
import { LakesTab } from "./lakes-tab";
import { BoardTab } from "./board-tab";
import { PricesTab, type AdminCommand } from "./prices-tab";
import { StoresTab } from "./stores-tab";

type View = "rules" | "thresholds" | "conflicts" | "audit" | "queue" | "ask" | "cameras" | "lakes" | "prices" | "stores" | "board";
/** Screens that load their own data: no count beside their name and no shared filter box. */
const OWN: ReadonlySet<View> = new Set(["ask", "cameras", "lakes", "prices", "stores", "board"]);
interface Overview { rules: AdminRule[]; thresholds: AdminThreshold[]; conflicts: AdminConflict[]; audit: AdminAudit[]; submissions: AdminSubmission[]; models: AdminModel[]; owner: string | null }
type Gate = { state: "loading" } | { state: "signed_out" } | { state: "forbidden" } | { state: "unavailable"; message: string } | { state: "ready" };
const VIEWS: { id: View; label: string; icon: typeof ListChecks; key: string }[] = [
  { id: "rules", label: "Rules", icon: ListChecks, key: "R" }, { id: "thresholds", label: "Thresholds", icon: SlidersHorizontal, key: "T" }, { id: "conflicts", label: "Rule conflicts", icon: GitCompareArrows, key: "C" },
  { id: "audit", label: "Rule audit", icon: ClipboardList, key: "A" },
  { id: "queue", label: "Lure queue", icon: Inbox, key: "Q" },
  { id: "ask", label: "Ask", icon: MessageCircleQuestion, key: "S" },
  { id: "cameras", label: "Cameras", icon: Camera, key: "M" },
  { id: "lakes", label: "Lakes", icon: Waves, key: "L" },
  { id: "prices", label: "Price matches", icon: Tags, key: "P" },
  { id: "stores", label: "Stores", icon: Store, key: "O" },
  { id: "board", label: "Port board", icon: Trophy, key: "B" },
];
const MONTH = ["", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const TYPE_WORD: Record<string, string> = { spoon: "Spoons", flasher_fly: "Flasher and fly", meat_rig: "Meat rigs", plug: "Plugs" };
const STAGE: Record<string, string> = { location: "Location", depth: "Depth", presentation: "Presentation", color: "Color", speed: "Speed", tip: "Tip" };
const TAG: Record<string, string> = { science: "Science", reports: "Reports", lore: "Experience" };
const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
/** A rule in the words the angler reads when it fires. A rule with none (a tip, say) is named by where it came from. */
const says = (r: AdminRule) => REASONS[r.code] ?? r.source_note;
const shown = (v: AdminThreshold["value"]) => (v === null ? "Not set" : typeof v === "number" ? String(v) : `${v.min} to ${v.max}`);

/** The owner's admin screens, in Meridian: a sidebar, a list, and a detail panel, all reachable from the keyboard. */
export function AdminApp() {
  const [gate, setGate] = useState<Gate>({ state: "loading" });
  const [data, setData] = useState<Overview | null>(null);
  const [view, setView] = useState<View>("rules");
  const [selected, setSelected] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [palette, setPalette] = useState(false);
  const [nav, setNav] = useState(false);
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  const [commands, setCommands] = useState<AdminCommand[]>([]);
  const say = useCallback((text: string, undo?: () => void) => setToast({ text, undo }), []);
  const list = useRef<HTMLUListElement>(null);
  const search = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    if (!supabase()) { setGate({ state: "unavailable", message: "Sign-in is not set up on this copy of the app." }); return; }
    try {
      const res = await call("/api/admin/overview");
      if (res.status === 401) { setGate({ state: "signed_out" }); return; }
      if (res.status === 403) { setGate({ state: "forbidden" }); return; }
      if (!res.ok) throw new Error(String(res.status));
      setData((await res.json()) as Overview);
      setGate({ state: "ready" });
    } catch { setGate({ state: "unavailable", message: "Couldn't load. Check your connection and try again." }); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { try { const t = localStorage.getItem("admin-theme"); if (t === "light" || t === "dark") setTheme(t); } catch { /* the default stands */ } }, []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 4000); return () => clearTimeout(t); }, [toast]);
  const flipTheme = useCallback(() => setTheme((t) => { const next = t === "dark" ? "light" : "dark"; try { localStorage.setItem("admin-theme", next); } catch { /* not remembered */ } return next; }), []);
  const go = useCallback((v: View) => { setView(v); setSelected(null); setFilter(""); setNav(false); setPalette(false); }, []);

  /** Turns a rule on or off. The row changes at once; the server is told; a failure puts it back and says so. */
  const toggleRule = useCallback((code: string, enabled: boolean, quiet = false) => {
    setData((d) => (d ? { ...d, rules: d.rules.map((r) => (r.code === code ? { ...r, enabled } : r)) } : d));
    if (!quiet) setToast({ text: `${code} ${enabled ? "enabled" : "disabled"}. The next recommendation uses it.`, undo: () => toggleRule(code, !enabled, true) });
    void call(`/api/admin/rules/${encodeURIComponent(code)}`, { method: "PATCH", body: JSON.stringify({ enabled }) }).then(async (res) => {
      if (!res.ok) throw new Error(String(res.status));
      const { rule } = (await res.json()) as { rule: AdminRule };
      setData((d) => (d ? { ...d, rules: d.rules.map((r) => (r.code === code ? rule : r)) } : d));
    }).catch(() => {
      setData((d) => (d ? { ...d, rules: d.rules.map((r) => (r.code === code ? { ...r, enabled: !enabled } : r)) } : d));
      setToast({ text: `Couldn't save ${code}. Check your connection and try again.` });
    });
  }, []);

  const q = filter.trim().toLowerCase();
  const rules = useMemo(() => (data?.rules ?? []).filter((r) => !q || `${r.code} ${r.stage} ${says(r)} ${r.source_note} ${r.tags.join(" ")}`.toLowerCase().includes(q)), [data, q]);
  const thresholds = useMemo(() => (data?.thresholds ?? []).filter((t) => !q || `${t.name} ${t.note} ${t.unit}`.toLowerCase().includes(q)), [data, q]);
  const rule = view === "rules" ? data?.rules.find((r) => r.code === selected) : undefined;
  const threshold = view === "thresholds" ? data?.thresholds.find((t) => t.name === selected) : undefined;
  const panel = Boolean(rule || threshold);

  // Keyboard: ⌘K palette, J and K through the rows, Enter opens, Esc closes, / filters, E turns a rule on or off.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((p) => !p); return; }
      if (e.key === "Escape") { if (palette) setPalette(false); else if (selected) setSelected(null); else if (nav) setNav(false); else if (typing(e.target)) (e.target as HTMLElement).blur(); return; }
      if (palette || typing(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      const rows = [...(list.current?.querySelectorAll<HTMLElement>("[data-row]") ?? [])];
      const at = rows.indexOf(document.activeElement as HTMLElement);
      if (e.key === "j" || e.key === "ArrowDown") { e.preventDefault(); rows[Math.min(rows.length - 1, at + 1)]?.focus(); }
      else if (e.key === "k" || e.key === "ArrowUp") { e.preventDefault(); rows[Math.max(0, at < 0 ? 0 : at - 1)]?.focus(); }
      else if (e.key === "/") { e.preventDefault(); search.current?.focus(); }
      else if (e.key === "e" && view === "rules") { const code = (at >= 0 ? rows[at]!.dataset.row : selected) ?? null; const r = data?.rules.find((x) => x.code === code); if (r) toggleRule(r.code, !r.enabled); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [palette, selected, nav, view, data, toggleRule]);

  if (gate.state !== "ready" || !data) {
    return (
      <div className="mr" data-mr-theme={theme} style={{ minHeight: "100vh" }}>
        <main className="adm-empty">
          <h1 className="adm-sr">Admin</h1>
          {gate.state === "loading" ? <LoadingLines label="Checking who you are…" lines={2} /> : null}
          {gate.state === "signed_out" ? <><h2>Sign in first</h2><p>The admin screens are for the owner. Sign in from the log, then come back here.</p><Link href="/log" className="mr-btn mr-btn-primary">Go to sign-in</Link></> : null}
          {gate.state === "forbidden" ? <><h2>This area is for the owner</h2><p>You are signed in, but this account is not the owner&apos;s. Nothing here is available to it.</p><Link href="/" className="mr-btn mr-btn-secondary">Back to the app</Link></> : null}
          {gate.state === "unavailable" ? <><h2>Not available</h2><p role="alert">{gate.message}</p><button type="button" className="mr-btn mr-btn-secondary" onClick={() => void load()}>Try again</button></> : null}
        </main>
      </div>
    );
  }

  const title = VIEWS.find((v) => v.id === view)!.label;
  const counts: Record<View, number> = { rules: data.rules.length, thresholds: data.thresholds.length, conflicts: data.conflicts.length, audit: data.audit.length, queue: data.submissions.filter((x) => x.status === "new").length, ask: 0, cameras: 0, lakes: 0, prices: 0, stores: 0, board: 0 };
  return (
    <div className="mr adm" data-mr-theme={theme} data-panel={panel ? "open" : "closed"} data-nav={nav ? "open" : "closed"}>
      <nav className="mr-sidebar adm-side" aria-label="Admin">
        <div className="mr-workspace"><span className="mr-avatar" aria-hidden="true">W</span><span>Waypoint</span></div>
        <button type="button" className="mr-navitem" style={{ border: 0, background: "none", width: "100%", font: "inherit", textAlign: "left" }} onClick={() => setPalette(true)}>
          <Search aria-hidden="true" /> Search and go <span className="mr-navcount"><kbd className="mr-kbd">⌘K</kbd></span>
        </button>
        <div className="mr-section-label">Logic</div>
        {VIEWS.map((v) => (
          <button key={v.id} type="button" className={`mr-navitem ${view === v.id ? "is-active" : ""}`} aria-current={view === v.id ? "page" : undefined} style={{ border: 0, background: view === v.id ? undefined : "none", width: "100%", font: "inherit", textAlign: "left" }} onClick={() => go(v.id)}>
            <v.icon aria-hidden="true" /> {v.label} {OWN.has(v.id) ? null : <span className="mr-navcount">{counts[v.id]}</span>}
          </button>
        ))}
        <div style={{ marginTop: "auto" }}>
          <button type="button" className="mr-navitem" style={{ border: 0, background: "none", width: "100%", font: "inherit", textAlign: "left" }} onClick={flipTheme}>
            {theme === "dark" ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />} {theme === "dark" ? "Light theme" : "Dark theme"}
          </button>
          <Link href="/" className="mr-navitem"><ArrowLeft aria-hidden="true" /> Back to the app</Link>
          {data.owner ? <div className="mr-section-label" style={{ paddingTop: "var(--space-2)" }}>Signed in as {data.owner}</div> : null}
        </div>
      </nav>

      <main className="adm-main">
        <div className="adm-top">
          <button type="button" className="mr-btn mr-btn-ghost mr-btn-icon adm-menu" aria-label="Open the menu" aria-expanded={nav} onClick={() => setNav(!nav)}><Menu aria-hidden="true" /></button>
          <h1>{title}</h1>
          {view !== "conflicts" && view !== "audit" && view !== "queue" && !OWN.has(view) ? <input ref={search} className="mr-input" type="search" aria-label={`Filter ${title.toLowerCase()}`} placeholder="Filter  /" value={filter} onChange={(e) => setFilter(e.target.value)} /> : null}
        </div>

        {view === "rules" ? (
          <>
            <div className="adm-group">{rules.length} of {data.rules.length} rules · {data.rules.filter((r) => !r.enabled).length} off · <kbd className="mr-kbd">J</kbd><kbd className="mr-kbd">K</kbd> move · <kbd className="mr-kbd">Enter</kbd> open · <kbd className="mr-kbd">E</kbd> on or off</div>
            <ul className="adm-list" ref={list} aria-label="Rules">
              {rules.map((r) => (
                <li key={r.code}>
                  <button type="button" data-row={r.code} className={`mr-listrow adm-row ${selected === r.code ? "is-selected" : ""}`} aria-current={selected === r.code ? "true" : undefined} onClick={() => setSelected(selected === r.code ? null : r.code)}>
                    <span className="mr-id">{r.code}</span>
                    <span className="mr-title" style={r.enabled ? undefined : { color: "var(--text-tertiary)" }}>{says(r)}</span>
                    <span className="mr-meta">
                      {r.tags.map((t) => <span key={t} className="mr-badge">{TAG[t] ?? t}</span>)}
                      <span className="mr-badge">{STAGE[r.stage] ?? r.stage}</span>
                      <span className={`mr-badge ${r.enabled ? "mr-badge-success" : "mr-badge-warning"}`}><span className="mr-badge-dot" aria-hidden="true" />{r.enabled ? "On" : "Off"}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {!rules.length ? <div className="adm-empty"><h2>No rules match</h2><p>Nothing matches &ldquo;{filter}&rdquo;. Clear the filter to see every rule.</p><button type="button" className="mr-btn mr-btn-secondary" onClick={() => setFilter("")}>Clear filter</button></div> : null}
          </>
        ) : null}

        {view === "thresholds" ? (
          <>
            <div className="adm-group">{thresholds.length} of {data.thresholds.length} thresholds · {data.thresholds.filter((t) => t.is_owner_estimate).length} are owner estimates</div>
            <ul className="adm-list" ref={list} aria-label="Thresholds">
              {thresholds.map((t) => (
                <li key={t.name}>
                  <button type="button" data-row={t.name} className={`mr-listrow adm-row ${selected === t.name ? "is-selected" : ""}`} aria-current={selected === t.name ? "true" : undefined} onClick={() => setSelected(selected === t.name ? null : t.name)}>
                    <span className="mr-title adm-mono">{t.name}</span>
                    <span className="mr-meta">
                      {t.is_owner_estimate ? <span className="mr-badge mr-badge-warning"><TriangleAlert size={12} aria-hidden="true" />Owner estimate</span> : null}
                      <span style={{ fontVariantNumeric: "tabular-nums" }}>{shown(t.value)}</span>
                      <span style={{ color: "var(--text-tertiary)", width: 56, textAlign: "right" }}>{t.unit}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {!thresholds.length ? <div className="adm-empty"><h2>No thresholds match</h2><p>Nothing matches &ldquo;{filter}&rdquo;.</p><button type="button" className="mr-btn mr-btn-secondary" onClick={() => setFilter("")}>Clear filter</button></div> : null}
          </>
        ) : null}

        {view === "conflicts" ? (data.conflicts.length ? (
          <>
            <div className="adm-group">Where anglers&apos; own logs have hits on a finish a rule leaves out. The rule still wins; this is for reviewing it.</div>
            <ul className="adm-list" aria-label="Rule conflicts">
              {data.conflicts.map((c) => (
                <li key={`${c.rule_code}/${c.finish_name}/${c.port}`} className="mr-listrow">
                  <span className="mr-id">{c.rule_code}</span>
                  <span className="mr-title">{c.finish_name} at {c.port}</span>
                  <span className="mr-meta">
                    <span style={{ fontVariantNumeric: "tabular-nums" }}>{c.hits} {c.hits === 1 ? "hit" : "hits"} in {c.passes} {c.passes === 1 ? "pass" : "passes"}</span>
                    <span className="mr-badge">{c.anglers} {c.anglers === 1 ? "angler" : "anglers"}</span>
                    <span style={{ color: "var(--text-tertiary)", fontSize: 12 }}>{day(c.last_seen_at)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </>
        ) : <div className="adm-empty"><h2>No conflicts</h2><p>This lists finishes a rule excludes that an angler&apos;s own log has hits on. None has been recorded.</p><button type="button" className="mr-btn mr-btn-secondary" onClick={() => go("rules")}>Go to rules</button></div>) : null}

        {view === "queue" ? (data.submissions.length ? (
          <>
            <div className="adm-group">Lures anglers who said yes logged that the catalog lacks, most anglers first. Rebuilt each night; no angler is named. Approving marks a lure for the catalog file, which you add and approve as before.</div>
            <ul className="adm-list" aria-label="Lure queue">
              {data.submissions.map((x) => (
                <SubmissionRow
                  key={x.id} x={x} models={data.models.filter((m) => m.lure_type === (x.lure_type === "flasher_fly" ? "fly" : x.lure_type) || (x.lure_type === "flasher_fly" && m.lure_type === "attractor"))}
                  onSaved={(saved) => { setData((d) => (d ? { ...d, submissions: d.submissions.map((y) => (y.id === saved.id ? saved : y)) } : d)); setToast({ text: `${saved.raw_name}: ${STATUS_WORD[saved.status]}.` }); }}
                />
              ))}
            </ul>
          </>
        ) : <div className="adm-empty"><h2>The queue is empty</h2><p>This lists lures anglers who said yes to improving the app logged that the catalog lacks. None has been logged yet.</p><button type="button" className="mr-btn mr-btn-secondary" onClick={() => go("rules")}>Go to rules</button></div>) : null}

        {view === "ask" ? <AskTab /> : null}

        {view === "cameras" ? <CamerasTab /> : null}
        {view === "lakes" ? <LakesTab /> : null}
        {view === "prices" ? <PricesTab say={say} commands={setCommands} paused={palette} /> : null}
        {view === "board" ? <BoardTab say={say} commands={setCommands} paused={palette} /> : null}
        {view === "stores" ? <StoresTab say={say} commands={setCommands} /> : null}

        {view === "audit" ? (data.audit.length ? (
          <>
            <div className="adm-group">Where the combined figures from anglers who said yes disagree with a rule. Rebuilt each night, {day(data.audit[0]!.built_at)} last. No rule changes itself.</div>
            <ul className="adm-list" aria-label="Rule audit">
              {data.audit.map((a, i) => (
                <li key={`${a.rule_code}/${i}`} className="mr-listrow adm-audit">
                  <span className="mr-id">{a.rule_code}</span>
                  <span className="mr-title">{a.expected}<span className="adm-audit-observed">{a.observed}</span></span>
                  <span className="mr-meta">
                    <span className="mr-badge">{[a.conditions.lure_type ? TYPE_WORD[a.conditions.lure_type] ?? a.conditions.lure_type : null, a.conditions.month ? MONTH[a.conditions.month] : null, a.conditions.depth_band_ft ? `${a.conditions.depth_band_ft} ft` : null].filter(Boolean).join(" · ")}</span>
                    <span className="mr-badge">{a.anglers} anglers</span>
                  </span>
                </li>
              ))}
            </ul>
          </>
        ) : <div className="adm-empty"><h2>Nothing to review</h2><p>This lists rules that the combined figures from anglers who said yes contradict. A figure needs at least five anglers, and none disagrees with a rule yet.</p><button type="button" className="mr-btn mr-btn-secondary" onClick={() => go("rules")}>Go to rules</button></div>) : null}
      </main>

      {rule ? (
        <RulePanel
          key={rule.code} rule={rule} onClose={() => setSelected(null)} onToggle={(enabled) => toggleRule(rule.code, enabled)}
          onSaved={(saved, what) => { setData((d) => (d ? { ...d, rules: d.rules.map((r) => (r.code === saved.code ? saved : r)) } : d)); setToast({ text: what }); }}
        />
      ) : null}
      {threshold ? <ThresholdPanel key={threshold.name} t={threshold} onClose={() => setSelected(null)} onSaved={(saved) => { setData((d) => (d ? { ...d, thresholds: d.thresholds.map((x) => (x.name === saved.name ? saved : x)) } : d)); setToast({ text: `${saved.name} saved. The next recommendation uses it.` }); }} /> : null}

      {palette ? <Palette extra={view === "prices" || view === "stores" || view === "board" ? commands : []} rules={data.rules} onClose={() => setPalette(false)} onGo={go} onRule={(code) => { go("rules"); setSelected(code); }} onTheme={() => { flipTheme(); setPalette(false); }} /> : null}
      <div role="status" aria-live="polite">
        {toast ? <div className="adm-toast m-toast"><span>{toast.text}</span>{toast.undo ? <button type="button" className="mr-btn mr-btn-ghost mr-btn-sm" onClick={() => { toast.undo!(); setToast(null); }}>Undo</button> : null}</div> : null}
      </div>
    </div>
  );
}

/** One threshold: what it is for, and its value as one number or a low and a high. */
function ThresholdPanel({ t, onClose, onSaved }: { t: AdminThreshold; onClose: () => void; onSaved: (t: AdminThreshold) => void }) {
  const range = t.value !== null && typeof t.value === "object";
  const [one, setOne] = useState(typeof t.value === "number" ? String(t.value) : "");
  const [min, setMin] = useState(range ? String((t.value as { min: number }).min) : "");
  const [max, setMax] = useState(range ? String((t.value as { max: number }).max) : "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const num = (s: string) => (s.trim() === "" ? NaN : Number(s));
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const value = range ? { min: num(min), max: num(max) } : num(one);
    if (range ? Number.isNaN((value as { min: number }).min) || Number.isNaN((value as { max: number }).max) : Number.isNaN(value as number)) { setError(range ? "Enter a low and a high number." : "Enter a number."); return; }
    setBusy(true); setError(null);
    try {
      const res = await call(`/api/admin/thresholds/${encodeURIComponent(t.name)}`, { method: "PATCH", body: JSON.stringify({ value }) });
      const body = (await res.json()) as { threshold?: AdminThreshold; error?: string };
      if (!res.ok || !body.threshold) setError(body.error ?? "Couldn't save. Try again."); else onSaved(body.threshold);
    } catch { setError("Couldn't save. Check your connection and try again."); } finally { setBusy(false); }
  }
  return (
    <aside className="adm-panel" aria-label={`Threshold ${t.name}`}>
      <div className="adm-panel-head"><h2 className="adm-mono" style={{ fontSize: 13 }}>{t.name}</h2><button type="button" className="mr-btn mr-btn-ghost mr-btn-icon" aria-label="Close" onClick={onClose}><X aria-hidden="true" /></button></div>
      <form className="adm-panel-body" onSubmit={save} noValidate>
        <p className="adm-note">{t.note || "No note."}</p>
        {t.is_owner_estimate ? <p className="mr-badge mr-badge-warning" style={{ alignSelf: "flex-start" }}><TriangleAlert size={12} aria-hidden="true" />Owner estimate: no research behind this value yet</p> : null}
        {range ? (
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: "var(--space-3)" }}>
            <label className="mr-field" style={{ width: "auto" }}><span className="mr-label">Low, {t.unit}</span><input className={`mr-input ${error ? "is-error" : ""}`} inputMode="decimal" value={min} onChange={(e) => { setMin(e.target.value); setError(null); }} /></label>
            <label className="mr-field" style={{ width: "auto" }}><span className="mr-label">High, {t.unit}</span><input className={`mr-input ${error ? "is-error" : ""}`} inputMode="decimal" value={max} onChange={(e) => { setMax(e.target.value); setError(null); }} /></label>
          </div>
        ) : (
          <label className="mr-field" style={{ width: "auto" }}><span className="mr-label">Value, {t.unit}</span><input className={`mr-input ${error ? "is-error" : ""}`} inputMode="decimal" value={one} onChange={(e) => { setOne(e.target.value); setError(null); }} /></label>
        )}
        {error ? <p role="alert" className="adm-error" style={{ margin: 0 }}>{error}</p> : null}
        <button type="submit" className="mr-btn mr-btn-primary" style={{ alignSelf: "flex-start" }} disabled={busy}><span key={busy ? "busy" : "idle"} className="m-value">{busy ? "Saving…" : "Save value"}</span></button>
        <dl className="adm-props"><dt>Changed</dt><dd>{day(t.updated_at)}</dd></dl>
      </form>
    </aside>
  );
}

/** The command palette: go to a screen, open a rule by its code, or switch theme. Arrow keys and Enter; Esc closes. */
function Palette({ extra, rules, onClose, onGo, onRule, onTheme }: { extra: AdminCommand[]; rules: AdminRule[]; onClose: () => void; onGo: (v: View) => void; onRule: (code: string) => void; onTheme: () => void }) {
  const [text, setText] = useState("");
  const [at, setAt] = useState(0);
  const q = text.trim().toLowerCase();
  const items = [
    // What the screen in front can do comes first, so its keys are also here.
    ...extra.map((c) => ({ key: c.key, label: c.label, hint: c.hint ?? "", run: () => { onClose(); c.run(); } })),
    ...VIEWS.map((v) => ({ key: `go:${v.id}`, label: `Go to ${v.label.toLowerCase()}`, hint: v.key, run: () => onGo(v.id) })),
    { key: "theme", label: "Switch theme", hint: "", run: onTheme },
    ...rules.map((r) => ({ key: `rule:${r.code}`, label: `Open ${r.code}: ${says(r)}`, hint: r.enabled ? "On" : "Off", run: () => onRule(r.code) })),
  ].filter((i) => !q || i.label.toLowerCase().includes(q)).slice(0, 9);
  const active = Math.min(at, Math.max(0, items.length - 1));
  return (
    <div className="adm-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="mr-cmd" role="dialog" aria-modal="true" aria-label="Search and go">
        <input
          autoFocus className="mr-cmd-input" role="combobox" aria-expanded="true" aria-controls="adm-cmd-list" aria-label="Type a command, a screen or a rule code" placeholder="Type a command or a rule code…" value={text}
          onChange={(e) => { setText(e.target.value); setAt(0); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setAt(Math.min(items.length - 1, active + 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setAt(Math.max(0, active - 1)); }
            else if (e.key === "Enter") { e.preventDefault(); items[active]?.run(); }
          }}
        />
        <div className="mr-cmd-list" id="adm-cmd-list" role="listbox">
          {items.map((i, k) => (
            <button key={i.key} type="button" role="option" aria-selected={k === active} className={`mr-cmd-item adm-cmd-item ${k === active ? "is-active" : ""}`} onMouseEnter={() => setAt(k)} onClick={i.run}>
              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{i.label}</span>
              {i.hint ? <span className="mr-badge">{i.hint}</span> : null}
            </button>
          ))}
          {!items.length ? <div className="mr-cmd-item" style={{ color: "var(--text-secondary)" }}>Nothing matches. Try a rule code such as R11.</div> : null}
        </div>
        <div className="mr-cmd-foot"><span><kbd className="mr-kbd">↑</kbd><kbd className="mr-kbd">↓</kbd> move</span><span><kbd className="mr-kbd">Enter</kbd> run</span><span><kbd className="mr-kbd">Esc</kbd> close</span></div>
      </div>
    </div>
  );
}

const STATUS_WORD: Record<AdminSubmission["status"], string> = { new: "back in the queue", approved: "approved for the catalog", merged: "merged", rejected: "rejected" };
const TYPE_LABEL: Record<string, string> = { spoon: "Spoon", flasher_fly: "Flasher and fly", meat_rig: "Meat rig", plug: "Plug" };

/** One queued lure, with the owner's three decisions. The words are an angler's, shown as text and never acted on. */
function SubmissionRow({ x, models, onSaved }: { x: AdminSubmission; models: AdminModel[]; onSaved: (s: AdminSubmission) => void }) {
  const [into, setInto] = useState<string>(x.merged_into ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function decide(status: AdminSubmission["status"]) {
    setBusy(true); setError(null);
    try {
      const res = await call(`/api/admin/submissions/${x.id}`, { method: "PATCH", body: JSON.stringify({ status, merged_into: status === "merged" ? into || null : null }) });
      const body = (await res.json().catch(() => null)) as { submission?: AdminSubmission; error?: string } | null;
      if (!res.ok || !body?.submission) setError(body?.error ?? "Couldn't save. Try again."); else onSaved(body.submission);
    } catch { setError("Couldn't save. Try again."); } finally { setBusy(false); }
  }
  const tone = x.status === "approved" ? "mr-badge-success" : x.status === "rejected" ? "mr-badge-warning" : "";
  return (
    <li className="mr-listrow adm-audit" data-submission={x.id}>
      <span className="mr-title">
        {x.raw_name}
        <span className="adm-audit-observed">{[TYPE_LABEL[x.lure_type] ?? x.lure_type, x.size_text, x.color_text].filter(Boolean).join(" · ")} · {x.anglers} {x.anglers === 1 ? "angler" : "anglers"}, {x.times_logged} {x.times_logged === 1 ? "pass" : "passes"}</span>
        {x.status === "merged" && x.merged_name ? <span className="adm-audit-observed">Merged into {x.merged_name}</span> : null}
        {error ? <span role="alert" className="adm-audit-observed" style={{ color: "var(--danger)" }}>{error}</span> : null}
      </span>
      <span className="mr-meta adm-queue-actions">
        <span className={`mr-badge ${tone}`}>{x.status === "new" ? "New" : x.status === "approved" ? "Approved" : x.status === "merged" ? "Merged" : "Rejected"}</span>
        {x.status === "new" ? (
          <>
            <button type="button" className="mr-btn mr-btn-secondary" disabled={busy} onClick={() => void decide("approved")}>Approve</button>
            <select className="mr-input" aria-label={`Catalog lure that ${x.raw_name} is`} value={into} onChange={(e) => setInto(e.target.value)}>
              <option value="">Merge into…</option>
              {models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
            <button type="button" className="mr-btn mr-btn-secondary" disabled={busy || !into} onClick={() => void decide("merged")}>Merge</button>
            <button type="button" className="mr-btn mr-btn-ghost" disabled={busy} onClick={() => void decide("rejected")}>Reject</button>
          </>
        ) : <button type="button" className="mr-btn mr-btn-ghost" disabled={busy} onClick={() => void decide("new")}>Reopen</button>}
      </span>
    </li>
  );
}
