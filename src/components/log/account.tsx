"use client";

/**
 * The account screens (docs/ACCOUNTS-PRIVACY.md): the improve-the-app question asked once at
 * first sign-in, the choices panel in My data, and Delete my log and Delete my account.
 */
import { LoadingLines } from "@/components/ui/motion";
import Link from "next/link";
import { useCallback, useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Choice } from "@/components/ui/choice";
import { Panel, PanelBody, PanelHeader } from "@/components/ui/panel";
import { clearPhone, emailMatches } from "@/lib/account";
import { forgetLog } from "@/lib/log-store";
import { IMPROVE_QUESTION, PRIVACY_VERSION } from "@/lib/privacy";
import { accessToken, supabase } from "@/lib/supabase";

export type YesNo = "yes" | "no";
export interface Choices { improve_app: YesNo | null; shared_reports: YesNo | null; privacy_version_seen: string | null; answered_at: string | null; home_port: string | null; recaps?: "on" | "off" | null }

const inputClass = "h-touch w-full rounded-md border border-border-strong bg-surface-2 px-3 text-body text-ink";
const authed = async (init: RequestInit = {}) => ({ ...init, headers: { ...(init.headers ?? {}), authorization: `Bearer ${(await accessToken()) ?? ""}`, "content-type": "application/json" } });

/** This phone remembers that the angler answered, so a trip on the water is never held up by a missing signal. */
const answeredKey = (userId: string) => `answered:${userId}`;
const rememberAnswered = (userId: string) => { try { localStorage.setItem(answeredKey(userId), "1"); } catch { /* not remembered */ } };
const answeredHere = (userId: string) => { try { return localStorage.getItem(answeredKey(userId)) === "1"; } catch { return false; } };

export type ChoicesState = { state: "loading" } | { state: "ready"; choices: Choices } | { state: "unreachable" };

/** The angler's answers. Unreachable means no signal or no server: the log opens, and the question waits for next time. */
export function useChoices(userId: string) {
  const [read, setRead] = useState<ChoicesState>({ state: "loading" });
  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/account/choices", await authed());
      if (!res.ok) throw new Error(String(res.status));
      const choices = (await res.json()) as Choices;
      if (choices.improve_app) rememberAnswered(userId);
      setRead({ state: "ready", choices });
    } catch { setRead({ state: "unreachable" }); }
  }, [userId]);
  useEffect(() => { void load(); }, [load]);
  const save = useCallback(async (answer: YesNo): Promise<boolean> => {
    try {
      const res = await fetch("/api/account/choices", await authed({ method: "PUT", body: JSON.stringify({ improve_app: answer }) }));
      if (!res.ok) return false;
      rememberAnswered(userId);
      setRead({ state: "ready", choices: (await res.json()) as Choices });
      return true;
    } catch { return false; }
  }, [userId]);
  /** True while the log must wait for the answer. */
  const asking = read.state === "ready" ? !read.choices.improve_app : read.state === "unreachable" ? false : !answeredHere(userId);
  return { read, save, asking };
}

/** The question, asked once at first sign-in, with neither answer chosen for the angler. */
export function ImproveQuestion({ save }: { save: (answer: YesNo) => Promise<boolean> }) {
  const [busy, setBusy] = useState<YesNo | null>(null);
  const [failed, setFailed] = useState(false);
  async function answer(a: YesNo) {
    setBusy(a); setFailed(false);
    if (!(await save(a))) setFailed(true);
    setBusy(null);
  }
  return (
    <Panel>
      <PanelHeader title="One question first" level="h2" />
      <PanelBody className="flex flex-col gap-4">
        <p className="text-body text-ink">{IMPROVE_QUESTION}</p>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-small text-ink-2">
          <li>Your own log always shapes your own setups. That needs no answer.</li>
          <li>Nothing is sold or given to lure makers or anyone else.</li>
          <li>You can change your answer at any time in My data.</li>
        </ul>
        <p className="text-small"><Link href="/privacy" className="inline-flex h-touch items-center text-lume-text underline underline-offset-2">Read the privacy page</Link></p>
        {/* Two plain buttons. Neither is the primary one, so neither is suggested. */}
        <div className="grid grid-cols-2 gap-2" role="group" aria-label={IMPROVE_QUESTION}>
          <Button disabled={busy !== null} onClick={() => void answer("yes")}><span key={busy === "yes" ? "busy" : "idle"} className="m-value">{busy === "yes" ? "Saving…" : "Yes"}</span></Button>
          <Button disabled={busy !== null} onClick={() => void answer("no")}><span key={busy === "no" ? "busy" : "idle"} className="m-value">{busy === "no" ? "Saving…" : "No"}</span></Button>
        </div>
        {failed ? <p role="alert" className="rounded-md bg-alert-soft p-3 text-alert">{navigator.onLine ? "Couldn't save your answer. Try again." : "You're offline. Answer when you have a signal."}</p> : null}
      </PanelBody>
    </Panel>
  );
}

