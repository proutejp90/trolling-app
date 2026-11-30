"use client";

import { Check, Clock, TriangleAlert } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { Conditions, StationReading } from "@/server/conditions";
import type { ForecastPanel as Panel_ } from "@/server/forecast-panel";
import { Chip, ChipRow } from "@/components/ui/chip";
import { Button } from "@/components/ui/button";
import { Collapsible } from "@/components/ui/collapsible";
import { ChartFrame } from "@/components/charts/frame";
import { Line } from "@/components/charts/line";
import { Sparkline } from "@/components/charts/sparkline";
import { fromNorthOrEast, WindStrip } from "@/components/charts/wind-strip";
import { StationCard } from "./station-card";
import { Forecast, forecastSummaryLine } from "./forecast-panel";
import { List, ListRow, TrailValue } from "@/components/ui/list-row";
import { capBadges, isStale } from "@/lib/chips";
import { timeRange, timeWindow } from "@/lib/forecast-view";
import { ago, compassPoint, windFrom, windHistoryLine } from "@/lib/format";
import { alertOffice, marinePeriods } from "@/lib/marine";
import { useSections } from "@/lib/use-sections";
import type { ProbeStatus } from "@/server/log/probe";
import { MeasuredProfile, ModelProfile } from "./profile-chart";
import { AdvisoryRow } from "./home-answer";
import { Card, DeskForecast, DeskRail, useDeskPage } from "./desk-shell";

const hasWater = (r: StationReading) => r.water_temp_f !== null || r.wave_height_ft !== null || Boolean(r.temp_profile?.length);
const hasWind = (r: StationReading) => r.wind_speed_mph !== null;

/** One station: name and age on the left, its main reading on the right, and the rest beneath. */
function StationRow({ r, staleHours, farther, onOpen }: { r: StationReading; staleHours: number; farther: boolean; onOpen: () => void }) {
  const badges = capBadges([
    ...(farther ? [<Chip key="unused" kind="source">Not used</Chip>] : r.used_for.map((u) => <Chip key={u} tone="lume" icon={Check}>Used for {u}</Chip>)),
    ...(isStale(r.age_minutes, staleHours) ? [<Chip key="stale" tone="warn" icon={Clock}>Stale</Chip>] : []),
    ...r.sources.map((s) => <Chip key={s} kind="source">{s}</Chip>),
  ]);
  // The main reading is the water temperature where there is one, then the wind, then the waves.
  const main = r.water_temp_f !== null ? "water" : r.wind_speed_mph !== null ? "wind" : r.wave_height_ft !== null ? "waves" : null;
  const rest = [
    main !== "water" && r.water_temp_f !== null ? `Water ${r.water_temp_f} °F` : null,
    main !== "waves" && r.wave_height_ft !== null ? `Waves ${r.wave_height_ft} ft` : null,
    r.wind_speed_mph !== null ? (main === "wind" ? (r.wind_dir_deg !== null ? `Wind from ${windFrom(r.wind_dir_deg)}` : null) : `Wind ${r.wind_speed_mph} mph${r.wind_dir_deg !== null ? ` from ${windFrom(r.wind_dir_deg)}` : ""}`) : null,
    r.air_temp_f !== null ? `Air ${r.air_temp_f} °F` : null,
  ].filter(Boolean);
  const profile = r.temp_profile && r.temp_profile.length >= 3 ? r.temp_profile : null;
  return (
    <ListRow
      title={<span>{r.station}</span>}
      sub={
        <>
          {ago(r.age_minutes)}, {r.distance_mi} mi away
          {rest.length || !main ? <span className="block">{rest.join(" · ") || "No readings the app uses."}</span> : null}
          {profile ? <span className="block">At depth: {profile.map((p) => `${p.depth_ft} ft ${p.temp_f} °F`).join(" · ")}</span> : null}
          <span className="wl-chiprow mt-2">{badges.shown}{badges.more ? <Chip>+{badges.more}</Chip> : null}</span>
        </>
      }
      onOpen={onOpen} openLabel={`${r.station}: the last 48 hours`}
      trail={
        <span className="flex items-center gap-2">
          {/* The shape of the last 48 hours of the main reading; the figure beside it is the latest. */}
          {main === "water" || main === "wind" ? (
            <Sparkline
              points={r.trend.map((t) => ({ x: -t.hours_ago, y: main === "water" ? t.water_temp_f : t.wind_speed_mph }))}
              label={`${main === "water" ? "Water temperature" : "Wind speed"} over the last 48 hours. Latest ${main === "water" ? `${r.water_temp_f} °F` : `${r.wind_speed_mph} mph`}`}
            />
          ) : null}
          <span>
            {main === "water" ? <TrailValue value={r.water_temp_f!} unit="°F" sub="Water" />
              : main === "wind" ? <TrailValue value={r.wind_speed_mph!} unit="mph" sub="Wind" />
              : main === "waves" ? <TrailValue value={r.wave_height_ft!} unit="ft" sub="Waves" /> : null}
          </span>
        </span>
      }
    />
  );
}

