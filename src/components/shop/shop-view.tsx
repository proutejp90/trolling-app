"use client";
/**
 * Shop this setup (docs/PRICES.md, C2; the owner's board "Shop this setup, without a setup total"). One card a lure:
 * its picture, name and count, the verdict, then the store with the lowest known total as one tappable row, then the
 * other stores in place. There is no cart, so nothing is added across lures or stores.
 */
import { ArrowLeft, ArrowUpRight, Check, ChevronDown, Clock, Minus, RotateCw, TrendingUp } from "lucide-react";
import { useCallback, useEffect, useId, useState } from "react";
import { ChartFrame } from "@/components/charts/frame";
import { Line } from "@/components/charts/line";
import { TagButton, type ChipTone } from "@/components/ui/chip";
import { Choice } from "@/components/ui/choice";
import { LurePicture } from "@/components/ui/lure-picture";
import { Disclosure, Sheet, Skeleton } from "@/components/ui/motion";
import { dayWords, type DayLow } from "@/server/prices/offers";
import type { ShopItem, ShopOffer } from "@/server/prices/shop";
import { SHOP_COPY, shopSubtitle } from "@/lib/shop";

const VERDICT: Record<"good" | "typical" | "above", { tone: ChipTone; icon: typeof Check }> = {
  good: { tone: "sonar", icon: Check }, typical: { tone: "neutral", icon: Minus }, above: { tone: "warn", icon: TrendingUp },
};

/** One store's offer: the whole row is the link, through /go so the click is counted. */
function OfferRow({ o, rank, lead }: { o: ShopOffer; rank: number; lead: boolean }) {
  const w = o.words;
  return (
    <a href={`/go/${o.id}?r=${rank}`} target="_blank" rel="noopener sponsored" className={`shop-offer ${lead ? "shop-offer-lead" : ""}`} aria-label={w.label} data-offer={o.id} data-rank={rank}>
      <span className="shop-offer-words">
        {o.label ? <span className="shop-offer-kicker">{o.label === "maker" ? "From the maker" : "Lowest known total"}</span> : null}
        <span className="shop-offer-store">{o.store_name}</span>
        <span className="shop-offer-break">{w.breakdown}{w.sale ? <> · <s>{w.sale.replace("Was ", "")}</s> sale</> : null}</span>
      </span>
      <span className="shop-offer-price">
        <span className="shop-offer-num font-data" data-price>{w.price}</span>
        {w.per ? <span className="shop-offer-per">{w.per}</span> : null}
      </span>
      <ArrowUpRight aria-hidden="true" size={20} strokeWidth={2.5} className="shop-offer-go" />
    </a>
  );
}

function HistorySheet({ item, open, onClose }: { item: ShopItem; open: boolean; onClose: () => void }) {
  const [range, setRange] = useState<"30" | "90" | "365">("90");
  const days: DayLow[] = item.history.slice(-Number(range));
  const v = item.verdict;
  const low = days.length ? days.reduce((m, d) => (d.usd < m.usd ? d : m)) : null;
  const short = item.history.length < 7;
  return (
    <Sheet open={open} onClose={onClose} className="shop-history" aria-label={`Price history: ${item.title}`}>
      <div className="shop-history-top" data-sheet-handle>
        <span className="lure-zoom-grab" aria-hidden="true" />
        <p className="wl-label">Price history</p>
        <h2 className="shop-history-title">{item.title}</h2>
      </div>
      <div className="shop-history-body">
        {short ? (
          <p className="text-ink-2" data-history-short>{SHOP_COPY.tracking(item.history[0] ? dayWords(item.history[0].day) : null)}</p>
        ) : (
          <>
            {v ? (
              <>
                <dl className="shop-history-cells">
                  <div><dt>Now</dt><dd className="font-data">${v.now.toFixed(2)}</dd></div>
                  <div><dt>90-day low</dt><dd className="font-data">${v.low.toFixed(2)}</dd></div>
                  <div><dt>90-day avg</dt><dd className="font-data">${v.avg.toFixed(2)}</dd></div>
                </dl>
                <p className="shop-history-verdict" data-verdict={v.kind}>{v.line}</p>
              </>
            ) : null}
            <Choice legend="Show" value={range} onChange={setRange} options={[{ value: "30", label: "30 days" }, { value: "90", label: "90 days" }, { value: "365", label: "1 year" }] as const} />
            <ChartFrame
              title="Lowest price for one lure, in stock" source="Tracked stores, checked several times a day"
              table={{ caption: "Lowest price for one lure, by day", head: ["Day", "Lowest"], rows: days.map((d) => [dayWords(d.day), `$${d.usd.toFixed(2)}`]) }}
            >
              <Line
                label={`Lowest price over ${range === "365" ? "a year" : `${range} days`}`}
                points={days.map((d, i) => ({ x: i, y: d.usd, tap: `${dayWords(d.day)}: $${d.usd.toFixed(2)}` }))}
                xTicks={days.length ? [{ x: 0, label: dayWords(days[0]!.day) }, { x: days.length - 1, label: "Today" }] : []}
                format={(n) => `$${n.toFixed(2)}`} mark={low ? days.indexOf(low) : null}
              />
            </ChartFrame>
          </>
        )}
      </div>
    </Sheet>
  );
}