/** My data: the improve-the-app answer, changeable, and the privacy page version the angler saw. */
export function ChoicesPanel({ userId }: { userId: string }) {
  const { read, save } = useChoices(userId);
  const [status, setStatus] = useState<"idle" | "saved" | "failed">("idle");
  return (
    <Panel>
      <PanelHeader title="Your choices" level="h3" />
      <PanelBody className="flex flex-col gap-3">
        {read.state === "loading" ? <LoadingLines label="Loading your choices…" lines={3} /> : null}
        {read.state === "unreachable" ? <p className="text-ink-2">Your choices load when you have a signal.</p> : null}
        {read.state === "ready" ? (
          <>
            <Choice
              legend="Improve the app for everyone" hint={IMPROVE_QUESTION}
              options={[{ value: "yes", label: "Yes" }, { value: "no", label: "No" }] as const} value={read.choices.improve_app}
              onChange={(v) => { setStatus("idle"); void save(v).then((ok) => setStatus(ok ? "saved" : "failed")); }}
            />
            <p className="text-small text-ink-3">No stops any future use. Combined figures are rebuilt each night from the logs of anglers who said yes.</p>
            {status === "saved" ? <p role="status" className="text-small text-ink-2">Saved.</p> : null}
            {status === "failed" ? <p role="alert" className="rounded-md bg-alert-soft p-3 text-alert">Couldn't save your answer. Try again.</p> : null}
            <p className="text-small text-ink-2">
              <Link href="/privacy" className="inline-flex h-touch items-center text-lume-text underline underline-offset-2">Privacy page</Link>
              {read.choices.privacy_version_seen ? ` · you saw version ${read.choices.privacy_version_seen}` : ""}
              {read.choices.privacy_version_seen && read.choices.privacy_version_seen !== PRIVACY_VERSION ? `; it is now ${PRIVACY_VERSION}` : ""}
            </p>
          </>
        ) : null}
      </PanelBody>
    </Panel>
  );
}

/**
 * Improve the app for everyone as a switch row in My data's Privacy and sharing card (docs/LOG-SCREENS.md, 5.6):
 * the words in columns 1 to 5, the switch in column 6, Saved or the failed line under it.
 */
export function ChoicesSwitch({ userId }: { userId: string }) {
  const { read, save } = useChoices(userId);
  const [status, setStatus] = useState<"idle" | "saved" | "failed">("idle");
  // The switch moves at once; it goes back if the answer could not be saved.
  const [moved, setMoved] = useState<boolean | null>(null);
  if (read.state === "loading") return <p className="lg-card-pad text-small text-ink-2">Loading your choices…</p>;
  if (read.state === "unreachable") return <p className="lg-card-pad text-ink-2">Your choices load when you have a signal.</p>;
  if (read.state !== "ready") return null;
  const on = moved ?? read.choices.improve_app === "yes";
  return (
    <div className="lg-switch-row">
      <label className="lg-grid">
        <span className="lg-span-5 flex min-w-0 flex-col">
          <span className="font-semibold text-ink">Improve the app for everyone</span>
          <span className="text-small text-ink-2">{IMPROVE_QUESTION}</span>
        </span>
        <span className="lg-span-1 lg-row-end">
          <input type="checkbox" role="switch" className="ai-switch" checked={on} aria-checked={on}
            onChange={(e) => { const next = e.target.checked; setMoved(next); setStatus("idle"); void save(next ? "yes" : "no").then((ok) => { setMoved(null); setStatus(ok ? "saved" : "failed"); }); }} />
        </span>
      </label>
      <p className="text-small text-ink-3">No stops any future use. Combined figures are rebuilt each night from the logs of anglers who said yes.{read.choices.privacy_version_seen ? ` You saw version ${read.choices.privacy_version_seen} of the privacy page${read.choices.privacy_version_seen !== PRIVACY_VERSION ? `; it is now ${PRIVACY_VERSION}` : ""}.` : ""}</p>
      {status === "saved" ? <p role="status" className="text-small text-ink-2">Saved.</p> : null}
      {status === "failed" ? <p role="alert" className="rounded-md bg-alert-soft p-3 text-alert">Couldn&apos;t save your answer. Try again.</p> : null}
    </div>
  );
}

type Deleting = "log" | "account";
const WHAT: Record<Deleting, { button: string; title: string; lines: string[]; confirm: string }> = {
  log: {
    button: "Delete my log", title: "Delete your log",
    lines: ["Every trip, pass, catch, probe reading and note, and the setups you were given, are deleted. Your account and your choices stay.", "This cannot be undone."],
    confirm: "Delete my log for good",
  },
  account: {
    button: "Delete my account", title: "Delete your account",
    lines: ["Your sign-in and everything tied to it are deleted: your whole log, your setups, your choices and anything you added. What this phone saved for the app is cleared too.", "This cannot be undone. Signing in again with the same email starts a new, empty account."],
    confirm: "Delete my account for good",
  },
};

/** Delete my log and Delete my account, each confirmed by typing the account's email. */
export function DeletePanel({ email, userId, exportCsv, exporting, onLogDeleted, onAccountDeleted }: {
  email: string | null; userId: string; exportCsv: () => void; exporting: boolean;
  onLogDeleted: () => void; onAccountDeleted: () => void;
}) {
  const [open, setOpen] = useState<Deleting | null>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = useId(), help = useId();

  async function remove(what: Deleting) {
    if (!emailMatches(typed, email)) { setError("Type the email you signed in with, exactly."); return; }
    setBusy(true); setError(null);
    try {
      const res = await fetch(what === "log" ? "/api/account/log" : "/api/account", await authed({ method: "DELETE", body: JSON.stringify({ email: typed }) }));
      if (!res.ok) { setError(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "Couldn't delete it. Nothing was deleted. Try again."); return; }
      if (what === "log") {
        await forgetLog(userId);
        try { clearPhone(localStorage, "log", userId); } catch { /* storage closed to us */ }
        setOpen(null); setTyped("");
        onLogDeleted();
      } else {
        await forgetLog(userId);
        try { clearPhone(localStorage, "account", userId); clearPhone(sessionStorage, "account", userId); } catch { /* storage closed to us */ }
        // The server has already removed the sign-in; this only tidies the phone.
        await supabase()?.auth.signOut({ scope: "local" }).catch(() => undefined);
        onAccountDeleted();
      }
    } catch {
      setError(navigator.onLine ? "Couldn't delete it. Nothing was deleted. Try again." : "You're offline. Nothing was deleted. Try again when you have a signal.");
    } finally { setBusy(false); }
  }

  return (
    // The screen's only alert edge (docs/LOG-SCREENS.md, 5.7).
    <Panel className="lg-delete">
      <PanelHeader title="Delete" level="h3" />
      <PanelBody className="flex flex-col gap-3">
        {open === null ? (
          <>
            <p className="text-ink-2">Delete your log and keep your account, or delete your account and everything in it. Export first if you want a copy. Neither can be undone.</p>
            <div className="lg-grid">
              <Button variant="danger" className="lg-span-3" onClick={() => { setOpen("log"); setTyped(""); setError(null); }}>{WHAT.log.button}</Button>
              <Button variant="danger" className="lg-span-3" onClick={() => { setOpen("account"); setTyped(""); setError(null); }}>{WHAT.account.button}</Button>
            </div>
          </>
        ) : (
          // The two buttons and the typed confirmation crossfade (Destructive confirm, inline: DECISIONS.md, Motion).
          <form className="m-value flex flex-col gap-3" noValidate onSubmit={(e) => { e.preventDefault(); void remove(open); }}>
            <h4 className="text-ui">{WHAT[open].title}</h4>
            {WHAT[open].lines.map((l) => <p key={l} className="text-ink">{l}</p>)}
            <p className="text-small text-ink-2">You can export everything first.</p>
            <Button disabled={exporting} onClick={exportCsv}><span key={exporting ? "busy" : "idle"} className="m-value">{exporting ? "Preparing…" : "Export everything first"}</span></Button>
            {open === "account" ? <p className="text-small text-ink-3">Copies in the database&apos;s backups age out on its provider&apos;s own schedule.</p> : null}
            <label className="flex flex-col gap-1" htmlFor={field}>
              <span className="wl-label">Type your email to confirm</span>
              <input
                id={field} type="email" inputMode="email" autoComplete="off" autoCapitalize="none" spellCheck={false} value={typed}
                aria-invalid={error ? true : undefined} aria-describedby={help} className={`${inputClass} ${error ? "border-alert" : ""}`}
                onChange={(e) => { setTyped(e.target.value); setError(null); }}
              />
            </label>
            <div id={help} className="text-small">{error ? <p role="alert" className="text-alert">{error}</p> : <p className="text-ink-3">{email ? `The email you signed in with.` : "Sign in again with a signal to confirm."}</p>}</div>
            <Button type="submit" variant="danger" disabled={busy}><span key={busy ? "busy" : "idle"} className="m-value">{busy ? "Deleting…" : WHAT[open].confirm}</span></Button>
            <Button variant="quiet" disabled={busy} onClick={() => { setOpen(null); setError(null); }}>Cancel</Button>
          </form>
        )}
      </PanelBody>
    </Panel>
  );
}

/** Shown once the account is gone. */
export function AccountDeleted() {
  return (
    <Panel>
      <PanelHeader title="Your account is deleted" level="h2" />
      <PanelBody className="flex flex-col gap-3">
        <p role="status">Your sign-in, your log and your choices are gone from the app, and this phone&apos;s saved copy is cleared.</p>
        <p className="text-small text-ink-2">Copies in the database&apos;s backups age out on its provider&apos;s own schedule. Setups still work without signing in.</p>
        <Link href="/" className="wl-btn wl-glass-control">Back to setups</Link>
      </PanelBody>
    </Panel>
  );
}