const dayAndTime = (iso: string, timeZone: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone });
const weekdayAndTime = (iso: string, timeZone: string) => new Date(iso).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit", timeZone }).replace(",", "");

/**
 * An advisory exactly as the National Weather Service issued it: the event, when it ends and who
 * issued it. The alert colour and triangle mark it as the Weather Service's alert. Nothing else
 * on the screen is styled this way, and the app adds no word of its own about the day.
 */
export function AlertNotice({ alert, timeZone }: { alert: Panel_["alerts"][number]; timeZone: string }) {
  const office = alertOffice(alert.headline);
  return (
    <section aria-label={alert.headline} className="rounded-lg border border-border-strong bg-alert-soft p-4 text-ink">
      <div className="flex items-start gap-3">
        <TriangleAlert size={20} strokeWidth={2.5} aria-hidden="true" className="mt-0.5 shrink-0" />
        <div className="min-w-0">
          <p className="text-title-2">{alert.event}</p>
          <p className="font-data text-data-sm">{alert.ends_at ? `Until ${weekdayAndTime(alert.ends_at, timeZone)}` : "No end time given"}</p>
          <p className="text-small">Issued by {office ?? "the National Weather Service"}, {dayAndTime(alert.issued_at, timeZone)}</p>
        </div>
      </div>
      <a href={alert.url} target="_blank" rel="noreferrer" className="wl-btn wl-btn-ghost -mb-2 mt-1 px-0 text-ink underline underline-offset-2">Read the full text at weather.gov</a>
    </section>
  );
}

