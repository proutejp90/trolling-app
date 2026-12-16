"use client";
/**
 * The price review queue (docs/PRICES.md, B3): store listings the matcher was not sure of, one at a time, beside the
 * catalog lure it proposed. Keyboard first: Enter confirms, P picks another lure, R rejects, N files it as not in
 * the catalog, I ignores, J and K move, Z undoes. Every action is also in the command menu. A listing's words are a
 * store's: shown as text, never acted on.
 */
import { ExternalLink } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LoadingLines } from "@/components/ui/motion";
import type { ActResult, CatalogHit, Diff, Queue, QueueAction, QueueItem, QueueTab, Side } from "@/server/prices/admin";
import { call } from "./call";

export interface AdminCommand { key: string; label: string; hint?: string; run: () => void }
const TABS: { id: QueueTab; label: string }[] = [{ id: "proposed", label: "Proposed" }, { id: "unmatched", label: "Unmatched" }, { id: "gaps", label: "Catalog gaps" }, { id: "confirmed", label: "Confirmed" }, { id: "ignored", label: "Ignored" }];
const FIELDS: { id: keyof Side; label: string }[] = [{ id: "brand", label: "Brand" }, { id: "lure", label: "Lure" }, { id: "size", label: "Size" }, { id: "finish", label: "Finish" }];
const MARK: Record<Exclude<Diff, "same">, { word: string; tone: string }> = { differs: { word: "Differs", tone: "mr-badge-warning" }, unstated: { word: "Not stated", tone: "mr-badge-info" } };
const DID: Record<string, string> = { confirm: "Confirmed", pick: "Matched to the lure you picked", reject: "Rejected: back in the unmatched pool", not_in_catalog: "Filed under Catalog gaps", ignore: "Ignored" };
const money = (i: Pick<QueueItem, "price" | "currency">) => `${i.currency === "CAD" ? "CA$" : "$"}${i.price.toFixed(2)}`;
const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
const pressable = (el: EventTarget | null) => el instanceof HTMLElement && (el.tagName === "BUTTON" || el.tagName === "A");

