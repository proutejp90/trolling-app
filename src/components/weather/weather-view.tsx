"use client";
/**
 * The Weather screen (docs/WEATHER-RADAR.md, 2): the port's weather with no questions answered. Title, port and time;
 * any marine warning; the water now; then the Radar | Forecast switch and the picked side. The Radar side stays on the
 * page once shown, hidden while Forecast is picked, so switching back loads no radar frame twice.
 */
import { ArrowLeft, ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { LoadingLines, ScreenTransition, Sheet } from "@/components/ui/motion";
import { StationCard } from "@/components/quiz/station-card";
import { AlertNotice, WeatherForecast } from "@/components/quiz/conditions-view";
import { WaterCard } from "@/components/quiz/home-answer";
import { RadarSide } from "@/components/weather/radar-side";
import { readHomePort } from "@/lib/home-port";
import { accessToken } from "@/lib/supabase";
import { todayAt } from "@/lib/home";
import { defaultTarget } from "@/lib/target";
import { LAST_PORT_KEY, pickWeatherPort, pickWeatherSide, RADAR_READY, SIDE_KEY, weatherHref, type WeatherSide } from "@/lib/weather-view";
import type { StationReading } from "@/server/conditions";
import type { PortInfo } from "@/server/ports";
import type { Recommendation } from "@/server/recommend";

const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* not remembered */ } };
const clock = (iso: string, timeZone: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone });

