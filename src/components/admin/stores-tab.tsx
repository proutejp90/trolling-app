"use client";
/**
 * The admin Stores screen (docs/PRICES.md, B4): the stores the price job reads, one row each, with what the owner
 * enters by hand: shipping, currency, whether it ships to the US. Adding a store by its domain is a later phase.
 */
import { X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { LoadingLines } from "@/components/ui/motion";
import { shippingWords, syncLate, syncedWords } from "@/lib/price-stores";
import type { AdminStore, StoreSave } from "@/server/prices/admin";
import { call } from "./call";
import type { AdminCommand } from "./prices-tab";

const STATUS: Record<AdminStore["status"], { word: string; tone: string }> = { active: { word: "Active", tone: "mr-badge-success" }, paused: { word: "Paused", tone: "mr-badge-warning" }, blocked: { word: "Blocked by the store", tone: "mr-badge-danger" } };

export function StoresTab({ say, commands }: { say: (text: string) => void; commands: (c: AdminCommand[]) => void }) {
  const [list, setList] = useState<AdminStore[] | null>(null);
  const [now, setNow] = useState<Date>(new Date());
  const [error, setError] = useState<string | null>(null);
  const [unset, setUnset] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    call("/api/admin/prices/stores").then(async (r) => { if (!r.ok) throw new Error(String(r.status)); const b = (await r.json()) as { stores: AdminStore[]; now: string }; setList(b.stores); setNow(new Date(b.now)); })
      .catch(() => setError("Couldn't load. Check your connection and try again."));
  }, []);
  useEffect(() => { load(); }, [load]);

  const save = useCallback(async (body: StoreSave, done: string): Promise<string[] | null> => {
    const r = await call("/api/admin/prices/stores", { method: "POST", body: JSON.stringify(body) }).catch(() => null);
    const out = r ? ((await r.json().catch(() => ({}))) as { store?: AdminStore; problems?: string[] }) : null;
    if (!r || !r.ok || !out?.store) { const problems = out?.problems ?? ["Couldn't save. Check your connection and try again."]; say(problems[0]!); return problems; }
    setList((l) => (l ? l.map((s) => (s.id === out.store!.id ? out.store! : s)) : l)); say(done);
    return null;
  }, [say]);

  const sync = useCallback(async (s: AdminStore) => {
    setBusy(s.id);
    try {
      const r = await call("/api/admin/prices/stores", { method: "POST", body: JSON.stringify({ id: s.id, sync: true }) });
      const out = (await r.json().catch(() => ({}))) as { run?: { pages: number; listings: number; done: boolean; blocked: boolean; errors: string[] }; stores?: AdminStore[]; problems?: string[] };
      if (!r.ok || !out.run) { say(out.problems?.[0] ?? "Couldn't sync. Try again."); return; }
      if (out.stores) setList(out.stores);
      say(out.run.blocked ? `${s.name} refused the robot and is now blocked.` : out.run.errors.length ? `${s.name}: ${out.run.errors[0]}` : `${s.name}: read ${out.run.pages} ${out.run.pages === 1 ? "page" : "pages"}, ${out.run.listings} listings kept${out.run.done ? ", pass finished" : "; the job carries on from here"}.`);
    } catch { say("Couldn't sync. Check your connection and try again."); } finally { setBusy(null); }
  }, [say]);

  useEffect(() => {
    const c: AdminCommand[] = [{ key: "stores:unset", label: unset ? "Stores: show every store" : "Stores: show only shipping not set", run: () => setUnset((u) => !u) }];
    for (const s of list ?? []) {
      c.push({ key: `stores:edit:${s.id}`, label: `Edit ${s.name}`, run: () => setEditing(s.id) });
      if (s.status === "active") c.push({ key: `stores:sync:${s.id}`, label: `Sync ${s.name} now`, run: () => void sync(s) });
      c.push({ key: `stores:pause:${s.id}`, label: `${s.status === "active" ? "Pause" : "Resume"} ${s.name}`, run: () => void save({ id: s.id, status: s.status === "active" ? "paused" : "active" }, `${s.name} ${s.status === "active" ? "paused" : "resumed"}.`) });
    }
    commands(c);
    return () => commands([]);
  }, [list, unset, sync, save, commands]);

  if (error) return <div className="adm-empty" role="alert"><h2>Couldn&apos;t load</h2><p>{error}</p></div>;
  if (!list) return <LoadingLines label="Loading stores" />;
  const shown = list.filter((s) => !unset || shippingWords(s) === null);
  const missing = list.filter((s) => shippingWords(s) === null).length;
  const edit = list.find((s) => s.id === editing);
  return (
    <div className="adm-stores" data-admin-stores>
      <div className="adm-group adm-bulk">
        <span>{shown.length} of {list.length} stores · {missing} with shipping not set</span>
        <label className="adm-inline"><input type="checkbox" checked={unset} onChange={(e) => setUnset(e.target.checked)} /> Shipping not set</label>
      </div>
      <ul className="adm-list" aria-label="Stores">
        {shown.map((s) => {
          const ship = shippingWords(s), late = syncLate(s, now), st = STATUS[s.status];
          return (
            <li key={s.id} className="mr-listrow adm-store" data-store={s.domain}>
              <span className="mr-title"><span className="adm-store-name">{s.name}</span> <span className="adm-store-domain">{s.domain}</span>{s.is_house_store ? <span className="mr-badge mr-badge-accent">House store</span> : null}</span>
              <span className="mr-meta">
                <span className={`mr-badge ${st.tone}`} data-status><span className="mr-badge-dot" aria-hidden="true" />{st.word}</span>
                <span className={late ? "mr-badge mr-badge-danger" : "adm-store-fact"} data-sync>{late ? "Late: " : ""}{s.last_synced_at ? `synced ${syncedWords(s.last_synced_at, now).toLowerCase()}` : "never synced"}</span>
                <span className="adm-store-fact adm-num" data-matched>{s.matched} of {s.listings} matched</span>
                <span className="adm-store-fact">{s.currency}</span>
                {ship ? <span className="adm-store-fact" data-shipping>{ship}</span> : <span className="mr-badge mr-badge-warning" data-shipping>Shipping not set</span>}
                <button type="button" role="switch" aria-checked={s.ships_to_us} aria-label={`${s.name} ships to the US`} className="mr-btn mr-btn-secondary mr-btn-sm adm-switch"
                  onClick={() => void save({ id: s.id, ships_to_us: !s.ships_to_us }, `${s.name} ${s.ships_to_us ? "does not ship" : "ships"} to the US.`)}>Ships to US: {s.ships_to_us ? "Yes" : "No"}</button>
                <button type="button" className="mr-btn mr-btn-secondary mr-btn-sm" disabled={s.status !== "active" || busy === s.id} onClick={() => void sync(s)}>{busy === s.id ? "Syncing…" : "Sync now"}</button>
                <button type="button" className="mr-btn mr-btn-secondary mr-btn-sm" aria-label={`Edit ${s.name}`} onClick={() => setEditing(s.id)}>Edit</button>
                <button type="button" className="mr-btn mr-btn-ghost mr-btn-sm" aria-label={`${s.status === "active" ? "Pause" : "Resume"} ${s.name}`}
                  onClick={() => void save({ id: s.id, status: s.status === "active" ? "paused" : "active" }, `${s.name} ${s.status === "active" ? "paused" : "resumed"}.`)}>{s.status === "active" ? "Pause" : "Resume"}</button>
              </span>
            </li>
          );
        })}
      </ul>
      {!shown.length ? <div className="adm-empty"><h2>{list.length ? "Every store has shipping set" : "No stores yet"}</h2><p>{list.length ? "Nothing is waiting on a shipping amount." : "Stores are added from the probe's results when the database is seeded."}</p>{list.length ? <button type="button" className="mr-btn mr-btn-secondary" onClick={() => setUnset(false)}>Show every store</button> : null}</div> : null}
      {edit ? <StorePanel key={edit.id} s={edit} onClose={() => setEditing(null)} onSave={async (body) => { const problems = await save(body, `${body.name ?? edit.name} saved.`); if (!problems) setEditing(null); return problems; }} /> : null}
    </div>
  );
}

