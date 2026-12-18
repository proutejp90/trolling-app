"use client";

import { Banner, Disclosure, LoadingLines, reducedNow, ScreenTransition, Stagger, Toast, type Direction } from "@/components/ui/motion";
import type { ReactNode } from "react";
import Link from "next/link";
import { readHomePort, useHomePort } from "@/lib/home-port";
import { PortPicker } from "@/components/ports/port-picker";
import { firstSwitchThisVisit, readLastPorts, recordLastPort } from "@/lib/last-ports";
import { lakeOf, lakeTabs, pickerPort, switchToast, type PickerLake, type PickerPort } from "@/lib/port-picker";
import { useOfferedPorts } from "@/lib/use-ports";
import { totalRods, type RodRow } from "@recommender/engine";
import { defaultSetupOf, hasBoat, setupTargetFor, targetOf } from "@/lib/boat";
import { clarityAnswer, clarityKey, clarityName, clarityOptions, clarityToKeep, type Clarity as ClarityValue } from "@/lib/clarity";
import { useMyBoat } from "@/lib/my-boat";
import { SetupFlow } from "@/components/boat/setup-flow";
import { StartTripBlock } from "@/components/boat/boat-card";
import { portSlug } from "@/lib/lake-map";
import { defaultTarget, type Target } from "@/lib/target";
import { TargetNote, TargetPicker } from "./target-picker";
import { BriefBlock, ReadingTiles, useShowSummaries, useSummaries } from "./summaries";
import { TripCard } from "./trip-card";
import { spreadLine, tripDateLine } from "@/lib/home-h1c";
import { GoDeeperBoat } from "./home-rows";
import { ArrowLeft, CircleCheck, Clock, LocateFixed, Minus, Plus } from "lucide-react";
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
import { changeLabel, youSaid } from "@/lib/home-view";
import { freshness } from "@/lib/home-top";
import { AdvisoryRow, AnswerShell, FromRow } from "./home-answer";
import { timeRange, timeWindow } from "@/lib/forecast-view";
import { readLastRec, saveLastRec } from "@/lib/last-rec";
import { accessToken } from "@/lib/supabase";
import { conditionsLight, newestReadingMinutes, reportStatus, updatedWords } from "@/lib/status";
import { weatherHref } from "@/lib/weather-view";
import { homeSnapshot, RETURN_KEY, returningTo } from "@/lib/home-return";
import { useRouter } from "next/navigation";
import { Result } from "./result";

type Step = "home" | "questions";
type Window = "first_light" | "morning" | "midday" | "evening";
type Clarity = ClarityValue;
type Sky = "bright" | "overcast" | "low_light";

const QUESTION_NAME: Record<QuestionField, string> = { clarity: "Water clarity", sky: "Sky", wind: "Wind", mode: "Where are you fishing", depth: "Depth", marks: "Depth of marks on sonar" };
const inputClass = "h-touch w-full rounded-md border border-border-strong bg-surface-2 px-3 text-body text-ink hover:border-border-strong";

const WINDOWS = [{ value: "first_light", label: "First light" }, { value: "morning", label: "Morning" }, { value: "midday", label: "Midday" }, { value: "evening", label: "Evening" }] as const;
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

const LAST_PORT = "last-port", LAST_LINES = "last-lines";
const read = (key: string): string | null => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string | null) => { try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* private mode: nothing is remembered */ } };
/** The port order after "Use my location", kept for this browser session. It holds port names, never coordinates. */
const PORT_ORDER_KEY = "port-order";

/** Home. An admin who is signed in is offered the lakes in testing too; the list everyone else gets never changes. */
export function Quiz({ ports, lakes = MICHIGAN_ONLY }: { ports: PortOption[]; lakes?: PickerLake[] }) {
  const picker = useMemo(() => ports.map(pickerPort), [ports]);
  const offered = useOfferedPorts(picker, lakes, "south");
  return <QuizScreens ports={offered.ports} lakes={offered.lakes} />;
}
const MICHIGAN_ONLY: PickerLake[] = [{ id: "michigan", name: "Lake Michigan" }];

