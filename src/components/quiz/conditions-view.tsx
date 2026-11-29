"use client";

import { ArrowUp, Check, ChevronRight, Clock } from "lucide-react";
import type { Conditions, StationReading } from "@/server/conditions";
import type { ForecastPanel as Panel_ } from "@/server/forecast-panel";
import { Chip } from "@/components/ui/chip";
import { MutedPanel, Panel, PanelBody, PanelHeader, Zone } from "@/components/ui/panel";
import { DataField, FieldGrid } from "@/components/ui/data-field";
import { List, ListRow, TrailValue } from "@/components/ui/list-row";
import { capBadges, isStale } from "@/lib/chips";
import { ago, compassPoint, windFrom, windHistoryLine } from "@/lib/format";
import type { ProbeStatus } from "@/server/log/probe";
import { MeasuredProfile, ModelProfile } from "./profile-chart";

const hasWater = (r: StationReading) => r.water_temp_f !== null || r.wave_height_ft !== null || Boolean(r.temp_profile?.length);
const hasWind = (r: StationReading) => r.wind_speed_mph !== null;

/** One station: name and age on the left, its main reading on the right, and the rest beneath. */
function StationRow({ r, staleHours, farther }: { r: StationReading; staleHours: number; farther: boolean }) {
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
      trail={
        main === "water" ? <TrailValue value={r.water_temp_f!} unit="°F" sub="water" />
        : main === "wind" ? <TrailValue value={r.wind_speed_mph!} unit="mph" sub="wind" />
        : main === "waves" ? <TrailValue value={r.wave_height_ft!} unit="ft" sub="waves" /> : undefined
      }
    />
  );
}

const clock = (iso: string, timeZone: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone });
const hourOf = (iso: string, timeZone: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", timeZone });
const dayAndTime = (iso: string, timeZone: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone });
const minutesSince = (iso: string, now: string) => Math.max(0, Math.round((new Date(now).getTime() - new Date(iso).getTime()) / 60_000));

/** An alert exactly as the National Weather Service issued it. No color here says safe or unsafe. */
export function AlertNotice({ alert, timeZone }: { alert: Panel_["alerts"][number]; timeZone: string }) {
  return (
    <div className="rounded-lg border border-border-strong bg-surface-1 p-4">
      <p className="font-medium text-ink">{alert.headline}</p>
      <p className="mt-1 text-small text-ink-3">
        Issued {dayAndTime(alert.issued_at, timeZone)}{alert.ends_at ? `. In effect until ${dayAndTime(alert.ends_at, timeZone)}` : ""}. National Weather Service.
      </p>
      <a href={alert.url} target="_blank" rel="noreferrer" className="mt-1 inline-flex min-h-touch items-center text-lume-text underline underline-offset-2">Read the full text at weather.gov</a>
    </div>
  );
}

