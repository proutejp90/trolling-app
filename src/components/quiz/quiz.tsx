"use client";

import { Banner, Disclosure, LoadingLines, reducedNow, ScreenTransition, Stagger, type Direction } from "@/components/ui/motion";
import type { ReactNode } from "react";
import Link from "next/link";
import { readHomePort, useHomePort } from "@/lib/home-port";
import { totalRods, type RodRow } from "@recommender/engine";
import { defaultSetupOf, hasBoat } from "@/lib/boat";
import { useMyBoat } from "@/lib/my-boat";
import { SetupFlow } from "@/components/boat/setup-flow";
import { BoatCard } from "@/components/boat/boat-card";
import { portSlug } from "@/lib/lake-map";
import { useRouter } from "next/navigation";
import { defaultTarget, type Target } from "@/lib/target";
import { TargetPicker } from "./target-picker";
import { BriefCard, DigestCard, ReadingTiles, useShowSummaries, useSummaries } from "./summaries";
import { useDesk } from "@/lib/use-desk";
import { Dashboard } from "./dashboard";
import { ArrowLeft, ChevronDown, CircleCheck, Clock, LocateFixed, Minus, Plus } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { Prefilled, QuestionField, Recommendation } from "@/server/recommend";
import type { Explanation } from "@/server/agent/schema";
import { Chip, type ChipTone } from "@/components/ui/chip";
import { Button } from "@/components/ui/button";
import { Panel, PanelBody, PanelHeader } from "@/components/ui/panel";
import { DayStrip } from "@/components/ui/day-strip";
import { Choice } from "@/components/ui/choice";
import { monthName } from "@/lib/format";
import { addDays, checkDate, dayStrip, nearestFirst, todayAt, type PortOption } from "@/lib/home";
import { youSaid } from "@/lib/home-view";
import { freshness } from "@/lib/home-top";
import { AdvisoryRow, AnswerShell } from "./home-answer";
import { timeRange, timeWindow } from "@/lib/forecast-view";
import { readLastRec, saveLastRec } from "@/lib/last-rec";
import { accessToken } from "@/lib/supabase";
import { isStale } from "@/lib/chips";
import { reportStatus } from "@/lib/status";
import { ConditionsView } from "./conditions-view";
import { SeasonNote } from "./season-note";
import { Result } from "./result";

type Step = "home" | "questions" | "conditions";
type Window = "first_light" | "morning" | "midday" | "evening";
type Clarity = "clear" | "stained" | "murky" | "unknown";
type Sky = "bright" | "overcast" | "low_light";

const QUESTION_NAME: Record<QuestionField, string> = { clarity: "Water clarity", sky: "Sky", wind: "Wind", mode: "Where are you fishing", depth: "Depth" };
const inputClass = "h-touch w-full rounded-md border border-border-strong bg-surface-2 px-3 text-body text-ink hover:border-border-strong";

const WINDOWS = [{ value: "first_light", label: "First light" }, { value: "morning", label: "Morning" }, { value: "midday", label: "Midday" }, { value: "evening", label: "Evening" }] as const;
const CLARITIES = [{ value: "clear", label: "Clear" }, { value: "stained", label: "Stained" }, { value: "murky", label: "Murky" }, { value: "unknown", label: "Not sure" }] as const;
const SKIES = [{ value: "bright", label: "Bright" }, { value: "overcast", label: "Overcast" }, { value: "low_light", label: "Low light" }] as const;
const WINDS = [{ value: "calm", label: "Calm" }, { value: "breezy", label: "Breezy or more" }] as const;
const MODES = [{ value: "offshore", label: "Offshore" }, { value: "staging", label: "Near the river mouth" }] as const;

/** How each condition reads on the Conditions in use screen. */
const FIELD_NAME: Record<Prefilled["field"], string> = { time_window: "Time on the water", sky: "Sky", wind: "Wind", clarity: "Water clarity", mode: "Where you are fishing", lines: "Lines", depth: "Depth", water_point: "Water fished" };
const VALUE_NAME: Record<string, string> = {
  now: "Now", dark: "After dark", first_light: "First light", morning: "Morning", midday: "Midday", evening: "Evening", before_sunrise: "Before sunrise", early: "First two hours", day: "Daytime", after_sunset: "After sunset",
  bright: "Bright", overcast: "Overcast", low_light: "Low light", calm: "Calm", breezy: "Breezy or more",
  near: "Near shore", mid: "Mid", off: "Offshore", clear: "Clear", stained: "Stained", murky: "Murky", unknown: "Not sure", offshore: "Offshore", staging: "Near the river mouth",
};
/** The clock's windows as they read mid-sentence. */
const CLOCK_NAME: Record<string, string> = { first_light: "first light", morning: "morning", midday: "midday", evening: "evening", dark: "after dark" };
const valueName = (v: string | number | null) => (v === null ? "Not known" : typeof v === "number" ? String(v) : VALUE_NAME[v] ?? v);
/** The dot beside a source label. A default is marked so it is never mistaken for a measurement. */
const SOURCE_TONE: Record<string, ChipTone> = { Measured: "sonar", Forecast: "lume", Modeled: "lume", Default: "warn", Report: "warn", "Your phone": "sonar", "Your probe": "sonar", "Your answer": "neutral", "Your last answer": "neutral" };

const LAST_PORT = "last-port", LAST_LINES = "last-lines", clarityKey = (port: string) => `clarity:${port}`;
const read = (key: string): string | null => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string | null) => { try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* private mode: nothing is remembered */ } };
/** The port order after "Use my location", kept for this browser session. It holds port names, never coordinates. */
const PORT_ORDER_KEY = "port-order";

