"use client";

import Link from "next/link";
import { CloudSun, LayoutDashboard, NotebookPen } from "lucide-react";
import { useEffect, useId, useState, type ReactNode } from "react";
import type { Recommendation } from "@/server/recommend";
import type { Explanation } from "@/server/agent/schema";
import { StatusLight } from "@/components/status-light";
import { ThemeToggle } from "@/components/theme-toggle";
import { TrendSpark } from "@/components/charts/trend-spark";
import { WaterColumnChart } from "@/components/charts/water-column";
import { Chip } from "@/components/ui/chip";
import { ForecastChart } from "@/components/ui/forecast-chart";
import { ForecastTable } from "@/components/ui/forecast-table";
import { barPct, dateLabel, depthScale, lureTiles, planRow, rangeWords, stationRows, topReasons, usedStation, windowCard } from "@/lib/dashboard";
import { chartLabel, chartScale, forecastSummary, hourLabel, hourRows, timeRange, timeWindow } from "@/lib/forecast-view";
import { ago } from "@/lib/format";
import { AlertNotice } from "./conditions-view";
import { columnFor, PlanPanel } from "./result";

const POINT_NAME = { near: "Near-shore point", mid: "Mid point", off: "Offshore point" } as const;

/** A card on the dashboard's grid. It spans whole columns, stretches to its row, and keeps its footer at the bottom. */
function Card({ span, title, right, children, foot, tile = false, label, className = "" }: {
  span: 2 | 4 | 6 | 8 | 12; title?: string; right?: ReactNode; children: ReactNode; foot?: ReactNode;
  /** A tile is inner glass with a 22px radius; a card is a glass panel at 28px. */ tile?: boolean; label?: string; className?: string;
}) {
  const heading = useId();
  return (
    <section data-card data-span={span} aria-labelledby={title ? heading : undefined} aria-label={title ? undefined : label} className={`dash-card ${tile ? "dash-tile wl-glass-inner" : "wl-panel wl-glass-panel"} ${className}`}>
      {title ? <header className="dash-head"><h2 id={heading} className="wl-panel-title">{title}</h2>{right}</header> : null}
      <div className="dash-body">{children}</div>
      {foot ? <footer className="dash-foot">{foot}</footer> : null}
    </section>
  );
}

/** A depth bar: a thin track from the surface to the water's depth, with one range drawn on it. */
function DepthBar({ range, scale, tone, label }: { range: { min: number; max: number } | null; scale: number; tone: "viz-4" | "lume" | "viz-1"; label: string }) {
  const at = range ? barPct(range, scale) : null;
  return (
    <div className="dash-depth" role="img" aria-label={label}>
      <span className="dash-depth-track" aria-hidden="true">{at ? <span className="dash-depth-range" style={{ left: `${at.left}%`, width: `${at.width}%`, background: `var(--${tone})` }} /> : null}</span>
      <span className="flex justify-between font-data text-label-sm text-ink-2" aria-hidden="true"><span>0</span><span>{scale} ft</span></span>
    </div>
  );
}

/** A table kept behind a capsule in a card's footer. Every chart keeps its table. */
function useFootTable({ caption, children }: { caption: string; children: ReactNode }) {
  const [open, setOpen] = useState(false), id = useId();
  return { button: <button type="button" className="wl-table-toggle wl-glass-control flex min-h-touch cursor-pointer items-center" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>Show as a table</button>, table: <div id={id} hidden={!open} className="dash-table" role="region" aria-label={caption}>{open ? children : null}</div> };
}

/**
 * The result as a desktop dashboard, from 1024px wide: what to run, then the weather, then the
 * evidence, on one twelve-column grid. Every number on it is one the phone screens already show;
 * whatever the rows do not hold is passed in and laid out under them, so nothing is hidden.
 */