export function PricesTab({ say, commands, paused }: { say: (text: string, undo?: () => void) => void; commands: (c: AdminCommand[]) => void; paused: boolean }) {
  const [tab, setTab] = useState<QueueTab>("proposed");
  const [data, setData] = useState<Queue | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  const [picking, setPicking] = useState(false);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const stage = useRef<HTMLDivElement>(null);
  /** Saves go to the server one after another, in the order the keys were pressed. */
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  /** Listings decided on screen whose save has not been answered yet. A refresh that lands meanwhile must not bring them back. */
  const pending = useRef<Set<string>>(new Set());
  const tabRef = useRef(tab);
  tabRef.current = tab;

  const load = useCallback(async (which: QueueTab, quiet = false) => {
    if (!quiet) { setData(null); setError(null); }
    try {
      const r = await call(`/api/admin/prices?tab=${which}`);
      if (!r.ok) throw new Error(String(r.status));
      const q = (await r.json()) as Queue;
      if (tabRef.current !== which) return;
      const items = q.items.filter((i) => !pending.current.has(i.id));
      setData({ ...q, items }); setAt((i) => Math.min(i, Math.max(0, items.length - 1)));
    } catch { if (!quiet) setError("Couldn't load. Check your connection and try again."); }
  }, []);
  useEffect(() => { setAt(0); setChosen(new Set()); setPicking(false); void load(tab); }, [tab, load]);

  // After a change of tab the old tab's rows are still in hand for a moment: they are never drawn under the new name.
  const shown = data && data.tab === tab ? data : null;
  const item = tab === "proposed" ? shown?.items[at] ?? null : null;

  /** Sends one action. The screen has already moved on; a refusal reloads the queue and says why. */
  const send = useCallback((a: QueueAction, after?: (r: ActResult & { ok: true }) => void) => {
    const ids = a.action === "ignore" ? a.ids : a.action === "undo" ? [] : [a.id];
    for (const id of ids) pending.current.add(id);
    // Once the server has answered, well or not, the listing is no longer waiting on a save.
    const answered = () => { for (const id of ids) pending.current.delete(id); };
    chain.current = chain.current.then(async () => {
      try {
        const r = await call("/api/admin/prices", { method: "POST", body: JSON.stringify(a) });
        const out = (await r.json().catch(() => null)) as ActResult | null;
        answered();
        if (!out || !out.ok) { say(out && !out.ok ? out.error : "Couldn't save. Try again."); await load(tabRef.current, true); return; }
        after?.(out);
      } catch { answered(); say("Couldn't save. Check your connection and try again."); await load(tabRef.current, true); }
    });
    return chain.current;
  }, [say, load]);

  const undo = useCallback(() => {
    void send({ action: "undo" }, (r) => { say(`Undone: ${r.count} ${r.count === 1 ? "listing" : "listings"} put back${r.alias ? `, and the wording "${r.alias}" forgotten` : ""}.`); void load(tabRef.current, true); });
  }, [send, say, load]);

  /** Takes the listing in front off the screen, counts it, and tells the server. The next one is already showing. */
  const decide = useCallback((a: Exclude<QueueAction, { action: "undo" } | { action: "ignore" }> | { action: "ignore"; ids: string[] }) => {
    const ids = a.action === "ignore" ? a.ids : [a.id];
    setData((d) => {
      if (!d) return d;
      const items = d.items.filter((i) => !ids.includes(i.id)), gone = d.items.length - items.length;
      const counts = { ...d.counts, [d.tab]: Math.max(0, d.counts[d.tab] - gone) };
      if (a.action === "confirm" || a.action === "pick") { counts.confirmed += gone; counts.confirmed_today += gone; }
      if (a.action === "ignore") counts.ignored += gone;
      if (a.action === "not_in_catalog") counts.gaps += gone;
      if (a.action === "reject") counts.unmatched += gone;
      return { ...d, items, counts, can_undo: true };
    });
    setAt((i) => Math.max(0, Math.min(i, (data?.items.length ?? 1) - ids.length - 1)));
    setPicking(false); setChosen(new Set());
    stage.current?.focus();
    void send(a, (r) => {
      say(`${DID[a.action]}${r.count > 1 ? `: ${r.count} listings` : ""}${r.alias ? `. Learned "${r.alias}" for this colour` : ""}.`, undo);
      // The page holds the first 60. When few are left on screen and more wait, fetch the next ones quietly.
      setData((d) => { if (d && d.tab === "proposed" && d.items.length < 5 && d.counts.proposed > d.items.length) void load("proposed", true); return d; });
    });
  }, [data, send, say, undo, load]);

  const confirm = useCallback(() => { if (item && item.candidate) decide({ action: "confirm", id: item.id }); }, [item, decide]);
  const move = useCallback((by: number) => { setPicking(false); setAt((i) => Math.max(0, Math.min((data?.items.length ?? 1) - 1, i + by))); }, [data]);
  const ignoreChosen = useCallback(() => { if (chosen.size) decide({ action: "ignore", ids: [...chosen] }); }, [chosen, decide]);

  // The queue's keys. They are handled before the admin shell's own J and K, and never while typing or in the menu.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (paused || e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const run = (fn: () => void) => { e.preventDefault(); e.stopPropagation(); fn(); };
      if (k === "z") return run(undo);
      if (tab === "unmatched" && k === "i" && chosen.size) return run(ignoreChosen);
      if (tab !== "proposed" || picking) return;
      if (k === "j") return run(() => move(1));
      if (k === "k") return run(() => move(-1));
      if (!item) return;
      if (k === "Enter" && (!pressable(e.target) || (e.target as HTMLElement).dataset.confirm !== undefined)) return run(confirm);
      if (k === "p") return run(() => setPicking(true));
      if (k === "r") return run(() => decide({ action: "reject", id: item.id }));
      if (k === "n") return run(() => decide({ action: "not_in_catalog", id: item.id }));
      if (k === "i") return run(() => decide({ action: "ignore", ids: [item.id] }));
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [paused, tab, item, picking, chosen, confirm, decide, move, undo, ignoreChosen]);

  // Everything the keys do is also in the command menu.
  useEffect(() => {
    const c: AdminCommand[] = TABS.map((t) => ({ key: `prices:tab:${t.id}`, label: `Price matches: show ${t.label.toLowerCase()}`, run: () => setTab(t.id) }));
    if (tab === "proposed" && item) {
      if (item.candidate) c.unshift({ key: "prices:confirm", label: "Confirm this match", hint: "Enter", run: confirm });
      c.push(
        { key: "prices:pick", label: "Pick another lure for this listing", hint: "P", run: () => setPicking(true) },
        { key: "prices:reject", label: "Reject this match", hint: "R", run: () => decide({ action: "reject", id: item.id }) },
        { key: "prices:gap", label: "Mark this listing as not in the catalog", hint: "N", run: () => decide({ action: "not_in_catalog", id: item.id }) },
        { key: "prices:ignore", label: "Ignore this listing", hint: "I", run: () => decide({ action: "ignore", ids: [item.id] }) },
        { key: "prices:next", label: "Next listing", hint: "J", run: () => move(1) }, { key: "prices:prev", label: "Previous listing", hint: "K", run: () => move(-1) },
      );
    }
    if (tab === "unmatched" && chosen.size) c.push({ key: "prices:ignore-chosen", label: `Ignore the ${chosen.size} selected ${chosen.size === 1 ? "listing" : "listings"}`, hint: "I", run: ignoreChosen });
    c.push({ key: "prices:undo", label: "Undo the last price match action", hint: "Z", run: undo });
    commands(c);
    return () => commands([]);
  }, [tab, item, chosen, confirm, decide, move, undo, ignoreChosen, commands]);

  const counts = data?.counts;
  return (
    <div className="adm-prices" data-admin-prices>
      <div className="adm-tabs" role="tablist" aria-label="Price matches">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" id={`prices-tab-${t.id}`} aria-selected={tab === t.id} aria-controls="prices-panel" className="adm-tab" onClick={() => setTab(t.id)}>
            {t.label}{counts ? <span className="mr-badge" data-count={t.id}>{counts[t.id]}</span> : null}
          </button>
        ))}
      </div>
      <div id="prices-panel" role="tabpanel" aria-labelledby={`prices-tab-${tab}`} ref={stage} tabIndex={-1} className="adm-prices-panel">
        {error ? <div className="adm-empty" role="alert"><h2>Couldn&apos;t load</h2><p>{error}</p><button type="button" className="mr-btn mr-btn-secondary" onClick={() => void load(tab)}>Try again</button></div> : null}
        {!error && !shown ? <LoadingLines label="Loading the queue" lines={4} /> : null}
        {!error && shown && tab === "proposed" ? (item ? (
          <Review key={item.id} item={item} at={at} of={shown.items.length} waiting={shown.counts.proposed} picking={picking} canUndo={shown.can_undo}
            onConfirm={confirm} onPick={() => setPicking(true)} onClosePick={() => { setPicking(false); stage.current?.focus(); }} onPicked={(h) => decide({ action: "pick", id: item.id, colorway_id: h.colorway_id, model_size_id: h.model_size_id })}
            onReject={() => decide({ action: "reject", id: item.id })} onGap={() => decide({ action: "not_in_catalog", id: item.id })} onIgnore={() => decide({ action: "ignore", ids: [item.id] })} onUndo={undo} onMove={move} />
        ) : (
          <div className="adm-empty" data-queue-clear>
            <h2>Queue clear</h2>
            <p>{shown.counts.confirmed_today} confirmed today. New proposals arrive as the matching job works through the stores.</p>
            {shown.can_undo ? <button type="button" className="mr-btn mr-btn-secondary" onClick={undo}>Undo the last action <kbd className="mr-kbd">Z</kbd></button> : null}
          </div>
        )) : null}
        {!error && shown && tab === "unmatched" ? <Unmatched items={shown.items} total={shown.counts.unmatched} chosen={chosen} setChosen={setChosen} onIgnore={ignoreChosen} /> : null}
        {!error && shown && tab === "gaps" ? (shown.gaps.length ? (
          <>
            <div className="adm-group">Listings you marked as lures the catalog lacks, by brand, most listings first. Add the lure to the catalog file and they can be matched.</div>
            <ul className="adm-list" aria-label="Catalog gaps">
              {shown.gaps.map((g) => (
                <li key={g.brand} className="mr-listrow adm-audit" data-gap={g.brand}>
                  <span className="mr-title">{g.brand}<span className="adm-audit-observed">{g.examples.join(" · ")}</span></span>
                  <span className="mr-meta"><span className="mr-badge">{g.listings} {g.listings === 1 ? "listing" : "listings"}</span></span>
                </li>
              ))}
            </ul>
          </>
        ) : <div className="adm-empty"><h2>No catalog gaps</h2><p>A listing you mark Not in catalog in the queue is listed here by brand.</p></div>) : null}
        {!error && shown && (tab === "confirmed" || tab === "ignored") ? (shown.items.length ? (
          <>
            <div className="adm-group">{tab === "confirmed" ? `The ${shown.items.length} most recent of ${shown.counts.confirmed} confirmed matches` : `${shown.items.length} of ${shown.counts.ignored} ignored listings`}</div>
            <div className="adm-table-wrap">
              <table className="adm-table">
                <thead><tr><th scope="col">Store</th><th scope="col">Listing</th>{tab === "confirmed" ? <><th scope="col">Catalog lure</th><th scope="col">By</th></> : null}<th scope="col" className="adm-num">Price</th></tr></thead>
                <tbody>
                  {shown.items.map((i) => (
                    <tr key={i.id}>
                      <td>{i.store}</td><td>{[i.product_title, i.variant_title].filter(Boolean).join(" / ")}</td>
                      {tab === "confirmed" ? <><td>{i.candidate ? [i.candidate.brand, i.candidate.lure, i.candidate.size, i.candidate.finish].join(" · ") : "Deleted from the catalog"}</td><td>{i.matched_by === "admin" ? "You" : i.matched_by === "model" ? "Model" : "Exact rule"}</td></> : null}
                      <td className="adm-num">{money(i)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : <div className="adm-empty"><h2>{tab === "confirmed" ? "No confirmed matches yet" : "Nothing ignored"}</h2><p>{tab === "confirmed" ? "A listing tied to a catalog lure, by the exact rule, the model or you, is listed here." : "A listing you ignore, such as a hat or a gift card, is listed here."}</p></div>) : null}
      </div>
    </div>
  );
}

/** One proposed match: the listing on the left, the catalog lure on the right, the same four fields on the same lines. */
function Review(p: {
  item: QueueItem; at: number; of: number; waiting: number; picking: boolean; canUndo: boolean;
  onConfirm: () => void; onPick: () => void; onClosePick: () => void; onPicked: (h: CatalogHit) => void; onReject: () => void; onGap: () => void; onIgnore: () => void; onUndo: () => void; onMove: (by: number) => void;
}) {
  const { item: i } = p;
  return (
    <section className="adm-review" aria-label="Proposed match" data-review={i.id}>
      <div className="adm-group">
        <span data-position>{p.at + 1} of {p.of}{p.waiting > p.of ? ` shown, ${p.waiting} waiting` : ""}</span> · highest confidence first ·
        <kbd className="mr-kbd">J</kbd><kbd className="mr-kbd">K</kbd> move · <kbd className="mr-kbd">⌘K</kbd> every action
      </div>
      <div className="adm-match" role="group" aria-label="Listing and proposed lure">
        <div className="adm-match-head adm-match-left">
          <h2>Store listing</h2>
          <span className="adm-match-sub">{i.store} · {money(i)}{i.available ? "" : " · out of stock"}{i.sku ? ` · ${i.sku}` : ""}</span>
          <a className="mr-btn mr-btn-ghost mr-btn-sm" href={i.url} target="_blank" rel="noopener noreferrer nofollow">Open at the store <ExternalLink size={12} aria-hidden="true" /></a>
        </div>
        <div className="adm-match-head adm-match-right">
          <h2>Proposed catalog lure</h2>
          {i.confidence !== null ? <span className="mr-badge mr-badge-accent" data-confidence>{Math.round(i.confidence * 100)}% sure</span> : null}
        </div>
        {FIELDS.map((f) => {
          const d = i.diff?.[f.id] ?? "same", mark = d === "same" ? null : MARK[d];
          return (
            <div key={f.id} className="adm-match-row" data-field={f.id} data-diff={i.candidate ? d : undefined}>
              <div className="adm-match-cell adm-match-left">
                <span className="adm-match-label">{f.label}</span>
                <span className="adm-match-value">{i.listing[f.id] || <span className="adm-match-none">Not given</span>}</span>
                {mark && i.candidate ? <span className={`mr-badge ${mark.tone}`}>{mark.word}</span> : null}
              </div>
              <div className="adm-match-cell adm-match-right">
                <span className="adm-match-label">{f.label}</span>
                {i.candidate ? <span className="adm-match-value">{i.candidate[f.id]}</span> : <span className="adm-match-value adm-match-none">{f.id === "brand" ? (i.candidate_gone ? "This lure was deleted from the catalog since it was proposed." : "No lure proposed.") : ""}</span>}
                {mark && i.candidate ? <span className={`mr-badge ${mark.tone}`}>{mark.word}</span> : null}
              </div>
            </div>
          );
        })}
      </div>
      {i.candidate_gone ? <p className="adm-note adm-match-gone" role="status">The proposed lure is gone, so there is nothing to confirm. Pick another lure, reject, or mark it not in the catalog.</p> : null}
      <div className="adm-actions" role="toolbar" aria-label="Decide">
        <button type="button" className="mr-btn mr-btn-primary" data-confirm disabled={!i.candidate} onClick={p.onConfirm}>Confirm <kbd className="mr-kbd">Enter</kbd></button>
        <button type="button" className="mr-btn mr-btn-secondary" aria-expanded={p.picking} onClick={p.onPick}>Pick other <kbd className="mr-kbd">P</kbd></button>
        <button type="button" className="mr-btn mr-btn-secondary" onClick={p.onReject}>Reject <kbd className="mr-kbd">R</kbd></button>
        <button type="button" className="mr-btn mr-btn-secondary" onClick={p.onGap}>Not in catalog <kbd className="mr-kbd">N</kbd></button>
        <button type="button" className="mr-btn mr-btn-secondary" onClick={p.onIgnore}>Ignore <kbd className="mr-kbd">I</kbd></button>
        <span className="adm-actions-end">
          <button type="button" className="mr-btn mr-btn-ghost" disabled={p.at === 0} onClick={() => p.onMove(-1)}>Previous <kbd className="mr-kbd">K</kbd></button>
          <button type="button" className="mr-btn mr-btn-ghost" disabled={p.at >= p.of - 1} onClick={() => p.onMove(1)}>Next <kbd className="mr-kbd">J</kbd></button>
          <button type="button" className="mr-btn mr-btn-ghost" disabled={!p.canUndo} onClick={p.onUndo}>Undo <kbd className="mr-kbd">Z</kbd></button>
        </span>
      </div>
      {p.picking ? <Picker start={i.listing.brand || i.candidate?.brand || ""} onClose={p.onClosePick} onPicked={p.onPicked} /> : null}
    </section>
  );
}

/** Pick other: the catalog by words, starting from the listing's brand. Arrows and Enter; Esc goes back. */
function Picker({ start, onClose, onPicked }: { start: string; onClose: () => void; onPicked: (h: CatalogHit) => void }) {
  const [text, setText] = useState(start ? `${start} ` : "");
  const [hits, setHits] = useState<CatalogHit[] | null>(null);
  const [at, setAt] = useState(0);
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      call(`/api/admin/prices/catalog?q=${encodeURIComponent(text)}`).then(async (r) => { if (!r.ok) throw new Error(); const b = (await r.json()) as { hits: CatalogHit[] }; if (live) { setHits(b.hits); setAt(0); } }).catch(() => { if (live) setHits([]); });
    }, 150);
    return () => { live = false; clearTimeout(t); };
  }, [text]);
  const active = Math.min(at, Math.max(0, (hits?.length ?? 1) - 1));
  return (
    <div className="adm-picker" role="group" aria-label="Pick another lure">
      <label className="mr-field" style={{ width: "auto" }}>
        <span className="mr-label">Search the catalog: brand, lure, size, colour</span>
        <input autoFocus className="mr-input" role="combobox" aria-expanded="true" aria-controls="adm-picker-list" aria-label="Search the catalog" value={text} onChange={(e) => setText(e.target.value)}
          onFocus={(e) => e.target.setSelectionRange(e.target.value.length, e.target.value.length)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setAt(Math.min((hits?.length ?? 1) - 1, active + 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setAt(Math.max(0, active - 1)); }
            else if (e.key === "Enter") { e.preventDefault(); const h = hits?.[active]; if (h) onPicked(h); }
            else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); }
          }} />
      </label>
      <ul className="adm-list adm-picker-list" id="adm-picker-list" role="listbox" aria-label="Catalog lures">
        {(hits ?? []).map((h, k) => (
          <li key={`${h.colorway_id}:${h.model_size_id ?? ""}`} role="option" aria-selected={k === active}>
            <button type="button" tabIndex={-1} className={`mr-listrow adm-row ${k === active ? "is-selected" : ""}`} onMouseEnter={() => setAt(k)} onClick={() => onPicked(h)}>
              <span className="mr-title">{h.brand} · {h.lure} · {h.size} · {h.finish}</span>
            </button>
          </li>
        ))}
      </ul>
      {hits && !hits.length ? <p className="adm-note">{text.trim() ? "No catalog lure has all of those words. Try fewer, or mark the listing Not in catalog." : "Type a brand, a lure or a colour."}</p> : null}
      <div className="mr-cmd-foot"><span><kbd className="mr-kbd">↑</kbd><kbd className="mr-kbd">↓</kbd> move</span><span><kbd className="mr-kbd">Enter</kbd> match to this lure</span><span><kbd className="mr-kbd">Esc</kbd> back</span></div>
    </div>
  );
}

