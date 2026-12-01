"use client";

import { TernMark } from "@/components/tern-logo";
import Link from "next/link";
import { Clock, CloudSun, LayoutDashboard, NotebookPen } from "lucide-react";
import { useEffect, useId, useState, type ReactNode } from "react";
import type { Recommendation } from "@/server/recommend";
import type { Explanation } from "@/server/agent/schema";
import { StatusLight } from "@/components/status-light";
import { ThemeToggle } from "@/components/theme-toggle";
import { Disclosure } from "@/components/ui/motion";
import { WaterColumnChart } from "@/components/charts/water-column";
import { Chip } from "@/components/ui/chip";
import { ForecastChart } from "@/components/ui/forecast-chart";
import { ForecastTable } from "@/components/ui/forecast-table";
import { dateLabel, topReasons, windowCard } from "@/lib/dashboard";
import { conditionChips, dataAge } from "@/lib/chips";
import { chartLabel, chartScale, forecastSummary, hourLabel, hourRows, timeRange, timeWindow } from "@/lib/forecast-view";
import { ago } from "@/lib/format";
import { columnFor } from "./result";
import { AdvisoryRow } from "./home-answer";
import { LureDetailsCard, RunCard, WaterNowCard } from "./desk-plan";
import { reasonsByType } from "@/lib/dashboard";

/** A card on the dashboard's grid. It spans whole columns, stretches to its row, and keeps its footer at the bottom. */
function Card({ span, title, right, children, foot, tile = false, label, className = "", id }: {
  id?: string; span: 2 | 4 | 6 | 8 | 12; title?: string; right?: ReactNode; children: ReactNode; foot?: ReactNode;
  /** A tile is inner glass with a 22px radius; a card is a glass panel at 28px. */ tile?: boolean; label?: string; className?: string;
}) {
  const heading = useId();
  return (
    <section id={id} data-card data-span={span} aria-labelledby={title ? heading : undefined} aria-label={title ? undefined : label} className={`dash-card ${tile ? "dash-tile wl-glass-inner" : "wl-panel wl-glass-panel"} ${className}`}>
      {title ? <header className="dash-head"><h2 id={heading} className="wl-panel-title">{title}</h2>{right}</header> : null}
      <div className="dash-body">{children}</div>
      {foot ? <footer className="dash-foot">{foot}</footer> : null}
    </section>
  );
}

/** A depth bar: a thin track from the surface to the water's depth, with one range drawn on it. */
/** A table kept behind a capsule in a card's footer. Every chart keeps its table. */
function useFootTable({ caption, children }: { caption: string; children: ReactNode }) {
  const [open, setOpen] = useState(false), id = useId();
  return { button: <button type="button" className="wl-table-toggle wl-glass-control flex min-h-touch cursor-pointer items-center" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>Show as a table</button>, table: <Disclosure open={open} id={id}><div className="dash-table" role="region" aria-label={caption}>{children}</div></Disclosure> };
}

/**
 * The result as a desktop dashboard, from 1024px wide: what to run, then the weather, then the
 * evidence, on one twelve-column grid. Every number on it is one the phone screens already show;
 * whatever the rows do not hold is passed in and laid out under them, so nothing is hidden.
 */
