"use client";
/**
 * The phone Home's top (docs/HOME-TOP.md): the advisory row, the "Run this today" card and the On the water now tiles.
 * Every number is one the result or the conditions already give; the words describe and never rate the day.
 */
import { Disclosure, Refresh } from "@/components/ui/motion";
import { ChevronDown, ChevronRight, CircleAlert, ShoppingBag, CircleCheck, Clock, Info, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import Link from "next/link";
import { shopHref, shopLines, shopRowSummary } from "@/lib/shop";
import type { Recommendation } from "@/server/recommend";
import type { StoredAlert } from "@/server/forecast-panel";
import { LurePicture } from "@/components/ui/lure-picture";
import { advisoryLine, answerScale, depthLine, lureLine, rangeText, readingStations, spreadDepth, spreadRows, waterNow, type AnswerScale, type Tile } from "@/lib/home-top";
import { confidenceLine, noReadings, readingsNote } from "@/lib/home-h1c";
import { SectionLabel } from "./home-rows";
import { windSpark } from "@/lib/home-view";
import { shortDate } from "@/lib/home-view";

// Low confidence is a note about the answer, not an error: an info mark, never a cross (docs/HOME-POLISH.md, 8).
const CONFIDENCE_ICON = { high: CircleCheck, medium: CircleAlert, low: Info } as const;

/** One active alert as one row on its solid ground. Tapping opens the full text at weather.gov, as before. */
export function AdvisoryRow({ alert, now, timeZone }: { alert: StoredAlert; now: string; timeZone: string }) {
  return (
    <a href={alert.url} target="_blank" rel="noreferrer" className="home-advisory bg-alert-soft" data-advisory aria-label={`${alert.event}. ${advisoryLine(alert, now, timeZone)}. Read the full text at weather.gov`}>
      <TriangleAlert aria-hidden="true" size={22} strokeWidth={2.5} className="shrink-0 text-alert" />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-alert">{alert.event}</span>
        <span className="block text-small text-ink">{advisoryLine(alert, now, timeZone)}</span>
      </span>
      <ChevronRight aria-hidden="true" size={20} strokeWidth={2.5} className="shrink-0 text-ink-2" />
    </a>
  );
}

/**
 * The answer card (docs/HOME-H1C.md, 3): the page's one h1, then confidence as one quiet line with its icon and word.
 * It stands while questions are open, holding the place of the answer. The brief is its own card above this one
 * (docs/HOME-POLISH.md, 6).
 */
export function AnswerShell({ rec, date, isToday, reason, fallbackReason = null, readingsAt = null, children, foot, fish = null }: {
  rec: Recommendation | null; date: string; isToday: boolean; reason?: string | null;
  /** The template's reason, used when the agent's is too long for the line. */ fallbackReason?: string | null;
  /** When today's readings are from ("3:01 PM"). */ readingsAt?: string | null;
  children: ReactNode; foot?: ReactNode;
  /** The fish picker: a setting of the answer, so at the top of its card (docs/HOME-NAV.md). */ fish?: ReactNode;
}) {
  const level = rec && rec.status === "ok" ? rec.confidence : null;
  const Icon = level ? CONFIDENCE_ICON[level] : null;
  return (
    <section className="wl-panel wl-glass-panel home-answer h1c-answer" data-answer>
      <header className="h1c-answer-head">
        <h1 className="h1c-title" tabIndex={-1} data-screen-heading>{isToday ? "Run this today" : `Run this on ${shortDate(date)}`}</h1>
        {level && Icon ? (
          <Refresh value={level} className="rounded-md">
            <p className="h1c-confidence" data-confidence={level}><Icon aria-hidden="true" size={16} strokeWidth={2.5} className="shrink-0" /><span>{confidenceLine(level, reason, fallbackReason, readingsAt)}</span></p>
          </Refresh>
        ) : null}
      </header>
      {fish ? <div className="h1c-answer-fish" data-answer-fish>{fish}</div> : null}
      {children}
      {foot}
    </section>
  );
}

/** Where a share of the dial (0 to 100) sits: the dial runs 270 degrees, from bottom left round to bottom right. */
const DIAL = { cx: 80, cy: 80, r: 58, start: 135, sweep: 270 };
function dialPoint(at: number, r = DIAL.r) {
  const a = ((DIAL.start + (DIAL.sweep * at) / 100) * Math.PI) / 180;
  return { x: Math.round((DIAL.cx + r * Math.cos(a)) * 10) / 10, y: Math.round((DIAL.cy + r * Math.sin(a)) * 10) / 10 };
}
/** The arc from `from` to `to` (shares of the dial, 0 to 100). */
export function dialArc(from: number, to: number, r = DIAL.r): string {
  const a = dialPoint(from, r), b = dialPoint(Math.max(to, from + 0.5), r);
  const large = ((to - from) / 100) * DIAL.sweep > 180 ? 1 : 0;
  return `M${a.x},${a.y} A${r},${r} 0 ${large} 1 ${b.x},${b.y}`;
}

/**
 * Today's range lit on its whole scale as a dial (the owner's board "Home · final", A3 in wells): the track, nine small
 * ticks, the range lit in its colour, the break marked on depth, the scale's numbers round the outside. The dial sits in
 * a dark round well, like a gauge set into a dash. The number is printed in its middle, outside the drawing.
 */
function RangeDial({ s, kind, children }: { s: AnswerScale; kind: "speed" | "depth"; children: ReactNode }) {
  const from = s.band.left, to = s.band.left + s.band.width;
  return (
    <div className="h1c-dial" data-scale={kind}>
      <svg viewBox="0 0 160 152" className="h1c-dial-svg" role="img" aria-label={s.describe} focusable="false">
        <circle cx={DIAL.cx} cy={DIAL.cy} r={DIAL.r + 10} className="h1c-dial-well" />
        <circle cx={DIAL.cx} cy={DIAL.cy} r={DIAL.r - 10} className="h1c-dial-core" />
        <path d={dialArc(0, 100)} className="h1c-dial-track" />
        {Array.from({ length: 9 }, (_, i) => {
          const p = dialPoint(i * 12.5, DIAL.r - 9), q = dialPoint(i * 12.5, DIAL.r - 13);
          return <line key={i} x1={p.x} y1={p.y} x2={q.x} y2={q.y} className="h1c-dial-tick" />;
        })}
        <path d={dialArc(from, to)} className={`h1c-dial-band h1c-dial-${kind}`} />
        {s.mark === null ? null : (() => { const p = dialPoint(s.mark, DIAL.r + 7), q = dialPoint(s.mark, DIAL.r - 7); return <line x1={p.x} y1={p.y} x2={q.x} y2={q.y} className="h1c-dial-mark" data-scale-break />; })()}
        {s.ticks.map((t) => { const p = dialPoint(t.at, DIAL.r + 17); return <text key={t.label} x={p.x} y={p.y + 4} textAnchor="middle" className="h1c-dial-num">{t.label.replace(" break", "")}</text>; })}
      </svg>
      <div className="h1c-dial-read">{children}</div>
    </div>
  );
}

/**
 * The answer: speed at the lure and depth as two tiles on the same rows (docs/RUN-CARD-E4.md): label, then today's range
 * on its scale as a dial with the number in its middle (docs/HOME-NAV.md), then a line. Then one 56px row a lure type, each opening its setup in place.
 */
export function AnswerBody({ rec, open, onToggle, panel, brk = null, shopDay = null }: {
  rec: Recommendation;
  /** A planned day's date: the card ends with Shop this setup (docs/PRICES.md, C2). Null today and for a past day. */ shopDay?: string | null;
  /** The lure type whose panel is open under its row (docs/LURE-IN-PLACE.md), one at a time. */ open: string | null;
  onToggle: (type: string) => void; panel: (type: string) => ReactNode;
  /** The break the depth bar marks: the water column's, or the one the rules read. */ brk?: { min: number; max: number } | null;
}) {
  const result = rec.engine;
  if (!result.setups.length) {
    return <p className="h1c-pad text-ink-2" data-no-setup>Nothing in the catalog passes the rules for these conditions.</p>;
  }
  const depth = spreadDepth(result.setups)!, rows = spreadRows(result.setups);
  const theBreak = brk ?? (rec.break_ft != null ? { min: rec.break_ft, max: rec.break_ft } : null);
  const water = result.water_depth_ft?.max ?? null;
  const speed = result.spread_speed_mph;
  return (
    <>
      <div className="h1c-big">
        <div data-answer-speed className="h1c-half h1c-figure">
          <span className="wl-label">Speed at the lure</span>
          {speed ? (
            <RangeDial kind="speed" s={answerScale("speed", speed)}>
              <Refresh as="div" value={speed} className="rounded-md"><p className="h1c-big-num h1c-speed wl-num">{rangeText(speed, 1)}<span className="wl-unit"> mph</span></p></Refresh>
            </RangeDial>
          ) : <p className="h1c-big-num h1c-speed wl-num">—<span className="wl-unit"> mph</span></p>}
          <span className="h1c-figure-line h1c-speed">Can differ from your GPS</span>
        </div>
        <div data-answer-depth className="h1c-half h1c-figure">
          <span className="wl-label">Depth</span>
          <RangeDial kind="depth" s={answerScale("depth", depth, theBreak, water)}>
            <Refresh as="div" value={depth} className="rounded-md"><p className="h1c-big-num h1c-depth wl-num">{rangeText(depth)}<span className="wl-unit"> ft</span></p></Refresh>
          </RangeDial>
          <span className="h1c-figure-line h1c-depth" data-depth-line>{depthLine(depth, theBreak, water) ?? "Below the surface"}</span>
        </div>
      </div>
      <ul className="h1c-spread" data-answer-spread aria-label="Your spread">
        {rows.map((r) => {
          const pic = rec.traits[r.first.finish_id];
          return (
            <li key={r.type} id={`lure-${r.type}`}>
              <button type="button" className="h1c-spread-row" data-spread-row={r.type} aria-expanded={open === r.type} aria-controls={`lure-panel-${r.type}`} onClick={() => onToggle(r.type)}>
                <span className="h1c-swatch">{pic ? <LurePicture picture={pic} size={36} /> : null}</span>
                <span className="h1c-row-words">
                  <span className="h1c-spread-name"><span className="h1c-row-title">{r.name}</span>{r.top ? <span className="h1c-top-pick"><span aria-hidden="true">▲ </span>Top pick</span> : null}</span>
                  <span className="h1c-row-sub h1c-lure-line" data-lure-line>{lureLine(r.first.finish_name, r.first.lure_name, pic)}</span>
                </span>
                <span className="h1c-count"><span className="wl-num">{r.count}</span><span>{r.count === 1 ? "line" : "lines"}</span></span>
                <ChevronDown aria-hidden="true" size={18} strokeWidth={2.5} className={`h1c-spread-chev${open === r.type ? " is-open" : ""}`} />
              </button>
              <Disclosure open={open === r.type} id={`lure-panel-${r.type}`} keep>{panel(r.type)}</Disclosure>
            </li>
          );
        })}
      </ul>
      {shopDay ? (
        <Link href={shopHref(shopLines(rows), shopDay)} className="h1c-spread-row h1c-shop-row" data-shop-row>
          <span className="h1c-swatch h1c-shop-icon" aria-hidden="true"><ShoppingBag size={20} strokeWidth={2.5} /></span>
          <span className="h1c-row-words">
            <span className="h1c-row-title">Shop this setup</span>
            <span className="h1c-row-sub">{shopRowSummary(rows)}</span>
          </span>
          <span />
          <ChevronRight aria-hidden="true" size={18} strokeWidth={2.5} className="h1c-spread-chev" />
        </Link>
      ) : null}
    </>
  );
}

/**
 * "From breezy · clear · 60 ft", and a button that says what it changes (docs/HOME-POLISH.md, 8): "Change water
 * clarity" for one answer, "Change answers" for several. With no answers of the angler's own: "From the readings".
 */
export function FromRow({ said, onEdit, label = "Change answers" }: { said: string | null; onEdit: () => void; label?: string }) {
  return (
    <div className="h1c-from" data-you-said>
      <p className="h1c-from-text"><span className="text-ink-2">From </span><span className="text-ink">{said ?? "the readings"}</span></p>
      <button type="button" className="h1c-edit" onClick={onEdit}>{label}</button>
    </div>
  );
}

const SPARK_W = 64, SPARK_H = 22;
function Spark({ points, now }: { points: { valid_at: string; value: number | null }[]; now: string | null }) {
  const s = windSpark(points.map((p) => ({ valid_at: p.valid_at, wind_speed_mph: p.value })), null, now, SPARK_W, SPARK_H);
  if (!s) return null;
  const line = s.points.map((q, i) => `${i ? "L" : "M"}${q.x.toFixed(1)} ${q.y.toFixed(1)}`).join(" ");
  return (
    <svg width={SPARK_W} height={SPARK_H} viewBox={`0 0 ${SPARK_W} ${SPARK_H}`} aria-hidden="true" focusable="false" className="home-tile-spark">
      <path d={line} fill="none" stroke="var(--viz-5)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      {s.now ? <circle cx={s.now.x} cy={s.now.y} r="3" fill="var(--lume-mark)" /> : null}
    </svg>
  );
}

function NowTile({ label, tile, spark, kind }: { label: string; tile: Tile; spark?: ReactNode; kind: string }) {
  return (
    <div className="home-now-tile wl-glass-inner" data-now-tile={kind}>
      <span className="wl-label">{label}</span>
      <Refresh as="div" value={tile.value} className="rounded-md"><p className="home-now-num wl-num">{tile.value}{tile.unit ? <span className="wl-unit"> {tile.unit}</span> : null}</p></Refresh>
      {tile.from ? <span className="home-now-from" data-tile-from>{tile.from}</span> : null}
      {spark}
      <span className="text-small text-ink-2" data-tile-sub>{tile.sub}</span>
    </div>
  );
}

/** Wind, waves and water, now or for the chosen time on another day. A tile with nothing says so. */
export function WaterNow({ rec, date, onConditions }: { rec: Recommendation; date: string; onConditions: () => void }) {
  const c = rec.conditions, p = c.forecast_panel;
  const t = waterNow(c);
  const now = p.is_today ? c.now : null;
  const from = now ? Date.parse(now) - 3_600_000 : t.window ? t.window.from - 3_600_000 : 0;
  const ahead = p.hours.filter((h) => Date.parse(h.valid_at) >= from).slice(0, 24);
  return (
    <section aria-label={p.is_today ? "On the water now" : `On the water, ${shortDate(date)}`} className="flex flex-col gap-2" data-water-now>
      <div className="flex items-center justify-between gap-3">
        <span className="wl-label">{p.is_today ? "On the water now" : `On the water, ${shortDate(date)}`}</span>
        <button type="button" className="home-link -mr-2" onClick={onConditions}>Full conditions</button>
      </div>
      <div className="home-now">
        <NowTile kind="wind" label="Wind" tile={t.wind} spark={t.wind.value !== "—" ? <Spark points={ahead.map((h) => ({ valid_at: h.valid_at, value: h.wind_speed_mph }))} now={now} /> : null} />
        <NowTile kind="waves" label="Waves" tile={t.waves} spark={p.forecast_waves && t.waves.value !== "—" ? <Spark points={p.forecast_waves.hours.map((h) => ({ valid_at: h.valid_at, value: h.height_ft }))} now={now} /> : null} />
        <NowTile kind="water" label="Water" tile={t.water} />
      </div>
    </section>
  );
}

/**
 * On the water now, on Home (docs/HOME-H1C.md, 5): the label row with Full conditions, then one card with the three
 * tiles (or one line when none has a reading), the readings note and the Forecast row. Same values as WaterNow.
 */
export function WaterCard({ rec, date, checked, readingsFrom, onConditions, forecast = null }: { rec: Recommendation; date: string; checked: string | null; readingsFrom: string | null; /** Absent on the Weather screen, which is where Full conditions goes. */ onConditions?: () => void; forecast?: ReactNode }) {
  const c = rec.conditions, p = c.forecast_panel;
  const t = waterNow(c);
  const none = noReadings(t);
  const words = readingsNote({ port: c.port.name, isToday: p.is_today, kind: rec.day.kind, none, checked, readingsFrom, stations: readingStations(c) });
  const now = p.is_today ? c.now : null;
  const from = now ? Date.parse(now) - 3_600_000 : t.window ? t.window.from - 3_600_000 : 0;
  const ahead = p.hours.filter((h) => Date.parse(h.valid_at) >= from).slice(0, 24);
  const label = p.is_today ? "On the water now" : `On the water, ${shortDate(date)}`;
  return (
    <section aria-label={label} className="h1c-section" data-water-now>
      <SectionLabel action={onConditions ? <button type="button" className="home-link" onClick={onConditions}>Full conditions</button> : undefined}>{label}</SectionLabel>
      <div className="wl-panel wl-glass-panel h1c-card">
        {none ? (
          <p className="h1c-none" data-no-readings><Clock aria-hidden="true" size={16} strokeWidth={2.5} className="shrink-0" />{words.line}</p>
        ) : (
          <div className="home-now h1c-now">
            <NowTile kind="wind" label="Wind" tile={t.wind} spark={t.wind.value !== "—" ? <Spark points={ahead.map((h) => ({ valid_at: h.valid_at, value: h.wind_speed_mph }))} now={now} /> : null} />
            <NowTile kind="waves" label="Waves" tile={t.waves} spark={p.forecast_waves && t.waves.value !== "—" ? <Spark points={p.forecast_waves.hours.map((h) => ({ valid_at: h.valid_at, value: h.height_ft }))} now={now} /> : null} />
            <NowTile kind="water" label="Water" tile={t.water} />
          </div>
        )}
        {words.note ? <p className="h1c-note" data-readings-note>{words.note}</p> : null}
        {forecast}
      </div>
    </section>
  );
}
