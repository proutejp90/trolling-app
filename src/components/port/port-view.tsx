"use client";
/**
 * The port page (docs/PORT-MAP-REPORTS.md, 2; the owner's boards "Port page · Today" and "Port page · Stations").
 * Every number on it is one the app already gives for this port: the same result Home builds, its brief, its
 * digest and its stations, read from the cache.
 */
import { LoadingLines, ScreenTransition } from "@/components/ui/motion";
import { ArrowLeft, Check, ChevronRight, Star } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { BriefCard, DigestCard, useShowSummaries, useSummaries } from "@/components/quiz/summaries";
import { StationCard } from "@/components/quiz/station-card";
import { TargetsLine } from "@/components/quiz/target-picker";
import { WaterNow } from "@/components/quiz/home-answer";
import { LookAtLake } from "./look-at-lake";
import { RadarForRec } from "@/components/weather/radar-card";
import { ago } from "@/lib/format";
import { todayAt } from "@/lib/home";
import { useHomePort } from "@/lib/home-port";
import { LAST_PORT_KEY, weatherHref } from "@/lib/weather-view";
import type { StationReading } from "@/server/conditions";
import type { PortInfo } from "@/server/ports";
import type { Recommendation } from "@/server/recommend";

export type PortTab = "today" | "reports" | "stations";

/** The back link, the port's name, the Home port toggle and the three tabs, shared by the port page and its reports. */
export function PortHeader({ port, tab, onTab }: { port: PortInfo; tab: PortTab; onTab: (t: PortTab) => void }) {
  const [home, setHome] = useHomePort();
  const isHome = home === port.name;
  return (
    <>
      <Link href="/map" className="port-back"><ArrowLeft size={18} strokeWidth={2.5} aria-hidden="true" />Lake map</Link>
      <div className="port-head">
        <div className="min-w-0">
          <p className="wl-label">Port · {port.state === "MI" ? "Michigan" : port.state} · {port.lat.toFixed(2)}° N</p>
          <h1 className="text-title-1" tabIndex={-1} data-screen-heading>{port.name}</h1>
        </div>
        <button type="button" className="wl-chip wl-glass-control port-home" aria-pressed={isHome} onClick={() => setHome(isHome ? null : port.name)}>
          <Star size={14} strokeWidth={2.5} aria-hidden="true" className={isHome ? "text-lume-text" : ""} />Home port
        </button>
      </div>
      <div role="tablist" aria-label={`${port.name}`} className="port-tabs">
        {(["today", "reports", "stations"] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className="lake-tab m-select" onClick={() => onTab(t)}>{t === "today" ? "Today" : t === "reports" ? "Reports" : "Stations"}</button>
        ))}
      </div>
    </>
  );
}

