"use client";
/**
 * The desktop Plan screen's answer, from the owner's board "Desktop · Plan (12-column)": Run this today, On the water now
 * and Lure details. Every number is one the result or the conditions already give; the phone Home shares the arithmetic.
 */
import { CircleAlert, CircleCheck, CircleX } from "lucide-react";
import type { ReactNode } from "react";
import type { Recommendation } from "@/server/recommend";
import { Chip, CONFIDENCE } from "@/components/ui/chip";
import { LurePicture } from "@/components/ui/lure-picture";
import { LureZoom } from "@/components/ui/lure-zoom";
import { zoomSpread } from "@/lib/lure-zoom";
import { depthTicks, tempAt } from "@/lib/dashboard";
import { rangeText, rulesLine, spreadDepth, spreadRows, waterNow } from "@/lib/home-top";
import { windSpark, shortDate } from "@/lib/home-view";
import { typeName } from "@/lib/reasons";
import type { WaterColumn } from "@/lib/water-column";

const CONFIDENCE_ICON = { high: CircleCheck, medium: CircleAlert, low: CircleX } as const;
type Range = { min: number; max: number };

function DeskCard({ span, title, right, foot, children, id, label, className = "" }: { span: 4 | 8; title: string; right?: ReactNode; foot?: ReactNode; children: ReactNode; id?: string; label?: string; className?: string }) {
  return (
    <section data-card data-span={span} id={id} aria-label={label ?? title} className={`dash-card wl-panel wl-glass-panel ${className}`}>
      <header className="dash-head"><h2 className="wl-panel-title">{title}</h2>{right}</header>
      <div className="dash-body">{children}</div>
      {foot ? <footer className="dash-foot">{foot}</footer> : null}
    </section>
  );
}

