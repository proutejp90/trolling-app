"use client";

import { ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { totalRods, type RodRow } from "@recommender/engine";
import { LoadingLines } from "@/components/ui/motion";
import { defaultSetupOf, type Boat, type BoatSetup } from "@/lib/boat";
import { useMyBoat } from "@/lib/my-boat";
import type { PortOption } from "@/lib/home";
import { RodsList } from "./rods-list";
import { TargetToggles } from "./targets";

/**
 * My boat (docs/SETUP-FLOW-SPEC.md): home port, the rods in each named setup and their details, people fishing and
 * preferred targets. Every change is kept at once: on the device, and on the account when signed in.
 */
export function MyBoatScreen({ ports, rodLimit }: { ports: PortOption[]; rodLimit: number }) {
  const mine = useMyBoat();
  const [picked, setPicked] = useState<number>(0);
  const [status, setStatus] = useState<"idle" | "saved" | "failed">("idle");
  const portField = useId(), nameField = useId();
  const boat = mine.boat;
  // Opens on the default setup.
  const loaded = boat !== null;
  useEffect(() => { if (boat) setPicked(Math.max(0, boat.setups.findIndex((s) => s === defaultSetupOf(boat)))); }, [loaded]);
  if (!boat) return <LoadingLines label="Loading your boat…" lines={4} />;

  const put = (next: Boat) => { setStatus("idle"); void mine.save(next).then((ok) => setStatus(ok ? "saved" : "failed")); };
  const setups = boat.setups, current: BoatSetup | null = setups[picked] ?? null;
  const setRods = (rows: RodRow[]) => {
    if (!current) {
      // The first rods saved make the first setup, and the default.
      if (rows.length) put({ ...boat, setups: [{ id: null, name: "My rods", is_default: true, people_fishing: boat.people_fishing, rods: rows }] });
      return;
    }
    put({ ...boat, setups: setups.map((s, i) => (i === picked ? { ...s, rods: rows } : s)) });
  };
  const changeSetup = (change: Partial<BoatSetup>) => current && put({ ...boat, setups: setups.map((s, i) => (i === picked ? { ...s, ...change } : s)) });
  return (
    <div className="boat-page flex flex-col gap-4">
      <div>
        <h1 className="text-title-1" tabIndex={-1} data-screen-heading>My boat</h1>
        <p className="mt-1 text-ink-2">{mine.signedIn ? "Kept with your account." : "Kept on this phone until you sign in."}</p>
      </div>
      {mine.told ? <p role="status" className="rounded-md bg-surface-2 p-3 text-ink">{mine.told}</p> : null}

      <section className="wl-panel wl-glass-panel boat-card" aria-labelledby="home-port">
        <h2 id="home-port" className="text-title-2">Home port</h2>
        <label htmlFor={portField} className="sr-only">Home port</label>
        <select id={portField} className="boat-select wl-glass-control" value={boat.default_port ?? ""} onChange={(e) => put({ ...boat, default_port: e.target.value || null })}>
          <option value="">Not set: Grand Haven</option>
          {ports.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
        </select>
        <p className="text-small text-ink-2">We show this port&apos;s water and reports when you open the app.</p>
      </section>

      <section className="wl-panel wl-glass-panel boat-card" aria-labelledby="setups">
        <h2 id="setups" className="text-title-2">Setups</h2>
        {setups.length ? (
          <>
            <div role="radiogroup" aria-label="Setup" className="boat-setups">
              {setups.map((s, i) => (
                <button key={s.id ?? `new-${i}`} type="button" role="radio" aria-checked={i === picked} className={`lg-chip${i === picked ? " lg-chip-on" : ""}`} onClick={() => setPicked(i)}>
                  {s.name}{s.is_default ? " (default)" : ""}
                </button>
              ))}
              <button type="button" className="lg-chip" onClick={() => { put({ ...boat, setups: [...setups, { id: null, name: `Setup ${setups.length + 1}`, is_default: false, people_fishing: boat.people_fishing, rods: [] }] }); setPicked(setups.length); }}>
                <Plus size={16} strokeWidth={2.5} aria-hidden="true" />New setup
              </button>
            </div>
            {current ? (
              <div className="flex flex-col gap-3">
                <label htmlFor={nameField} className="wl-label">Setup name</label>
                <input id={nameField} className="boat-select wl-glass-control" maxLength={40} defaultValue={current.name} key={current.id ?? picked}
                  onBlur={(e) => { const name = e.target.value.trim(); if (name && name !== current.name) changeSetup({ name }); }} />
                <p className="text-small text-ink-2">{totalRods(current.rods) === 1 ? "1 rod" : `${totalRods(current.rods)} rods`}{current.is_default ? ". Picked first when you start a trip." : "."}</p>
                <div className="boat-actions">
                  {current.is_default ? null : <button type="button" className="wl-btn wl-glass-control" onClick={() => put({ ...boat, setups: setups.map((s, i) => ({ ...s, is_default: i === picked })) })}>Make default</button>}
                  {setups.length > 1 ? <button type="button" className="wl-btn wl-glass-control text-alert" onClick={() => { const rest = setups.filter((_, i) => i !== picked); put({ ...boat, setups: rest.some((s) => s.is_default) ? rest : rest.map((s, i) => ({ ...s, is_default: i === 0 })) }); setPicked(0); }}>Remove {current.name}</button> : null}
                </div>
              </div>
            ) : null}
          </>
        ) : <p className="text-ink-2">No setup yet. Your rods below become your first setup, and the default.</p>}
        <RodsList rows={current?.rods ?? []} onChange={setRods} people={current?.people_fishing ?? boat.people_fishing} rodLimit={rodLimit}
          onPeople={(n) => put({ ...boat, people_fishing: n, setups: setups.map((s, i) => (i === picked ? { ...s, people_fishing: n } : s)) })} />
      </section>

      <section className="wl-panel wl-glass-panel boat-card" aria-labelledby="targets">
        <h2 id="targets" className="text-title-2">Preferred targets</h2>
        <p className="text-small text-ink-2">We pick lures and depths for these fish. The season still decides which are offered on a given day; with none on, the season&apos;s are used.</p>
        <TargetToggles value={boat.preferred_targets} onChange={(preferred_targets) => put({ ...boat, preferred_targets })} />
      </section>

      {status === "saved" ? <p role="status" className="text-small text-ink-2">Saved.</p> : null}
      {status === "failed" ? <p role="alert" className="rounded-md bg-alert-soft p-3 text-alert">Saved on this phone. It reaches your account when you have a signal.</p> : null}

      <Link href="/?run-setup=1" className="wl-btn wl-glass-control">Run setup again</Link>
      <Link href="/log#my-data" className="boat-row">
        <span><span className="block font-semibold text-ink">My data</span><span className="block text-small text-ink-2">Export, sharing choices and deleting your account</span></span>
        <ChevronRight size={18} strokeWidth={2.5} aria-hidden="true" />
      </Link>
    </div>
  );
}