export function PortView({ port }: { port: PortInfo }) {
  const router = useRouter();
  const [tab, setTab] = useState<PortTab>("today");
  const [rec, setRec] = useState<Recommendation | null>(null);
  const [failed, setFailed] = useState(false);
  const [station, setStation] = useState<StationReading | null>(null);
  const [showAi] = useShowSummaries();
  const date = useMemo(() => todayAt(port.time_zone), [port.time_zone]);
  // The server pre-picks the fish: the charter logs in a shoulder month, else the month (docs/TROUT-RULES.md).
  const request = useMemo(() => ({ port: port.name, date, target: "auto" as const, answers: {} }), [port.name, date]);
  // The port looked at last: the Weather screen opens on it (docs/WEATHER-RADAR.md, 2).
  useEffect(() => { try { localStorage.setItem(LAST_PORT_KEY, port.name); } catch { /* not remembered */ } }, [port.name]);
  useEffect(() => {
    fetch("/api/recommend", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...request, device_time: new Date().toISOString() }) })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then(setRec).catch(() => setFailed(true));
  }, [request]);
  const { data: ai, loading } = useSummaries(rec ? request : null, "home", ["brief", "digest"], showAi);
  const reportsHref = `/port/${port.slug}/reports`;
  const onTab = (t: PortTab) => (t === "reports" ? router.push(reportsHref) : setTab(t));
  const home = (extra = "") => `/?${new URLSearchParams({ port: port.name })}${extra}`;

  // A station's own card takes the screen, as on the Conditions screen; back returns to the list.
  if (station && rec) return <ScreenTransition id={`station-${station.source}/${station.station}`} dir="forward"><StationCard r={station} timeZone={port.time_zone} onBack={() => setStation(null)} backLabel={`${port.name} stations`} /></ScreenTransition>;
  return (
    <ScreenTransition id="port" dir="back">
    <div className="home-top port-page">
      <PortHeader port={port} tab={tab} onTab={onTab} />
      {failed ? <p role="alert" className="rounded-md bg-alert-soft p-3 text-alert">This port couldn&apos;t load. Try again.</p> : null}
      {!rec && !failed ? <LoadingLines label={`Loading ${port.name}…`} lines={4} /> : null}
      {rec && tab === "today" ? (
        <div role="tabpanel" aria-label="Today" className="home-top">
          {rec.season ? <TargetsLine targets={rec.season.targets} /> : null}
          {showAi ? <BriefCard brief={ai?.brief ?? null} loading={loading} heading={`Today at ${port.name}`} timeZone={port.time_zone} onReadings={() => document.querySelector("[data-water-now]")?.scrollIntoView({ block: "start" })} /> : null}
          <WaterNow rec={rec} date={date} onConditions={() => router.push(weatherHref({ port: port.name, side: "forecast" }))} />
          <RadarForRec c={rec.conditions} />
          <LookAtLake port={port.name} />
          {showAi ? <DigestCard digest={ai?.digest ?? null} loading={loading} short onReports={() => router.push(reportsHref)} reportsLabel={ai?.digest ? `All ${ai.digest.report_count} reports` : undefined} /> : null}
          <Link href={`/port/${port.slug}/catches`} className="wl-btn wl-glass-control" data-catches-link>Anglers&apos; catches this week</Link>
          <Link href={home()} className="wl-btn wl-btn-primary port-setup">Get a setup for {port.name}</Link>
        </div>
      ) : null}
      {rec && tab === "stations" ? <Stations rec={rec} onOpen={setStation} /> : null}
    </div>
    </ScreenTransition>
  );
}

const MEASURES = (r: StationReading): { value: string; unit: string; what: string } | null =>
  r.water_temp_f !== null ? { value: String(r.water_temp_f), unit: "°F", what: "Water" }
  : r.wind_speed_mph !== null ? { value: String(r.wind_speed_mph), unit: "mph", what: r.wind_dir_deg === null ? "Wind" : `Wind ${compass16(r.wind_dir_deg)}` }
  : r.wave_height_ft !== null ? { value: String(r.wave_height_ft), unit: "ft", what: "Waves" } : null;
const POINTS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
const compass16 = (deg: number) => POINTS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16]!;