function QuizScreens({ ports: listed, lakes }: { ports: (PortOption & PickerPort)[]; lakes: PickerLake[] }) {
  const router = useRouter();
  // More than one lake has a port: the picker with lake tabs replaces the list, and the lake is named under the port.
  const tabs = useMemo(() => lakeTabs(lakes, listed), [lakes, listed]);
  const [lastByLake, setLastByLake] = useState<Record<string, string>>({});
  const [lakeToast, setLakeToast] = useState<string | null>(null);
  useEffect(() => { setLastByLake(readLastPorts()); }, []);
  const [step, setStep] = useState<Step>("home");
  // The port choice on the phone Home: closed until Change port is tapped, and closed again once a port is picked.
  const [portOpen, setPortOpen] = useState(false);
  const [ports, setPorts] = useState(listed);
  // An admin's list grows once the lakes in testing arrive; the screen stays as it is.
  useEffect(() => { setPorts(listed); }, [listed]);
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
  const [depthKind, setDepthKind] = useState<"none" | "break" | "lure" | "marks">("none");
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
  // Only the setups for what the port is fished for: a walleye port never borrows the salmon rods, nor the other way round.
  const setupTarget = setupTargetFor(listed.find((p) => p.name === portName)?.target_species);
  const pickedSetup = boat && setupIdx !== null ? boat.setups[setupIdx] : undefined;
  // An answer named in this port's words: a walleye port's murky water is "Muddy" (docs/LAKES-WALLEYE-SPEC.md, 8).
  const nameOf = (v: string | number | null) => (setupTarget === "walleye" ? clarityName(v, setupTarget) : null) ?? valueName(v);
  const chosenIdx = boat ? (pickedSetup && targetOf(pickedSetup) === setupTarget ? setupIdx! : boat.setups.indexOf(defaultSetupOf(boat, setupTarget)!)) : -1;
  const chosen = boat?.setups[chosenIdx] ?? null;
  const prefs = boat?.preferred_targets ?? [];
  const [homePort, setHomePort] = useHomePort();

  const port = useMemo(() => listed.find((p) => p.name === portName) ?? null, [listed, portName]);
  const timeZone = port?.time_zone ?? "America/Detroit";
  const today = port ? todayAt(timeZone) : "";
  const isToday = date === today;

  // Each screen opens at the top with its main heading focused, as a new page would.
  const opened = useRef(false);
  /** A port was just picked: its heading takes the focus once it is on the page. */
  const headingWanted = useRef(false);
  useEffect(() => {
    if (!rec || !headingWanted.current) return;
    headingWanted.current = false;
    requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-screen-heading]")?.focus({ preventScroll: true }));
  }, [rec]);
  useEffect(() => {
    if (!opened.current) { opened.current = true; return; }
    window.scrollTo({ top: 0, behavior: "instant" });
    // The screen that is leaving is still fading out; the heading is the new one's.
    [...document.querySelectorAll<HTMLElement>("[data-screen-heading]")].find((h) => !h.closest("[data-exiting]"))?.focus({ preventScroll: true });
  }, [step]);
  // Going deeper (to Conditions in use or Conditions) slides in from the right; coming back slides from the left.
  const screenDir: Direction = step === "home" ? "back" : "forward";
  const screen = (node: ReactNode) => (
    <ScreenTransition id={step} dir={screenDir} className="flex min-w-0 flex-1 flex-col">{node}</ScreenTransition>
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
    const saved = clarityAnswer(read(clarityKey(name)));
    if (saved) { setClarity(saved.value); setClarityAt(saved.at); keep.push("clarity"); } else { setClarity(null); setClarityAt(null); }
    const savedLines = Number(read(LAST_LINES));
    if (savedLines >= 1 && savedLines <= 12) { setLines(savedLines); keep.push("lines"); } else setLines(null);
    setRemembered(keep);
  }, [listed]);

  const autoOpened = useRef<string | null>(null), touched = useRef(false);
  // On open: the port asked for, the home port or the last port used; failing that the nearest, but only when location is already allowed. Nothing prompts.
  useEffect(() => {
    try {
      const order: unknown = JSON.parse(sessionStorage.getItem(PORT_ORDER_KEY) ?? "null");
      if (Array.isArray(order) && order.length) {
        const sorted = order.map((name) => listed.find((p) => p.name === name)).filter((p): p is PortOption & PickerPort => Boolean(p));
        if (sorted.length === listed.length) { setPorts(sorted); setPicked(sorted[0]!.name); }
      }
    } catch { /* no session storage: the list keeps its order */ }
    // A port named in the address (from a port page's "Get a setup"), then the home port, then the last port used.
    const asked = new URLSearchParams(window.location.search).get("port");
    // Back from the Weather screen: the port and answers Home had when Full conditions was tapped (docs/WEATHER-RADAR.md, 2).
    const back = (() => { try { const raw = sessionStorage.getItem(RETURN_KEY); sessionStorage.removeItem(RETURN_KEY); const was = raw ? (JSON.parse(raw) as { port?: unknown }).port : null; return typeof was === "string" ? returningTo(raw, was, new Date()) : null; } catch { return null; } })();
    const first = [asked, asked ? null : back?.port, readHomePort(), read(LAST_PORT)].find((name) => name && listed.some((p) => p.name === name));
    // The list can grow after the page opens (an admin's lakes in testing). The port is opened again only when a
    // better first choice has appeared and the angler has not picked one themselves; their answers are never reset.
    if (autoOpened.current !== null && (touched.current || !first || first === autoOpened.current)) return;
    if (first) {
      autoOpened.current = first;
      openPort(first);
      if (back && back.port === first) {
        setDate(back.date); setWindow(back.window as Window | null); setSky(back.sky as Sky | null); setWind(back.wind as "calm" | "breezy" | null);
        setMode(back.mode as "offshore" | "staging" | null); setTarget(back.target as Target | null); setDepthKind(back.depthKind); setDepthValue(back.depthValue);
        setWaterPoint(back.waterPoint as "near" | "mid" | "off" | null);
      }
      // An old address for the Conditions screen opens its replacement, the Weather screen's Forecast side.
      if (asked === first && new URLSearchParams(window.location.search).get("step") === "conditions") router.replace(weatherHref({ port: first, side: "forecast" }));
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
    if (!ready || portName || !homePort || !listed.some((p) => p.name === homePort)) return;
    // A port named in the address comes first. When it and the home port join the list together (an admin's lakes
    // in testing), the effect above opens it in this same pass, and this one must not open the home port over it.
    const asked = new URLSearchParams(window.location.search).get("port");
    if (asked && listed.some((p) => p.name === asked)) return;
    openPort(homePort);
  }, [ready, portName, homePort, listed, openPort]);
  /** Rods changed on Home: into the chosen setup, or a first setup, "My rods", which becomes the default. */
  const saveRods = (rows: RodRow[]) => {
    if (!boat) return;
    void mine.save(chosen
      ? { ...boat, setups: boat.setups.map((x, i) => (i === chosenIdx ? { ...x, rods: rows } : x)) }
      : { ...boat, setups: rows.length ? [...boat.setups, { id: null, name: setupTarget === "walleye" ? "Walleye rods" : "My rods", is_default: true, target: setupTarget, people_fishing: boat.people_fishing, rods: rows }] : boat.setups });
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
  const depthGiven = depthKind !== "none" && depthValue !== "" && depthNumber >= 0 && depthNumber <= (depthKind === "marks" ? 200 : 400);
  // With preferred targets and no fish picked, the server picks among the season's; the picker shows what it picked.
  // A walleye port is fished for walleye: the port decides, and the server holds to it.
  const sentTarget = setupTarget === "walleye" ? "walleye" as const : date ? pickedTarget ?? (prefs.length ? null : "auto" as const) : "chinook";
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
      ...(depthGiven && depthKind === "marks" && setupTarget === "walleye" ? { marks_depth_ft: depthNumber } : {}),
    },
  } : null), [portName, date, sentTarget, boat === null, JSON.stringify(rods), chosen?.name, JSON.stringify(prefs), isToday, window_, remembered, clarityAt, clarity, sky, wind, mode, lines, waterPoint, depthGiven, depthKind, depthNumber]);

  // The conditions brief (docs/AI-SUMMARIES.md). Before a setup there are no rules to cite.
  const [showAi] = useShowSummaries();
  const aiPlace = rec?.status === "ok" ? "setup" as const : "home" as const;
  const { data: ai, pending: aiPending, retry: aiRetry } = useSummaries(rec ? request : null, aiPlace, ["brief"], showAi);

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
    if (portName) write(clarityKey(portName), clarityToKeep(v, at));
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

  // The top bar's light: is today's data up to date? Live, or Stale once the readings, the depth source or the forecast stopped updating.
  const light = rec ? conditionsLight({
    is_today: rec.day.is_today, level: rec.conditions.temp_source_level, age_minutes: rec.conditions.age_minutes, stale_hours: rec.conditions.limits.stale_hours,
    model_stale_hours: rec.conditions.limits.model_stale_hours, surface_age_minutes: rec.conditions.surface_station?.age_minutes, forecast_stale: rec.conditions.forecast_panel.stale,
    newest_minutes: newestReadingMinutes(rec.conditions),
  }) : null;
  // "Live" only with a reading under an hour old; otherwise the light says how old the newest one is.
  const lightWords = rec && light === "aged" ? updatedWords(newestReadingMinutes(rec.conditions) ?? 0) : null;
  useEffect(() => { reportStatus("conditions", light, lightWords); return () => reportStatus("conditions", null); }, [light, lightWords]);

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
  // A walleye port asks one thing about depth: where the fish are marking (docs/LAKES-WALLEYE-SPEC.md, 12).
  const marksControl = (
    <label className="flex flex-col gap-1" data-marks-depth>
      <span className="text-ui">Depth of marks on sonar</span>
      <span className="text-small text-ink-2">In feet down. Lures run at the marks and just above them, never below.</span>
      <input type="number" inputMode="numeric" min={0} max={200} value={depthKind === "marks" ? depthValue : ""} aria-label="Depth of marks on sonar, in feet"
        onChange={(e) => { setDepthValue(e.target.value); setDepthKind(e.target.value === "" ? "none" : "marks"); }} className={inputClass} />
    </label>
  );
  const control = (f: Prefilled["field"] | "marks") =>
    f === "clarity" ? <Choice legend="Water clarity" value={clarity} onChange={answerClarity} options={clarityOptions(setupTarget)} />
    : f === "sky" ? <Choice legend="Sky" value={sky ?? (rec?.inputs.sky as Sky | null) ?? null} onChange={setSky} options={SKIES} />
    : f === "wind" ? <Choice legend="Wind" value={wind ?? (rec?.inputs.wind_calm == null ? null : rec.inputs.wind_calm ? "calm" : "breezy")} onChange={setWind} options={WINDS} />
    : f === "mode" ? <Choice legend="Where are you fishing" hint="In August some fish are still offshore and some are staging." value={mode} onChange={setMode} options={MODES} />
    : f === "time_window" ? <Choice legend="Time on the water" value={window_ ?? (isToday ? WINDOWS.find((w) => w.value === rec?.clock?.window)?.value ?? null : "first_light")} onChange={setWindow} options={WINDOWS} />
    : f === "marks" || (f === "depth" && setupTarget === "walleye") ? marksControl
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
  const portField = (value: string, onChange: (name: string) => void, lakeRows = false) => tabs.length ? (
    <PortPicker ports={listed} lakes={lakes} value={value || null} onPick={(p) => onChange(p.name)} home={boat?.default_port ?? homePort} onHome={(p) => setHomePort(p.name)} lastByLake={lastByLake} lakeRows={lakeRows} />
  ) : (
    <div className="flex flex-col gap-1">
      <div className="flex items-end gap-2">
        <label className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="wl-label">Port</span>
          <select data-port-select aria-label="Port" value={value} onChange={(e) => onChange(e.target.value)} className={`${inputClass} wl-glass-control`}>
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
    return screen(<SetupFlow ports={ports} lakes={lakes} startAt={flow} done={(name) => { setFlow(null); if (name !== portName) openPort(name); }} />);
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
                      <span className="font-medium">{p.field === "time_window" && clockTime && p.source !== "Your answer" ? `${rec.clock!.after_evening ? "After dark" : valueName(p.value)}, ${clockTime}` : nameOf(p.value)}{p.field === "water_point" ? `, ${rec.conditions.model?.points.find((x) => x.label === p.value)?.water_depth_ft ?? "?"} ft of water` : ""}</span>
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

  // ---- Home, before a port is known: the one screen with Get setup ----
  if (!portName) {
    if (!ready) return <LoadingLines label="Loading…" />;
    return screen(
      <form className="flex flex-1 flex-col gap-4" onSubmit={(e) => { e.preventDefault(); touched.current = true; openPort(picked); }}>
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
  const strip = dayStrip(today, 5);
  const inStrip = strip.some((d) => d.date === date);
  const agentWords = agentExplanation && agentExplanation.for === recKey ? agentExplanation.explanation : null;
  // "Now" unless the angler picked a window for today from the dock.
  const todayWord = window_ ? valueName(window_).toLowerCase() : "now";
  // Freshness, one rule everywhere (docs/MOBILE-POLISH.md, 1): when the app checked, then when the readings are from.
  const clockAt = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone }) : null);
  const checked = clockAt(rec?.day.checked_at), readingsFrom = clockAt(rec?.day.readings_at);
  // The questions in Waterline's groups, each its own panel. A group shows only when something in it is asked.
  const groups = ([
    { title: "Your trip", fields: ["mode"] }, { title: "On the water", fields: ["clarity", "sky", "wind"] }, { title: "Depth", fields: ["depth", "marks"] },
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
  const said = rec && !allPanels ? youSaid(rec.prefilled, nameOf, depthGiven ? `${depthNumber} ft` : null) : null;
  const edit = () => { setEditing(null); setStep("questions"); };
  // The angler's hours: the window's name and its hours on a chosen day, "Now" on today until they pick one.
  const hours = rec && (!isToday || window_) ? timeWindow(rec.conditions.time_window, rec.conditions.sunrise, rec.conditions.sunset) : null;
  const timeWord = isToday && !window_ ? "Now" : `${valueName(window_ ?? "first_light")}${hours ? ` ${timeRange(hours, timeZone)}` : ""}`;
  const pickPort = (name: string) => {
    touched.current = true;
    const to = listed.find((p) => p.name === name);
    if (to && tabs.length) {
      // The first move to another lake in a visit is said once (docs/LAKES-WALLEYE-SPEC.md, 2).
      const said = switchToast(lakeOf(listed, portName), to, lakes);
      if (said && firstSwitchThisVisit()) setLakeToast(said);
      // The port being left is the one last used on its lake: the lake drawer goes back to it (docs/LAKE-DRAWER.md, 2).
      const from = listed.find((p) => p.name === portName);
      if (from) recordLastPort(from);
      setLastByLake(recordLastPort(to));
    }
    setPortOpen(false);
    openPort(name);
    // Back to the top of the page, where the new port's name now is. The heading is drawn with the port's answer
    // (docs/HOME-POLISH.md, 2), so the focus waits for it.
    headingWanted.current = true;
  };
  // The data's freshness, in the top bar. Tapping it does what Refresh did.
  const fresh = rec ? freshness({ checked_at: rec.day.checked_at, readings_at: rec.day.readings_at, now: rec.conditions.now, stale_hours: rec.conditions.limits.stale_hours, is_today: rec.day.is_today }, timeZone) : null;
  const alerts = rec ? rec.conditions.forecast_panel.alerts : [];
  const stale = Boolean(fresh?.stale);
  const dateLine = tripDateLine({ date, today, updatedAt: rec?.day.checked_at ?? null, stale }, timeZone);
  const isHome = (boat?.default_port ?? homePort) === portName;
  const currentTab = tabs.find((t) => t.id === lakeOf(listed, portName)) ?? null;
  // A walleye port has one fish, so there is nothing to pick.
  const targetPicker = setupTarget === "walleye" ? null : <><TargetPicker value={target === "walleye" ? "chinook" : target} onChange={setTarget} /><TargetNote line={rec?.target_line} /></>;
  const reduced = reducedNow;
  const toReadings = () => document.querySelector("[data-ai-readings], [data-water-now]")?.scrollIntoView({ block: "start", behavior: reduced() ? "auto" : "smooth" });
  const briefHeading = `${isToday ? "Today" : new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" })} at ${portName}`;
  // The brief is its own card under the answer (docs/HOME-NAV.md), at a fixed height (docs/HOME-POLISH.md, 6), so nothing under it moves when it lands.
  const brief = showAi && rec ? <BriefBlock brief={ai?.brief ?? null} loading={aiPending} heading={briefHeading} timeZone={timeZone} onReadings={toReadings} readingsFrom={readingsFrom} onRetry={aiRetry} /> : null;
  const saveLine = mine.synced && !mine.signedIn && mine.device?.offered && !mine.device.save_line_dismissed ? (
    <div className="home-save-line" data-save-line>
      <button type="button" className="home-link -ml-2 inline-flex items-center" onClick={() => setFlow(4)}>Save your setup</button>
      <button type="button" className="home-link inline-flex items-center text-ink-3" aria-label="Dismiss Save your setup" onClick={mine.dismissSaveLine}>Dismiss</button>
    </div>
  ) : null;
  // The sheet the trip card opens (docs/HOME-H1C.md, 2): the port, the day, and on another day the angler's hours.
  const tripSheet = (
    <>
      {/* The day first, then the port (docs/PORT-PICKER-CALM.md): the day is the quick change, the port list the long one. */}
      <div className="home-strip" data-strip>{dayControls}</div>
      {portField(portName, pickPort, true)}
      {!isToday ? (
        <div className="flex flex-col gap-2">
          <button type="button" className="wl-chip wl-glass-control home-pill self-start" data-your-time onClick={() => { setPortOpen(false); setEditing("time_window"); setStep("questions"); }}>
            <span className="wl-ember-dot" aria-hidden="true" />Your time · {timeWord}
          </button>
          {statusText}
        </div>
      ) : <div className="sr-only">{statusText}</div>}
      {fresh ? (
        <button type="button" className="wl-btn wl-glass-control" data-refresh disabled={busy} onClick={() => void ask()}>
          <Clock aria-hidden="true" size={18} strokeWidth={2.5} />Refresh<span className="text-ink-2"> · {fresh.text}</span>
        </button>
      ) : null}
    </>
  );
  const startTrip = (
    <StartTripBlock boat={boat} target={setupTarget} picked={chosenIdx} onPick={setSetupIdx} rec={rec} onRods={saveRods} isToday={isToday} onToday={() => { setOtherDate(false); pickDate(today); }} />
  );
  const from = rec && !allPanels ? <FromRow said={said} onEdit={edit} label={changeLabel(rec.prefilled, QUESTION_NAME)} /> : null;
  // Go deeper's My boat row: the setup the spread is built from, by name and lines (docs/HOME-H1C.md, 6).
  const chosenRods = chosen ? totalRods(chosen.rods) : 0;
  const boatLine = spreadLine(chosen && chosenRods ? { name: chosen.name, isDefault: chosen.is_default, lines: chosenRods } : null).text;
  // Full conditions opens the Weather screen on Forecast, for this port and the day and hours chosen (docs/WEATHER-RADAR.md, 2).
  const openWeather = () => {
    if (!portName) return;
    try { sessionStorage.setItem(RETURN_KEY, homeSnapshot({ port: portName, date, window: window_, sky, wind, mode, target: pickedTarget, depthKind, depthValue, waterPoint }, new Date())); } catch { /* Back starts Home afresh */ }
    router.push(weatherHref({ port: portName, side: "forecast", date: isToday ? null : date, window: isToday ? null : window_ }));
  };
  const result = () => (rec && rec.status === "ok" ? (
    <Result
      rec={rec} explanation={agentWords ?? rec.explanation} writing={explaining && !agentWords}
      modeAnswered={mode !== null && rec.engine.month === 8}
      onConditions={openWeather}
      date={date} isToday={isToday} brief={brief} from={from} startTrip={startTrip} checked={checked} readingsFrom={readingsFrom} boatLine={boatLine} fishedFor={setupTarget} fish={targetPicker}
    />
  ) : null);
  return screen(
    <div className="home-top h1c">
      {/* 1. Where, when and what: one row opens the port and day sheet; the fish under it. */}
      {lakeToast ? <Toast onDone={() => setLakeToast(null)} className="wl-glass-panel pp-toast"><span data-lake-toast>{lakeToast}</span></Toast> : null}
      <TripCard port={portName} lake={currentTab?.name ?? null} home={isHome} dateLine={dateLine} stale={stale} open={portOpen} onOpen={() => setPortOpen(true)} onClose={() => setPortOpen(false)} sheet={tripSheet} />
      {/* Off the sheet, the status still reaches screen readers when the day changes. */}
      {portOpen ? null : <div className="sr-only">{statusText}</div>}

      {notices}
      {errorLine}
      {saveLine}
      {mine.told ? <p role="status" className="text-small text-ink-2">{mine.told}</p> : null}
      <p role="status" aria-live="polite" className="sr-only">{late.length ? `Added: ${late.map((f) => QUESTION_NAME[f]).join(", ")}` : ""}</p>

      {/* Each active alert, one row each, above the answer. */}
      {alerts.length ? <Stagger as="div" className="flex flex-col gap-3">{alerts.map((al) => <AdvisoryRow key={al.headline} alert={al} now={rec!.conditions.now} timeZone={rec!.conditions.forecast_panel.time_zone} />)}</Stagger> : null}

      {/* Questions still open sit above the answer, which waits for them. */}
      {/* Mounted with the first answer from the server, so questions that are open then are open at once: an opening
          drawn over the first second pushes Start a trip down the screen frame by frame (docs/HOME-POLISH.md, 2). */}
      {rec ? <Disclosure open={allPanels}><div className="flex flex-col gap-3">{questionPanels}</div></Disclosure> : null}
      {lateOnly ? <div className="m-row-add"><div className="flex flex-col gap-3">{panelsFor(groups.filter((g) => g.left > 0), false)}</div></div> : null}

      {/* 2 to 5. The answer card, Start a trip, On the water now, Go deeper. */}
      {result() ?? (
        <>
          {/* Before the first answer from the server nobody knows whether questions come first, so no card is drawn
              that they would push down: a holder a screen tall, then everything in its place at once. */}
          {rec ? (
            <AnswerShell rec={rec} date={date} isToday={isToday} fish={targetPicker}>
              <p className="h1c-pad text-ink-2 m-value">{`Answer ${rec.questions.length === 1 ? "the question" : "the questions"} above to see the setup.`}</p>
            </AnswerShell>
          ) : <LoadingLines label="Loading…" className="p-4 home-wait" />}
          {/* A trip can start before the questions are answered: the log then starts it without today's setups (DECISIONS, Dec 2026). */}
          {rec ? startTrip : null}
          {/* The brief under the answer it explains (docs/HOME-NAV.md). */}
          {brief}
          {/* Before a setup exists, the readings the brief was written from. */}
          {rec && rec.status !== "ok" ? <ReadingTiles rec={rec} onConditions={openWeather} /> : null}
          {/* My boat is always one tap away, before a setup exists too. */}
          {rec ? <GoDeeperBoat summary={boatLine} /> : null}
        </>
      )}
    </div>
  );
}