/** Listings the matcher found nothing for: a table to select from, and one Ignore for all selected. */
function Unmatched({ items, total, chosen, setChosen, onIgnore }: { items: QueueItem[]; total: number; chosen: Set<string>; setChosen: (s: Set<string>) => void; onIgnore: () => void }) {
  const [filter, setFilter] = useState("");
  const q = filter.trim().toLowerCase();
  const shown = useMemo(() => items.filter((i) => !q || `${i.store} ${i.vendor ?? ""} ${i.product_title} ${i.variant_title ?? ""}`.toLowerCase().includes(q)), [items, q]);
  const all = shown.length > 0 && shown.every((i) => chosen.has(i.id));
  const flip = (id: string) => { const n = new Set(chosen); if (n.has(id)) n.delete(id); else n.add(id); setChosen(n); };
  if (!items.length) return <div className="adm-empty"><h2>Nothing unmatched</h2><p>Listings the matcher could not tie to a catalog lure are listed here.</p></div>;
  return (
    <>
      <div className="adm-group adm-bulk">
        <span>{shown.length} of {total} unmatched{total > items.length ? ` (first ${items.length} loaded)` : ""}</span>
        <input className="mr-input" type="search" aria-label="Filter unmatched listings" placeholder="Filter" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <span role="status">{chosen.size ? `${chosen.size} selected` : ""}</span>
        <button type="button" className="mr-btn mr-btn-secondary" disabled={!chosen.size} onClick={onIgnore}>Ignore selected <kbd className="mr-kbd">I</kbd></button>
      </div>
      <div className="adm-table-wrap">
        <table className="adm-table" data-unmatched>
          <thead><tr>
            <th scope="col" className="adm-check"><input type="checkbox" aria-label="Select every listing shown" checked={all} onChange={() => setChosen(all ? new Set() : new Set(shown.map((i) => i.id)))} /></th>
            <th scope="col">Store</th><th scope="col">Brand</th><th scope="col">Listing</th><th scope="col">Variant</th><th scope="col" className="adm-num">Price</th>
          </tr></thead>
          <tbody>
            {shown.map((i) => (
              <tr key={i.id} className={chosen.has(i.id) ? "is-selected" : undefined}>
                <td className="adm-check"><input type="checkbox" aria-label={`Select ${i.product_title}${i.variant_title ? `, ${i.variant_title}` : ""}`} checked={chosen.has(i.id)} onChange={() => flip(i.id)} /></td>
                <td>{i.store}</td><td>{i.vendor ?? ""}</td><td>{i.product_title}</td><td>{i.variant_title ?? ""}</td><td className="adm-num">{money(i)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

