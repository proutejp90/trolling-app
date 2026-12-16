"use client";
/**
 * Where to buy (docs/PRICES.md, phase C): the offers for one lure in the lure drawer, the sheet with every offer, and
 * the price history sheet. Each in-stock offer is one link through `/go/{listing}`, which counts the tap and sends
 * the angler to the store. Prices never include shipping, and the footer says so. With no confirmed listing nothing
 * is drawn at all.
 */
import { ChevronRight, Clock, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Chip } from "@/components/ui/chip";
import { CheckTile, Choice } from "@/components/ui/choice";
import { DataField, FieldGrid } from "@/components/ui/data-field";
import { Sheet, Skeleton, useLoadingShown } from "@/components/ui/motion";
import { Line } from "@/components/charts/line";
import {
  BADGE_WORDS, PANEL_OFFERS, SHIPPING_NOTE, historyView, lastSeenWords, money, offerLines, offerName, oldestSeen, shortDay, showOffers, stale, updatedWords,
  type OfferSort,
} from "@/lib/prices";
import { askHistory, useOffers, type HistoryState } from "@/lib/use-offers";
import type { Offer } from "@/server/prices/offers";

const BADGE_TONE = { best: "lume", maker: "sonar", sale: "neutral" } as const;

/** One offer: badge, store, price and chevron on a shared four-column grid, in two lines. In stock, the whole row is the link. */
export function OfferRow({ offer, rank }: { offer: Offer; rank: number }) {
  const lines = offerLines(offer);
  const inner = (
    <>
      <span className="buy-badge" aria-hidden="true">{offer.badge ? <Chip tone={BADGE_TONE[offer.badge]}>{BADGE_WORDS[offer.badge]}</Chip> : null}</span>
      <span className="buy-store" aria-hidden="true">{offer.store}</span>
      <span className="buy-price wl-num" aria-hidden="true" data-price>{lines.price}</span>
      <span className="buy-chev" aria-hidden="true">{offer.available ? <ChevronRight size={20} strokeWidth={2.5} /> : null}</span>
      <span className="buy-line2" aria-hidden="true">
        <span className="buy-note">{lines.note}</span>
        {lines.side ? <span className={`buy-side wl-num ${lines.struck ? "buy-was" : ""}`}>{lines.side}</span> : null}
      </span>
    </>
  );
  if (!offer.available) return <li className="buy-row buy-out" data-offer={offer.listing_id} data-out><span className="sr-only">{offerName(offer)}</span>{inner}</li>;
  return (
    <li className="buy-item" data-offer={offer.listing_id}>
      <a className="buy-row" href={`/go/${offer.listing_id}?r=${rank}`} target="_blank" rel="noopener sponsored" aria-label={offerName(offer)}>{inner}</a>
    </li>
  );
}

function Updated({ offers }: { offers: Offer[] }) {
  const [now] = useState(() => new Date());
  const oldest = oldestSeen(offers);
  if (!oldest) return null;
  const words = updatedWords(oldest, now);
  return stale(oldest, now) ? <span data-updated="stale"><Chip tone="warn" icon={Clock}>{words}</Chip></span> : <span data-updated="fresh">{words}</span>;
}

function SheetTop({ kicker, title, onClose }: { kicker: string; title: string; onClose: () => void }) {
  return (
    <div className="buy-sheet-top" data-sheet-handle>
      <span className="lure-zoom-grab" aria-hidden="true" />
      <div className="lure-zoom-head">
        <div className="min-w-0">
          <p className="wl-label">{kicker}</p>
          <h2 className="buy-sheet-title">{title}</h2>
        </div>
        <button type="button" className="lure-zoom-close wl-glass-control" aria-label="Close" onClick={onClose}><X aria-hidden="true" size={20} strokeWidth={2.5} /></button>
      </div>
    </div>
  );
}

const SORTS = [{ value: "price", label: "Lowest price" }, { value: "recent", label: "Recently updated" }] as const satisfies readonly { value: OfferSort; label: string }[];

