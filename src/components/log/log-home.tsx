"use client";

import { LoadingLines, ScreenTransition } from "@/components/ui/motion";
import type { ReactNode } from "react";
import { useHeldVoice } from "./voice";
import { noteStartIntent, takeStartIntent } from "@/lib/start-intent";
import { useCallback, useEffect, useId, useState } from "react";
import { Bars } from "@/components/charts/bars";
import { ChartFrame } from "@/components/charts/frame";
import { Button } from "@/components/ui/button";
import { PanelBody } from "@/components/ui/panel";
import { seasonColumns } from "@/lib/log-charts";
import { Chip } from "@/components/ui/chip";
import { List, ListRow, TrailValue } from "@/components/ui/list-row";
import { MutedPanel, Panel, PanelHeader } from "@/components/ui/panel";
import { reportStatus } from "@/lib/status";
import { looksLikeEmail, signInError, tripCounts, tripDay } from "@/lib/sign-in";
import { cachedCatalog, fetchCatalog, type Catalog } from "@/lib/log-store";
import { accessToken, storedUser, supabase } from "@/lib/supabase";
import { useLog } from "@/lib/use-log";
import { emptyLog } from "@/lib/trip";
import Link from "next/link";
import { AccountDeleted, ImproveQuestion, useChoices } from "./account";
import { DataView, StatsView, TripView, useLogData } from "./history";
import { ActiveTrip, NoteForm, StartTrip, TripSummary, type NoteAbout } from "./trip-screens";

interface TripSummary { id: string; port: string; started_at: string; ended_at: string | null; passes: number; hits: number }
type Session = { state: "loading" } | { state: "unavailable" } | { state: "out" } | { state: "in"; id: string; email: string | null };

const inputClass = "h-touch w-full rounded-md border border-border-strong bg-surface-2 px-3 text-body text-ink hover:border-border-strong";

/** Sign-in when signed out; the angler's trips when signed in. */
export function LogHome() {
  const [session, setSession] = useState<Session>({ state: "loading" });
  const [deleted, setDeleted] = useState(false);

  // "Start a trip" on the dashboard comes here with start=1. The wish is kept through a sign-in, and the address is tidied.
  useEffect(() => {
    const tidy = noteStartIntent(window.location.href, window.localStorage, Date.now());
    if (tidy) window.history.replaceState(null, "", tidy);
  }, []);

  useEffect(() => {
    const sb = supabase();
    if (!sb) { setSession({ state: "unavailable" }); return; }
    const read = (s: { user: { id: string; email?: string } } | null) => {
      if (s) { setSession({ state: "in", id: s.user.id, email: s.user.email ?? null }); return; }
      // No signal and the sign-in has run out: it cannot be renewed here, but the log is still this angler's.
      const kept = navigator.onLine ? null : storedUser();
      setSession(kept ? { state: "in", id: kept.id, email: kept.email } : { state: "out" });
    };
    sb.auth.getSession().then(({ data }) => read(data.session)).catch(() => read(null));
    const { data } = sb.auth.onAuthStateChange((_event, s) => read(s));
    return () => data.subscription.unsubscribe();
  }, []);

  if (deleted) return <AccountDeleted />;
  if (session.state === "loading") return <LoadingLines label="Checking sign-in…" />;
  if (session.state === "unavailable") return <MutedPanel><p className="text-ink-2">Sign-in is not set up on this copy of the app, so the log is unavailable.</p></MutedPanel>;
  if (session.state === "out") return <SignIn />;
  return <Log key={session.id} userId={session.id} email={session.email} onAccountDeleted={() => setDeleted(true)} />;
}