const amount = (s: string): number | null | undefined => { const t = s.trim().replace(/^\$/, ""); if (t === "") return null; const n = Number(t); return Number.isFinite(n) ? n : undefined; };

/** One store's details. Shipping is typed from the store's own policy page; empty means not known. */
function StorePanel({ s, onClose, onSave }: { s: AdminStore; onClose: () => void; onSave: (b: StoreSave) => Promise<string[] | null> }) {
  const [name, setName] = useState(s.name);
  const [flat, setFlat] = useState(s.flat_shipping_usd === null ? "" : String(s.flat_shipping_usd));
  const [free, setFree] = useState(s.free_shipping_min_usd === null ? "" : String(s.free_shipping_min_usd));
  const [currency, setCurrency] = useState(s.currency);
  const [fx, setFx] = useState(String(s.fx_to_usd));
  const [ships, setShips] = useState(s.ships_to_us);
  const [house, setHouse] = useState(s.is_house_store);
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }; window.addEventListener("keydown", onKey, true); return () => window.removeEventListener("keydown", onKey, true); }, [onClose]);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const f = amount(flat), m = amount(free), rate = Number(fx);
    const found = [f === undefined ? "Flat shipping is a dollar amount, or empty." : null, m === undefined ? "The free-shipping minimum is a dollar amount, or empty." : null, !(rate > 0) ? "The exchange rate is a number above 0." : null].filter((x): x is string => x !== null);
    if (found.length) { setProblems(found); return; }
    setBusy(true); setProblems([]);
    const back = await onSave({ id: s.id, name, flat_shipping_usd: f as number | null, free_shipping_min_usd: m as number | null, currency, fx_to_usd: rate, ships_to_us: ships, is_house_store: house });
    setBusy(false);
    if (back) setProblems(back);
  }
  // The panel belongs to the admin shell, beside the content, so it is placed there and not inside the list it edits.
  const shell = typeof document === "undefined" ? null : document.querySelector(".adm");
  if (!shell) return null;
  return createPortal(
    <aside className="adm-panel adm-panel-over" aria-label={`Edit ${s.name}`}>
      <div className="adm-panel-head"><h2>Edit store</h2><button type="button" className="mr-btn mr-btn-ghost mr-btn-icon" aria-label="Close" onClick={onClose}><X aria-hidden="true" /></button></div>
      <form className="adm-panel-body" onSubmit={submit} noValidate>
        <p className="adm-note">{s.domain}</p>
        <label className="mr-field"><span className="mr-label">Name</span><input autoFocus className="mr-input" value={name} onChange={(e) => { setName(e.target.value); setProblems([]); }} /></label>
        <label className="mr-field"><span className="mr-label">Flat shipping, US dollars</span><input className="mr-input" inputMode="decimal" placeholder="Not set" value={flat} onChange={(e) => { setFlat(e.target.value); setProblems([]); }} /><span className="mr-help">What the store charges to ship an order. Leave empty when you don&apos;t know.</span></label>
        <label className="mr-field"><span className="mr-label">Free shipping from, US dollars</span><input className="mr-input" inputMode="decimal" placeholder="Not set" value={free} onChange={(e) => { setFree(e.target.value); setProblems([]); }} /><span className="mr-help">The order total above which shipping is free.</span></label>
        <label className="mr-field"><span className="mr-label">Currency</span><select className="mr-input" value={currency} onChange={(e) => setCurrency(e.target.value as AdminStore["currency"])}><option value="USD">USD</option><option value="CAD">CAD</option></select></label>
        <label className="mr-field"><span className="mr-label">One unit of its currency in US dollars</span><input className="mr-input" inputMode="decimal" value={fx} onChange={(e) => { setFx(e.target.value); setProblems([]); }} /><span className="mr-help">1 for a US store. Set by hand for a Canadian one.</span></label>
        <label className="adm-inline"><input type="checkbox" checked={ships} onChange={(e) => setShips(e.target.checked)} /> Ships to the US</label>
        <label className="adm-inline"><input type="checkbox" checked={house} onChange={(e) => setHouse(e.target.checked)} /> House store (your own shop)</label>
        {problems.length ? <ul role="alert" className="adm-error adm-problems">{problems.map((p) => <li key={p}>{p}</li>)}</ul> : null}
        <button type="submit" className="mr-btn mr-btn-primary" style={{ alignSelf: "flex-start" }} disabled={busy}>{busy ? "Saving…" : "Save store"}</button>
      </form>
    </aside>,
    shell,
  );
}
