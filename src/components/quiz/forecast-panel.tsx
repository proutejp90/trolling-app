"use client";
/**
 * The Forecast section, shared by Home and the Conditions step (docs/HOME-LAYOUT.md): the same body and the
 * same one-line summary from the same conditions, so the two can never show different numbers.
 */
import { Clock } from "lucide-react";
import type { Conditions } from "@/server/conditions";
import { Chip } from "@/components/ui/chip";
import { Collapsible } from "@/components/ui/collapsible";
import { ForecastChart } from "@/components/ui/forecast-chart";
import { ForecastTable } from "@/components/ui/forecast-table";
import { HourStrip } from "@/components/ui/hour-strip";
import { SkyKey } from "@/components/ui/sky-icon";
import { DataField, FieldGrid } from "@/components/ui/data-field";
import { chartLabel, chartScale, duringLines, duringYourTime, focusIndex, forecastLine, forecastSummary, hourLabel, hourRows, timeRange, timeWindow, waveRange } from "@/lib/forecast-view";
import { ago, compassPoint } from "@/lib/format";
import { windSpark } from "@/lib/home-view";
import { chopLine, steepestHour } from "@/lib/wave-chop";
import { useSections } from "@/lib/use-sections";
import { OpenRow } from "./home-rows";

const clock = (iso: string, timeZone: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone });
const minutesSince = (iso: string, now: string) => Math.max(0, Math.round((new Date(now).getTime() - new Date(iso).getTime()) / 60_000));
/** The angler's chosen hours on a day that is not today, and now on today. */
const frame = (c: Conditions) => { const p = c.forecast_panel; return { window: p.is_today ? null : timeWindow(c.time_window, c.sunrise, c.sunset), now: p.is_today ? c.now : null }; };

/** The Forecast section's summary line: the angler's hours on a chosen day, now on today. */
export function forecastSummaryLine(c: Conditions): string {
  const p = c.forecast_panel;
  return forecastLine({ hours: p.hours, waves: p.forecast_waves?.hours ?? null, observed: p.observed_waves, ...frame(c), timeZone: p.time_zone });
}

const SPARK_W = 76, SPARK_H = 26;
/** The day's wind as a small line in the closed header. Decorative: the summary line says the same in words. */
function WindSpark({ c }: { c: Conditions }) {
  const { window, now } = frame(c);
  const s = windSpark(c.forecast_panel.hours, window, now, SPARK_W, SPARK_H);
  if (!s) return null;
  const line = s.points.map((q, i) => `${i ? "L" : "M"}${q.x.toFixed(1)} ${q.y.toFixed(1)}`).join(" ");
  return (
    <svg className="home-spark" width={SPARK_W} height={SPARK_H} viewBox={`0 0 ${SPARK_W} ${SPARK_H}`} aria-hidden="true" focusable="false" data-wind-spark>
      <path d={`${line} L${SPARK_W} ${SPARK_H} L0 ${SPARK_H} Z`} fill="var(--viz-1)" />
      <path d={line} fill="none" stroke="var(--viz-5)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      {s.yours ? <rect data-yours x={s.yours.x1} y={SPARK_H - 2} width={Math.max(2, s.yours.x2 - s.yours.x1)} height="2" fill="var(--ember)" /> : null}
      {s.now ? <circle data-now cx={s.now.x} cy={s.now.y} r="3" fill="var(--lume-mark)" /> : null}
    </svg>
  );
}

/** The Forecast row in Home's water card (docs/HOME-H1C.md, 5): opens the forecast in place, remembered as the toggle was. */
export function ForecastRow({ c }: { c: Conditions }) {
  const { open, toggle } = useSections<"forecast">("home-forecast-open", { forecast: false });
  return (
    <div className="h1c-forecast" data-home-forecast>
      <OpenRow title="Forecast" summary={forecastSummaryLine(c)} open={open.forecast} onToggle={() => toggle("forecast")}>
        <Forecast c={c} />
      </OpenRow>
    </div>
  );
}

