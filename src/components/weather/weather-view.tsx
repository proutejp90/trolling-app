"use client";
/**
 * The Weather screen (docs/WEATHER-RADAR.md, 2): one weather screen for a port, opened from the top bar or Full
 * conditions. It needs no answers. Top to bottom: the title and port, any marine warning, the water now, then the
 * forecast and the longer reads.
 */
import { MapPin } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { LoadingLines } from "@/components/ui/motion";
import { WaterPanel } from "@/components/quiz/home-answer";
import { AlertNotice, ConditionsView } from "@/components/quiz/conditions-view";
import { readHomePort } from "@/lib/home-port";
import { portSlug } from "@/lib/lake-map";
import type { Weather } from "@/server/weather";

export interface WeatherPort { name: string; slug: string }

const LAST_PORT = "last-port";
const read = (key: string): string | null => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* private mode: not remembered */ } };

/** The port to open on: the address's, then the one last looked at, then the home port, then the first in the list. */
export function startPort(ports: WeatherPort[], asked: string | null, last: string | null, home: string | null): WeatherPort | null {
  const find = (v: string | null) => (v ? ports.find((p) => p.slug === v.toLowerCase() || p.name.toLowerCase() === v.toLowerCase()) : undefined);
  return find(asked) ?? find(last) ?? find(home) ?? ports[0] ?? null;
}

export function WeatherView({ ports }: { ports: WeatherPort[] }) {
  const router = useRouter();
  const params = useSearchParams();
  const [port, setPort] = useState<WeatherPort | null>(null);
  const [data, setData] = useState<Weather | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A station's card opens as a screen of its own (as on Conditions); the heading and water card step aside for it.
  const [station, setStation] = useState(false);
  const onStation = useCallback((open: boolean) => setStation(open), []);

  useEffect(() => { setPort(startPort(ports, params.get("port"), read(LAST_PORT), readHomePort())); }, [ports, params]);

  useEffect(() => {
    if (!port) return;
    let live = true;
    setData(null); setError(null);
    (async () => {
      // Signed in, the angler's own probe reading comes with it (docs/WEATHER-RADAR.md, 2).
      const token = await import("@/lib/supabase").then((m) => m.accessToken()).catch(() => null);
      return fetch(`/api/weather?port=${encodeURIComponent(port.slug)}`, token ? { headers: { authorization: `Bearer ${token}` } } : undefined);
    })()
      .then(async (r) => { const j = await r.json().catch(() => null); if (!r.ok) throw new Error(j?.error ?? "Couldn't load the weather. Try again."); return j as Weather; })
      .then((w) => { if (live) setData(w); })
      .catch((e: Error) => { if (live) setError(navigator.onLine ? e.message : "You're offline. The weather loads when you have a signal."); });
    return () => { live = false; };
  }, [port]);

  function pick(name: string) {
    const next = ports.find((p) => p.name === name);
    if (!next) return;
    write(LAST_PORT, next.name);
    router.replace(`/weather?port=${next.slug}`, { scroll: false });
  }

  const c = data?.conditions;
  const tz = c?.forecast_panel.time_zone ?? "America/Detroit";
  const time = c ? new Date(c.now).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: tz }) : null;
  return (
    <div className="weather h1c flex min-w-0 flex-col gap-3">
      <div className="weather-head" hidden={station}>
        <div className="min-w-0">
          <h1 className="text-title-2" tabIndex={-1} data-screen-heading>Weather</h1>
          <p className="text-small text-ink-2" data-weather-sub>{port ? port.name : "Loading…"}{time ? ` · Now, ${time}` : ""}</p>
        </div>
        {/* The Port button is the select itself, laid over the button's face, so the phone's own picker opens. */}
        <label className="weather-port wl-btn wl-glass-control">
          <MapPin size={18} strokeWidth={2.5} aria-hidden="true" />
          <span aria-hidden="true">Port</span>
          <select aria-label="Port" value={port?.name ?? ""} onChange={(e) => pick(e.target.value)}>
            {ports.map((p) => <option key={p.slug} value={p.name}>{p.name}</option>)}
          </select>
        </label>
      </div>
      {error ? <p role="alert" className="wl-panel wl-glass-panel p-4 text-ink-2">{error}</p> : null}
      {!c && !error ? <LoadingLines label="Loading the weather…" className="p-4" /> : null}
      {c ? (
        <>
          {station ? null : c.forecast_panel.alerts.map((a) => <AlertNotice key={a.headline} alert={a} timeZone={tz} />)}
          {station ? null : <div data-weather-water><WaterPanel c={c} kind="today" checked={null} readingsFrom={null} /></div>}
          <div data-weather-forecast><ConditionsView c={c} probe={data?.probe ?? null} embedded onStation={onStation} /></div>
        </>
      ) : null}
    </div>
  );
}

/** The address for Weather on a port, used by Full conditions and Ask's Conditions link. */
export function weatherHref(portName: string, view: "radar" | "forecast" = "forecast"): string {
  return `/weather?port=${portSlug(portName)}&view=${view}`;
}