/** Every offer for the lure (C5): in stock only unless switched off; out-of-stock rows are dimmed and not links. */
function AllOffers({ open, onClose, name, offers }: { open: boolean; onClose: () => void; name: string; offers: Offer[] }) {
  const [inStockOnly, setInStockOnly] = useState(true);
  const [by, setBy] = useState<OfferSort>("price");
  const list = showOffers(offers, { inStockOnly, by });
  return (
    <Sheet open={open} onClose={onClose} className="buy-sheet" aria-label={`All offers: ${name}`}>
      <>
        <SheetTop kicker="All offers" title={name} onClose={onClose} />
        <div className="buy-sheet-body" data-all-offers>
          <CheckTile checked={inStockOnly} onChange={() => setInStockOnly((v) => !v)}>In stock only</CheckTile>
          <Choice legend="Sort" options={SORTS} value={by} onChange={setBy} />
          {list.length
            ? <ul className="buy-list" aria-label="Offers">{list.map((o, i) => <OfferRow key={o.listing_id} offer={o} rank={i + 1} />)}</ul>
            : <p className="buy-quiet">Out of stock at tracked stores.</p>}
          <p className="buy-foot">{SHIPPING_NOTE}</p>
        </div>
      </>
    </Sheet>
  );
}

const RANGES = [{ days: 30, label: "30d", name: "30 days" }, { days: 90, label: "90d", name: "90 days" }, { days: 365, label: "1y", name: "1 year" }] as const;

/** Lowest in-stock price per day across stores (C6): three figures, one verdict, one line chart. The words are the chart's text alternative. */
function PriceHistory({ open, onClose, name, lureKey }: { open: boolean; onClose: () => void; name: string; lureKey: string }) {
  const [state, setState] = useState<HistoryState>({ status: "loading" });
  const [range, setRange] = useState<number>(90);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!open) return;
    let live = true;
    setState({ status: "loading" });
    askHistory(lureKey).then((h) => { if (live) setState({ status: "ready", ...h }); }).catch(() => { if (live) setState({ status: "error" }); });
    return () => { live = false; };
  }, [open, lureKey, tries]);
  const view = useMemo(() => (state.status === "ready" ? historyView(state.days, state.today) : null), [state]);
  const points = useMemo(() => {
    if (state.status !== "ready") return [];
    return state.days.filter((d) => d.day <= state.today).slice(-range).map((d, i) => ({ x: i, y: d.low, tap: d.low === null ? `${shortDay(d.day)}: out of stock` : `${shortDay(d.day)}: ${money(d.low)}`, day: d.day }));
  }, [state, range]);
  const low = points.reduce<number | null>((at, p, i) => (p.y !== null && (at === null || p.y < points[at]!.y!) ? i : at), null);
  const ticks = points.length ? [0, Math.floor((points.length - 1) / 2), points.length - 1].filter((v, i, all) => all.indexOf(v) === i).map((i) => ({ x: i, label: shortDay(points[i]!.day) })) : [];
  const dollars = (v: number | null) => (v === null ? null : money(v));
  return (
    <Sheet open={open} onClose={onClose} className="buy-sheet" aria-label={`Price history: ${name}`}>
      <>
        <SheetTop kicker="Price history" title={name} onClose={onClose} />
        <div className="buy-sheet-body" data-price-history>
          {state.status === "loading" ? <p role="status" className="buy-quiet">Loading the price history…</p> : null}
          {state.status === "error" ? (
            <div className="buy-error"><p>Couldn&apos;t load the price history.</p><button type="button" className="buy-text-btn" onClick={() => setTries((n) => n + 1)}>Retry</button></div>
          ) : null}
          {view ? (
            <>
              <FieldGrid cols={3} className="buy-figures">
                <DataField label="Now" value={dollars(view.now)} unit={undefined} size="md" sub={view.now === null ? "Out of stock" : undefined} />
                <DataField label="90-day low" value={dollars(view.low)} size="md" />
                <DataField label="90-day avg" value={dollars(view.avg)} size="md" />
              </FieldGrid>
              {view.verdict ? <p className="buy-verdict" data-verdict>{view.verdict}</p> : null}
              {view.chart ? (
                <>
                  <div className="buy-ranges" role="group" aria-label="Chart range">
                    {RANGES.map((r) => <button key={r.days} type="button" className="buy-range" aria-pressed={range === r.days} aria-label={r.name} onClick={() => setRange(r.days)}>{r.label}</button>)}
                  </div>
                  <Line points={points} label={`Lowest in-stock price each day, last ${RANGES.find((r) => r.days === range)!.name}, in dollars`} xTicks={ticks} format={(v) => `$${v % 1 ? v.toFixed(2) : v}`} mark={low} maxGap={1} height={180} />
                </>
              ) : <p className="buy-quiet" data-history-note>{view.note}</p>}
              <p className="buy-foot">The lowest in-stock price of one lure each day, across the stores tracked. {SHIPPING_NOTE}</p>
            </>
          ) : null}
        </div>
      </>
    </Sheet>
  );
}

