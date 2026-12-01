"use client";
/**
 * The phone Home's top (docs/HOME-TOP.md): the advisory row, the "Run this today" card and the On the water now tiles.
 * Every number is one the result or the conditions already give; the words describe and never rate the day.
 */
import { ChevronRight, CircleAlert, CircleCheck, CircleX, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import type { Recommendation } from "@/server/recommend";
import type { StoredAlert } from "@/server/forecast-panel";
import { Chip, CONFIDENCE } from "@/components/ui/chip";
import { LurePicture } from "@/components/ui/lure-picture";
import { advisoryLine, depthColumn, depthLine, rangeText, rulesLine, speedDial, spreadDepth, spreadRows, waterNow, type Tile } from "@/lib/home-top";
import { windSpark } from "@/lib/home-view";
import { shortDate } from "@/lib/home-view";

const CONFIDENCE_ICON = { high: CircleCheck, medium: CircleAlert, low: CircleX } as const;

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

/** The card's shell: the page's one h1 and the confidence chip. It stands while questions are open, holding the place of the answer. */
export function AnswerShell({ rec, date, isToday, children, foot }: { rec: Recommendation | null; date: string; isToday: boolean; children: ReactNode; foot?: ReactNode }) {
  const confidence = rec && rec.status === "ok" ? CONFIDENCE[rec.confidence] : null;
  return (
    <section className="wl-panel wl-glass-panel home-answer" data-answer>
      <header className="wl-panel-head">
        <h1 className="wl-panel-title text-title-2" tabIndex={-1} data-screen-heading>{isToday ? "Run this today" : `Run this on ${shortDate(date)}`}</h1>
        {confidence ? <Chip tone={confidence.tone} icon={CONFIDENCE_ICON[rec!.confidence]}>{confidence.label}</Chip> : null}
      </header>
      {children}
      {foot}
    </section>
  );
}

/** The speed dial, 64 × 44: a 1 to 4 mph half circle in a quiet track, the range as a lume band. Decorative: the number says it. */
function SpeedDial({ range }: { range: { min: number; max: number } | null }) {
  const d = speedDial(range);
  if (!d) return null;
  return (
    <svg width={64} height={44} viewBox="0 -6 88 56" aria-hidden="true" focusable="false" className="home-dial">
      <path d={d.track} fill="none" stroke="var(--glass-track)" strokeWidth={8} strokeLinecap="round" />
      <path d={d.band} fill="none" stroke="var(--lume)" strokeWidth={8} strokeLinecap="round" />
    </svg>
  );
}

/** The water column, 24 × 44: surface to the water depth, the lure depth as a sonar band, the break as a dashed line. Decorative. */
function DepthColumn({ depth, breakFt, waterFt }: { depth: { min: number; max: number }; breakFt: { min: number; max: number } | null; waterFt: number | null }) {
  const c = depthColumn(depth, breakFt, waterFt);
  return (
    <svg width={24} height={44} viewBox="0 0 24 44" aria-hidden="true" focusable="false" className="home-column">
      <rect x={5} y={0} width={14} height={44} rx={4} fill="var(--glass-track)" />
      <rect x={1} y={c.band.y} width={22} height={c.band.h} rx={3} fill="var(--sonar)" />
      {c.breakY !== null ? <line x1={1} x2={23} y1={c.breakY} y2={c.breakY} stroke="var(--ink)" strokeDasharray="3 2" /> : null}
    </svg>
  );
}

/** The answer: speed and depth in two halves, what the numbers rest on as chips, and one row a lure type (docs/HOME-REFINE.md, 4.7). */
export function AnswerBody({ rec, breakFt, waterFt, onLure, onWhy }: { rec: Recommendation; breakFt: { min: number; max: number } | null; waterFt: number | null; onLure: (type: string) => void; onWhy: () => void }) {
  const result = rec.engine;
  if (!result.setups.length) {
    return <p className="p-4 text-ink-2" data-no-setup>Nothing in the catalog passes the rules for these conditions.</p>;
  }
  const depth = spreadDepth(result.setups)!, rows = spreadRows(result.setups);
  const line = depthLine(depth, breakFt, waterFt);
  const meta = [`${result.setups.length} ${result.setups.length === 1 ? "line" : "lines"}`, breakFt ? `Break ${rangeText(breakFt)} ft` : null, waterFt !== null ? `${waterFt} ft water` : null].filter((x): x is string => Boolean(x));
  return (
    <>
      <div className="home-big">
        <div data-answer-speed>
          <span className="wl-label">Speed</span>
          <SpeedDial range={result.spread_speed_mph} />
          <p className="home-big-num wl-num">{result.spread_speed_mph ? rangeText(result.spread_speed_mph, 1) : "—"}<span className="wl-unit"> mph</span></p>
          <span className="home-big-sub">At the lure · 1–4 scale</span>
        </div>
        <div data-answer-depth>
          <span className="wl-label">Depth</span>
          <DepthColumn depth={depth} breakFt={breakFt} waterFt={waterFt} />
          <p className="home-big-num wl-num">{rangeText(depth)}<span className="wl-unit"> ft</span></p>
          {line ? <span className="home-big-sub">{line}</span> : null}
        </div>
      </div>
      <ul className="home-meta" data-answer-meta aria-label="What the numbers rest on">
        {meta.map((m) => <li key={m} className="wl-chip wl-glass-control">{m}</li>)}
      </ul>
      <div className="home-spread-head"><span className="wl-label">Your spread</span></div>
      <ul className="home-spread" data-answer-spread>
        {rows.map((r) => {
          const pic = rec.traits[r.first.finish_id];
          return (
            <li key={r.type}>
              <button type="button" className="home-spread-row" data-spread-row={r.type} onClick={() => onLure(r.type)}>
                {pic ? <span className="home-spread-pic"><LurePicture picture={pic} size={44} /></span> : <span className="home-spread-pic" />}
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-ink">{r.name}</span>
                    {r.top ? <span className="wl-chip wl-glass-control home-top-pick"><span aria-hidden="true">▲ </span>Top pick</span> : null}
                  </span>
                  <span className="block text-small text-ink">{r.first.finish_name}</span>
                  <span className="block text-small text-ink-2">{r.first.lure_name}</span>
                </span>
                <span className="home-spread-count"><span className="wl-num">{r.count}</span><span className="wl-label">{r.count === 1 ? "line" : "lines"}</span></span>
              </button>
            </li>
          );
        })}
      </ul>
      <footer className="home-answer-foot">
        <span className="text-small text-ink-2" data-answer-rules>{rec.season ? rulesLine(rec.season, rec.engine.target) : ""}</span>
        <button type="button" className="home-link" onClick={onWhy}>Why this setup</button>
      </footer>
    </>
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
      {s.now ? <circle cx={s.now.x} cy={s.now.y} r="3" fill="var(--lume)" /> : null}
    </svg>
  );
}

function NowTile({ label, tile, spark, kind }: { label: string; tile: Tile; spark?: ReactNode; kind: string }) {
  return (
    <div className="home-now-tile wl-glass-inner" data-now-tile={kind}>
      <span className="wl-label">{label}</span>
      <p className="home-now-num wl-num">{tile.value}{tile.unit ? <span className="wl-unit"> {tile.unit}</span> : null}</p>
      {spark}
      <span className="text-small text-ink-2">{tile.sub}</span>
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