export function Quiz({ ports: listed }: { ports: PortOption[] }) {
  const desk = useDesk();
  const router = useRouter();
  const [step, setStep] = useState<Step>("home");
  // The port choice on the phone Home: closed until Change port is tapped, and closed again once a port is picked.
  const [portOpen, setPortOpen] = useState(false);
  const [ports, setPorts] = useState(listed);
  // No port until the device says which: the last one used, or the nearest when location is already allowed.
  const [portName, setPortName] = useState<string | null>(null);
  const [picked, setPicked] = useState(listed.find((p) => p.name === "Muskegon")?.name ?? listed[0]!.name);
  const [ready, setReady] = useState(false);
  const [date, setDate] = useState("");
  const [window_, setWindow] = useState<Window | null>(null);
  const [otherDate, setOtherDate] = useState(false);
  const [dateError, setDateError] = useState<string | null>(null);
  // What is being typed in the calendar field. It becomes the trip date once typing stops or the field is left.
  const [dateDraft, setDateDraft] = useState("");
  const [locating, setLocating] = useState(false);
  const [locationNote, setLocationNote] = useState<string | null>(null);
  const dateHelp = useId();
  const [clarity, setClarity] = useState<Clarity | null>(null);
  const [clarityAt, setClarityAt] = useState<string | null>(null);
  const [sky, setSky] = useState<Sky | null>(null);
  const [wind, setWind] = useState<"calm" | "breezy" | null>(null);
  const [mode, setMode] = useState<"offshore" | "staging" | null>(null);
  // The fish the setup is for. Until the angler picks one, it follows the month of the date shown.
  const [pickedTarget, setTarget] = useState<Target | null>(null);
  const [depthKind, setDepthKind] = useState<"none" | "break" | "lure">("none");
  const [depthValue, setDepthValue] = useState("");
  const [lines, setLines] = useState<number | null>(null);
  const [waterPoint, setWaterPoint] = useState<"near" | "mid" | "off" | null>(null);
  // Answers that came from an earlier visit, not from this one.
  const [remembered, setRemembered] = useState<("clarity" | "lines")[]>([]);
  const [editing, setEditing] = useState<Prefilled["field"] | null>(null);
  const [rec, setRec] = useState<Recommendation | null>(null);
  const [clockNotice, setClockNotice] = useState<string | null>(null);
  const [offlineNote, setOfflineNote] = useState<string | null>(null);
  const seenWindow = useRef<{ key: string; window: string } | null>(null);
  const [asked, setAsked] = useState<QuestionField[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [agentExplanation, setAgentExplanation] = useState<{ for: string; explanation: Explanation } | null>(null);
  const [explaining, setExplaining] = useState(false);
  const latest = useRef(0);
  // A question stays on screen once asked. Ones that arrive later fade in and are announced.
  const askedNow = useRef<QuestionField[]>([]);
  const [late, setLate] = useState<QuestionField[]>([]);
  const resetAsked = () => { askedNow.current = []; setAsked([]); setLate([]); };

  // The angler's boat (docs/SETUP-FLOW-SPEC.md): kept on the device before sign-in, on the account after.
  const mine = useMyBoat();
  const [setupIdx, setSetupIdx] = useState<number | null>(null);
  const [flow, setFlow] = useState<null | 1 | 4>(null);
  const boat = mine.boat;
  const chosenIdx = boat ? (setupIdx !== null && boat.setups[setupIdx] ? setupIdx : Math.max(0, boat.setups.findIndex((x) => x === defaultSetupOf(boat)))) : 0;
  const chosen = boat?.setups[chosenIdx] ?? null;
  const prefs = boat?.preferred_targets ?? [];
  const [homePort] = useHomePort();

  const port = useMemo(() => listed.find((p) => p.name === portName) ?? null, [listed, portName]);
  const timeZone = port?.time_zone ?? "America/Detroit";
  const today = port ? todayAt(timeZone) : "";
  const isToday = date === today;

  // Each screen opens at the top with its main heading focused, as a new page would.
  const opened = useRef(false);
  useEffect(() => {
    if (!opened.current) { opened.current = true; return; }
    window.scrollTo({ top: 0, behavior: "instant" });
    // The screen that is leaving is still fading out; the heading is the new one's.
    [...document.querySelectorAll<HTMLElement>("[data-screen-heading]")].find((h) => !h.closest("[data-exiting]"))?.focus({ preventScroll: true });
  }, [step]);
  // Going deeper (to Conditions in use or Conditions) slides in from the right; coming back slides from the left.
  // Crossing 1024px swaps the phone result for the dashboard: the same screen in another layout, so a crossfade.
  const lastScreen = useRef({ step, desk });
  const screenDir: Direction = lastScreen.current.step === step && lastScreen.current.desk !== desk ? "tab" : step === "home" ? "back" : "forward";
  useEffect(() => { lastScreen.current = { step, desk }; }, [step, desk]);
  const screen = (node: ReactNode) => (
    <ScreenTransition id={`${step}${desk ? "-desk" : ""}`} dir={screenDir} className="flex min-w-0 flex-1 flex-col">{node}</ScreenTransition>
  );

  /** Opens a port on today, with whatever the device remembers about it. */
  const openPort = useCallback((name: string) => {
    const p = listed.find((x) => x.name === name);
    if (!p) return;
    resetAsked();
    setRec(null); setSky(null); setWind(null); setMode(null); setWaterPoint(null); setDepthKind("none"); setDepthValue(""); setWindow(null); setOtherDate(false); setDateError(null);
    setPortName(name); setPicked(name); setDate(todayAt(p.time_zone ?? "America/Detroit"));
    write(LAST_PORT, name);
    const keep: ("clarity" | "lines")[] = [];
    try {
      const saved = JSON.parse(read(clarityKey(name)) ?? "null") as { value: Clarity; at: string } | null;
      if (saved?.value && saved.at) { setClarity(saved.value); setClarityAt(saved.at); keep.push("clarity"); } else { setClarity(null); setClarityAt(null); }
    } catch { setClarity(null); setClarityAt(null); }
    const savedLines = Number(read(LAST_LINES));
    if (savedLines >= 1 && savedLines <= 12) { setLines(savedLines); keep.push("lines"); } else setLines(null);
    setRemembered(keep);
  }, [listed]);

  // On open: the port asked for, the home port or the last port used; failing that the nearest, but only when location is already allowed. Nothing prompts.
  useEffect(() => {
    try {
      const order: unknown = JSON.parse(sessionStorage.getItem(PORT_ORDER_KEY) ?? "null");
      if (Array.isArray(order) && order.length) {
        const sorted = order.map((name) => listed.find((p) => p.name === name)).filter((p): p is PortOption => Boolean(p));
        if (sorted.length === listed.length) { setPorts(sorted); setPicked(sorted[0]!.name); }
      }
    } catch { /* no session storage: the list keeps its order */ }
    // A port named in the address (from a port page's "Get a setup"), then the home port, then the last port used.
    const asked = new URLSearchParams(window.location.search).get("port");
    const first = [asked, readHomePort(), read(LAST_PORT)].find((name) => name && listed.some((p) => p.name === name));
    if (first) {
      openPort(first);
      if (asked === first && new URLSearchParams(window.location.search).get("step") === "conditions") setStep("conditions");
      setReady(true);
      return;
    }
    const finish = () => setReady(true);
    if (!navigator.permissions || !navigator.geolocation) return finish();
    navigator.permissions.query({ name: "geolocation" }).then((status) => {
      if (status.state !== "granted") return finish();
      navigator.geolocation.getCurrentPosition(
        (pos) => { const sorted = nearestFirst(listed, { lat: pos.coords.latitude, lon: pos.coords.longitude }); setPorts(sorted); openPort(sorted[0]!.name); finish(); },
        finish, { timeout: 5_000, maximumAge: 600_000 },
      );
    }).catch(finish);
  }, [listed, openPort]);

  // First-time setup: offered once, to an angler with no account, no home port and no port used before. My boat's
  // "Run setup again" asks for it by address. An account's home port, once read, opens Home on it.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("run-setup") === "1") {
      url.searchParams.delete("run-setup");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      setFlow(1);
    }
  }, []);
  useEffect(() => {
    if (ready && !portName && mine.synced && !mine.signedIn && !mine.device?.offered && !hasBoat(mine.boat)) setFlow((f) => f ?? 1);
  }, [ready, portName, mine.synced, mine.signedIn, mine.device?.offered, mine.boat]);
  useEffect(() => {
    if (ready && !portName && homePort && listed.some((p) => p.name === homePort)) openPort(homePort);
  }, [ready, portName, homePort, listed, openPort]);
  /** Rods changed on Home: into the chosen setup, or a first setup, "My rods", which becomes the default. */
  const saveRods = (rows: RodRow[]) => {
    if (!boat) return;
    void mine.save(chosen
      ? { ...boat, setups: boat.setups.map((x, i) => (i === chosenIdx ? { ...x, rods: rows } : x)) }
      : { ...boat, setups: rows.length ? [{ id: null, name: "My rods", is_default: true, people_fishing: boat.people_fishing, rods: rows }] : [] });
  };

  // Asked for only on a tap. The position is used once to sort the list and is not kept.
  const useMyLocation = () => {
    const off = () => { setLocating(false); setLocationNote("Location is off. Pick a port from the list."); };
    if (!navigator.geolocation) return off();
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const sorted = nearestFirst(listed, { lat: pos.coords.latitude, lon: pos.coords.longitude });
        setPorts(sorted); setLocating(false);
        setLocationNote(`Nearest port: ${sorted[0]!.name}.`);
        try { sessionStorage.setItem(PORT_ORDER_KEY, JSON.stringify(sorted.map((p) => p.name))); } catch { /* not kept */ }
        if (portName) openPort(sorted[0]!.name); else setPicked(sorted[0]!.name);
      },
      (err) => (err.code === err.PERMISSION_DENIED ? off() : (setLocating(false), setLocationNote("Couldn't get your location. Pick a port from the list."))),
      { timeout: 10_000, maximumAge: 600_000 },
    );
  };

  const depthNumber = Number(depthValue);
  const depthGiven = depthKind !== "none" && depthValue !== "" && depthNumber >= 0 && depthNumber <= 400;
  // With preferred targets and no fish picked, the server picks among the season's; the picker shows what it picked.
  const sentTarget = date ? pickedTarget ?? (prefs.length ? null : defaultTarget(date)) : "chinook";
  const target = date ? pickedTarget ?? rec?.engine.target ?? defaultTarget(date) : "chinook";
  const rods = chosen && totalRods(chosen.rods) ? chosen.rods : null;
  const request = useMemo(() => (portName && date && boat ? {
    port: portName, date, ...(sentTarget ? { target: sentTarget } : {}), ...(window_ ? { time_window: window_ } : {}),
    ...(rods ? { rods, boat_name: chosen!.name } : {}), ...(prefs.length ? { preferred_targets: prefs } : {}),
    ...(remembered.length ? { remembered } : {}), ...(remembered.includes("clarity") && clarityAt ? { clarity_answered_at: clarityAt } : {}),
    answers: {
      ...(clarity ? { clarity } : {}), ...(sky ? { sky } : {}), ...(wind ? { wind } : {}), ...(mode ? { mode } : {}), ...(lines ? { lines } : {}), ...(waterPoint ? { water_point: waterPoint } : {}),
      ...(depthGiven && depthKind === "break" ? { break_depth_ft: depthNumber } : {}),
      ...(depthGiven && depthKind === "lure" ? { lure_depth_ft: depthNumber } : {}),
    },
  } : null), [portName, date, sentTarget, boat === null, JSON.stringify(rods), chosen?.name, JSON.stringify(prefs), isToday, window_, remembered, clarityAt, clarity, sky, wind, mode, lines, waterPoint, depthGiven, depthKind, depthNumber]);

  // The conditions brief, and on the desktop the reports digest (docs/AI-SUMMARIES.md). Before a setup there are no rules to cite.
  const [showAi] = useShowSummaries();
  const aiPlace = rec?.status === "ok" ? "setup" as const : "home" as const;
  const { data: ai, loading: aiLoading } = useSummaries(rec ? request : null, aiPlace, desk ? ["brief", "digest"] : ["brief"], showAi);

  const ask = useCallback(async () => {
    if (!request) return;
    const id = ++latest.current;
    setBusy(true);
    try {
      // Signed in, the angler's own probe reading can set the depth. Signed out, nothing changes.
      const token = await accessToken().catch(() => null);
      const res = await fetch("/api/recommend", { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ ...request, device_time: new Date().toISOString() }) });
      const body = await res.json();
      if (id !== latest.current) return;
      if (!res.ok) {
        if (body.field === "date") { setDateError(body.error); setError(null); }
        else setError(body.error ?? "Couldn't build a setup. Check your connection and try again.");
        return;
      }
      setError(null);
      setOfflineNote(null);
      setRec(body as Recommendation);
      // Kept on the phone: a trip can start from these setups, and Home shows them when there is no signal.
      saveLastRec(request.port, request.date, body as Recommendation);
      // The clock moved into another window while the screen was open: say so, once.
      const windowNow = (body as Recommendation).clock?.window ?? null, key = `${request.port}/${request.date}`;
      if (!request.time_window && windowNow && seenWindow.current?.key === key && seenWindow.current.window !== windowNow) setClockNotice(`It is now ${CLOCK_NAME[windowNow]}. The setup was updated.`);
      else if (seenWindow.current?.key !== key) setClockNotice(null);
      seenWindow.current = windowNow ? { key, window: windowNow } : null;
      const before = askedNow.current;
      const added = (body as Recommendation).questions.filter((q) => !before.includes(q));
      if (added.length) {
        if (before.length) setLate((prev) => [...prev, ...added]);
        askedNow.current = [...before, ...added];
        setAsked(askedNow.current);
      }
    } catch {
      if (id !== latest.current) return;
      // No signal: the last setup this phone was given for this port and day is better than nothing, and it says how old it is.
      const kept = readLastRec(request.port, request.date);
      if (kept) {
        setRec(kept.rec); setError(null);
        setOfflineNote(`No signal. This is the setup from ${new Date(kept.saved_at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}. Your log still works.`);
      } else setError("Couldn't build a setup. Check your connection and try again.");
    } finally {
      if (id === latest.current) setBusy(false);
    }
  }, [request]);

  // The recommendation loads with no tap, and again whenever the port, the day or an answer changes.
  useEffect(() => { void ask(); }, [ask]);

  // Today's result is kept current: every five minutes, and when the angler comes back to the app.
  useEffect(() => {
    if (!isToday || !portName) return;
    const timer = setInterval(() => void ask(), 5 * 60_000);
    const onShow = () => { if (document.visibilityState === "visible") void ask(); };
    document.addEventListener("visibilitychange", onShow);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", onShow); };
  }, [isToday, portName, ask]);

  // The clock is read every minute. When it crosses into the next window, the setup is worked out again.
  const nextChange = rec?.clock?.next_change_at ?? null;
  useEffect(() => {
    if (!isToday || !nextChange || window_) return;
    const timer = setInterval(() => { if (Date.now() >= Date.parse(nextChange)) void ask(); }, 60_000);
    return () => clearInterval(timer);
  }, [isToday, nextChange, window_, ask]);

  // The engine result shows at once with templated reasons. The agent's explanation replaces them when it
  // arrives; if it never does, nothing on screen changes and no error is shown. A short wait first, so
  // flicking along the day strip does not ask for an explanation of every day passed over.
  const recKey = rec?.status === "ok" ? rec.recommendation_id : null;
  useEffect(() => {
    if (!rec || !rec.agent_available || !recKey || !request || agentExplanation?.for === recKey) return;
    const controller = new AbortController();
    const wait = setTimeout(() => {
      setExplaining(true);
      // The same sign-in as the setup itself, so the words are written for the same depth.
      accessToken().catch(() => null)
        .then((token) => fetch("/api/explain", { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, signal: controller.signal, body: JSON.stringify({ ...request, recommendation_id: recKey }) }))
        .then((res) => (res.ok ? res.json() : null))
        .then((body) => { if (body?.explanation) setAgentExplanation({ for: recKey, explanation: body.explanation as Explanation }); })
        .catch(() => undefined)
        .finally(() => { if (!controller.signal.aborted) setExplaining(false); });
    }, 700);
    return () => { clearTimeout(wait); controller.abort(); setExplaining(false); };
    // The answers are fixed for a given recommendation, so its id is the only trigger.
  }, [recKey]);

  // An answer given now is the angler's own for this visit, and is remembered for the next one.
  const forget = (f: "clarity" | "lines") => setRemembered((r) => r.filter((x) => x !== f));
  const answerClarity = (v: Clarity) => {
    const at = new Date().toISOString();
    setClarity(v); setClarityAt(at); forget("clarity");
    if (portName) write(clarityKey(portName), v === "unknown" ? null : JSON.stringify({ value: v, at }));
  };
  const answerLines = (n: number) => { setLines(n); forget("lines"); write(LAST_LINES, String(n)); };
  const lineCount = lines ?? (rec?.prefilled.find((p) => p.field === "lines")?.data_value as number | undefined) ?? 4;
  /** Every value goes back to what the data says. */
  const resetAll = () => {
    setSky(null); setWind(null); setMode(null); setClarity(null); setClarityAt(null); setLines(null); setDepthKind("none"); setDepthValue(""); setWindow(null); setWaterPoint(null); setRemembered([]); setEditing(null);
    if (portName) write(clarityKey(portName), null);
    write(LAST_LINES, null);
  };
  const pickDate = (next: string) => { resetAsked(); setDateDraft(""); setDate(next); setWindow(null); setSky(null); setWind(null); setMode(null); setDepthKind("none"); setDepthValue(""); setDateError(null); };

  // A date typed by keyboard passes through other valid dates on the way (the month alone changes it),
  // so it is taken when typing has stopped for a moment, or at once when the field is left.
  const commitDraft = (showError: boolean) => {
    if (!dateDraft) return;
    const problem = checkDate(dateDraft, today);
    if (problem) { if (showError) setDateError(problem); return; }
    if (dateDraft !== date) pickDate(dateDraft);
    setDateDraft("");
  };
  useEffect(() => {
    if (!dateDraft) return;
    const wait = setTimeout(() => commitDraft(false), 700);
    return () => clearTimeout(wait);
    // Only the draft restarts the wait.
  }, [dateDraft]);

  // The top bar's light: live while today's readings are fresh, stale once they are old. Another day has no live data to speak of.
  const age = rec?.day.is_today ? rec.conditions.age_minutes : null;
  const light = age === null || age === undefined || !rec ? null : isStale(age, rec.conditions.limits.stale_hours) ? "stale" as const : "live" as const;
  useEffect(() => { reportStatus("conditions", light); return () => reportStatus("conditions", null); }, [light]);

  const needsDepth = rec?.questions.includes("depth") ?? false;
  const show = (f: QuestionField) => asked.includes(f);
  const fade = (f: QuestionField) => (late.includes(f) ? "fade-in" : "");
  const part = "border-b border-border p-4 last:border-b-0";

  const back = (to: Step) => (
    <button type="button" onClick={() => setStep(to)} className="-ml-2 inline-flex h-touch items-center gap-2 self-start rounded-md px-2 text-ink-2 hover:bg-surface-3 hover:text-ink">
      <ArrowLeft size={20} strokeWidth={2.5} aria-hidden="true" /> Back
    </button>
  );
  const errorLine = error ? <p role="alert" className="rounded-md bg-alert-soft p-3 text-alert">{error}</p> : null;

  // The controls for one condition. The same ones serve the question card on Home and the edit rows.
  const depthControl = (
    <div className="flex flex-col gap-2">
      <Choice
        legend="What you know"
        tag={needsDepth || show("depth") ? undefined : <Chip kind="source">Optional</Chip>}
        hint={(needsDepth || show("depth")) && (needsDepth || depthKind !== "none") ? "There is no depth default for this month without temperature at depth. Give the break depth or the lure depth you plan to run." : "Leave it to the app, or give what you know."}
        value={depthKind}
        onChange={setDepthKind}
        options={[...(show("depth") ? [] : [{ value: "none" as const, label: rec?.conditions.temp_profile ? "Use the buoy" : "Use the default" }]), { value: "break" as const, label: "I know the break" }, { value: "lure" as const, label: "I know my lure depth" }]}
      />
      <Disclosure open={depthKind !== "none"}>
        <label className="flex flex-col gap-1">
          <span className="text-small text-ink-2">{depthKind === "break" ? "Break depth, in feet" : "Lure depth, in feet"}</span>
          <input type="number" inputMode="numeric" min={0} max={400} value={depthValue} onChange={(e) => setDepthValue(e.target.value)} className={inputClass} />
        </label>
      </Disclosure>
    </div>
  );
  const control = (f: Prefilled["field"]) =>
    f === "clarity" ? <Choice legend="Water clarity" value={clarity} onChange={answerClarity} options={CLARITIES} />
    : f === "sky" ? <Choice legend="Sky" value={sky ?? (rec?.inputs.sky as Sky | null) ?? null} onChange={setSky} options={SKIES} />
    : f === "wind" ? <Choice legend="Wind" value={wind ?? (rec?.inputs.wind_calm == null ? null : rec.inputs.wind_calm ? "calm" : "breezy")} onChange={setWind} options={WINDS} />
    : f === "mode" ? <Choice legend="Where are you fishing" hint="In August some fish are still offshore and some are staging." value={mode} onChange={setMode} options={MODES} />
    : f === "time_window" ? <Choice legend="Time on the water" value={window_ ?? (isToday ? WINDOWS.find((w) => w.value === rec?.clock?.window)?.value ?? null : "first_light")} onChange={setWindow} options={WINDOWS} />
    : f === "depth" ? depthControl
    : f === "water_point" ? (
      <Choice
        legend="Water fished" hint="Three points straight off the port in NOAA's lake model. The depth shown is the water there." value={waterPoint ?? rec?.conditions.model?.point ?? "mid"} onChange={setWaterPoint}
        options={(rec?.conditions.model?.points ?? []).map((p) => ({ value: p.label, label: `${VALUE_NAME[p.label]}, ${p.water_depth_ft} ft` }))}
      />
    )
    : (
      <div className="flex items-center justify-between gap-3">
        <span className="text-ui" id="lines-label">Lines</span>
        <div className="flex items-center gap-2" role="group" aria-labelledby="lines-label">
          <Button aria-label="Fewer lines" disabled={lineCount <= 1} onClick={() => answerLines(Math.max(1, lineCount - 1))}><Minus size={20} strokeWidth={2.5} aria-hidden="true" /></Button>
          <output className="w-8 text-center text-title-2 tabular-nums" aria-live="polite"><span key={lineCount} className="m-value inline-block">{lineCount}</span></output>
          <Button aria-label="More lines" disabled={lineCount >= 12} onClick={() => answerLines(Math.min(12, lineCount + 1))}><Plus size={20} strokeWidth={2.5} aria-hidden="true" /></Button>
        </div>
      </div>
    );

  // Port and location on one row, so the recommendation starts high on the screen.
  const portField = (value: string, onChange: (name: string) => void) => (
    <div className="flex flex-col gap-1">
      <div className="flex items-end gap-2">
        <label className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="wl-label">Port</span>
          <select data-port-select value={value} onChange={(e) => onChange(e.target.value)} className={`${inputClass} wl-glass-control`}>
            {ports.map((p) => <option key={p.name} value={p.name}>{p.name}, {p.state}</option>)}
          </select>
        </label>
        <Button className="shrink-0 px-3" disabled={locating} onClick={useMyLocation}>
          <LocateFixed size={20} strokeWidth={2.5} aria-hidden="true" /> Use my location
        </Button>
      </div>
      {locationNote ? <p role="status" className="text-small text-ink-3">{locationNote}</p> : null}
      {/* The open port's page: its brief, reports and stations (docs/PORT-MAP-REPORTS.md). */}
      {portName && value === portName ? <Link href={`/port/${portSlug(portName)}`} className="home-link self-start -ml-2 inline-flex items-center">Port page for {portName}</Link> : null}
    </div>
  );

  // ---- First-time setup (docs/SETUP-FLOW-SPEC.md), and its step 4 again from "Save your setup" ----
  if (flow !== null) {
    return screen(<SetupFlow ports={ports} startAt={flow} done={(name) => { setFlow(null); if (name !== portName) openPort(name); }} />);
  }

  // ---- Conditions in use: every value, where it came from, and a way to change it ----
  if (step === "questions" && rec) {
    const rows = rec.prefilled.filter((p) => !(p.field === "mode" && rec.engine.month !== 8));
    const portZone = timeZone;
    // Today the time comes off the clock, so it reads with the time: "Morning, 10:17 AM", in the port's own zone.
    const clockTime = rec.clock ? new Date(rec.clock.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: portZone }) : null;
    const otherZone = rec.clock !== null && Intl.DateTimeFormat().resolvedOptions().timeZone !== portZone
      && new Date(rec.clock.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) !== clockTime;
    return screen(
      <div className="flex flex-1 flex-col gap-4">
        {back("home")}
        <div>
          <h1 className="text-title-2" tabIndex={-1} data-screen-heading>Conditions in use</h1>
          <p className="mt-1 text-ink-2">{portName}, {monthName(date)}. Each value shows where it came from. Change any that looks wrong from where you are.</p>
        </div>
        <Panel>
          <ul>
            {rows.map((p) => (
              <li key={p.field} className={part}>
                <div className="flex min-h-touch items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-small text-ink-3">{FIELD_NAME[p.field]}</p>
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{p.field === "time_window" && clockTime && p.source !== "Your answer" ? `${rec.clock!.after_evening ? "After dark" : valueName(p.value)}, ${clockTime}` : valueName(p.value)}{p.field === "water_point" ? `, ${rec.conditions.model?.points.find((x) => x.label === p.value)?.water_depth_ft ?? "?"} ft of water` : ""}</span>
                      {p.source ? <Chip kind="source" tone={SOURCE_TONE[p.source]}>{p.source}</Chip> : <Chip kind="source">Needs your answer</Chip>}
                    </p>
                    {p.field === "time_window" && rec.clock ? (
                      <>
                        {p.source === "Your answer" ? <p className="text-small text-ink-3">The clock says {CLOCK_NAME[rec.clock.window]}, {clockTime}.</p>
                          : rec.clock.use === "first_light" ? <p className="text-small text-ink-3">It is still dark, so this is for this morning&apos;s first light.</p> : null}
                        {rec.clock.source === "Default" && p.source !== "Your answer" ? <p className="text-small text-ink-3">This phone&apos;s clock could not be used, so the time is the server&apos;s.</p> : null}
                        {otherZone ? <p className="text-small text-ink-3">Shown in {portName}&apos;s time. This phone is set to another time zone.</p> : null}
                      </>
                    ) : p.source === "Your answer" && p.data_value !== null && p.data_value !== p.value ? <p className="text-small text-ink-3">The data said {valueName(p.data_value).toLowerCase()} ({p.data_source}).</p> : null}
                  </div>
                  <Button aria-expanded={editing === p.field} onClick={() => setEditing(editing === p.field ? null : p.field)}>
                    <span key={editing === p.field ? "close" : "change"} className="m-value">{editing === p.field ? "Close" : "Change"}</span><span className="sr-only"> {FIELD_NAME[p.field].toLowerCase()}</span>
                  </Button>
                </div>
                <Disclosure open={editing === p.field}><div className="mt-3">{control(p.field)}</div></Disclosure>
              </li>
            ))}
          </ul>
        </Panel>
        <div className="flex flex-col gap-2">
          {errorLine}
          <Button onClick={resetAll}>Reset to the data</Button>
          <Button variant="primary" onClick={() => setStep("home")}>Done</Button>
        </div>
      </div>
    );
  }

  if (step === "conditions" && rec) {
    return screen(
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        {back("home")}
        <ConditionsView c={rec.conditions} probe={rec.probe} />
      </div>
    );
  }

  // ---- Home, before a port is known: the one screen with Get setup ----
  if (!portName) {
    if (!ready) return <LoadingLines label="Loading…" />;
    return screen(
      <form className="flex flex-1 flex-col gap-4" onSubmit={(e) => { e.preventDefault(); openPort(picked); }}>
        <div>
          <h1 className="text-title-1" tabIndex={-1} data-screen-heading>Get a starting setup</h1>
          <p className="mt-2 text-ink-2">Pick a port to see which lures to run today, how deep and how fast, and why.</p>
        </div>
        {/* With no port yet there is nothing to sum up: the brief's card asks for one. */}
        {showAi ? (
          <section className="wl-panel wl-glass-panel ai-card" aria-label="Conditions brief" data-brief="no-port">
            <div className="dash-head"><span className="wl-label">Today on the lake</span></div>
            <div className="ai-body">
              <p>Pick your home port to see what the lake is doing there today.</p>
              <button type="button" className="wl-btn wl-glass-control self-start" onClick={() => document.querySelector<HTMLSelectElement>("[data-port-select]")?.focus()}>Choose a port</button>
            </div>
          </section>
        ) : null}
        <Panel><PanelBody>{portField(picked, setPicked)}</PanelBody></Panel>
        <div className="mt-auto flex flex-col gap-2 md:mt-0">
          <Button type="submit" variant="primary">Get setup</Button>
        </div>
      </form>
    );
  }

  // ---- Home: today's recommendation, loaded with no tap ----
  const strip = dayStrip(today, desk ? 7 : 5);
  const inStrip = strip.some((d) => d.date === date);
  const agentWords = agentExplanation && agentExplanation.for === recKey ? agentExplanation.explanation : null;
  // "Now" unless the angler picked a window for today from the dock.
  const todayWord = window_ ? valueName(window_).toLowerCase() : "now";
  // Freshness, one rule everywhere (docs/MOBILE-POLISH.md, 1): when the app checked, then when the readings are from.
  const clockAt = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone }) : null);
  const checked = clockAt(rec?.day.checked_at), readingsFrom = clockAt(rec?.day.readings_at);
  // The questions in Waterline's groups, each its own panel. A group shows only when something in it is asked.
  const groups = ([
    { title: "Your trip", fields: ["mode"] }, { title: "On the water", fields: ["clarity", "sky", "wind"] }, { title: "Depth", fields: ["depth"] },
  ] as const).map((g) => ({ title: g.title, fields: g.fields.filter(show), left: g.fields.filter((f) => show(f) && rec?.questions.includes(f)).length })).filter((g) => g.fields.length);
  const dayControls = (
    <>
        <DayStrip
          days={strip} value={date} other={!inStrip} otherOpen={otherDate || !inStrip} otherLabel={inStrip ? "Another day" : monthName(date)}
          onChange={(d) => { setOtherDate(false); pickDate(d); }} onOther={() => setOtherDate(!otherDate)}
        />
        <Disclosure open={otherDate || !inStrip}>
          <div className="flex flex-col gap-1">
            <label className="flex flex-col gap-1">
              <span className="wl-label">Date</span>
              <input
                type="date" value={dateDraft || date} aria-invalid={dateError ? true : undefined} aria-describedby={dateHelp} className={`${inputClass} ${dateError ? "border-alert" : ""}`}
                onChange={(e) => { setDateDraft(e.target.value); setDateError(null); }}
                onBlur={() => commitDraft(true)}
              />
            </label>
            <div id={dateHelp} className="text-small">{dateError ? <p role="alert" className="text-alert">{dateError}</p> : null}</div>
          </div>
        </Disclosure>
    </>
  );
  const notices = (
    <>
        <Banner message={offlineNote} render={(m) => <p role="status" className="rounded-md bg-warn-soft p-3 text-warn">{m}</p>} />
        <Banner message={clockNotice && isToday ? clockNotice : null} render={(m) => <p role="status" className="rounded-md bg-sonar-soft p-3 text-sonar">{m}</p>} />
        {isToday && rec?.clock?.after_evening && !window_ ? (
          <Button className="m-hint" onClick={() => pickDate(addDays(today, 1))}>See tomorrow at first light</Button>
        ) : null}
    </>
  );
  const statusText = (
          <p className="flex flex-wrap items-center gap-2 text-small text-ink-3" role="status">
            {rec?.day.kind === "past" ? <Chip kind="source">Past date</Chip> : null}
            {(() => { const t = rec ? (isToday ? (checked ? `Today, ${todayWord}. Checked ${checked}.${readingsFrom ? ` Readings from ${readingsFrom}.` : ""}` : `Today, ${todayWord}. No live data yet.`) : rec.day.kind === "past" ? "Shown for review, not as advice." : rec.day.kind === "beyond" ? "Forecasts do not reach this date." : "A forecast day.") : "Loading…"; return <span key={t} className="m-value">{t}</span>; })()}
          </p>
  );
  /** The question panels. On the phone, a group shows only while it is wanted; the When panel only with the full set. */
  const panelsFor = (list: typeof groups, when: boolean) => (
    <>
      {/* Any day but today takes a time window. It is a choice, never a question that holds the setup back. */}
      {!isToday && when ? (
        <Panel className="dash-q">
          <PanelHeader level="h2" title="When" right={<Chip tone="lume" icon={CircleCheck}>Done</Chip>} />
          <PanelBody><Choice legend="Time on the water" value={window_ ?? "first_light"} onChange={setWindow} options={WINDOWS} /></PanelBody>
        </Panel>
      ) : null}
      {list.map((g) => (
        <Panel key={g.title} className="dash-q">
          <PanelHeader level="h2" title={g.title} right={<span key={g.left ? "left" : "done"} className="m-value">{g.left ? <Chip>{g.left} left</Chip> : <Chip tone="lume" icon={CircleCheck}>Done</Chip>}</span>} />
          {g.fields.map((f) => <div key={f} className={`${part} ${fade(f)}`}>{control(f)}</div>)}
        </Panel>
      ))}
    </>
  );
  const questionPanels = panelsFor(groups, true);
  // Phone: while a question is open its panels show as before. Once every one is answered they shrink to one row.
  // A question that turns up after that shows as its own panel above the row.
  const unanswered = rec?.questions ?? [];
  const lateOnly = unanswered.length > 0 && unanswered.every((f) => late.includes(f));
  const allPanels = unanswered.length > 0 && !lateOnly;
  const said = rec && !allPanels ? youSaid(rec.prefilled, valueName, depthGiven ? `${depthNumber} ft` : null) : null;
  const edit = () => { setEditing(null); setStep("questions"); };
  // The angler's hours: the window's name and its hours on a chosen day, "Now" on today until they pick one.
  const hours = rec && (!isToday || window_) ? timeWindow(rec.conditions.time_window, rec.conditions.sunrise, rec.conditions.sunset) : null;
  const timeWord = isToday && !window_ ? "Now" : `${valueName(window_ ?? "first_light")}${hours ? ` ${timeRange(hours, timeZone)}` : ""}`;
  const pickPort = (name: string) => {
    setPortOpen(false);
    openPort(name);
    // Back to the top of the page, where the new port's name now is.
    requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-screen-heading]")?.focus({ preventScroll: true }));
  };
  // The data's freshness, in the top bar. Tapping it does what Refresh did.
  const fresh = rec ? freshness({ checked_at: rec.day.checked_at, readings_at: rec.day.readings_at, now: rec.conditions.now, stale_hours: rec.conditions.limits.stale_hours, is_today: rec.day.is_today }, timeZone) : null;
  const alerts = rec ? rec.conditions.forecast_panel.alerts : [];
  const freshChip = fresh ? (
    <button type="button" className={`wl-chip home-fresh ${fresh.stale ? "wl-chip-warn" : "wl-glass-control"}`} data-fresh={fresh.stale ? "stale" : "fresh"} disabled={busy} onClick={() => void ask()} aria-label={`Refresh. ${fresh.stale ? "Stale. " : ""}${fresh.text.replace("Stale · ", "")}`}>
      <Clock aria-hidden="true" size={14} strokeWidth={2.5} /><span key={fresh.text} className="m-value">{fresh.text}</span>
    </button>
  ) : null;
  // The desktop's day row: the strip, the date field, the notices, and on another day what kind of day it is.
  const targetPicker = <TargetPicker value={target} onChange={setTarget} />;
  const reduced = reducedNow;
  const toReadings = () => document.querySelector("[data-ai-readings], [data-water-now]")?.scrollIntoView({ block: "start", behavior: reduced() ? "auto" : "smooth" });
  const openWhy = () => window.dispatchEvent(new Event("fathom:open-why"));
  // The reports screen for this port, day and fish (docs/REPORTS-SCREEN.md).
  const reportsHref = `/port/${portSlug(portName)}/reports`;
  const briefHeading = `${isToday ? "Today" : new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" })} at ${portName}`;
  const briefCard = (onDesk: boolean) => showAi && rec ? (
    <BriefCard brief={ai?.brief ?? null} loading={aiLoading} heading={briefHeading} timeZone={timeZone} onReadings={toReadings} onRule={rec.status === "ok" ? openWhy : undefined} desk={onDesk} readingsFrom={readingsFrom} />
  ) : null;
  // The boat the setup is for, and "Save your setup" until the angler signs in or dismisses it (never a pop-up).
  const boatCard = <BoatCard boat={boat} picked={chosenIdx} onPick={setSetupIdx} rec={rec} onRods={saveRods} />;
  const saveLine = mine.synced && !mine.signedIn && mine.device?.offered && !mine.device.save_line_dismissed ? (
    <div className="home-save-line" data-save-line>
      <button type="button" className="home-link -ml-2 inline-flex items-center" onClick={() => setFlow(4)}>Save your setup</button>
      <button type="button" className="home-link inline-flex items-center text-ink-3" aria-label="Dismiss Save your setup" onClick={mine.dismissSaveLine}>Dismiss</button>
    </div>
  ) : null;
  const deskControls = (
    <div className="flex flex-col gap-3">
      {dayControls}
      {targetPicker}
      {saveLine}
      {boatCard}
      {isToday ? <div className="sr-only">{statusText}</div> : statusText}
      {notices}
    </div>
  );
  const result = (desk: boolean) => (rec && rec.status === "ok" ? (
    <Result
      rec={rec} explanation={agentWords ?? rec.explanation} writing={explaining && !agentWords} desk={desk}
      modeAnswered={mode !== null && rec.engine.month === 8}
      onConditions={() => setStep("conditions")} onEdit={() => { setEditing(null); setStep("questions"); }}
      date={date} isToday={isToday}
      youSaid={said ? (
        <div className="home-said wl-glass-inner rounded-lg m-value" data-you-said>
          <p className="min-w-0"><span className="wl-label block">You said</span><span className="text-ink">{said}</span></p>
          <button type="button" className="home-edit shrink-0" onClick={edit}>Edit</button>
        </div>
      ) : null}
    />
  ) : null);
  // From 1024px wide the result is a dashboard. Everything on the phone result is on it; nothing new is worked out for it.
  if (desk && rec?.status === "ok") {
    return screen(
      <Dashboard
        rec={rec} explanation={agentWords ?? rec.explanation} writing={explaining && !agentWords} portName={portName} date={date}
        onConditions={() => setStep("conditions")} onEdit={() => { setEditing(null); setStep("questions"); }}
        portControl={
          <label className="dash-port">
            <span className="sr-only">Port</span>
            <select value={portName} onChange={(e) => openPort(e.target.value)} className={`${inputClass} wl-glass-control`}>
              {ports.map((p) => <option key={p.name} value={p.name}>{p.name}, {p.state}</option>)}
            </select>
          </label>
        }
        above={errorLine} status={<p role="status" aria-live="polite" className="sr-only">{late.length ? `Added: ${late.map((f) => QUESTION_NAME[f]).join(", ")}` : ""}</p>}
        season={<SeasonNote rec={rec} />} fresh={freshChip}
        controls={deskControls} questions={questionPanels} rest={result(true)}
        brief={briefCard(true)} digest={showAi ? <DigestCard digest={ai?.digest ?? null} loading={aiLoading} onReports={() => router.push(reportsHref)} /> : null}
      />
    );
  }
  return screen(
    <div className="home-top">
      {/* 1. Where, and how fresh the data is. The port name opens the port choice. */}
      <div className="home-bar">
        <button type="button" className="home-port" aria-expanded={portOpen} onClick={() => setPortOpen(!portOpen)} data-port-button>
          {portName}<ChevronDown aria-hidden="true" size={20} strokeWidth={2.5} className={`m-chev ${portOpen ? "rotate-180" : ""}`} />
        </button>
        {freshChip}
      </div>
      <Disclosure open={portOpen}><Panel><PanelBody>{portField(portName, pickPort)}</PanelBody></Panel></Disclosure>

      {/* 2. The day. On another day, the angler's hours and what kind of day it is follow. */}
      <div className="home-strip" data-strip>{dayControls}</div>
      {targetPicker}
      {!isToday ? (
        <div className="flex flex-col gap-2">
          <button type="button" className="wl-chip wl-glass-control home-pill self-start" data-your-time onClick={() => { setEditing("time_window"); setStep("questions"); }}>
            <span className="wl-ember-dot" aria-hidden="true" />Your time · {timeWord}
          </button>
          {statusText}
        </div>
      ) : <div className="sr-only">{statusText}</div>}

      {notices}
      {errorLine}
      {saveLine}
      {mine.told ? <p role="status" className="text-small text-ink-2">{mine.told}</p> : null}
      <p role="status" aria-live="polite" className="sr-only">{late.length ? `Added: ${late.map((f) => QUESTION_NAME[f]).join(", ")}` : ""}</p>

      {/* 3. Each active alert, one row each, above the answer. */}
      {alerts.length ? <Stagger as="div" className="flex flex-col gap-3">{alerts.map((al) => <AdvisoryRow key={al.headline} alert={al} now={rec!.conditions.now} timeZone={rec!.conditions.forecast_panel.time_zone} />)}</Stagger> : null}

      {/* The brief sits between the alerts and the answer, so the answer stays the second card; while questions are open, above them. */}
      {briefCard(false)}

      {/* 4. Questions still open sit above the answer, which waits for them. */}
      {/* Answered, the panels fade and close up (List remove); a question that arrives late opens in (List add). */}
      <Disclosure open={allPanels}><div className="flex flex-col gap-3">{questionPanels}</div></Disclosure>
      {lateOnly ? <div className="m-row-add"><div className="flex flex-col gap-3">{panelsFor(groups.filter((g) => g.left > 0), false)}</div></div> : null}
      {/* Before a setup exists, the readings the brief was written from. */}
      {rec && rec.status !== "ok" ? <ReadingTiles rec={rec} onConditions={() => setStep("conditions")} /> : null}

      {/* 5 to 10. The answer, the water now, the forecast, who it is for, what the angler said, then the evidence. */}
      {result(false) ?? (
        <AnswerShell rec={rec} date={date} isToday={isToday}>
          {rec ? <p className="p-4 text-ink-2 m-value">{`Answer ${rec.questions.length === 1 ? "the question" : "the questions"} above to see the setup.`}</p> : <LoadingLines label="Loading…" className="p-4" />}
        </AnswerShell>
      )}
      {boatCard}
    </div>
  );
}