/** The nearshore marine forecast, word for word, laid out by the product's own period names. */
function Marine({ marine, timeZone }: { marine: NonNullable<Panel_["marine"]>; timeZone: string }) {
  const [all, setAll] = useState(false);
  const m = marinePeriods(marine.text);
  const shown = all ? m.periods : m.periods.slice(0, 2);
  return (
    <div className="flex flex-col gap-3 p-4">
      <p className="text-small text-ink-3">
        {[m.zone, marine.issued_at ? `issued ${dayAndTime(marine.issued_at, timeZone)}` : null].filter(Boolean).join(" · ") || "National Weather Service"}
        {/* The product's own first line, for anyone who wants it as typed. */}
        {m.lead.length ? <span className="sr-only"> {m.lead.join(" ")}</span> : null}
      </p>
      {m.headlines.map((h) => <p key={h} className="rounded-md bg-warn-soft p-3 text-ink">{h}</p>)}
      <dl className="flex flex-col">
        {shown.map((period, i) => period.name ? (
          <div key={`${period.name}${i}`} className="flex flex-col gap-1 border-t border-border py-3 first:border-t-0 min-[360px]:flex-row min-[360px]:gap-3">
            <dt className="wl-label shrink-0 min-[360px]:w-24">{period.name}</dt>
            <dd className="m-0 text-ink-2">{period.text}</dd>
          </div>
        ) : <p key={`${period.text.slice(0, 24)}${i}`} className="border-t border-border py-3 text-ink-2 first:border-t-0">{period.text}</p>)}
      </dl>
      {m.periods.length > 2 ? <Button variant="quiet" className="self-start px-0" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show the first 2 periods" : `Show all ${m.periods.length} periods`}</Button> : null}
    </div>
  );
}
export { marineParagraphs } from "@/lib/marine";

/** The marine forecast on the desktop: three periods side by side, the rest behind one button. Word for word, as on the phone. */
function DeskMarine({ marine }: { marine: NonNullable<Panel_["marine"]> }) {
  const [all, setAll] = useState(false);
  const m = marinePeriods(marine.text);
  // Named periods go side by side; any text without a period name stays above them, word for word.
  const named = m.periods.filter((x) => x.name), loose = m.periods.filter((x) => !x.name);
  const shown = all ? named : named.slice(0, 3);
  return (
    <>
      {m.lead.length ? <span className="sr-only">{m.lead.join(" ")}</span> : null}
      {m.headlines.map((h) => <p key={h} className="m-4 rounded-md bg-warn-soft p-3 text-ink">{h}</p>)}
      {loose.map((x, i) => <p key={`${x.text.slice(0, 24)}${i}`} className="px-4 pb-3 text-small text-ink-2">{x.text}</p>)}
      <dl className="dash-marine">
        {shown.map((period, i) => (
          <div key={`${period.name ?? period.text.slice(0, 24)}${i}`}>
            <dt className="wl-label">{period.name}</dt>
            <dd className="text-ink">{period.text}</dd>
          </div>
        ))}
      </dl>
      {named.length > 3 ? <Button variant="quiet" className="self-start" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show the first 3 periods" : `Show all ${named.length} periods`}</Button> : null}
    </>
  );
}

/** What the desktop Conditions screen needs from the page around it. */
export type DeskFrame = { date: string; portControl: ReactNode; fresh: ReactNode; onPlan: () => void; updated: string | null };

const SECTIONS = { forecast: true, depth: true, water: false, wind: false, wind48: false, marine: false, far: false };
type Section = keyof typeof SECTIONS;

/** The raw inputs, folded into sections. Each closed section still says its key reading. */
export function ConditionsView({ c, probe = null, desk = null }: { c: Conditions; probe?: ProbeStatus | null; /** From 1024px: the rail and the twelve-column grid. */ desk?: DeskFrame | null }) {
  const { open, toggle, setAll } = useSections<Section>("conditions-sections", SECTIONS);
  useDeskPage(Boolean(desk));
  // A station row opens that station's card: its last 48 hours, charted.
  const [station, setStation] = useState<string | null>(null);
  const p = c.forecast_panel, tz = p.time_zone;
  const near = c.readings.filter((r) => r.in_range), far = c.readings.filter((r) => !r.in_range);
  // A station that reports both is listed under Water, with its wind on the same row.
  const water = near.filter(hasWater), wind = near.filter((r) => !hasWater(r) && hasWind(r));
  const rows = (list: StationReading[], farther = false) => (
    <List>{list.map((r) => <StationRow key={`${r.source}/${r.station}`} r={r} staleHours={c.limits.stale_hours} farther={farther} onOpen={() => setStation(`${r.source}/${r.station}`)} />)}</List>
  );
  // The station the engine read, or failing that the nearest one, with its reading.
  const pick = (list: StationReading[], use: string) => list.find((r) => r.used_for.some((u) => u === use)) ?? [...list].sort((a, b) => a.distance_mi - b.distance_mi)[0];
  const waterOne = pick(water, "water"), windOne = pick(wind, "wind");
  const waterLine = waterOne ? [waterOne.station, waterOne.water_temp_f !== null ? `${waterOne.water_temp_f} °F` : waterOne.wave_height_ft !== null ? `waves ${waterOne.wave_height_ft} ft` : null, waterOne.used_for.includes("water") ? "used for water" : "nearest, not used"].filter(Boolean).join(" · ") : null;
  const windLine = windOne ? [windOne.station, `${windOne.wind_speed_mph} mph${windOne.wind_dir_deg !== null ? ` ${compassPoint(windOne.wind_dir_deg)}` : ""}`, windOne.used_for.includes("wind") ? "used for wind" : "nearest, not used"].join(" · ") : null;
  const point = c.model?.points.find((x) => x.label === c.model!.point) ?? c.model?.points[0] ?? null;
  const depthLine = probe?.used ? [probe.break_depth_ft !== null ? `Break ${probe.break_depth_ft} ft` : "Your temperatures", "your probe"].join(" · ")
    : c.temp_profile && c.temp_station ? `${c.temp_station.name} · measured`
    : point ? [point.break_ft ? `Break ${point.break_ft.min}–${point.break_ft.max} ft` : "No break", point.surface_temp_f !== null ? `surface ${point.surface_temp_f} °F` : null, "modeled"].filter(Boolean).join(" · ")
    : "No source has temperature at depth";
  const yourTime = p.is_today ? null : timeWindow(c.time_window, c.sunrise, c.sunset);
  // The same line Home shows on its Forecast toggle.
  const forecastLine = forecastSummaryLine(c);
  const windSentence = windHistoryLine(c.wind_48h, c.days_to_trip);
  const shown: Section[] = ["forecast", "depth", ...(water.length ? ["water" as const] : []), ...(wind.length ? ["wind" as const] : []), "wind48", ...(p.marine ? ["marine" as const] : []), ...(far.length ? ["far" as const] : [])];
  const anyOpen = shown.some((k) => open[k]);
  const section = (id: Section) => ({ open: open[id], onToggle: () => toggle(id) });
  const opened = station ? c.readings.find((r) => `${r.source}/${r.station}` === station) : undefined;
  const card = opened ? <StationCard r={opened} timeZone={tz} onBack={() => setStation(null)} /> : null;
  if (card && !desk) return card;
  // The 48 hours behind the wind sentence, as a strip: which hours came from the north or east.
  const strip = c.wind_strip, stripMissing = strip.hours.length ? 48 - strip.hours.length : 0;
  const stripCounted = strip.hours.filter((h) => fromNorthOrEast(h.dir_deg)).length;
  const hourAt = (hoursAgo: number) => new Date(Date.parse(c.now) - (hoursAgo - 0.5) * 3_600_000).toLocaleString("en-US", { weekday: "short", hour: "numeric", timeZone: tz });
  // The break at the chosen sample point for today and the forecast days the cache holds.
  const trend = c.model?.break_trend ?? [], trendDays = trend.filter((d) => d.mid_ft !== null);
  const dayName = (date: string, i: number) => (i === 0 && !trend[0]!.is_forecast ? "Today" : new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }));
  const pointWord = { near: "near-shore", mid: "mid", off: "offshore" } as const;
  const profiles = (
    <>
        {/* Where the depth came from, and what the app does not know, ahead of the profiles. */}
        {c.messages.length ? <ul className="flex list-disc flex-col gap-2 border-b border-border py-3 pl-9 pr-4 text-ink-2">{c.messages.map((m) => <li key={m}>{m}</li>)}</ul> : null}
        {/* Best source first: the angler's own probe, then a buoy's measured profile, then the model. Each names its source and age. */}
        {probe ? (
          <MeasuredProfile
            bare source="Your probe" who="Your probe reading" minutesAgo={probe.minutes_ago} profile={probe.profile} breakFt={probe.break_depth_ft}
            note={probe.used ? "It sets the depth of your setup." : c.messages.find((m) => m.startsWith("Your probe reading")) ?? "It was not used for your setup."}
          />
        ) : null}
        {c.temp_profile && c.temp_station ? <MeasuredProfile bare source="Measured" who={`${c.temp_station.name}, ${c.temp_station.distance_mi} miles away`} minutesAgo={c.age_minutes} profile={c.temp_profile} breakFt={null} /> : null}
        {c.model ? <ModelProfile bare model={c.model} now={c.now} timeZone={tz} /> : null}
        {!probe && !c.temp_profile && !c.model ? <p className="p-4 text-ink-2">No source has temperature at depth for this port and day.</p> : null}
        {!water.length && !c.model ? <p className="border-t border-border p-4 text-ink-2">No station within {c.limits.max_miles} miles has reported water temperature or waves in the last three days.</p> : null}
    </>
  );
  // The break at the sample point over the coming days, charted.
  const breakChart = (title: string, wrap = "border-t border-border p-4") => (c.model && trendDays.length >= 2 ? (
          <div className={wrap}>
            <ChartFrame
              title={title} hint="Tap to read"
              source={`NOAA lake model, ${pointWord[c.model.point]} point.${trend.some((d) => !d.is_forecast) ? " Today is modeled;" : ""} ${trend.some((d) => !d.is_forecast) ? "later" : "These"} days are forecast. Not measured.`}
              table={{ caption: "Break depth by day", head: ["Day", "From", "To"], rows: trend.map((d, i) => [`${dayName(d.date, i)}${d.is_trip ? " (your trip)" : ""}${d.is_forecast ? ", forecast" : ""}`, d.break_ft ? `${d.break_ft.min} ft` : "No break", d.break_ft ? `${d.break_ft.max} ft` : ""]) }}
            >
              <Line
                label={`Break depth for ${trend.length} days, deeper is lower${trend.some((d) => d.is_trip) ? ", with your trip day marked" : ""}`} invert unit="FT" endLabel={false} maxGap={1.5}
                mark={trend.findIndex((d) => d.is_trip && d.mid_ft !== null) >= 0 ? trend.findIndex((d) => d.is_trip) : null} format={(v) => `${Math.round(v)}`}
                points={trend.map((d, i) => ({ x: i, y: d.mid_ft, lo: d.break_ft?.min ?? null, hi: d.break_ft?.max ?? null, tap: d.break_ft ? `${dayName(d.date, i)}: break ${d.break_ft.min} to ${d.break_ft.max} ft${d.is_forecast ? ", forecast" : ", modeled"}` : "" }))}
                xTicks={trend.map((d, i) => ({ x: i, label: dayName(d.date, i) }))}
              />
            </ChartFrame>
          </div>
        
  ) : null);
  const wind48 = (
    <>
        {strip.hours.length ? (
          <div className="p-4">
            <ChartFrame
              title="Wind direction by hour" hint="Tap an hour" source={`${strip.station}, measured. Filled hours had wind from the north or east.`}
              table={{ caption: "Wind direction and speed by hour", head: ["Hour", "From", "Speed"], rows: strip.hours.map((h) => [hourAt(h.hours_ago), windFrom(h.dir_deg), h.speed_mph === null ? null : `${h.speed_mph} mph`]) }}
            >
              <WindStrip
                hours={strip.hours} label={`Wind direction over the last 48 hours at ${strip.station}: ${stripCounted} of ${strip.hours.length} hours from the north or east`}
                describe={(h) => `${hourAt(h.hours_ago)}: from ${windFrom(h.dir_deg)}${h.speed_mph === null ? "" : `, ${h.speed_mph} mph`}`}
              />
              <p className="text-ink-2">{stripCounted} of {strip.hours.length} hours from the north or east{stripMissing ? `. ${stripMissing} ${stripMissing === 1 ? "hour" : "hours"} missing` : ""}.</p>
            </ChartFrame>
          </div>
        ) : <p className="p-4 text-ink-2">{windSentence}</p>}
    </>
  );
  if (desk) {
    // The desktop screen: the same sections as the phone, laid out as cards on the twelve-column grid, all open.
    const hasTrend = Boolean(c.model && trendDays.length >= 2);
    const both = water.length > 0 && wind.length > 0;
    const count = (n: number) => <span className="wl-label">{n} {n === 1 ? "station" : "stations"}</span>;
    const dayWord = new Date(`${desk.date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).replace(",", "");
    return (
      <div className="dash">
        <DeskRail current="conditions" onPlan={desk.onPlan} updated={desk.updated} />
        <div className="dash-grid" data-dash-grid>
          <header data-span={12} className="dash-header">
            <div className="min-w-0">
              <p className="wl-label">Conditions · {dayWord}</p>
              <h1 className="text-title-1" tabIndex={-1} data-screen-heading>{c.port.name}</h1>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-3">{desk.portControl}{desk.fresh}</div>
          </header>
          {yourTime ? <div data-span={12}><span className="wl-chip wl-glass-control dash-pill" data-your-time><span className="wl-ember-dot" aria-hidden="true" />Your time {timeRange(yourTime, tz)}</span></div> : null}
          {p.alerts.length ? <div data-span={12} className="flex flex-col gap-2">{p.alerts.map((al) => <AdvisoryRow key={al.headline} alert={al} now={c.now} timeZone={tz} />)}</div> : null}
          {card ? <div data-span={12}>{card}</div> : (
            <>
              <DeskForecast c={c} />
              <Card span={hasTrend ? 4 : 8} title="Temperature at depth" right={<span className="wl-label">{probe?.used ? "Your probe" : c.temp_profile ? "Measured" : point ? "Modeled" : "No source"}</span>} flush>
                {profiles}
              </Card>
              {hasTrend ? <Card span={4} title="Break depth, coming days" flush>{breakChart("Break depth, ft", "p-4")}</Card> : null}
              <Card span={4} title="Wind, last 48 hours" right={<span className="wl-label">Measured</span>} flush>{wind48}</Card>
              {water.length ? <Card span={both ? 6 : 12} title="Water stations" right={count(water.length)} flush>{both ? rows(water) : <div className="dash-rows-2">{rows(water)}</div>}</Card> : null}
              {wind.length ? <Card span={both ? 6 : 12} title="Wind stations" right={count(wind.length)} flush>{both ? rows(wind) : <div className="dash-rows-2">{rows(wind)}</div>}</Card> : null}
              {p.marine ? (
                <Card span={12} title="Nearshore marine forecast" right={p.marine.issued_at ? <span className="wl-label">Issued {dayAndTime(p.marine.issued_at, tz)}</span> : undefined} flush
                  foot={<span className="text-small text-ink-2">National Weather Service · word for word</span>}>
                  <DeskMarine marine={p.marine} />
                </Card>
              ) : null}
              {far.length ? <Card span={12} title="Farther stations, not used" right={count(far.length)} flush><div className="dash-rows-2">{rows(far, true)}</div></Card> : null}
            </>
          )}
          <footer data-span={12} className="border-t border-border pt-3 text-small text-ink-3">Buoy data from NOAA NDBC and GLOS. Forecast from the National Weather Service. This app gives no navigation or safety guidance.</footer>
        </div>
      </div>
    );
  }
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h1 className="text-title-2" tabIndex={-1} data-screen-heading>Conditions at {c.port.name}</h1>
        <Button variant="quiet" className="-mr-4" onClick={() => setAll(!anyOpen)}>{anyOpen ? "Close all" : "Open all"}</Button>
      </div>
      {/* The angler's chosen hours, when the day is not today. Ember means "yours": a dot, never a fill. */}
      <ChipRow>
        {yourTime ? <span className="wl-chip wl-glass-control" data-your-time><span className="wl-ember-dot" aria-hidden="true" />Your time {timeRange(yourTime, tz)}</span> : null}
        {p.hours.length ? <Chip kind="source" tone="sonar">Forecast · NWS</Chip> : null}
      </ChipRow>
      {/* 1. Advisories: always shown, never folded. */}
      {p.alerts.map((a) => <AlertNotice key={a.headline} alert={a} timeZone={tz} />)}
      <Collapsible title="Forecast" summary={forecastLine} {...section("forecast")}><Forecast c={c} /></Collapsible>
      <Collapsible title="Temperature at depth" summary={depthLine} {...section("depth")}>
        {profiles}
        {breakChart("Break depth, coming days")}
      </Collapsible>
      {water.length ? <Collapsible title="Water stations" summary={waterLine} {...section("water")}>{rows(water)}</Collapsible> : null}
      {wind.length ? <Collapsible title="Wind stations" summary={windLine} {...section("wind")}>{rows(wind)}</Collapsible> : null}
      <Collapsible title="Wind, last 48 hours" summary={windSentence} {...section("wind48")}>
        {wind48}
      </Collapsible>
      {p.marine ? (
        <Collapsible title="Nearshore marine forecast" summary={[p.marine.issued_at ? `Issued ${dayAndTime(p.marine.issued_at, tz)}` : null, `${marinePeriods(p.marine.text).periods.length} periods`].filter(Boolean).join(" · ")} {...section("marine")}>
          <Marine marine={p.marine} timeZone={tz} />
        </Collapsible>
      ) : null}
      {far.length ? <Collapsible title="Farther stations, not used" summary={`${far.length} ${far.length === 1 ? "station" : "stations"}`} {...section("far")}>{rows(far, true)}</Collapsible> : null}
      {/* The data credit is the screen's footer line. */}
      <footer className="border-t border-border pt-3 text-small text-ink-3">Buoy data from NOAA NDBC and GLOS. Forecast from the National Weather Service. This app gives no navigation or safety guidance.</footer>
    </div>
  );
}