export function Dashboard({ rec, explanation, writing, portName, date, portControl, onConditions, onEdit, above, status, season, controls, questions, rest }: {
  rec: Recommendation; explanation: Explanation; writing: boolean; portName: string; date: string;
  /** The port select, the same ports as Home. */ portControl: ReactNode; onConditions: () => void; onEdit: () => void;
  /** A notice that sits above everything, such as an error. It takes a row only when there is one. */ above?: ReactNode;
  /** The period's targets, which rules applied, and the cold-water notices. */ season?: ReactNode;
  /** Words for a screen reader only, such as a question that was just added. */ status?: ReactNode;
  /** The day strip, the date field and Refresh. */ controls: ReactNode; /** The question panels. */ questions: ReactNode; /** The rest of the phone result. */ rest: ReactNode;
}) {
  // The phone's top bar is hidden while the dashboard is up: the rail does its job.
  useEffect(() => { document.documentElement.dataset.dash = ""; return () => { delete document.documentElement.dataset.dash; }; }, []);
  const c = rec.conditions, p = c.forecast_panel, tz = p.time_zone, result = rec.engine;
  const alertsFirst = Boolean(rec.notices?.alerts_first) && p.alerts.length > 0;
  const window = p.is_today ? null : timeWindow(c.time_window, c.sunrise, c.sunset);
  const now = p.is_today ? c.now : null;
  const { column, point } = columnFor(rec);
  const tiles = lureTiles(result.setups), row = planRow(tiles.length);
  const waterDepth = point?.water_depth_ft ?? null;
  const scale = depthScale(waterDepth, [...tiles.map((t) => t.depth), ...(column.break_ft ? [column.break_ft] : [])]);
  const showWater = row.water && waterDepth !== null && Boolean(c.model);
  // The plan row always fills twelve columns: a tile with no neighbour takes the neighbour's two.
  const breakSpan = row.breakTile ? (row.water && !showWater ? 4 : 2) : 0;
  const waves = p.forecast_waves?.hours ?? null;
  const rows = hourRows(p.hours, waves, c.sunrise, c.sunset, tz);
  const summary = forecastSummary(p.hours, waves, p.observed_waves, now, window);
  const card = windowCard(p.hours, waves, window, now, tz);
  const why = topReasons(explanation.groups);
  const station = usedStation(c.readings), trends = station ? stationRows(station, tz) : [];
  const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: tz });
  const fetched = p.fetched_at ? `NWS · fetched ${ago(Math.max(0, Math.round((Date.parse(c.now) - Date.parse(p.fetched_at)) / 60_000)))}` : "National Weather Service";
  const forecastTable = useFootTable({ caption: "Forecast by hour", children: <ForecastTable rows={rows} waves={Boolean(waves)} /> });
  const stationTable = useFootTable({ caption: station ? `${station.station}, last 48 hours` : "Station", children: trends.map((t) => (
    <table key={t.label} className="w-full text-small tabular-nums text-ink-2">
      <caption className="py-2 text-left font-semibold text-ink">{t.title} by hour</caption>
      <thead><tr className="text-left"><th scope="col" className="py-1 font-medium">Hour</th><th scope="col" className="py-1 font-medium">{t.unit}</th></tr></thead>
      <tbody>{t.table.map(([hour, value]) => <tr key={hour} className="border-t border-border"><th scope="row" className="py-1 text-left font-normal">{hour}</th><td className="py-1">{value}</td></tr>)}</tbody>
    </table>
  )) });
  const [allReasons, setAllReasons] = useState(false), reasonsId = useId();
  return (
    <div className="dash">
      <nav className="dash-rail wl-panel wl-glass-panel" aria-label="Screens">
        <div className="dash-rail-inner">
          <span className="dash-mark" role="img" aria-label="Conditions recommender">
            <svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true" fill="none" strokeWidth="2.5" strokeLinecap="round">
              <circle cx="16" cy="16" r="13" stroke="var(--ink-2)" />
              <path d="M7 17c3-3 6-3 9 0s6 3 9 0" stroke="var(--lume)" />
              <path d="M9 22c2.5-2 5-2 7 0s4.5 2 7 0" stroke="var(--sonar)" />
            </svg>
          </span>
          <ul className="dash-nav">
            <li><button type="button" className="dash-nav-item" aria-current="page"><LayoutDashboard size={22} strokeWidth={2.5} aria-hidden="true" /><span>Plan</span></button></li>
            <li><button type="button" className="dash-nav-item" onClick={onConditions}><CloudSun size={22} strokeWidth={2.5} aria-hidden="true" /><span>Conditions</span></button></li>
            <li><Link href="/log" className="dash-nav-item"><NotebookPen size={22} strokeWidth={2.5} aria-hidden="true" /><span>Your log</span></Link></li>
          </ul>
          <div className="dash-rail-foot">
            <ThemeToggle />
            <StatusLight />
            {rec.day.updated_at ? <span className="text-center font-data text-label-sm text-ink-2">{clock(rec.day.updated_at)}</span> : null}
          </div>
        </div>
      </nav>

      <div className="dash-grid" data-dash-grid>
        {above ? <div data-span={12} className="flex flex-col gap-4">{above}</div> : null}
        {/* 1. Header: the day, the place, and the one step forward. Each card names its own source in its footer. */}
        <header data-span={12} className="dash-header">
          <div className="min-w-0">
            <p className="wl-label">{dateLabel(date)}</p>
            <h1 className="text-title-1" tabIndex={-1} data-screen-heading>{portName}</h1>
            {status}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-3">
            {portControl}
            {window ? <span className="wl-chip wl-glass-control dash-pill" data-your-time><span className="wl-ember-dot" aria-hidden="true" />Your time {timeRange(window, tz)}</span> : null}
            <Link href="/log?start=1" className="wl-btn wl-btn-primary dash-start">Start a trip</Link>
          </div>
        </header>
        {/* The season: who the setup is for and which rules built it. In cold water an alert moves up here from the forecast card. */}
        {season || alertsFirst ? (
          <div data-span={12} className="flex flex-col gap-4">
            {alertsFirst ? p.alerts.map((al) => <AlertNotice key={al.headline} alert={al} timeZone={tz} />) : null}
            {season}
          </div>
        ) : null}

        {/* 2. The plan: what to run. */}
        <PlanPanel rec={rec} explanation={explanation} writing={writing} onConditions={onConditions} onEdit={onEdit} className="dash-card dash-plan" />
        {tiles.map((t) => (
          <Card key={t.type} span={row.lure} tile label={t.name}>
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-title-2">{t.name}</h2>
              <Chip>{t.lines} {t.lines === 1 ? "line" : "lines"}</Chip>
            </div>
            <div data-tile-depth={t.type}><span className="wl-label">Depth</span><p className="dash-num dash-num-lg wl-num"><span className="dash-num-value">{rangeWords(t.depth)}</span><span className="wl-unit">ft down</span></p></div>
            <div data-tile-speed={t.type}><span className="wl-label">Speed at the lure</span><p className="dash-num dash-num-md wl-num"><span className="dash-num-value">{rangeWords(t.speed, 1)}</span><span className="wl-unit">mph</span></p></div>
            <div className="mt-auto flex flex-col gap-1">
              <DepthBar range={t.depth} scale={scale} tone="viz-4" label={`${t.name}: ${rangeWords(t.depth).replace("–", " to ")} ft down, in ${scale} ft`} />
              {t.top ? <p className="font-data text-label-sm uppercase text-lume-text"><span aria-hidden="true">▲ </span>Top pick</p> : null}
            </div>
          </Card>
        ))}
        {breakSpan ? (
          <Card span={breakSpan as 2 | 4} tile label="Break">
            <h2 className="text-title-2">Break</h2>
            <div data-tile-break><span className="wl-label">Depth</span><p className="dash-num dash-num-lg wl-num"><span className="dash-num-value">{column.break_ft ? rangeWords(column.break_ft) : "—"}</span>{column.break_ft ? <span className="wl-unit">ft</span> : null}</p></div>
            <div className="mt-auto flex flex-col gap-1">
              <DepthBar range={column.break_ft} scale={scale} tone="lume" label={column.break_ft ? `The break: ${rangeWords(column.break_ft).replace("–", " to ")} ft, in ${scale} ft` : "No break to draw"} />
              <p className="text-small text-ink-2">{column.break_ft ? column.source_line : "No temperature profile to read a break from."}</p>
            </div>
          </Card>
        ) : null}
        {showWater ? (
          <Card span={2} tile label="Water fished">
            <h2 className="text-title-2">Water fished</h2>
            <div data-tile-water><span className="wl-label">Depth</span><p className="dash-num dash-num-lg wl-num"><span className="dash-num-value">{waterDepth}</span><span className="wl-unit">ft</span></p></div>
            <div className="mt-auto flex flex-col gap-1">
              <DepthBar range={{ min: 0, max: waterDepth! }} scale={scale} tone="viz-1" label={`${waterDepth} ft of water`} />
              <p className="text-small text-ink-2">{POINT_NAME[c.model!.point]} · NOAA lake model</p>
            </div>
          </Card>
        ) : null}

        {/* 3. The weather. */}
        <Card
          span={8} title="Forecast · next 24 hours" right={<span className="wl-label">{p.forecast_waves ? "Wind, sky, rain, waves" : "Wind, sky, rain"}</span>}
          foot={<><span className="text-small text-ink-2">{fetched}{p.stale ? " · stale" : ""}</span>{forecastTable.button}</>}
        >
          {rows.length ? (
            <ForecastChart desk rows={rows} top={chartScale(p.hours)} now={now ? Date.parse(now) : null} window={window} label={chartLabel(p.hours, summary, tz)} peak={summary.peak ? { mph: Math.round(summary.peak.mph), hour: hourLabel(summary.peak.valid_at, tz) } : null} />
          ) : <p className="text-ink-2">No forecast covers that time.</p>}
          {forecastTable.table}
        </Card>
        <Card
          span={4} title={card?.title ?? "Next 4 hours"} right={card ? <span className="wl-chip wl-glass-control">{card.yours ? <span className="wl-ember-dot" aria-hidden="true" /> : null}{card.hours}</span> : undefined}
          foot={<span className="text-small text-ink-2">National Weather Service · forecast{c.sunrise ? " · sun times worked out for the port" : ""}</span>}
        >
          {card ? (
            <div className="dash-fields" data-window-card>
              {card.fields.map((f) => (
                <div key={f.label} className="dash-field"><span className="wl-label">{f.label}</span><p className="dash-num dash-num-md wl-num"><span className="dash-num-value">{f.value}</span>{f.value === "—" ? null : <span className="wl-unit">{f.unit}</span>}</p><p className="text-small text-ink-2">{f.sub}</p></div>
              ))}
            </div>
          ) : <p className="text-ink-2">No forecast covers that time.</p>}
          {c.sunrise && c.sunset ? (
            <div className="dash-fields">
              <div className="dash-field"><span className="wl-label">Sunrise</span><p className="dash-num dash-num-sm wl-num"><span className="dash-num-value">{clock(c.sunrise)}</span></p></div>
              <div className="dash-field"><span className="wl-label">Sunset</span><p className="dash-num dash-num-sm wl-num"><span className="dash-num-value">{clock(c.sunset)}</span></p></div>
            </div>
          ) : null}
          {/* A warning is never see-through. */}
          {alertsFirst ? null : p.alerts.map((al) => <AlertNotice key={al.headline} alert={al} timeZone={tz} />)}
        </Card>

        {/* 4. The evidence. */}
        <Card span={4} title="Water column">
          {result.setups.length ? <WaterColumnChart column={column} /> : <p className="text-ink-2">Nothing in the catalog passes the rules for these conditions.</p>}
        </Card>
        <Card
          span={4} title="Why the app thinks so"
          foot={why.total ? <button type="button" className="wl-btn wl-btn-ghost -mx-4" aria-expanded={allReasons} aria-controls={reasonsId} onClick={() => setAllReasons(!allReasons)}>All {why.total} {why.total === 1 ? "reason" : "reasons"}</button> : undefined}
        >
          {why.total ? (
            <>
              <ul className="flex list-none flex-col gap-2 p-0" aria-label="What these reasons rest on">
                {why.share.rows.map((r) => (
                  <li key={r.tag} className="grid grid-cols-[minmax(0,1fr)_96px] items-center gap-3" data-evidence={r.tag}>
                    <span className="text-small text-ink-2"><span className="font-semibold text-ink">{r.label}</span> · {r.count ? `${r.count} of ${why.total} ${why.total === 1 ? "reason" : "reasons"}` : "0"}</span>
                    {r.count ? <span className="viz-track" aria-hidden="true"><span className="block h-full rounded-full bg-viz-3" style={{ width: `${(r.count / why.total) * 100}%` }} /></span> : <span />}
                  </li>
                ))}
              </ul>
              <div>
                <p className="wl-label">Top reasons</p>
                <ul className="mt-2 flex list-none flex-col gap-3 p-0" data-top-reasons>
                  {(allReasons ? why.all.map((r) => ({ text: r.text, kinds: r.kinds })) : why.top).map((r) => (
                    <li key={r.text} className="flex items-start gap-3"><span className="flex w-20 shrink-0 flex-col items-start gap-1">{r.kinds.map((k) => <Chip key={k} tone={k === "Science" ? "sonar" : k === "Reports" ? "warn" : k === "Your log" ? "ember" : "neutral"}>{k}</Chip>)}</span><span className="text-ink-2">{r.text}</span></li>
                  ))}
                </ul>
                <p id={reasonsId} role="status" className="sr-only">{allReasons ? `Showing all ${why.total} reasons.` : ""}</p>
              </div>
            </>
          ) : <p className="text-ink-2">No reasons to show for this setup.</p>}
        </Card>
        <Card
          span={4} title={station ? `${station.station} · 48 hours` : "Station · 48 hours"}
          foot={station ? <><span className="text-small text-ink-2">{station.sources.join(" and ")} · measured · updated {ago(station.age_minutes)}</span>{trends.length ? stationTable.button : null}</> : undefined}
        >
          {station && trends.length ? trends.map((t) => (
            <div key={t.label} className="flex flex-col gap-1" data-station-row={t.label}>
              <div className="flex items-baseline justify-between gap-3"><span className="wl-label">{t.label}</span><p className="dash-num dash-num-md wl-num"><span className="dash-num-value">{t.value}</span><span className="wl-unit">{t.unit}</span></p></div>
              <TrendSpark points={t.points} label={`${t.title} at ${station.station} over the last 48 hours, latest ${t.value} ${t.unit}`} />
            </div>
          )) : <p className="text-ink-2">{station ? "This station has reported nothing the app charts in the last 48 hours." : "No station in range was read for this setup."}</p>}
          {stationTable.table}
        </Card>

        {/* Everything else the phone result shows, under the rows: the day and its questions, then the spread in full. */}
        <section data-card data-span={12} aria-label="Day" className="dash-card wl-panel wl-glass-panel"><div className="dash-body">{controls}</div></section>
        {questions}
        {rest}
      </div>
    </div>
  );
}