export function WeatherView({ ports, asked }: { ports: PortInfo[]; asked: { port: string | null; side: string | null; date: string | null; window: string | null } }) {
  const router = useRouter();
  const [port, setPort] = useState<PortInfo | null>(null);
  const [side, setSide] = useState<WeatherSide>("forecast");
  const [rec, setRec] = useState<Recommendation | null>(null);
  const [failed, setFailed] = useState(false);
  const [picking, setPicking] = useState(false);
  const [station, setStation] = useState<StationReading | null>(null);
  const [radarSeen, setRadarSeen] = useState(false);
  useEffect(() => { if (side === "radar") setRadarSeen(true); }, [side]);
  const heading = useRef<HTMLHeadingElement>(null);

  // The port and side need the phone's memory, so they are picked once the page is on the phone.
  useEffect(() => {
    const p = pickWeatherPort(ports, { asked: asked.port, last: read(LAST_PORT_KEY), home: readHomePort() });
    setPort(p);
    setSide(pickWeatherSide({ asked: asked.side, stored: read(SIDE_KEY), radarReady: RADAR_READY }));
    if (p) write(LAST_PORT_KEY, p.name);
  }, [ports, asked.port, asked.side]);

  const date = useMemo(() => (port ? (asked.date && /^\d{4}-\d{2}-\d{2}$/.test(asked.date) ? asked.date : todayAt(port.time_zone)) : null), [port, asked.date]);
  useEffect(() => {
    if (!port || !date) return;
    let live = true;
    setRec(null); setFailed(false);
    // Weather doesn't depend on clarity or depth, so it asks the recommend route with no answers, as the port page does.
    // Signed in, the angler's own probe reading is part of the temperature at depth, as it was on the Conditions screen.
    accessToken().catch(() => null)
      .then((token) => fetch("/api/recommend", {
        method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ port: port.name, date, target: defaultTarget(date), answers: {}, ...(asked.window ? { time_window: asked.window } : {}), device_time: new Date().toISOString() }),
      }))
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then((r: Recommendation) => { if (live) setRec(r); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [port, date, asked.window]);

  // The screen opens at the top with its heading focused, like every screen (and again on Back from a station).
  const ready = Boolean(port) && !station;
  useEffect(() => { if (ready) { window.scrollTo(0, 0); heading.current?.focus({ preventScroll: true }); } }, [ready]);

  const choosePort = (p: PortInfo) => {
    setPicking(false);
    if (p.name === port?.name) return;
    write(LAST_PORT_KEY, p.name);
    setPort(p);
    // The screen holds the port itself, so the address only follows; Next keeps its router in step with replaceState.
    window.history.replaceState(null, "", weatherHref({ port: p.name, side: RADAR_READY ? side : undefined, date: asked.date, window: asked.window }));
  };
  const chooseSide = (s: WeatherSide) => { setSide(s); write(SIDE_KEY, s); };
  const back = () => (window.history.length > 1 ? router.back() : router.push("/"));

  if (!port) return <LoadingLines label="Loading weather…" />;
  const c = rec?.conditions, tz = port.time_zone;
  // A station's own card takes the screen, as on the port page; Back returns to the weather.
  if (station) return <ScreenTransition id={`station-${station.source}/${station.station}`} dir="forward"><StationCard r={station} timeZone={tz} onBack={() => setStation(null)} backLabel="Weather" /></ScreenTransition>;
  const when = c ? (c.forecast_panel.is_today ? clock(c.now, tz) : new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" })) : null;
  return (
    <div className="home-top weather-page" data-weather>
      <button type="button" className="port-back" onClick={back}><ArrowLeft size={18} strokeWidth={2.5} aria-hidden="true" />Back</button>
      <div className="weather-head">
        <div className="min-w-0">
          <h1 ref={heading} className="text-title-1" tabIndex={-1} data-screen-heading>Weather</h1>
          <p className="text-small text-ink-2" data-weather-where>{port.name}{when ? ` · ${when}` : ""}</p>
        </div>
        <button type="button" className="wl-btn wl-glass-control weather-port" aria-haspopup="dialog" aria-expanded={picking} onClick={() => setPicking(true)} data-weather-port>
          Port<ChevronDown size={18} strokeWidth={2.5} aria-hidden="true" /><span className="sr-only">: {port.name}. Change port</span>
        </button>
      </div>
      {failed ? <p role="alert" className="rounded-md bg-alert-soft p-3 text-alert">The weather for {port.name} couldn&apos;t load. Try again.</p> : null}
      {!rec && !failed ? <LoadingLines label={`Loading the weather for ${port.name}…`} lines={4} /> : null}
      {rec && c ? (
        <>
          {/* Any National Weather Service marine warning, in the style the weather section already uses. */}
          {c.forecast_panel.alerts.map((a) => <AlertNotice key={a.headline} alert={a} timeZone={tz} />)}
          <WaterCard rec={rec} date={date!} checked={rec.day.checked_at ? clock(rec.day.checked_at, tz) : null} readingsFrom={rec.day.readings_at ? clock(rec.day.readings_at, tz) : null} />
          {RADAR_READY ? (
            <div role="tablist" aria-label="Weather view" className="weather-switch">
              {(["radar", "forecast"] as const).map((s) => (
                <button key={s} type="button" role="tab" id={`weather-tab-${s}`} aria-selected={side === s} aria-controls="weather-side" className="weather-switch-part" onClick={() => chooseSide(s)}>
                  {s === "radar" ? "Radar" : "Forecast"}
                </button>
              ))}
            </div>
          ) : null}
          <div id="weather-side" {...(RADAR_READY ? { role: "tabpanel", "aria-labelledby": `weather-tab-${side}` } : {})}>
            {side === "forecast" ? <WeatherForecast c={c} probe={rec.probe} onStation={setStation} /> : null}
            {RADAR_READY && radarSeen ? (
              <div hidden={side !== "radar"}>
                <RadarSide facts={c.radar ?? null} port={port.name} lat={port.lat} lon={port.lon} timeZone={tz} active={side === "radar"} />
              </div>
            ) : null}
          </div>
        </>
      ) : null}
      <Sheet open={picking} onClose={() => setPicking(false)} className="lg-sheet" aria-label="Port">
        <div className="lg-sheet-in" data-weather-port-sheet>
          <div className="lg-sheet-top" data-sheet-handle><span className="lg-grab" aria-hidden="true" /></div>
          <h2 className="text-title-3 m-0">Port</h2>
          <ul className="weather-port-list">
            {ports.map((p) => (
              <li key={p.slug}>
                <button type="button" className="wl-btn wl-glass-control weather-port-option" aria-pressed={p.name === port.name} onClick={() => choosePort(p)}>{p.name}</button>
              </li>
            ))}
          </ul>
          <button type="button" className="wl-btn wl-glass-control" onClick={() => setPicking(false)}>Done</button>
        </div>
      </Sheet>
    </div>
  );
}
