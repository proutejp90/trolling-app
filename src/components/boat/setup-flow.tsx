"use client";

import { GoogleSignIn } from "@/components/google-sign-in";
import { useHideAskPill } from "@/components/ask/ask-sheet";
import { LocateFixed } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { seasonFor, totalRods, type RodRow } from "@recommender/engine";
import { Button } from "@/components/ui/button";
import { emptyBoat, encodeSetupParam, nearestPort, seasonPrefs, setupsFor, type Boat, type Pref } from "@/lib/boat";
import type { PortOption } from "@/lib/home";
import { PortPicker } from "@/components/ports/port-picker";
import { lakeTabs, pickerPort, type PickerLake } from "@/lib/port-picker";
import { useMyBoat, type MyBoat } from "@/lib/my-boat";
import { LoadingLines } from "@/components/ui/motion";
import { looksLikeEmail, signInError } from "@/lib/sign-in";
import { RodsList } from "./rods-list";
import { TargetToggles } from "./targets";

/** The port a skipped step 1 opens on (docs/SETUP-FLOW-SPEC.md, The flow). */
export const SKIPPED_PORT = "Grand Haven";
type Step = 1 | 2 | 3 | 4;
const HEADINGS: Record<Step, { title: string; line: string }> = {
  1: { title: "Where do you fish most?", line: "We show this port's water and reports when you open the app." },
  2: { title: "What do you run?", line: "We build the spread from the rods you have." },
  3: { title: "What are you after?", line: "We pick lures and depths for these fish." },
  4: { title: "Keep this setup and your log on any device", line: "We email you a link. Open it on this phone or another, and your setup is there." },
};

/**
 * First-time setup (docs/SETUP-FLOW-SPEC.md): home port, rods, targets, and an email to keep it. Under a minute,
 * nothing typed but the email, every step skippable. Each answer is kept as it is given, so closing part way keeps
 * what was answered. `done` gets the port the home screen opens on.
 */
export function SetupFlow(props: { ports: PortOption[]; lakes?: PickerLake[]; rodLimit?: number; startAt?: Step; done: (port: string) => void }) {
  useHideAskPill();
  const mine = useMyBoat();
  // Starts from what is already set up, so the device's copy is read first.
  if (!mine.boat) return <LoadingLines label="Loading…" />;
  return <Flow {...props} mine={mine} />;
}

