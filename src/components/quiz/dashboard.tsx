"use client";

import Link from "next/link";
import { Clock } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import type { Recommendation } from "@/server/recommend";
import type { Explanation } from "@/server/agent/schema";
import { WaterColumnChart } from "@/components/charts/water-column";
import { Chip } from "@/components/ui/chip";
import { dateLabel, topReasons } from "@/lib/dashboard";
import { conditionChips, dataAge } from "@/lib/chips";
import { timeRange, timeWindow } from "@/lib/forecast-view";
import { columnFor } from "./result";
import { AdvisoryRow } from "./home-answer";
import { LureDetailsCard, RunCard, WaterNowCard } from "./desk-plan";
import { Card, DeskForecast, DeskRail, useDeskPage } from "./desk-shell";
import { reasonsByType } from "@/lib/dashboard";

/**
 * The result as a desktop dashboard, from 1024px wide: what to run, then the weather, then the
 * evidence, on one twelve-column grid. Every number on it is one the phone screens already show;
 * whatever the rows do not hold is passed in and laid out under them, so nothing is hidden.
 */
export function Dashboard({ rec, explanation, writing, portName, date, portControl, onConditions, onEdit, above, status, season, fresh, controls, questions, rest }: {
  rec: Recommendation; explanation: Explanation; writing: boolean; portName: string; date: string;
  /** The port select, the same ports as Home. */ portControl: ReactNode; onConditions: () => void; onEdit: () => void;
  /** A notice that sits above everything, such as an error. It takes a row only when there is one. */ above?: ReactNode;
  /** The period's targets, which rules applied, and the cold-water notices. */ season?: ReactNode;
  /** The data's freshness, a chip that refreshes when tapped. */ fresh?: ReactNode;
  /** Words for a screen reader only, such as a question that was just added. */ status?: ReactNode;
  /** The day strip, the date field and the notices. */ controls: ReactNode; /** The question panels. */ questions: ReactNode; /** The rest of the phone result. */ rest: ReactNode;
}) {
  // The phone's top bar is hidden while the dashboard is up: the rail does its job.
  useDeskPage();
  const c = rec.conditions, p = c.forecast_panel, tz = p.time_zone, result = rec.engine;
  const window = p.is_today ? null : timeWindow(c.time_window, c.sunrise, c.sunset);
  const { column, point, mixed } = columnFor(rec);
  // The plan's words, now in Why the app thinks so: how old the data is, what the setup is based on, and the angler's own log.
  const age = dataAge(c.age_minutes, c.limits.fresh_hours, c.temp_source_level === "1m" ? { forecast: Boolean(c.model?.is_forecast) } : null);
  const chips = conditionChips({ water: { temp_f: c.water_temp_surface_f, has_station: c.surface_source === "Measured", modeled: c.surface_source === "Modeled" }, inputs: rec.inputs, sources: rec.sources, upwelling: Boolean(result.upwelling_likely) });
  const own = result.personal ?? null;
  const scrollTo = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: "start", behavior: globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
  const toCard = (type: string) => scrollTo(`setup-${type}`);
  const why = topReasons(explanation.groups);
  const byType = reasonsByType(explanation.groups, result.setups);
  const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: tz });
  const [allReasons, setAllReasons] = useState(false), reasonsId = useId();
  // Why this setup on the answer card opens every reason and goes to them.
  const toWhy = () => { setAllReasons(true); scrollTo("desk-why"); };
  return (
    <div className="dash">
      <DeskRail current="plan" onConditions={onConditions} updated={rec.day.updated_at ? clock(rec.day.updated_at) : null} />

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

        {/* 4. The answer, and the water it is for. */}
        <RunCard rec={rec} column={column} waterFt={point?.water_depth_ft ?? null} mixed={mixed} date={date} isToday={p.is_today} onLure={toCard} onWhy={toWhy} />
        <WaterNowCard rec={rec} date={date} updated={rec.day.updated_at ? clock(rec.day.updated_at) : null} onConditions={onConditions} />

        {/* 5. The weather. */}
        <DeskForecast c={c} />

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