function SignIn() {
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const help = useId();

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const address = email.trim();
    if (!looksLikeEmail(address)) { setError("Enter an email address like name@example.com."); return; }
    setBusy(true); setError(null);
    try {
      const { error: failed } = await supabase()!.auth.signInWithOtp({ email: address, options: { emailRedirectTo: `${window.location.origin}/log` } });
      if (failed) setError(signInError(failed, navigator.onLine)); else setSentTo(address);
    } catch {
      setError(signInError(null, navigator.onLine));
    } finally { setBusy(false); }
  }

  // The form and "Check your email" crossfade into each other over --motion-slow (Sign-in link sent).
  if (sentTo) {
    return (
      <div key="sent" className="m-block">
      <Panel>
        <PanelHeader title="Check your email" level="h2" />
        <div className="flex flex-col gap-3 p-4">
          <p role="status">A sign-in link is on its way to {sentTo}. Open it on this phone to sign in.</p>
          <p className="text-small text-ink-2">The link works once and runs out after an hour.</p>
          <Button onClick={() => { setSentTo(null); setError(null); }}>Use a different email</Button>
        </div>
      </Panel>
      </div>
    );
  }
  return (
    <div key="form" className="m-block">
    <Panel>
      <PanelHeader title="Sign in to log" level="h2" />
      <form onSubmit={send} noValidate className="flex flex-col gap-3 p-4">
        <p className="text-ink-2">Your log is yours alone, so it needs a sign-in. Setups work without one.</p>
        <label className="flex flex-col gap-1">
          <span className="wl-label">Email</span>
          <input
            type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} value={email}
            aria-invalid={error ? true : undefined} aria-describedby={help} className={`${inputClass} ${error ? "border-alert" : ""}`}
            onChange={(e) => { setEmail(e.target.value); setError(null); }}
          />
        </label>
        <div id={help} className="text-small">{error ? <p role="alert" className="text-alert">{error}</p> : <p className="text-ink-3">No password. A link is emailed to you.</p>}</div>
        <Button type="submit" variant="primary" disabled={busy}><span key={busy ? "busy" : "idle"} className="m-value">{busy ? "Sending…" : "Email me a sign-in link"}</span></Button>
        <p className="text-small text-ink-2">What is kept and who sees it: <Link href="/privacy" className="inline-flex h-touch items-center text-lume-text underline underline-offset-2">privacy page</Link>.</p>
      </form>
    </Panel>
    </div>
  );
}