function Flow({ ports, lakes = [], rodLimit = 3, startAt = 1, done, mine }: { ports: PortOption[]; lakes?: PickerLake[]; rodLimit?: number; startAt?: Step; done: (port: string) => void; mine: MyBoat }) {
  const [step, setStep] = useState<Step>(startAt);
  const today = new Date().toISOString().slice(0, 10);
  const start = mine.boat ?? emptyBoat();
  const [port, setPort] = useState<string>(start.default_port ?? ports.find((p) => p.name === SKIPPED_PORT)?.name ?? ports[0]!.name);
  const [portChosen, setPortChosen] = useState(Boolean(start.default_port));
  const [rows, setRows] = useState<RodRow[]>(setupsFor(start)[0]?.rods ?? []);
  const [people, setPeople] = useState<number>(start.people_fishing ?? 1);
  const [prefs, setPrefs] = useState<Pref[]>(start.preferred_targets.length ? start.preferred_targets : seasonPrefs(seasonFor(today, null, new Map()).targets));
  const [skipped, setSkipped] = useState<Set<number>>(new Set(start.setup_skipped_steps));
  const [note, setNote] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const portId = useId(), emailId = useId(), helpId = useId();
  // Each step opens with its heading focused, for a screen reader.
  useEffect(() => { heading.current?.focus({ preventScroll: true }); window.scrollTo(0, 0); }, [step]);

  /** The boat as answered so far. */
  const boatNow = (s: Set<number> = skipped, over: Partial<Boat> = {}): Boat => {
    const b = mine.boat ?? emptyBoat();
    return {
      ...b,
      default_port: s.has(1) ? b.default_port : portChosen || step > 1 ? port : b.default_port,
      // The four steps set up the salmon and trout rods; a walleye setup is left as it is.
      setups: !totalRods(rows) ? b.setups
        : setupsFor(b).length ? b.setups.map((s) => (s === setupsFor(b)[0] ? { ...s, people_fishing: people, rods: rows } : s))
        : [{ id: null, name: "My rods", is_default: true, people_fishing: people, rods: rows }, ...b.setups],
      people_fishing: totalRods(rows) ? people : b.people_fishing,
      preferred_targets: s.has(3) ? b.preferred_targets : prefs,
      setup_skipped_steps: [...s].sort(),
      ...over,
    };
  };
  const keep = (b: Boat) => void mine.save(b, { offered: true });
  const finish = (s: Set<number>) => {
    const b = boatNow(s, { setup_completed_at: new Date().toISOString() });
    keep(b);
    done(b.default_port ?? SKIPPED_PORT);
  };
  const next = (answered: boolean) => {
    const s = new Set(skipped);
    if (answered) s.delete(step); else s.add(step);
    setSkipped(s);
    if (step === 1 && answered) setPortChosen(true);
    if (step < 4) {
      // Kept as each step is answered; skipping keeps what the app does today.
      keep(boatNow(s, step === 1 && answered ? { default_port: port } : {}));
      setStep((step + 1) as Step);
    } else finish(s);
  };

  // "Use my location": asked once, the nearest port picked and shown to confirm. The position is kept nowhere.
  const locate = () => {
    const off = () => { setLocating(false); setNote("Location is off. Pick a port from the list."); };
    if (!navigator.geolocation) return off();
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const near = nearestPort(ports, { lat: pos.coords.latitude, lon: pos.coords.longitude });
        setLocating(false);
        if (near) { setPort(near); setNote(`Nearest port: ${near}. Is that right? Pick another below if not.`); }
      },
      (err) => (err.code === err.PERMISSION_DENIED ? off() : (setLocating(false), setNote("Couldn't get your location. Pick a port from the list."))),
      { timeout: 10_000, maximumAge: 600_000 },
    );
  };

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const address = email.trim();
    if (!looksLikeEmail(address)) { setError("Enter an email address like name@example.com."); return; }
    setBusy(true); setError(null);
    try {
      const { supabase } = await import("@/lib/supabase");
      const sb = supabase();
      if (!sb) { setError("Sign-in is not set up on this copy of the app. Your setup is kept on this device."); return; }
      // The setup rides in the link, so opening it on another device brings it along.
      const b = boatNow(new Set([...skipped].filter((x) => x !== 4)), { setup_completed_at: new Date().toISOString() });
      keep(b);
      const { error: failed } = await sb.auth.signInWithOtp({ email: address, options: { emailRedirectTo: `${window.location.origin}/?setup=${encodeSetupParam(b)}` } });
      if (failed) setError(signInError(failed, navigator.onLine)); else setSent(address);
    } catch {
      setError(signInError(null, navigator.onLine));
    } finally { setBusy(false); }
  }

  const pickable = ports.map(pickerPort);
  const h = HEADINGS[step];
  return (
    <section className="setup-flow flex flex-1 flex-col gap-4" aria-labelledby="setup-heading" data-setup-flow data-step={step}>
      <div className="setup-progress">
        <span className="wl-label">Step {step} of 4</span>
        <span className="setup-bar" aria-hidden="true">{[1, 2, 3, 4].map((n) => <i key={n} className={n <= step ? "on" : undefined} />)}</span>
      </div>
      <div>
        <h1 id="setup-heading" ref={heading} tabIndex={-1} className="text-title-1" data-screen-heading>{h.title}</h1>
        <p className="mt-2 text-ink-2">{h.line}</p>
      </div>

      {step === 1 ? (
        <div className="flex flex-col gap-3">
          <Button disabled={locating} onClick={locate}><LocateFixed size={20} strokeWidth={2.5} aria-hidden="true" /> Use my location</Button>
          {note ? <p role="status" className="text-small text-ink-2">{note}</p> : null}
          {lakeTabs(lakes, pickable).length ? (
            // More than one lake has a port: the same picker as everywhere else (docs/LAKES-WALLEYE-SPEC.md, 2).
            <PortPicker ports={pickable} lakes={lakes} value={port} onPick={(p) => setPort(p.name)} label="Home port" />
          ) : (
            <>
              <label htmlFor={portId} className="wl-label">Home port</label>
              <select id={portId} className="boat-select wl-glass-control" value={port} onChange={(e) => setPort(e.target.value)} data-setup-port>
                {ports.map((p) => <option key={p.name} value={p.name}>{p.name}, {p.state}</option>)}
              </select>
            </>
          )}
        </div>
      ) : step === 2 ? (
        <RodsList rows={rows} onChange={setRows} people={people} onPeople={setPeople} rodLimit={rodLimit} heading="h2" intro={false} />
      ) : step === 3 ? (
        <div className="flex flex-col gap-2">
          <TargetToggles value={prefs} onChange={setPrefs} />
          {prefs.length ? null : <p className="text-small text-ink-3">With none on, the season&apos;s fish are used.</p>}
        </div>
      ) : sent ? (
        <div className="flex flex-col gap-3">
          <p role="status">A sign-in link is on its way to {sent}. Open it on this phone or another to keep your setup and your log.</p>
          <Button variant="primary" onClick={() => finish(new Set([...skipped].filter((x) => x !== 4)))}>Go to today&apos;s setup</Button>
        </div>
      ) : (
        <form className="flex flex-col gap-3" noValidate onSubmit={send}>
          {/* Google comes back to the same address the email link would, so the setup rides along the same way. */}
          <GoogleSignIn redirectTo={() => { const b = boatNow(new Set([...skipped].filter((x) => x !== 4)), { setup_completed_at: new Date().toISOString() }); keep(b); return `${window.location.origin}/?setup=${encodeSetupParam(b)}`; }} />
          <label htmlFor={emailId} className="wl-label">Email</label>
          <input id={emailId} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} value={email}
            aria-invalid={error ? true : undefined} aria-describedby={helpId} className="boat-select wl-glass-control" onChange={(e) => { setEmail(e.target.value); setError(null); }} />
          <div id={helpId} className="text-small">{error ? <p role="alert" className="text-alert">{error}</p> : <p className="text-ink-3">No password. Your account is made the first time you open the link.</p>}</div>
          <Button type="submit" variant="primary" disabled={busy}>{busy ? "Sending…" : "Send link"}</Button>
          <p className="text-small text-ink-2">What is kept and who sees it: <Link href="/privacy" className="inline-flex h-touch items-center text-lume-text underline underline-offset-2">privacy page</Link>.</p>
        </form>
      )}

      {sent ? null : (
        <div className="setup-nav mt-auto">
          <Button variant="quiet" disabled={step === 1} onClick={() => setStep((step - 1) as Step)}>Back</Button>
          <Button variant="quiet" onClick={() => next(false)}>{step === 4 ? "Not now" : "Skip"}</Button>
          {step < 4 ? <Button variant="primary" onClick={() => next(true)}>Next</Button> : null}
        </div>
      )}
    </section>
  );
}