/** Home's Forecast toggle: closed by default, and remembered on its own, apart from the Conditions step's sections. */
export function HomeForecast({ c }: { c: Conditions }) {
  const { open, toggle } = useSections<"forecast">("home-forecast-open", { forecast: false });
  return (
    <div data-home-forecast>
      <Collapsible title="Forecast" summary={forecastSummaryLine(c)} aside={open.forecast ? null : <WindSpark c={c} />} open={open.forecast} onToggle={() => toggle("forecast")}>
        <Forecast c={c} />
      </Collapsible>
    </div>
  );
}

/** The trip day's weather as stored, drawn. It gives no advice and no rating of the day. */
export function Forecast({ c }: { c: Conditions }) {
  const p = c.forecast_panel, tz = p.time_zone;
  const stale = p.stale || p.alerts_stale;
  const window = p.is_today ? null : timeWindow(c.time_window, c.sunrise, c.sunset);
  const now = p.is_today ? c.now : null;
  const rows = hourRows(p.hours, p.forecast_waves?.hours ?? null, c.sunrise, c.sunset, tz);
  const s = forecastSummary(p.hours, p.forecast_waves?.hours ?? null, p.observed_waves, now, window);
  const focus = focusIndex(p.hours, now, window);
  // The forecast for the angler's own hours, when they chose some: a range of each number. It rates nothing.
  const during = duringYourTime(p.hours, p.forecast_waves?.hours ?? null, window), lines = during ? duringLines(during, tz) : null;
  const pointName = { near: "near-shore", mid: "mid", off: "offshore" } as const;
  const dir = (deg: number | null) => (deg === null ? "" : ` ${compassPoint(deg)}`);
  const measured = s.observed ? `Now ${s.observed.height_ft} ft${p.observed_waves?.period_s != null ? `, ${p.observed_waves.period_s} second period` : ""} · ${s.observed.station}, ${ago(s.observed.age_minutes)}, measured` : null;
  // Short, steep waves are named, never rated (docs/LAKES-WALLEYE-SPEC.md, 8).
  const minFt = p.steep_wave_min_ft ?? null;
  const steepNow = minFt !== null && p.observed_waves ? chopLine(p.observed_waves.height_ft, p.observed_waves.period_s, minFt) : null;
  const steepLater = minFt !== null && p.forecast_waves ? steepestHour(p.forecast_waves.hours, minFt) : null;
  const chop = [steepNow ? `Measured ${steepNow}.` : null, steepLater ? `Forecast for ${hourLabel(steepLater.valid_at, tz)}, ${steepLater.text}.` : null].filter((x): x is string => Boolean(x));
  return (
    <>
      {during && lines && window ? (
        <section className="wl-during wl-glass-inner" aria-label="During your time">
          <div className="wl-during-head">
            <h3 className="m-0 text-ui text-ink">During your time</h3>
            <span className="wl-chip wl-glass-control"><span className="wl-ember-dot" aria-hidden="true" />{timeRange(window, tz)}</span>
          </div>
          <FieldGrid cols={3}>
            <DataField label="Wind" size="sm" value={lines.wind?.value ?? null} unit="mph" sub={lines.wind?.sub ?? "No wind in the forecast"} />
            <DataField label="Waves" size="sm" value={lines.waves?.value ?? null} unit="ft" sub={lines.waves?.sub ?? "No waves in the forecast"} />
            <DataField label="Rain" size="sm" value={lines.rain?.value ?? null} unit="%" sub={lines.rain?.sub ?? "No rain chance in the forecast"} />
          </FieldGrid>
        </section>
      ) : null}
      {p.hours.length ? (
        <>
          <FieldGrid>
            <DataField
              label={s.wind?.basis === "now" ? "Wind now" : s.wind?.basis === "your time" ? "Wind, your time" : "Wind"} value={s.wind ? Math.round(s.wind.mph) : null} unit="mph"
              sub={s.wind ? `${dir(s.wind.dir_deg).trim()} · forecast for ${hourLabel(s.wind.valid_at, tz)}` : "No wind in the forecast"}
            />
            <DataField label="Peak wind" value={s.peak ? Math.round(s.peak.mph) : null} unit="mph" sub={s.peak ? `${hourLabel(s.peak.valid_at, tz)}${dir(s.peak.dir_deg)} · forecast` : "No wind in the forecast"} />
          </FieldGrid>
          <div className="border-t border-border">
            <FieldGrid>
              <DataField
                label="Waves" value={s.waves ? waveRange(s.waves).replace(" ft", "") : s.observed ? s.observed.height_ft : null} unit="ft"
                sub={<>{s.waves ? "Forecast for the day" : s.observed ? null : "No source has waves"}{measured ? <span className="block">{measured}</span> : null}</>}
              />
              <DataField label="Rain" value={s.rain ? Math.round(s.rain.pct) : null} unit="%" sub={s.rain ? `${hourLabel(s.rain.valid_at, tz)} · highest chance, forecast` : "No rain chance in the forecast"} />
            </FieldGrid>
          </div>
        </>
      ) : <p className="p-4 text-ink-2">No forecast covers that time.</p>}
      {!p.hours.length && measured ? <p className="border-t border-border px-4 py-3 text-ink-2">Waves: {measured}.</p> : null}
      {chop.length ? (
        <p className="m-0 border-t border-border px-4 py-3 text-small text-ink-2" data-wave-chop>
          {chop.map((line) => <span key={line} className="block">{line}</span>)}
        </p>
      ) : null}
      {c.sunrise && c.sunset ? (
        <div className="border-t border-border">
          <FieldGrid>
            <DataField label="Sunrise" size="sm" value={clock(c.sunrise, tz)} />
            <DataField label="Sunset" size="sm" value={clock(c.sunset, tz)} />
          </FieldGrid>
        </div>
      ) : null}
      {p.hours.length ? (
        <>
          <div className="border-t border-border px-4 pb-2 pt-3">
            <ForecastChart rows={rows} top={chartScale(p.hours)} now={now ? Date.parse(now) : null} window={window} label={chartLabel(p.hours, s, tz)} peak={s.peak ? { mph: Math.round(s.peak.mph), hour: hourLabel(s.peak.valid_at, tz) } : null} />
          </div>
          <div className="min-w-0 px-4 pb-3">
            <HourStrip rows={rows} focus={focus} focusLabel={now ? "the current hour" : window ? "the start of your time" : "the first hour"} focusIsNow={Boolean(now)} window={window} />
            <SkyKey />
          </div>
          <details className="border-t border-border px-4">
            <summary className="wl-table-toggle flex min-h-touch cursor-pointer items-center">Show as a table</summary>
            <div className="-mx-4 overflow-x-auto"><ForecastTable rows={rows} waves={Boolean(p.forecast_waves)} /></div>
          </details>
        </>
      ) : null}
      <div className="flex flex-col gap-2 border-t border-border px-4 py-3">
        <p className="text-small text-ink-3">
          National Weather Service.
          {p.fetched_at ? ` Forecast fetched ${ago(minutesSince(p.fetched_at, c.now))}.` : ""}
          {p.is_today && p.alerts_fetched_at ? ` Alerts checked ${ago(minutesSince(p.alerts_fetched_at, c.now))}.` : ""}
        </p>
        {stale ? (
          <div className="flex flex-wrap items-center gap-2">
            <Chip tone="warn" icon={Clock}>Stale</Chip>
            <a href={p.more_url} target="_blank" rel="noreferrer" className="inline-flex min-h-touch items-center text-lume-text underline underline-offset-2">See the current forecast at weather.gov</a>
          </div>
        ) : null}
        {p.forecast_waves && p.hours.length ? (
          <p className="text-small text-ink-3">
            Waves are the National Weather Service forecast at the {pointName[p.forecast_waves.point]} point, over {p.forecast_waves.water_depth_ft} ft of water. A forecast, not a measurement.
          </p>
        ) : null}
      </div>
    </>
  );
}