/** The signed-in angler's log: the trip under way if there is one, otherwise the trip list and a way to start. */
function Log({ userId, email, onAccountDeleted }: { userId: string; email: string | null; onAccountDeleted: () => void }) {
  const log = useLog(userId);
  const choices = useChoices(userId);
  const [logDeleted, setLogDeleted] = useState(false);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  // Sentences said with no signal are read when it comes back, whichever screen is open.
  useHeldVoice(log.state, log.apply, catalog);
  const [starting, setStarting] = useState(false);
  // Asked for from the dashboard: open at Start trip, once. A trip already under way shows first, as always.
  useEffect(() => { if (takeStartIntent(window.localStorage, Date.now())) setStarting(true); }, []);
  const [noting, setNoting] = useState(false);
  const [noteSaved, setNoteSaved] = useState(false);
  // History, stats and My data read the server's copy, refreshed each time the queue is sent.
  const [view, setView] = useState<{ kind: "home" } | { kind: "stats" } | { kind: "data" } | { kind: "trip"; id: string; from: "home" | "data" }>({ kind: "home" });
  const history = useLogData(log.sentAt);
  // A new screen opens at its top, with its heading focused for a screen reader.
  const viewKey = view.kind === "trip" ? `trip:${view.id}` : view.kind;
  useEffect(() => { if (viewKey !== "home") { window.scrollTo(0, 0); [...document.querySelectorAll<HTMLElement>("main h2[tabindex]")].find((h) => !h.closest("[data-exiting]"))?.focus({ preventScroll: true }); } }, [viewKey, history.data === null]);
  useEffect(() => { setCatalog(cachedCatalog()); void fetchCatalog().then((c) => { if (c) setCatalog(c); }); }, []);

  // The top bar's light says Sync failed while this phone cannot keep the log, or the server turned an entry away.
  const failed = log.sync === "not_stored" || Boolean(log.state?.refused.length);
  useEffect(() => { reportStatus("log", failed ? "failed" : null); return () => reportStatus("log", null); }, [failed]);

  if (!log.state || (choices.read.state === "loading" && choices.asking)) return <LoadingLines label="Opening your log…" lines={4} />;
  // Asked once, before the log opens. Without a signal the log opens and the question waits.
  if (choices.asking) return <ImproveQuestion save={choices.save} />;
  const trip = log.state.trip, bad = log.state.refused.length;
  // Each of the log's screens is its own: going into one slides in from the right, Back slides home in from the left.
  const screenId = trip?.ended_at ? "summary" : trip ? "trip" : view.kind !== "home" ? viewKey : starting ? "start" : "home";
  const wrap = (node: ReactNode) => <ScreenTransition id={screenId} dir={screenId === "home" ? "back" : "forward"} className="flex flex-col gap-4">{node}</ScreenTransition>;
  // Shown on every screen: "Synced" must never hide an entry the server turned away.
  const refused = bad ? <p role="alert" className="rounded-md bg-warn-soft p-3 text-warn">{bad === 1 ? "1 entry was" : `${bad} entries were`} not accepted by the server and not saved. Check this phone's date and time.</p> : null;
  if (trip?.ended_at) return wrap(<>{refused}<TripSummary state={log.state} apply={log.apply} sync={log.sync} waiting={log.waiting} /></>);
  if (trip) return wrap(<>{refused}<ActiveTrip trip={trip} catalog={catalog} apply={log.apply} sync={log.sync} waiting={log.waiting} /></>);
  if (view.kind !== "home") {
    if (!history.data) {
      return wrap(
        <>
          <Button variant="quiet" className="self-start" onClick={() => setView({ kind: "home" })}>Back</Button>
          {history.error ? <><p role="alert" className="rounded-md bg-alert-soft p-3 text-alert">{history.error}</p><Button onClick={() => void history.load()}>Try again</Button></> : <LoadingLines label="Loading your log…" lines={5} />}
        </>
      );
    }
    const home = () => setView({ kind: "home" });
    if (view.kind === "stats") return wrap(<>{refused}<StatsView data={history.data} onBack={home} /></>);
    if (view.kind === "data") {
      return wrap(
        <>{refused}<DataView
          data={history.data} apply={log.apply} patch={history.patch} onBack={home} onTrip={(id) => setView({ kind: "trip", id, from: "data" })}
          account={{ userId, email, onAccountDeleted, onLogDeleted: () => { log.apply(() => emptyLog()); history.patch((d) => ({ ...d, trips: [], passes: [], probes: [], notes: [], personal: [], progress: [] })); setLogDeleted(true); home(); } }}
        /></>
      );
    }
    return wrap(<>{refused}<TripView data={history.data} tripId={view.id} apply={log.apply} patch={history.patch} onBack={() => setView(view.from === "data" ? { kind: "data" } : { kind: "home" })} /></>);
  }
  if (starting) return wrap(<StartTrip catalog={catalog} apply={(step) => { log.apply(step); setStarting(false); }} onCancel={() => setStarting(false)} />);
  return wrap(
    <>
      <Button variant="primary" onClick={() => setStarting(true)}>Start a trip</Button>
      {/* The note form opens in place of its button (Disclosure); the button comes back when it closes. */}
      {noting ? (
        <div className="m-row-add"><div><NoteForm
          options={[...(catalog?.ports ?? []).map((port): NoteAbout => ({ key: `port:${port}`, label: port, about: { kind: "port", port }, pinnable: true })), { key: "pattern", label: "A pattern, on its own", about: { kind: "pattern" }, pinnable: false }]}
          apply={log.apply} onDone={(saved) => { setNoting(false); setNoteSaved(saved); }}
        /></div></div>
      ) : <Button className="m-value" onClick={() => { setNoting(true); setNoteSaved(false); }}>Add a note</Button>}
      {noteSaved ? <p role="status" className="text-small text-ink-2">Note saved.</p> : null}
      {log.waiting ? <p role="status" className="text-small text-ink-2">{log.waiting === 1 ? "1 entry is" : `${log.waiting} entries are`} saved on this phone and will sync when there is a signal.</p> : null}
      {refused}
      {logDeleted ? <p role="status" className="rounded-md bg-surface-2 p-3 text-ink">Your log is deleted. Your account and your choices are kept.</p> : null}
      <div className="grid grid-cols-2 gap-2">
        <Button onClick={() => setView({ kind: "stats" })}>Stats</Button>
        <Button onClick={() => setView({ kind: "data" })}>My data</Button>
      </div>
      <Trips email={email} reloadKey={log.sentAt + (logDeleted ? 0.5 : 0)} onOpen={(id) => setView({ kind: "trip", id, from: "home" })} />
    </>
  );
}

