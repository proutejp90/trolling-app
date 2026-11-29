"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, Panel } from "@/components/ui/card";
import { looksLikeEmail, signInError, tripCounts, tripDay } from "@/lib/sign-in";
import { cachedCatalog, fetchCatalog, type Catalog } from "@/lib/log-store";
import { accessToken, storedUser, supabase } from "@/lib/supabase";
import { useLog } from "@/lib/use-log";
import { ActiveTrip, NoteForm, StartTrip, TripSummary, type NoteAbout } from "./trip-screens";

interface TripSummary { id: string; port: string; started_at: string; ended_at: string | null; passes: number; hits: number }
type Session = { state: "loading" } | { state: "unavailable" } | { state: "out" } | { state: "in"; id: string; email: string | null };

const inputClass = "h-touch w-full rounded-sm border border-border bg-surface-2 px-3 text-body text-fg hover:border-border-strong";

/** Sign-in when signed out; the angler's trips when signed in. */
export function LogHome() {
  const [session, setSession] = useState<Session>({ state: "loading" });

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

  if (session.state === "loading") return <p role="status" className="text-fg-secondary">Checking sign-in…</p>;
  if (session.state === "unavailable") return <Panel><p className="text-fg-secondary">Sign-in is not set up on this copy of the app, so the log is unavailable.</p></Panel>;
  if (session.state === "out") return <SignIn />;
  return <Log key={session.id} userId={session.id} email={session.email} />;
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

  if (sentTo) {
    return (
      <Card>
        <CardHeader title="Check your email" level="h2" />
        <div className="flex flex-col gap-3 p-4">
          <p role="status">A sign-in link is on its way to {sentTo}. Open it on this phone to sign in.</p>
          <p className="text-small text-fg-secondary">The link works once and runs out after an hour.</p>
          <Button size="touch" onClick={() => { setSentTo(null); setError(null); }}>Use a different email</Button>
        </div>
      </Card>
    );
  }
  return (
    <Card>
      <CardHeader title="Sign in to log" level="h2" />
      <form onSubmit={send} noValidate className="flex flex-col gap-3 p-4">
        <p className="text-fg-secondary">Your log is yours alone, so it needs a sign-in. Setups work without one.</p>
        <label className="flex flex-col gap-1">
          <span className="text-small text-fg-secondary">Email</span>
          <input
            type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} value={email}
            aria-invalid={error ? true : undefined} aria-describedby={help} className={`${inputClass} ${error ? "border-danger" : ""}`}
            onChange={(e) => { setEmail(e.target.value); setError(null); }}
          />
        </label>
        <div id={help} className="text-small">{error ? <p role="alert" className="text-danger">{error}</p> : <p className="text-fg-tertiary">No password. A link is emailed to you.</p>}</div>
        <Button type="submit" variant="primary" size="touch" disabled={busy}>{busy ? "Sending…" : "Email me a sign-in link"}</Button>
      </form>
    </Card>
  );
}

/** The signed-in angler's log: the trip under way if there is one, otherwise the trip list and a way to start. */
function Log({ userId, email }: { userId: string; email: string | null }) {
  const log = useLog(userId);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [starting, setStarting] = useState(false);
  const [noting, setNoting] = useState(false);
  const [noteSaved, setNoteSaved] = useState(false);
  useEffect(() => { setCatalog(cachedCatalog()); void fetchCatalog().then((c) => { if (c) setCatalog(c); }); }, []);

  if (!log.state) return <p role="status" className="text-fg-secondary">Opening your log…</p>;
  const trip = log.state.trip, bad = log.state.refused.length;
  // Shown on every screen: "Synced" must never hide an entry the server turned away.
  const refused = bad ? <p role="alert" className="rounded-sm bg-warning-soft p-3 text-warning">{bad === 1 ? "1 entry was" : `${bad} entries were`} not accepted by the server and not saved. Check this phone's date and time.</p> : null;
  if (trip?.ended_at) return <>{refused}<TripSummary state={log.state} apply={log.apply} sync={log.sync} waiting={log.waiting} /></>;
  if (trip) return <>{refused}<ActiveTrip trip={trip} catalog={catalog} apply={log.apply} sync={log.sync} waiting={log.waiting} /></>;
  if (starting) return <StartTrip catalog={catalog} apply={(step) => { log.apply(step); setStarting(false); }} onCancel={() => setStarting(false)} />;
  return (
    <>
      <Button variant="primary" size="touch" onClick={() => setStarting(true)}>Start a trip</Button>
      {noting ? (
        <NoteForm
          options={[...(catalog?.ports ?? []).map((port): NoteAbout => ({ key: `port:${port}`, label: port, about: { kind: "port", port }, pinnable: true })), { key: "pattern", label: "A pattern, on its own", about: { kind: "pattern" }, pinnable: false }]}
          apply={log.apply} onDone={(saved) => { setNoting(false); setNoteSaved(saved); }}
        />
      ) : <Button size="touch" onClick={() => { setNoting(true); setNoteSaved(false); }}>Add a note</Button>}
      {noteSaved ? <p role="status" className="text-small text-fg-secondary">Note saved.</p> : null}
      {log.waiting ? <p role="status" className="text-small text-fg-secondary">{log.waiting === 1 ? "1 entry is" : `${log.waiting} entries are`} saved on this phone and will sync when there is a signal.</p> : null}
      {refused}
      <Trips email={email} reloadKey={log.sentAt} />
    </>
  );
}

function Trips({ email, reloadKey }: { email: string | null; reloadKey: number }) {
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

  return (
    <>
      <Card>
        <CardHeader title="Trips" level="h2" right={trips?.length ? <span className="text-small text-fg-secondary tabular-nums">{trips.length}</span> : undefined} />
        {error ? (
          <div className="flex flex-col gap-3 p-4">
            <p role="alert" className="rounded-sm bg-danger-soft p-3 text-danger">{error}</p>
            <Button size="touch" onClick={() => void load()}>Try again</Button>
          </div>
        ) : trips === null ? <p role="status" className="p-4 text-fg-secondary">Loading trips…</p>
          : trips.length === 0 ? <p className="p-4 text-fg-secondary">No trips logged yet.</p>
          : (
            <ul className="divide-y divide-border-subtle">
              {trips.map((t) => (
                <li key={t.id} className="flex min-h-touch items-center justify-between gap-3 px-4">
                  <span className="truncate">{t.port}<span className="text-fg-secondary"> · {tripDay(t.started_at)}</span></span>
                  <span className="shrink-0 text-small text-fg-secondary tabular-nums">{tripCounts(t.passes, t.hits)}</span>
                </li>
              ))}
            </ul>
          )}
      </Card>
      <div className="flex min-h-touch items-center justify-between gap-3">
        <span className="truncate text-small text-fg-secondary">{email ? `Signed in as ${email}` : "Signed in"}</span>
        {/* Entries still on the phone are kept under this angler and sync after the next sign-in. */}
        <Button variant="ghost" size="touch" onClick={() => void supabase()?.auth.signOut()}>Sign out</Button>
      </div>
    </>
  );
}