/** One bar a lure type on a depth axis from the surface to the bottom, with the break as a band. */
function DepthBars({ rows, scale, brk }: { rows: { type: string; name: string; top: boolean; depth: Range }[]; scale: number; brk: Range | null }) {
  const pct = (d: number) => `${Math.min(100, Math.max(0, (d / scale) * 100))}%`;
  const ticks = depthTicks(scale);
  return (
    <div className="desk-bars" role="group" aria-label={`Where each lure type runs, from the surface to ${scale} ft${brk ? `, with the break at ${rangeText(brk).replace("–", " to ")} ft` : ""}`}>
      <div className="desk-bars-axis" aria-hidden="true">
        <span />
        <div className="desk-bars-ticks">{ticks.map((t) => <span key={t} style={{ left: pct(t) }}>{t === 0 ? "Surface" : `${t} ft`}</span>)}</div>
      </div>
      {rows.map((r) => (
        <div key={r.type} className="desk-bars-row" data-depth-bar={r.type}>
          <span className="desk-bars-name"><span className="font-semibold text-ink">{r.name}</span>{r.top ? <span className="block font-data text-label-sm uppercase text-lume-text"><span aria-hidden="true">▲ </span>Top pick</span> : null}</span>
          <div className="desk-bars-track">
            {ticks.slice(1, -1).map((t) => <span key={t} className="desk-bars-grid" style={{ left: pct(t) }} aria-hidden="true" />)}
            {brk ? <span className="desk-bars-break" style={{ left: pct(brk.min), width: `calc(${pct(brk.max)} - ${pct(brk.min)})` }} aria-hidden="true" /> : null}
            <span className="desk-bars-range" style={{ left: pct(r.depth.min), width: `max(48px, calc(${pct(r.depth.max)} - ${pct(r.depth.min)}))` }}>{rangeText(r.depth)} ft</span>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Run this today: speed and depth, the spread, where it runs, and which rules built it. */
export function RunCard({ rec, column, waterFt, mixed, date, isToday, onLure, onWhy }: {
  rec: Recommendation; column: WaterColumn; waterFt: number | null; mixed: { min_f: number; max_f: number } | null; date: string; isToday: boolean; onLure: (type: string) => void; onWhy: () => void;
}) {
  const result = rec.engine, confidence = CONFIDENCE[rec.confidence];
  const title = isToday ? "Run this today" : `Run this on ${shortDate(date)}`;
  const right = <Chip tone={confidence.tone} icon={CONFIDENCE_ICON[rec.confidence]}>{confidence.label}</Chip>;
  if (!result.setups.length) return <DeskCard span={8} title={title} right={right}><p className="text-ink-2" data-no-setup>Nothing in the catalog passes the rules for these conditions.</p></DeskCard>;
  const depth = spreadDepth(result.setups)!, rows = spreadRows(result.setups), brk = column.break_ft;
  const scale = Math.max(waterFt ?? 0, depth.max, brk?.max ?? 0);
  const profile = column.profile ?? [];
  const surface = profile.length ? profile[0]!.temp_f : null, bottom = profile.length ? profile[profile.length - 1]!.temp_f : null;
  const above = brk ? tempAt(profile, brk.min) : null, below = brk ? tempAt(profile, brk.max) : null;
  const across = above !== null && below !== null ? ` · ${Math.round(above)} → ${Math.round(below)} °F` : "";
  const chips = [`${result.setups.length} ${result.setups.length === 1 ? "line" : "lines"}`, brk ? `Break ${rangeText(brk)} ft` : null, waterFt !== null ? `${waterFt} ft of water` : null].filter((x): x is string => Boolean(x));
  return (
    <DeskCard span={8} title={title} right={right} id="desk-run"
      foot={<><span className="text-small text-ink-2" data-answer-rules>{rec.season ? rulesLine(rec.season, rec.engine.target) : ""}</span><button type="button" className="home-link -mr-2" onClick={onWhy}>Why this setup</button></>}>
      <div className="desk-run-top">
        <div className="flex min-w-0 flex-col gap-3">
          <span className="wl-label">Speed and depth</span>
          <div className="desk-run-nums">
            <div className="desk-run-num wl-glass-inner" data-answer-speed><span className="wl-label">Speed at the lure</span><p className="home-big-num wl-num">{result.spread_speed_mph ? rangeText(result.spread_speed_mph, 1) : "—"}<span className="wl-unit"> mph</span></p></div>
            <div className="desk-run-num wl-glass-inner" data-answer-depth><span className="wl-label">Lure depth</span><p className="home-big-num wl-num">{rangeText(depth)}<span className="wl-unit"> ft</span></p></div>
          </div>
          <ul className="wl-chiprow m-0 list-none p-0" data-answer-meta aria-label="What the numbers rest on">{chips.map((c) => <li key={c} className="flex"><span className="wl-chip wl-glass-control">{c}</span></li>)}</ul>
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          <span className="wl-label">Your spread</span>
          <ul className="m-0 flex list-none flex-col gap-2 p-0" data-answer-spread>
            {rows.map((r) => {
              const pic = rec.traits[r.first.finish_id];
              return (
                <li key={r.type}>
                  <button type="button" className="desk-spread-row wl-glass-inner" data-spread-row={r.type} onClick={() => onLure(r.type)}>
                    {pic ? <span className="home-spread-pic"><LurePicture picture={pic} size={48} /></span> : null}
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2"><span className="font-semibold text-ink">{r.name}</span>{r.top ? <Chip tone="lume"><span aria-hidden="true">▲ </span>Top pick</Chip> : null}</span>
                      <span className="block text-small text-ink">{r.first.finish_name}</span>
                      <span className="block text-small text-ink-2">{r.first.lure_name}</span>
                    </span>
                    <span className="flex shrink-0 flex-col items-center"><span className="font-data text-data-sm text-ink">{r.count}</span><span className="wl-label">{r.count === 1 ? "line" : "lines"}</span></span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      <div className="desk-run-where">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="wl-label">Where it runs in the water</span>
          <span className="text-small text-ink-2" data-break-note>{brk ? `Break ${rangeText(brk)} ft${across}` : mixed ? `No break: the water is mixed, ${mixed.min_f} to ${mixed.max_f} °F from top to bottom.` : "No temperature profile to read a break from."}</span>
        </div>
        <DepthBars rows={rows.map((r) => ({ type: r.type, name: r.name, top: r.top, depth: { min: Math.min(...result.setups.filter((s) => s.lure_type === r.type).map((s) => s.depth_ft.min)), max: Math.max(...result.setups.filter((s) => s.lure_type === r.type).map((s) => s.depth_ft.max)) } }))} scale={scale} brk={brk} />
        {surface !== null && bottom !== null ? <p className="flex justify-between text-small text-ink-2"><span>{surface} °F at the surface</span><span>{bottom} °F at the bottom</span></p> : null}
      </div>
    </DeskCard>
  );
}

const SPARK_W = 360, SPARK_H = 28;
function Spark({ points, now }: { points: { valid_at: string; value: number | null }[]; now: string | null }) {
  const s = windSpark(points.map((p) => ({ valid_at: p.valid_at, wind_speed_mph: p.value })), null, now, SPARK_W, SPARK_H);
  if (!s) return null;
  const line = s.points.map((q, i) => `${i ? "L" : "M"}${q.x.toFixed(1)} ${q.y.toFixed(1)}`).join(" ");
  return (
    <svg className="desk-spark" viewBox={`0 0 ${SPARK_W} ${SPARK_H}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path d={`${line} L${SPARK_W} ${SPARK_H} L0 ${SPARK_H} Z`} fill="var(--viz-1)" />
      <path d={line} fill="none" stroke="var(--viz-5)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      {s.now ? <circle cx={s.now.x} cy={s.now.y} r="4" fill="var(--lume)" /> : null}
    </svg>
  );
}

/** On the water now: wind, waves and water, with the source. The same figures as the phone's tiles. */
export function WaterNowCard({ rec, date, updated, onConditions }: { rec: Recommendation; date: string; updated: string | null; onConditions: () => void }) {
  const c = rec.conditions, p = c.forecast_panel;
  const t = waterNow(c), now = p.is_today ? c.now : null;
  const from = now ? Date.parse(now) - 3_600_000 : t.window ? t.window.from - 3_600_000 : 0;
  const ahead = p.hours.filter((h) => Date.parse(h.valid_at) >= from).slice(0, 24);
  const station = p.is_today ? c.readings.find((r) => r.used_for.includes("water") || r.used_for.includes("wind")) : undefined;
  const sources = [station ? "Buoy" : null, p.hours.length ? "NWS" : null].filter(Boolean).join(" and ");
  const row = (kind: string, label: string, tile: typeof t.wind, spark: ReactNode, extra = "") => (
    <div className="desk-now-row" data-now-tile={kind}>
      <div className="flex items-baseline justify-between gap-3"><span className="wl-label">{label}</span><p className="dash-num dash-num-md wl-num home-now-num">{tile.value}{tile.unit ? <span className="wl-unit"> {tile.unit}</span> : null}</p></div>
      {spark}
      <span className="text-small text-ink-2">{tile.sub}{extra}</span>
    </div>
  );
  return (
    <DeskCard span={4} title={p.is_today ? "On the water now" : `On the water, ${shortDate(date)}`} label="On the water now" right={updated ? <span className="wl-label">Updated {updated}</span> : undefined}
      foot={<><span className="text-small text-ink-2">{sources || "No source reporting"}</span><button type="button" className="home-link -mr-2" onClick={onConditions}>Full conditions</button></>}>
      <div className="flex flex-col" data-water-now>
        {row("wind", "Wind", t.wind, t.wind.value !== "—" ? <Spark points={ahead.map((h) => ({ valid_at: h.valid_at, value: h.wind_speed_mph }))} now={now} /> : null)}
        {row("waves", "Waves", t.waves, p.forecast_waves && t.waves.value !== "—" ? <Spark points={p.forecast_waves.hours.map((h) => ({ valid_at: h.valid_at, value: h.height_ft }))} now={now} /> : null)}
        {row("water", "Water", t.water, null, station && t.water.value !== "—" ? ` · ${station.station}` : "")}
      </div>
    </DeskCard>
  );
}

/** Lure details: every line, its colour and lure, and how to run the spread. The setup cards in full sit below the rows. */
/**
 * Every line of the spread, once: the colour and its picture, the lure, the flasher and leader where there is one,
 * the Glow and UV marks, and the warning when a line is only the closest match. The setup cards that used to repeat
 * these under the dashboard are gone; their reasons are in Why the app thinks so.
 */
export function LureDetailsCard({ rec, onWhy }: { rec: Recommendation; onWhy: () => void }) {
  const result = rec.engine;
  const firstOfType = new Set<number>();
  const seen = new Set<string>();
  for (const s of [...result.setups].sort((a, b) => a.rank - b.rank)) if (!seen.has(s.lure_type)) { seen.add(s.lure_type); firstOfType.add(s.rank); }
  return (
    <DeskCard span={4} title="Lure details" right={<span className="wl-label">{result.setups.length} {result.setups.length === 1 ? "line" : "lines"}</span>}
      foot={result.setups.length ? <><span /><button type="button" className="home-link -mr-2" onClick={onWhy}>Why these lures</button></> : undefined}>
      {result.setups.length ? (
        <ol className="m-0 flex list-none flex-col p-0" data-lure-lines>
          {result.setups.map((s) => {
            const pic = rec.traits[s.finish_id];
            const first = firstOfType.has(s.rank);
            const marks = [pic?.glow ? "Glow" : null, pic?.uv ? "UV" : null, pic?.house_brand ? "House brand" : null].filter((m): m is string => Boolean(m));
            return (
              // The first line of each type is where Run this today's spread rows go.
              <li key={s.rank} id={first ? `setup-${s.lure_type}` : undefined} className="desk-line" data-line={s.rank}>
                <span className="font-data text-data-sm text-ink-2 desk-line-rank">{s.rank}</span>
                {pic ? <span className="home-spread-pic"><LureZoom spread={zoomSpread(result.setups, rec.traits)} at={result.setups.filter((x) => rec.traits[x.finish_id]).indexOf(s)} picture={pic} size={40} name={s.finish_name} kicker={`${typeName(s.lure_type, s.body_style)}${s.rank === 1 ? " · top pick" : ""}`} lure={`${s.lure_name} · ${typeName(s.lure_type, s.body_style)}`} marks={marks} /></span> : null}
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-ink">{s.finish_name}</span>
                  <span className="block text-small text-ink-2">
                    {s.lure_name} · {typeName(s.lure_type, s.body_style)}
                    {s.attractor_name ? `, behind a ${s.attractor_finish_name?.toLowerCase() ?? ""} ${s.attractor_name}`.replace("  ", " ") : ""}
                    {s.leader_in ? `, ${s.leader_in} inch leader` : ""}
                    {s.position === "deepest" ? " · deepest lines" : ""}
                  </span>
                  {marks.length ? <span className="mt-1 flex flex-wrap gap-1">{marks.map((m) => <Chip key={m} kind="source">{m}</Chip>)}</span> : null}
                  {s.breaks_rule ? <span className="block text-small text-warn">Closest match. Breaks rule {s.breaks_rule}.</span> : null}
                </span>
                {first ? <span className="shrink-0 self-start font-data text-label-sm uppercase text-lume-text">Top pick</span> : null}
              </li>
            );
          })}
        </ol>
      ) : <p className="text-ink-2">Nothing in the catalog passes the rules for these conditions.</p>}
      {result.tips.length ? (
        <div className="flex flex-col gap-1 border-t border-border pt-3">
          <span className="wl-label">{result.season?.cold ? "How to run it" : "If nothing bites"}</span>
          <p className="text-small text-ink-2">{result.tips.map((t) => t.text).join(" ")}</p>
        </div>
      ) : null}
    </DeskCard>
  );
}