function Trips({ email, reloadKey, onOpen }: { email: string | null; reloadKey: number; onOpen: (id: string) => void }) {
  const [trips, setTrips] = useState<TripSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const token = await accessToken();
      const res = await fetch("/api/log/trips", { headers: { authorization: `Bearer ${token ?? ""}` } });
      if (res.status === 401) { setError("Your sign-in ran out. Sign out and sign in again."); return; }
      if (!res.ok) throw new Error(String(res.status));
      setTrips(((await res.json()) as { trips: TripSummary[] }).trips);
    } catch {
      setError(navigator.onLine ? "Couldn't load your trips. Try again." : "You're offline. Your trips will load when you have a signal.");
    }
  }, []);
  useEffect(() => { void load(); }, [load, reloadKey]);
  const season = seasonColumns(trips ?? [], Intl.DateTimeFormat().resolvedOptions().timeZone);
  const [picked, setPicked] = useState<string | null>(null);
  const pickedTrip = trips?.find((t) => t.id === picked);

  return (
    <>
      {trips !== null && !error ? (
        <Panel>
          <PanelHeader title="Season at a glance" level="h2" />
          <PanelBody>
            <ChartFrame
              title="Passes and hits by trip" hint="Tap a column" source={`Your log · ${season.totals}`} empty={season.columns.length ? null : "No passes logged yet"}
              table={{ caption: "Passes and hits by trip", head: ["Trip", "Passes", "Hits"], rows: season.columns.map((c) => [c.label, c.value, c.inner]) }}
            >
              <Bars label={`Passes and hits on each trip: ${season.totals}`} step={2} xLabels={season.columns.map((c) => c.shown)} items={season.columns} onPick={setPicked} />
              <p className="flex flex-wrap gap-x-4 text-small text-ink-2">
                <span className="flex items-center gap-1.5"><i aria-hidden="true" className="inline-block h-3 w-3 rounded-sm bg-viz-2" />Passes</span>
                <span className="flex items-center gap-1.5"><i aria-hidden="true" className="inline-block h-3 w-1.5 rounded-sm bg-viz-5" />Hits</span>
              </p>
              {/* The first tap reads a column; this opens its trip. */}
              {pickedTrip ? <Button onClick={() => onOpen(pickedTrip.id)}>Open the trip on {tripDay(pickedTrip.started_at)}</Button> : null}
            </ChartFrame>
          </PanelBody>
        </Panel>
      ) : null}
      <Panel>
        <PanelHeader title="Trips" level="h2" right={trips?.length ? <Chip>{trips.length}</Chip> : undefined} />
        {error ? (
          <div className="flex flex-col gap-3 p-4">
            <p role="alert" className="rounded-md bg-alert-soft p-3 text-alert">{error}</p>
            <Button onClick={() => void load()}>Try again</Button>
          </div>
        ) : trips === null ? <LoadingLines label="Loading trips…" className="p-4" lines={4} />
          : trips.length === 0 ? <p className="p-4 text-ink-2">No trips logged yet.</p>
          : (
            <List stagger>
              {trips.map((t) => (
                <ListRow key={t.id} title={<span>{t.port}</span>} sub={<>{tripDay(t.started_at)} · {tripCounts(t.passes, t.hits)}</>} trail={<TrailValue value={t.hits} sub={t.hits === 1 ? "hit" : "hits"} />} onOpen={() => onOpen(t.id)} openLabel={`Trip at ${t.port}, ${tripDay(t.started_at)}, ${tripCounts(t.passes, t.hits)}`} />
              ))}
            </List>
          )}
      </Panel>
      <div className="flex min-h-touch items-center justify-between gap-3">
        <span className="truncate text-small text-ink-2">{email ? `Signed in as ${email}` : "Signed in"}</span>
        {/* Entries still on the phone are kept under this angler and sync after the next sign-in. */}
        <Button variant="quiet" onClick={() => void supabase()?.auth.signOut()}>Sign out</Button>
      </div>
    </>
  );
}