function LureCard({ item }: { item: ShopItem }) {
  const [more, setMore] = useState(false);
  const [history, setHistory] = useState(false);
  const body = useId();
  const [first, ...rest] = item.offers;
  const v = item.verdict;
  const Icon = v ? VERDICT[v.kind].icon : Clock;
  const tag = v || item.history.length ? (
    <TagButton tone={v ? VERDICT[v.kind].tone : "neutral"} onClick={() => setHistory(true)} aria-label={`${v ? v.tag : "Price history"}. See the price history`} className="shop-verdict" data-verdict-tag={v?.kind ?? "none"}>
      <Icon aria-hidden="true" size={14} strokeWidth={2.5} />{v ? v.tag : "History"}
    </TagButton>
  ) : null;
  return (
    <article className="shop-card wl-panel wl-glass-panel" aria-labelledby={`${body}-t`} data-shop-item={item.colorway}>
      <div className="shop-head">
        <span className="shop-pic" aria-hidden="true"><LurePicture picture={{ look: item.look, photo: item.photo }} size={48} /></span>
        <span className="shop-head-words">
          <h2 id={`${body}-t`} className="shop-title">{item.title}</h2>
          <span className="shop-sub">{item.lure} · need {item.qty}</span>
        </span>
      </div>
      {first ? (
        <>
          <OfferRow o={first} rank={1} lead />
          {/* Everything else: the other stores, and the verdict that opens the price history. */}
          <div className="shop-foot">
            {rest.length ? (
              <button type="button" className="shop-more" aria-expanded={more} aria-controls={body} onClick={() => setMore((m) => !m)} data-more>
                <span>{rest.length} more {rest.length === 1 ? "store" : "stores"}</span>
                <ChevronDown aria-hidden="true" size={20} strokeWidth={2.5} className={`m-chev ${more ? "rotate-180" : ""}`} />
              </button>
            ) : <span className="shop-more-none" />}
            {tag}
          </div>
          {rest.length ? (
            <Disclosure open={more} id={body}>
              <div className="shop-rest">{rest.map((o, i) => <OfferRow key={o.id} o={o} rank={i + 2} lead={false} />)}</div>
            </Disclosure>
          ) : null}
          {item.updated ? (
            <p className={`shop-updated ${item.updated.stale ? "text-warn" : ""}`} data-updated={item.updated.stale ? "stale" : "fresh"}>
              <Clock aria-hidden="true" size={14} strokeWidth={2.5} />{item.updated.words}{item.updated.stale ? " · may have changed" : ""}
            </p>
          ) : null}
        </>
      ) : (
        <>
        <p className="shop-none" data-shop-none>
          {item.last_seen ? <><span className="text-ink">{SHOP_COPY.outOfStock}</span><span>{item.last_seen}</span></> : <span>{SHOP_COPY.noStores}</span>}
        </p>
        {tag ? <div className="shop-foot"><span className="shop-more-none" />{tag}</div> : null}
        </>
      )}
      <HistorySheet item={item} open={history} onClose={() => setHistory(false)} />
    </article>
  );
}

function CardSkeleton() {
  return (
    <div className="shop-card wl-panel wl-glass-panel" aria-hidden="true" data-shop-skeleton>
      <div className="shop-head"><Skeleton className="shop-pic" /><span className="shop-head-words"><Skeleton className="h-5 w-3/4" /><Skeleton className="h-4 w-1/2" /></span></div>
      <div className="shop-offer shop-offer-lead"><span className="shop-offer-words"><Skeleton className="h-4 w-1/3" /><Skeleton className="h-5 w-2/3" /><Skeleton className="h-4 w-1/2" /></span><Skeleton className="h-8 w-16" /></div>
      <div className="shop-foot"><div className="shop-more"><Skeleton className="h-4 w-1/3" /></div></div>
      <p className="shop-updated"><Skeleton className="h-4 w-1/4" /></p>
    </div>
  );
}

export function ShopView({ query, day, count }: { query: string; day: string | null; count: { lures: number; each: number | null } }) {
  const [state, setState] = useState<{ kind: "loading" } | { kind: "error" } | { kind: "ok"; items: ShopItem[] }>({ kind: "loading" });
  const load = useCallback(() => {
    setState({ kind: "loading" });
    fetch(`/api/prices/shop?i=${encodeURIComponent(query)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { items: ShopItem[] }) => setState({ kind: "ok", items: d.items }))
      .catch(() => setState({ kind: "error" }));
  }, [query]);
  useEffect(load, [load]);
  const back = () => { if (window.history.length > 1) window.history.back(); else window.location.assign("/"); };
  return (
    <div className="home-top shop-page" data-shop>
      <button type="button" className="port-back shop-back" onClick={back}><ArrowLeft size={18} strokeWidth={2.5} aria-hidden="true" />Back</button>
      <header className="shop-header">
        <h1 className="shop-h1" tabIndex={-1} data-screen-heading>Shop this setup</h1>
        <p className="shop-h1-sub">{shopSubtitle(day, count)}</p>
      </header>
      <div className="shop-cards" aria-busy={state.kind === "loading"}>
        {state.kind === "loading" ? Array.from({ length: count.lures }, (_, i) => <CardSkeleton key={i} />) : null}
        {state.kind === "error" ? (
          <div className="shop-card wl-panel wl-glass-panel shop-error" role="alert" data-shop-error>
            <p className="text-ink">{SHOP_COPY.error}</p>
            <button type="button" className="wl-btn wl-btn-secondary" onClick={load}><RotateCw aria-hidden="true" size={18} strokeWidth={2.5} />Retry</button>
          </div>
        ) : null}
        {state.kind === "ok" ? (state.items.length ? state.items.map((it) => <LureCard key={`${it.size}.${it.colorway}`} item={it} />) : <p className="text-ink-2">{SHOP_COPY.empty}</p>) : null}
      </div>
      <p className="shop-fine">{SHOP_COPY.fine(count.each)}</p>
    </div>
  );
}