export function Dashboard({ rec, explanation, writing, portName, date, portControl, onConditions, onEdit, above, status, season, fresh, controls, questions, rest, brief, digest }: {
  rec: Recommendation; explanation: Explanation; writing: boolean; portName: string; date: string;
  /** The port select, the same ports as Home. */ portControl: ReactNode; onConditions: () => void; onEdit: () => void;
  /** A notice that sits above everything, such as an error. It takes a row only when there is one. */ above?: ReactNode;
  /** The period's targets, which rules applied, and the cold-water notices. */ season?: ReactNode;
  /** The data's freshness, a chip that refreshes when tapped. */ fresh?: ReactNode;
  /** Words for a screen reader only, such as a question that was just added. */ status?: ReactNode;
  /** The conditions brief (8 columns) and the reports digest (4), above Run this today. Absent when summaries are off. */ brief?: ReactNode; digest?: ReactNode;
  /** The day strip, the date field and the notices. */ controls: ReactNode; /** The question panels. */ questions: ReactNode; /** The rest of the phone result. */ rest: ReactNode;
}) {
  // The phone's top bar is hidden while the dashboard is up: the rail does its job.
  useEffect(() => { document.documentElement.dataset.dash = ""; return () => { delete document.documentElement.dataset.dash; }; }, []);
  const c = rec.conditions, p = c.forecast_panel, tz = p.time_zone, result = rec.engine;
  const window = p.is_today ? null : timeWindow(c.time_window, c.sunrise, c.sunset);
  const now = p.is_today ? c.now : null;
  const { column, point, mixed } = columnFor(rec);
  // The plan's words, now in Why the app thinks so: how old the data is, what the setup is based on, and the angler's own log.
  const age = dataAge(c.age_minutes, c.limits.fresh_hours, c.temp_source_level === "1m" ? { forecast: Boolean(c.model?.is_forecast) } : null);
  const chips = conditionChips({ water: { temp_f: c.water_temp_surface_f, has_station: c.surface_source === "Measured", modeled: c.surface_source === "Modeled" }, inputs: rec.inputs, sources: rec.sources, upwelling: Boolean(result.upwelling_likely) });
  const own = result.personal ?? null;
  const scrollTo = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: "start", behavior: globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
  const toCard = (type: string) => scrollTo(`setup-${type}`);
  const waves = p.forecast_waves?.hours ?? null;
  const rows = hourRows(p.hours, waves, c.sunrise, c.sunset, tz);
  const summary = forecastSummary(p.hours, waves, p.observed_waves, now, window);
  const card = windowCard(p.hours, waves, window, now, tz);
  const why = topReasons(explanation.groups);
  const byType = reasonsByType(explanation.groups, result.setups);
  const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: tz });
  const fetched = p.fetched_at ? `NWS · fetched ${ago(Math.max(0, Math.round((Date.parse(c.now) - Date.parse(p.fetched_at)) / 60_000)))}` : "National Weather Service";
  const forecastTable = useFootTable({ caption: "Forecast by hour", children: <ForecastTable rows={rows} waves={Boolean(waves)} /> });
  const [allReasons, setAllReasons] = useState(false), reasonsId = useId();
  // Why this setup on the answer card opens every reason and goes to them.
  const toWhy = () => { setAllReasons(true); scrollTo("desk-why"); };
  // A rule chip on the brief opens its reason in Why the app thinks so.
  useEffect(() => { const open = () => toWhy(); globalThis.addEventListener("fathom:open-why", open); return () => globalThis.removeEventListener("fathom:open-why", open); });
  return (
    <div className="dash">
      <nav className="dash-rail wl-panel wl-glass-panel" aria-label="Screens">
        <div className="dash-rail-inner">
          <span className="dash-mark"><TernMark size={32} /></span>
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
        {/* 1. Header: the day, the place, who the setup is for; on the right the port, the data's freshness and the one step forward. */}
        <header data-span={12} className="dash-header">
          <div className="flex min-w-0 flex-col gap-2">
            <div>
              <p className="wl-label">{dateLabel(date)}</p>
              <h1 className="text-title-1" tabIndex={-1} data-screen-heading>{portName}</h1>
              {status}
            </div>
            {season}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-3">
            {portControl}
            {fresh}
            <Link href="/log?start=1" className="wl-btn wl-btn-primary dash-start">Start a trip</Link>
          </div>
        </header>
        {/* 2. The day, and on another day the angler's hours. */}
        <div data-span={12} className="flex flex-col gap-3">
          {controls}
          {window ? <span className="wl-chip wl-glass-control dash-pill self-start" data-your-time><span className="wl-ember-dot" aria-hidden="true" />Your time {timeRange(window, tz)}</span> : null}
        </div>
        {/* 3. Each active alert, one row each, above the answer. */}
        {p.alerts.length ? <div data-span={12} className="flex flex-col gap-2">{p.alerts.map((al) => <AdvisoryRow key={al.headline} alert={al} now={c.now} timeZone={tz} />)}</div> : null}

        {/* The brief and the digest, between the alerts and the answer. */}
        {brief ? <div data-span={digest ? 8 : 12} className="grid">{brief}</div> : null}
        {digest ? <div data-span={brief ? 4 : 12} className="grid">{digest}</div> : null}
        {/* 4. The answer, and the water it is for. */}
        <RunCard rec={rec} column={column} waterFt={point?.water_depth_ft ?? null} mixed={mixed} date={date} isToday={p.is_today} onLure={toCard} onWhy={toWhy} />
        <WaterNowCard rec={rec} date={date} updated={rec.day.updated_at ? clock(rec.day.updated_at) : null} onConditions={onConditions} />

        {/* 5. The weather. */}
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
        </Card>

        {/* 6. The evidence. */}
        <Card span={4} title="Water column">
          {result.setups.length ? <WaterColumnChart column={column} /> : <p className="text-ink-2">Nothing in the catalog passes the rules for these conditions.</p>}
        </Card>
        <Card
          id="desk-why" span={4} title="Why the app thinks so" right={why.total ? <span className="wl-label">{why.total} {why.total === 1 ? "reason" : "reasons"}</span> : undefined}
          foot={why.total ? <><button type="button" className="wl-btn wl-btn-ghost -mx-4" onClick={onEdit}>Change conditions</button><button type="button" className="home-link -mr-2" aria-expanded={allReasons} aria-controls={reasonsId} onClick={() => setAllReasons(!allReasons)}>All {why.total} {why.total === 1 ? "reason" : "reasons"}</button></> : undefined}
        >
          {/* How sure, how old the data is, and why: the plan's words, which used to sit beside the gauge. */}
          <div className="flex flex-col gap-2">
            <span className="flex flex-wrap gap-2"><Chip tone={age.tone} icon={Clock}>{age.text}</Chip></span>
            <p className="text-small text-ink-2">{explanation.confidence_reason}</p>
            {writing ? <p role="status" aria-live="polite" className="flex items-center gap-2 text-small text-ink-3"><span aria-hidden="true" className="pulse h-2 w-2 rounded-full bg-lume" />Writing reasons…</p> : <p role="status" aria-live="polite" className="sr-only" />}
            <ul className="wl-chiprow" aria-label="What the setup is based on">{chips.map((chip) => <li key={chip.text} className="flex"><Chip kind="source" tone={chip.tone}>{chip.text}</Chip></li>)}</ul>
            {own && (own.status !== "too_few" || own.passes > 0) ? (
              <div data-your-log className="flex flex-col items-start gap-1 rounded-md bg-surface-1 p-3">
                <Chip tone="ember">Your log</Chip>
                <p className="text-small text-ink-2">{own.status === "too_few" ? `${own.passes} of ${own.passes + own.needed} passes at this depth, near here, around this time of year. ${own.needed} more before your own results are used.` : own.status === "applied" ? `Your own results moved ${own.best!.level === "finish" ? own.best!.name : own.best!.name.toLowerCase()} to the top.` : `${own.passes} passes at this depth, near here, around this time of year. The rules' order stands.`}</p>
              </div>
            ) : null}
          </div>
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
                {/* Top reasons and every reason crossfade into each other (a segmented change of view). */}
                <div key={allReasons ? "all" : "top"} className="m-crossfade">
                <ul className="mt-2 flex list-none flex-col gap-3 p-0" data-top-reasons>
                  {(allReasons ? [] : why.top).map((r) => <ReasonLine key={r.text} text={r.text} kinds={r.kinds} />)}
                </ul>
                {/* Every reason, under the lure type it is for: what each setup card's "Why this setup" used to hold. */}
                {allReasons ? byType.map((g) => (
                  <div key={g.type} className="mt-3" data-reasons-for={g.type}>
                    <p className="text-small font-semibold text-ink">{g.name}</p>
                    <ul className="mt-2 flex list-none flex-col gap-3 p-0">{g.reasons.map((r) => <ReasonLine key={r.text} text={r.text} kinds={r.kinds} />)}</ul>
                  </div>
                )) : null}
                </div>
                <p id={reasonsId} role="status" className="sr-only">{allReasons ? `Showing all ${why.total} reasons.` : ""}</p>
              </div>
            </>
          ) : <p className="text-ink-2">No reasons to show for this setup.</p>}
        </Card>
        <LureDetailsCard rec={rec} onWhy={toWhy} />

        {/* Everything else the phone result shows, under the rows: the day and its questions, the speed by lure type, what was left out, the last report and Good to know. */}
        {questions}
        {rest}
      </div>
    </div>
  );
}

/** One reason with its evidence chips. */
function ReasonLine({ text, kinds }: { text: string; kinds: string[] }) {
  return (
    <li className="flex items-start gap-3">
      <span className="flex w-20 shrink-0 flex-col items-start gap-1">{kinds.map((k) => <Chip key={k} tone={k === "Science" ? "sonar" : k === "Reports" ? "warn" : k === "Your log" ? "ember" : "neutral"}>{k}</Chip>)}</span>
      <span className="text-small text-ink-2">{text}</span>
    </li>
  );
}
