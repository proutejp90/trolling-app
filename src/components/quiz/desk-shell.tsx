"use client";

import Link from "next/link";
import { CloudSun, LayoutDashboard, NotebookPen } from "lucide-react";
import { useEffect, useId, useState, type ReactNode } from "react";
import type { Conditions } from "@/server/conditions";
import { FathomMark } from "@/components/fathom-logo";
import { StatusLight } from "@/components/status-light";
import { ThemeToggle } from "@/components/theme-toggle";
import { ForecastChart } from "@/components/ui/forecast-chart";
import { ForecastTable } from "@/components/ui/forecast-table";
import { windowCard } from "@/lib/dashboard";
import { chartLabel, chartScale, forecastSummary, hourLabel, hourRows, timeWindow } from "@/lib/forecast-view";
import { ago } from "@/lib/format";

/** While a desktop screen is up, the phone's top bar is hidden (the rail does its job) and the page is no longer one phone column. */
export function useDeskPage(on = true) {
  useEffect(() => { if (!on) return; document.documentElement.dataset.dash = ""; return () => { delete document.documentElement.dataset.dash; }; }, [on]);
}

/** A card on the dashboard's grid. It spans whole columns, stretches to its row, and keeps its footer at the bottom. */
export function Card({ span, title, right, children, foot, tile = false, flush = false, label, className = "", id }: {
  id?: string; span: 2 | 4 | 6 | 8 | 12; title?: string; right?: ReactNode; children: ReactNode; foot?: ReactNode;
  /** A tile is inner glass with a 22px radius; a card is a glass panel at 28px. */ tile?: boolean; /** The body brings its own padding, such as a list of rows. */ flush?: boolean; label?: string; className?: string;
}) {
  const heading = useId();
  return (
    <section id={id} data-card data-span={span} aria-labelledby={title ? heading : undefined} aria-label={title ? undefined : label} className={`dash-card ${tile ? "dash-tile wl-glass-inner" : "wl-panel wl-glass-panel"} ${className}`}>
      {title ? <header className="dash-head"><h2 id={heading} className="wl-panel-title">{title}</h2>{right}</header> : null}
      <div className={`dash-body${flush ? " dash-body-flush" : ""}`}>{children}</div>
      {foot ? <footer className="dash-foot">{foot}</footer> : null}
    </section>
  );
}

/** A depth bar: a thin track from the surface to the water's depth, with one range drawn on it. */
/** A table kept behind a capsule in a card's footer. Every chart keeps its table. */
export function useFootTable({ caption, children }: { caption: string; children: ReactNode }) {
  const [open, setOpen] = useState(false), id = useId();
  return { button: <button type="button" className="wl-table-toggle wl-glass-control flex min-h-touch cursor-pointer items-center" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>Show as a table</button>, table: <div id={id} hidden={!open} className="dash-table" role="region" aria-label={caption}>{open ? children : null}</div> };
}


/** The side rail shared by the desktop screens: the mark, the three screens, and the theme and status at the foot. */
export function DeskRail({ current, onPlan, onConditions, updated }: { current: "plan" | "conditions"; onPlan?: () => void; onConditions?: () => void; updated?: string | null }) {
  const item = (on: boolean, onClick: (() => void) | undefined, Icon: typeof CloudSun, name: string) => (
    <li><button type="button" className="dash-nav-item" aria-current={on ? "page" : undefined} onClick={on ? undefined : onClick}><Icon size={22} strokeWidth={2.5} aria-hidden="true" /><span>{name}</span></button></li>
  );
  return (
    <nav className="dash-rail wl-panel wl-glass-panel" aria-label="Screens">
      <div className="dash-rail-inner">
        <span className="dash-mark"><FathomMark size={32} /></span>
        <ul className="dash-nav">
          {item(current === "plan", onPlan, LayoutDashboard, "Plan")}
          {item(current === "conditions", onConditions, CloudSun, "Conditions")}
          <li><Link href="/log" className="dash-nav-item"><NotebookPen size={22} strokeWidth={2.5} aria-hidden="true" /><span>Your log</span></Link></li>
        </ul>
        <div className="dash-rail-foot">
          <ThemeToggle />
          <StatusLight />
          {updated ? <span className="text-center font-data text-label-sm text-ink-2">{updated}</span> : null}
        </div>
      </div>
    </nav>
  );
}

/** The forecast's two cards: the next 24 hours charted (8 columns), and the angler's next hours with the sun times (4 columns). */
export function DeskForecast({ c }: { c: Conditions }) {
  const p = c.forecast_panel, tz = p.time_zone;
  const window = p.is_today ? null : timeWindow(c.time_window, c.sunrise, c.sunset);
  const now = p.is_today ? c.now : null;
  const waves = p.forecast_waves?.hours ?? null;
  const rows = hourRows(p.hours, waves, c.sunrise, c.sunset, tz);
  const summary = forecastSummary(p.hours, waves, p.observed_waves, now, window);
  const card = windowCard(p.hours, waves, window, now, tz);
  const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: tz });
  const fetched = p.fetched_at ? `NWS · fetched ${ago(Math.max(0, Math.round((Date.parse(c.now) - Date.parse(p.fetched_at)) / 60_000)))}` : "National Weather Service";
  const forecastTable = useFootTable({ caption: "Forecast by hour", children: <ForecastTable rows={rows} waves={Boolean(waves)} /> });
  return (
    <>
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
    </>
  );
}
