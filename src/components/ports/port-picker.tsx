"use client";
/**
 * The port picker with lake tabs (docs/LAKES-WALLEYE-SPEC.md, section 2). It is shown only when more than one lake has
 * a port; with one lake the app keeps the picker it has always had. Tapping a tab swaps the list only; tapping a port
 * picks it. Near me, when location is already allowed, and search cover every lake.
 */
import { Check, Clock, Home, Search } from "lucide-react";
import { LakeShape } from "./lake-drawer";
import { drawerRows } from "@/lib/lake-drawer";
import { useEffect, useId, useMemo, useState } from "react";
import { lakeOf, lakeTabs, nearMe, portsOnLake, searchPorts, speciesLine, type PickerLake, type PickerPort } from "@/lib/port-picker";

export function PortPicker<P extends PickerPort>({ ports, lakes, value, onPick, home, onHome, lastByLake = {}, label = "Port", startLake = null, lakeRows = false }: {
  ports: readonly P[]; lakes: readonly PickerLake[]; value: string | null; onPick: (port: P) => void;
  /** The home port's name, and the setter behind each row's home button. Without a setter the buttons are left out. */
  home?: string | null; onHome?: (port: P) => void;
  lastByLake?: Readonly<Record<string, string>>; label?: string;
  /** Opens on this lake's tab instead of the current port's: from the lake drawer (docs/LAKE-DRAWER.md, 2). */
  startLake?: string | null;
  /**
   * The lakes as rows instead of tabs (docs/LAKE-DRAWER.md, revised): each with its shape and, on another lake, a button
   * to the port last used there, one tap. A row's name swaps the list, as a tab does.
   */
  lakeRows?: boolean;
}) {
  const id = useId();
  const tabs = useMemo(() => lakeTabs(lakes, ports), [lakes, ports]);
  const [lake, setLake] = useState(() => startLake ?? lakeOf(ports, value));
  const [tapped, setTapped] = useState(false);
  const [query, setQuery] = useState("");
  const [here, setHere] = useState<{ lat: number; lon: number } | null>(null);
  // Opens on the current port's lake, and follows it when the port changes from outside.
  useEffect(() => { setLake(startLake ?? lakeOf(ports, value)); setTapped(false); }, [ports, value, startLake]);
  // Near me is offered only when the phone already allows location: the picker never asks.
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const state = (await navigator.permissions?.query({ name: "geolocation" }))?.state;
        if (state !== "granted") return;
        navigator.geolocation.getCurrentPosition((pos) => { if (live) setHere({ lat: pos.coords.latitude, lon: pos.coords.longitude }); }, () => undefined, { timeout: 10_000, maximumAge: 600_000 });
      } catch { /* no Near me row */ }
    })();
    return () => { live = false; };
  }, []);

  const found = searchPorts(ports, query, lakes);
  const near = here ? nearMe(ports, here, lakes) : [];
  const groups = portsOnLake(ports, lake);
  const row = (p: P, sub: string, tag?: string) => (
    <li key={p.name} className="pp-row" data-port-row={p.name}>
      <button type="button" className="pp-port wl-glass-control" aria-current={p.name === value ? "true" : undefined} onClick={() => onPick(p)}>
        <span className="pp-name">{p.name}{tag ? <span className="pp-tag" data-last-used>{tag}</span> : null}</span>
        <span className="pp-sub">{sub}</span>
      </button>
      {onHome ? (
        <button type="button" className="pp-home wl-glass-control" aria-pressed={p.name === home} aria-label={p.name === home ? `${p.name} is your home port` : `Set ${p.name} as home port`} onClick={() => onHome(p)} data-set-home>
          <Home size={20} strokeWidth={2.5} aria-hidden="true" />
        </button>
      ) : null}
    </li>
  );

  return (
    <div className="pp" data-port-picker>
      <label className="pp-search wl-glass-control" htmlFor={`${id}-q`}>
        <Search size={20} strokeWidth={2.5} aria-hidden="true" />
        <span className="sr-only">Search ports on every lake</span>
        <input id={`${id}-q`} type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search ports" autoComplete="off" data-port-search />
      </label>
      {query.trim() ? (
        found.length
          ? <ul className="pp-list" aria-label="Search results" data-port-results>{found.map((r) => row(r.port, `${r.lake} · ${speciesLine(r.port.target_species)}`))}</ul>
          : <p className="pp-none" role="status">No port by that name.</p>
      ) : (
        <>
          {near.length ? (
            <section aria-labelledby={`${id}-near`} data-near-me>
              <h3 id={`${id}-near`} className="wl-label pp-heading">Near me</h3>
              <ul className="pp-list">{near.map((n) => row(n.port, `${n.lake} · ${Math.round(n.miles)} mi`))}</ul>
            </section>
          ) : null}
          {lakeRows ? (
            <div role="tablist" aria-label="Lake" aria-orientation="vertical" className="pp-lakes" data-lake-rows>
              {drawerRows(tabs, ports, value, lastByLake).map((r) => {
                const go = !r.current && r.goTo ? ports.find((p) => p.name === r.goTo) : null;
                return (
                  <div key={r.id} className="pp-lake" data-lake-row={r.id}>
                    <button type="button" role="tab" id={`${id}-tab-${r.id}`} aria-selected={r.id === lake} aria-controls={`${id}-ports`} className="pp-lake-tab" onClick={() => { setLake(r.id); setTapped(true); }}>
                      <LakeShape lake={r.id} size={[30, 26]} current={r.current} />
                      <span className="pp-lake-name">{r.name}</span>
                    </button>
                    {r.current ? (
                      <span className="pp-lake-to pp-lake-here" data-lake-to><Check size={15} strokeWidth={3} aria-hidden="true" className="ld-check" />{r.goTo}</span>
                    ) : go ? (
                      <button type="button" className="pp-lake-to" aria-label={`Go to ${go.name}, ${r.name}`} onClick={() => onPick(go)} data-lake-to data-lake-go><Clock size={13} strokeWidth={2.5} aria-hidden="true" />{go.name}</button>
                    ) : (
                      <span className="pp-lake-to pp-lake-none" data-lake-to>Pick a port</span>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
          <div role="tablist" aria-label="Lake" className="pp-tabs" data-lake-tabs>
            {tabs.map((t) => (
              <button key={t.id} type="button" role="tab" id={`${id}-tab-${t.id}`} aria-selected={t.id === lake} aria-controls={`${id}-ports`} className="wl-chip pp-tab wl-glass-control" onClick={() => { setLake(t.id); setTapped(true); }}>
                {t.label}
              </button>
            ))}
          </div>
          )}
          {lakeRows ? <h3 className="wl-label pp-heading">Ports on {tabs.find((t) => t.id === lake)?.name ?? "this lake"}</h3> : null}
          <div role="tabpanel" id={`${id}-ports`} aria-labelledby={`${id}-tab-${lake}`} data-lake-ports={lake}>
            {groups.map((g) => (
              <section key={g.basin ?? "all"} aria-label={g.heading ?? label}>
                {g.heading ? <h3 className="wl-label pp-heading">{g.heading}</h3> : null}
                <ul className="pp-list">{g.ports.map((p) => row(p, speciesLine(p.target_species), tapped && lastByLake[lake] === p.name && p.name !== value ? "Last used" : undefined))}</ul>
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