/** The trip day's weather as stored. It gives no advice and no rating of the day. */
function ForecastPanel({ c }: { c: Conditions }) {
  const p = c.forecast_panel, tz = p.time_zone;
  const stale = p.stale || p.alerts_stale;
  // Forecast waves by the hour they are for. A column shows only when a source gave them.
  const waveAt = new Map((p.forecast_waves?.hours ?? []).map((w) => [w.valid_at, w]));
  const pointName = { near: "near-shore", mid: "mid", off: "offshore" } as const;
  return (
    <>
      {p.alerts.map((a) => <AlertNotice key={a.headline} alert={a} timeZone={tz} />)}
      <Panel>
        <PanelHeader title="By the hour" right={stale ? <Chip tone="warn" icon={Clock}>Stale</Chip> : undefined} />
        {c.sunrise && c.sunset ? (
          <div className="border-b border-border">
            <FieldGrid>
              <DataField label="Sunrise" value={clock(c.sunrise, tz)} />
              <DataField label="Sunset" value={clock(c.sunset, tz)} />
            </FieldGrid>
          </div>
        ) : null}
        <div className="flex flex-col gap-2 border-b border-border px-4 py-3">
          <p className="text-small text-ink-3">
            National Weather Service.
            {p.fetched_at ? ` Forecast fetched ${ago(minutesSince(p.fetched_at, c.now))}.` : ""}
            {p.is_today && p.alerts_fetched_at ? ` Alerts checked ${ago(minutesSince(p.alerts_fetched_at, c.now))}.` : ""}
          </p>
          {stale ? <a href={p.more_url} target="_blank" rel="noreferrer" className="inline-flex min-h-touch items-center text-lume-text underline underline-offset-2">See the current forecast at weather.gov</a> : null}
        </div>
        {p.hours.length ? (
          <table className="w-full text-small tabular-nums text-ink-2">
            <caption className="sr-only">Forecast by hour</caption>
            <thead>
              <tr className="text-left text-ink-3">
                <th scope="col" className="py-2 pl-4 font-medium">Time</th>
                <th scope="col" className="py-2 font-medium">Wind</th>
                {p.forecast_waves ? <th scope="col" className="py-2 font-medium">Waves</th> : null}
                <th scope="col" className="py-2 font-medium">Cloud</th>
                <th scope="col" className="py-2 font-medium">Rain</th>
                <th scope="col" className="py-2 pr-4 text-right font-medium">Air</th>
              </tr>
            </thead>
            <tbody>
              {p.hours.map((h) => (
                <tr key={h.valid_at} className="border-t border-border">
                  <th scope="row" className="py-2 pl-4 text-left font-normal">{hourOf(h.valid_at, tz)}</th>
                  <td className="py-2">
                    {h.wind_speed_mph === null ? "" : (
                      <span className="inline-flex items-center gap-1">
                        {Math.round(h.wind_speed_mph)} mph
                        {/* The arrow points the way the wind is going; the letters say where it comes from. */}
                        {h.wind_dir_deg === null ? null : <><ArrowUp size={12} aria-hidden style={{ transform: `rotate(${(Number(h.wind_dir_deg) + 180) % 360}deg)` }} /><span title={`Wind from ${windFrom(Number(h.wind_dir_deg))}`}>{compassPoint(Number(h.wind_dir_deg))}</span></>}
                      </span>
                    )}
                  </td>
                  {p.forecast_waves ? <td className="py-2">{waveAt.has(h.valid_at) ? `${waveAt.get(h.valid_at)!.height_ft} ft` : ""}</td> : null}
                  <td className="py-2">{h.sky_cover_pct === null ? "" : `${Math.round(h.sky_cover_pct)}%`}</td>
                  <td className="py-2">{h.precip_pct === null ? "" : `${Math.round(h.precip_pct)}%`}</td>
                  <td className="py-2 pr-4 text-right">{h.air_temp_f === null ? "" : `${h.air_temp_f} °F`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p className="p-4 text-ink-2">No forecast covers that time.</p>}
        {p.forecast_waves && p.hours.length ? (
          <p className="border-t border-border p-4 text-small text-ink-3">
            Waves are the National Weather Service forecast at the {pointName[p.forecast_waves.point]} point, over {p.forecast_waves.water_depth_ft} ft of water. A forecast, not a measurement.
          </p>
        ) : null}
      </Panel>
      {p.observed_waves ? (
        <Panel>
          <PanelHeader title="Waves, observed" right={<Chip kind="source" tone="sonar">Measured</Chip>} />
          <FieldGrid>
            <DataField label="Height" value={p.observed_waves.height_ft} unit="ft" sub={`${p.observed_waves.station}, ${ago(p.observed_waves.age_minutes)}`} />
            <DataField label="Period" value={p.observed_waves.period_s} unit="s" sub={p.observed_waves.period_s === null ? "Not reported" : undefined} />
          </FieldGrid>
        </Panel>
      ) : null}
      {p.marine ? (
        <Panel>
          <PanelHeader title="Nearshore marine forecast" />
          <PanelBody className="flex flex-col gap-2 text-ink-2">
            {p.marine.issued_at ? <p className="text-small text-ink-3">Issued {dayAndTime(p.marine.issued_at, tz)}. National Weather Service.</p> : null}
            {marineParagraphs(p.marine.text).map((para) => <p key={para}>{para}</p>)}
          </PanelBody>
        </Panel>
      ) : null}
    </>
  );
}
/**
 * The product is typed in 69-column lines, which wrap badly on a phone. The words are left
 * exactly as issued; only the line breaks inside a paragraph are removed. A new paragraph
 * starts at a blank line or at a line that opens with a period (".TONIGHT...").
 */
export function marineParagraphs(text: string): string[] {
  const out: string[] = [];
  let fresh = true;
  for (const line of text.split("\n").map((l) => l.trim())) {
    if (!line) { fresh = true; continue; }
    if (fresh || line.startsWith(".")) out.push(line); else out[out.length - 1] += ` ${line}`;
    fresh = false;
  }
  return out;
}

/** The raw inputs, grouped by what was measured: water, wind, forecast. */
export function ConditionsView({ c, probe = null }: { c: Conditions; probe?: ProbeStatus | null }) {
  const near = c.readings.filter((r) => r.in_range), far = c.readings.filter((r) => !r.in_range);
  // A station that reports both is listed under Water, with its wind on the same row.
  const water = near.filter(hasWater), wind = near.filter((r) => !hasWater(r) && hasWind(r));
  const rows = (list: StationReading[], title: string, farther = false) => (
    <Panel>
      <PanelHeader title={title} right={<Chip>{list.length}</Chip>} />
      <List>{list.map((r) => <StationRow key={`${r.source}/${r.station}`} r={r} staleHours={c.limits.stale_hours} farther={farther} />)}</List>
    </Panel>
  );
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <h1 className="text-title-2" tabIndex={-1} data-screen-heading>Conditions at {c.port.name}</h1>
        {c.messages.length ? (
          <MutedPanel><ul className="flex list-disc flex-col gap-2 pl-5 text-ink-2">{c.messages.map((m) => <li key={m}>{m}</li>)}</ul></MutedPanel>
        ) : null}
      </div>
      <Zone label="Water">
        {/* Best source first: the angler's own probe, then a buoy's measured profile, then the model. Each names its source and age. */}
        {probe ? (
          <MeasuredProfile
            source="Your probe" who="Your probe reading" minutesAgo={probe.minutes_ago} profile={probe.profile} breakFt={probe.break_depth_ft}
            note={probe.used ? "It sets the depth of your setup." : c.messages.find((m) => m.startsWith("Your probe reading")) ?? "It was not used for your setup."}
          />
        ) : null}
        {c.temp_profile && c.temp_station ? <MeasuredProfile source="Measured" who={`${c.temp_station.name}, ${c.temp_station.distance_mi} miles away`} minutesAgo={c.age_minutes} profile={c.temp_profile} breakFt={null} /> : null}
        {c.model ? <ModelProfile model={c.model} now={c.now} timeZone={c.forecast_panel.time_zone} /> : null}
        {water.length ? rows(water, "Water stations") : c.model ? null : <p className="text-ink-2">No station within {c.limits.max_miles} miles has reported water temperature or waves in the last three days.</p>}
      </Zone>
      <Zone label="Wind">
        {wind.length ? rows(wind, "Wind stations") : null}
        <Panel>
          <PanelHeader title="Last 48 hours" />
          <PanelBody><p className="text-ink-2">{windHistoryLine(c.wind_48h, c.days_to_trip)}</p></PanelBody>
        </Panel>
      </Zone>
      <Zone label="Forecast">
        <ForecastPanel c={c} />
      </Zone>
      <div className="flex flex-col gap-3">
        {far.length ? (
          <details>
            <summary className="flex min-h-touch cursor-pointer list-none items-center gap-2 rounded-md text-ink [&::-webkit-details-marker]:hidden">
              <ChevronRight size={20} strokeWidth={2.5} aria-hidden="true" className="chevron shrink-0 text-ink-3 transition-transform duration-150" />
              Farther stations, not used
            </summary>
            {rows(far, "Farther stations", true)}
          </details>
        ) : null}
        {/* The data credit is the screen's footer line. */}
        <footer className="border-t border-border pt-3 text-small text-ink-3">Buoy data from NOAA NDBC and GLOS. Forecast from the National Weather Service. This app gives no navigation or safety guidance.</footer>
      </div>
    </div>
  );
}