/** The 48-hour line, 72 × 24, with a dot on the newest reading. Decorative: the number beside it says it. */
function TrendLine({ r }: { r: StationReading }) {
  const pick = (t: StationReading["trend"][number]) => (r.water_temp_f !== null ? t.water_temp_f : r.wind_speed_mph !== null ? t.wind_speed_mph : t.wave_height_ft);
  const pts = r.trend.map((t) => ({ h: t.hours_ago, v: pick(t) })).filter((p): p is { h: number; v: number } => p.v !== null);
  if (pts.length < 2) return <span className="port-trend" />;
  const lo = Math.min(...pts.map((p) => p.v)), hi = Math.max(...pts.map((p) => p.v)), span = hi - lo || 1;
  const maxH = Math.max(...pts.map((p) => p.h)) || 1;
  const xy = pts.map((p) => [1 + (1 - p.h / maxH) * 70, 22 - ((p.v - lo) / span) * 18] as const);
  const last = xy.reduce((a, b) => (b[0] > a[0] ? b : a));
  return (
    <svg width={72} height={24} viewBox="0 0 72 24" aria-hidden="true" focusable="false" className="port-trend">
      <path d={xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ")} fill="none" stroke="var(--ink-2)" strokeWidth={1.6} />
      <circle cx={last[0]} cy={last[1]} r={3} fill="var(--sonar)" />
    </svg>
  );
}

function StationRow({ r, onOpen }: { r: StationReading; onOpen: () => void }) {
  const m = MEASURES(r);
  const used = r.used_for.includes("water") ? "water" : r.used_for.includes("wind") ? "wind" : null;
  return (
    <li className="port-station">
      <button type="button" className="port-station-row" onClick={onOpen} aria-label={`${r.station}: open its last 48 hours`}>
        <span className="min-w-0">
          <span className="block font-semibold text-ink">{r.station}</span>
          <span className="block text-small text-ink-2">{[r.sources.join(" and "), `${r.distance_mi} mi`, r.in_range ? ago(r.age_minutes) : null].filter(Boolean).join(" · ")}</span>
        </span>
        <span className="flex items-center gap-2">
          <TrendLine r={r} />
          {m ? <span className="text-right"><span className="lake-row-num font-data">{m.value}<span className="wl-label ml-0.5">{m.unit}</span></span><span className="block text-small text-ink-2">{m.what}</span></span> : <span className="text-small text-ink-2">No reading</span>}
        </span>
        <ChevronRight size={16} strokeWidth={2.5} aria-hidden="true" className="text-ink-2" />
      </button>
      <span className="port-station-chip">
        {used ? <span className="wl-chip wl-glass-control port-used"><Check size={12} strokeWidth={2.5} aria-hidden="true" />Used for {used}</span> : <span className="wl-chip wl-glass-control">Nearest, not used</span>}
      </span>
    </li>
  );
}

function StationGroup({ title, rows, onOpen, foot }: { title: string; rows: StationReading[]; onOpen: (r: StationReading) => void; foot?: ReactNode }) {
  if (!rows.length) return null;
  return (
    <section className="wl-panel wl-glass-panel" aria-label={title}>
      <div className="dash-head"><h2 className="wl-panel-title">{title}</h2><span className="wl-label">{rows.length} {rows.length === 1 ? "station" : "stations"}</span></div>
      <ul className="lake-list">{rows.map((r) => <StationRow key={`${r.station}-${r.distance_mi}`} r={r} onOpen={() => onOpen(r)} />)}</ul>
      {foot ? <div className="ai-foot">{foot}</div> : null}
    </section>
  );
}

/** Water, wind, and farther stations not used: the existing observation cache, nothing fetched for this screen. */
function Stations({ rec, onOpen }: { rec: Recommendation; onOpen: (r: StationReading) => void }) {
  const all = rec.conditions.readings;
  const water = all.filter((r) => r.in_range && r.water_temp_f !== null);
  const wind = all.filter((r) => r.in_range && r.water_temp_f === null && r.wind_speed_mph !== null);
  const far = all.filter((r) => !r.in_range);
  const credit = <span className="text-small text-ink-2">Measured · {[...new Set(all.flatMap((r) => r.sources))].join(", ") || "NOAA NDBC and GLOS"}</span>;
  return (
    <div role="tabpanel" aria-label="Stations" className="home-top">
      {!all.length ? <p className="wl-panel wl-glass-panel p-4 text-ink-2">No station near this port is reporting.</p> : null}
      <StationGroup title="Water stations" rows={water} onOpen={onOpen} foot={credit} />
      <StationGroup title="Wind stations" rows={wind} onOpen={onOpen} />
      <StationGroup title="Farther, not used" rows={far} onOpen={onOpen} />
      <p className="text-small text-ink-2">Buoy data from NOAA NDBC and GLOS. This app gives no navigation or safety guidance.</p>
    </div>
  );
}