/** The panel's shape while the offers are on their way: three rows, the action row and the two footer lines, at their final heights. */
function PanelSkeleton() {
  const shown = useLoadingShown(true);
  return (
    <div aria-busy="true" data-buy-loading>
      <p role="status" className="sr-only">Loading prices…</p>
      <div className="buy-list">{[0, 1, 2].map((i) => <div key={i} className="buy-row buy-skel">{shown ? <Skeleton className="h-9 w-full" /> : null}</div>)}</div>
      <div className="buy-actions" />
      <div className="buy-foot">{shown ? <Skeleton className="h-4 w-3/4" /> : null}</div>
    </div>
  );
}

/** Where to buy, in the lure drawer under the lure's facts. `lureKey` is the colour's id and the size's id. */
export function WhereToBuy({ lureKey, name }: { lureKey: string; name: string }) {
  const { of, retry } = useOffers([lureKey]);
  const state = of(lureKey);
  const [sheet, setSheet] = useState<"all" | "history" | null>(null);
  // A sheet opened from inside the drawer gives focus back to the button that opened it.
  const opener = useRef<HTMLButtonElement | null>(null);
  const show = (which: "all" | "history") => (e: { currentTarget: HTMLButtonElement }) => { opener.current = e.currentTarget; setSheet(which); };
  const hide = () => { setSheet(null); const b = opener.current; requestAnimationFrame(() => b?.focus()); };
  if (state.status === "ready" && !state.lure) return null;
  const offers = state.status === "ready" && state.lure ? state.lure.offers : [];
  const here = offers.filter((o) => o.available);
  const top = here.slice(0, PANEL_OFFERS);
  return (
    <section className="buy" aria-label="Where to buy" data-where-to-buy={state.status}>
      <h3 className="wl-label buy-label">Where to buy</h3>
      {state.status === "loading" ? <PanelSkeleton /> : null}
      {state.status === "error" ? (
        <div className="buy-error" data-buy-error><p>Couldn&apos;t load prices.</p><button type="button" className="buy-text-btn" onClick={retry}>Retry</button></div>
      ) : null}
      {state.status === "ready" && state.lure ? (
        <>
          {top.length
            ? <ul className="buy-list" aria-label="Offers">{top.map((o, i) => <OfferRow key={o.listing_id} offer={o} rank={i + 1} />)}</ul>
            : <div className="buy-none" data-buy-none><p>Out of stock at tracked stores</p>{state.lure.last_seen ? <p className="buy-quiet">{lastSeenWords(state.lure.last_seen)}</p> : null}</div>}
          <div className="buy-actions">
            {here.length > PANEL_OFFERS ? <button type="button" className="buy-text-btn" aria-haspopup="dialog" onClick={show("all")}>See all {here.length} offers</button> : <span />}
            <button type="button" className="buy-text-btn" aria-haspopup="dialog" onClick={show("history")}>Price history</button>
          </div>
          <p className="buy-foot">{top.length ? <><Updated offers={top} />{" · "}</> : null}{SHIPPING_NOTE}</p>
          <AllOffers open={sheet === "all"} onClose={hide} name={name} offers={offers} />
          <PriceHistory open={sheet === "history"} onClose={hide} name={name} lureKey={lureKey} />
        </>
      ) : null}
    </section>
  );
}
