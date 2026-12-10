"use client";
/**
 * Logging by voice on an active trip (docs/VOICE-AND-RECAP.md, part 1). Hold Talk, or say "Hey Waypoint" when
 * hands-free is on, and say what happened. The phone parses the short commands itself; anything else goes to the
 * server when there is a signal, and waits on the phone when there is not. Every action lands on the same queue as
 * a tap, with a one-line confirmation, a spoken one, and an Undo for 30 seconds. Tapping still does everything.
 */
import { haptic } from "@/components/ui/motion";
import { Mic, MicOff } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Catalog } from "@/lib/log-store";
import { accessToken } from "@/lib/supabase";
import { UNDO_SECONDS, type LogState, type PendingVoice, type Position, type TripState } from "@/lib/trip";
import { setupLine, tripTarget } from "@/lib/trip-view";
import { applyHeld, applyVoice, doubts, holdForLater, undoVoice, type Applied, type VoiceEntry } from "@/lib/voice/apply";
import { parseDevice, stripWake } from "@/lib/voice/parse";
import { chime, installOnDevice, onDeviceSpeech, recognizer, sayAloud, speechSupported, type OnDevice, type Recognizer } from "@/lib/voice/speech";
import type { Parsed } from "@/lib/voice/types";

type Apply = (step: (s: LogState) => LogState) => void;
const newId = () => crypto.randomUUID();
const stamp = () => new Date().toISOString();
const HANDS_FREE_KEY = "fathom-hands-free", TALK_USED_KEY = "fathom-talk-used";
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode: asked again next time */ } };

type ModelReply = Parsed & { parser?: string };
interface Result { said: string; problems: string[]; at: number; undoable: boolean }

async function askModel(trip: TripState, text: string, catalog: Catalog | null): Promise<ModelReply | "later" | "refused"> {
  const token = await accessToken().catch(() => null);
  if (!token) return "later";
  try {
    const res = await fetch("/api/voice/parse", {
      method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ trip_id: trip.id, text, lines: trip.lines.filter((l) => !l.off).map((l) => l.name), in_water: trip.lines.filter((l) => l.current).map((l) => ({ line: l.name, lure: setupLine(l.current!, catalog).slice(0, 120) })) }),
    });
    // The trip has not reached the server yet: read it once it has.
    if (res.status === 404) return "later";
    if (!res.ok) return res.status >= 500 ? "later" : "refused";
    return (await res.json()) as ModelReply;
  } catch { return "later"; }
}

/**
 * Talk, pinned to the bottom of the trip (docs/LOG-SCREENS.md, 2.6, T2): a round mic sitting half above the bar with
 * "Hold to talk" under it, "Hey Waypoint: Off/On" to its left and the sync word (`dock`) to its right. What it hears and does
 * is unchanged; its questions and what it understood show above the bar.
 */
export function VoicePanel({ trip, catalog, apply, position, dock, slot }: { trip: TripState; catalog: Catalog | null; apply: Apply; position: React.RefObject<{ where: Position; speed: number | null } | null>; dock?: React.ReactNode; slot?: HTMLElement | null }) {
  const [listening, setListening] = useState(false);
  const [working, setWorking] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [choose, setChoose] = useState<{ parsed: Parsed; entry: VoiceEntry } | null>(null);
  const [doubt, setDoubt] = useState<{ parsed: Parsed; entry: VoiceEntry; message: string } | null>(null);
  const [handsFree, setHandsFree] = useState<"on" | "off" | null>(null);
  // Whether recognition runs on this phone: unknown (null) until voice is first used. Asking the browser can be
  // costly, and some builds fail on it, so it is asked only when the angler reaches for voice.
  const [onDevice, setOnDevice] = useState<OnDevice | null>(null);
  const [checking, setChecking] = useState(false);
  const [used, setUsed] = useState(true);
  const [now, setNow] = useState(Date.now());
  const talk = useRef<Recognizer | null>(null);
  const ears = useRef<Recognizer | null>(null);
  const heard = useRef<string[]>([]);
  const supported = speechSupported();

  useEffect(() => {
    const saved = read(HANDS_FREE_KEY) as "on" | "off" | null;
    setHandsFree(saved);
    setUsed(read(TALK_USED_KEY) === "yes");
    // Hands-free was turned on, on this phone, before: check that it can still listen on its own, then listen.
    if (saved === "on") void onDeviceSpeech().then(setOnDevice);
  }, []);
  const knowOnDevice = async () => { if (onDevice) return onDevice; const got = await onDeviceSpeech(); setOnDevice(got); return got; };
  // The Undo countdown.
  useEffect(() => {
    if (!result?.undoable) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [result]);

  const where = () => position.current?.where ?? null;
  const ctx = { linesNames: trip.lines.filter((l) => !l.off).map((l) => l.name), down: trip.lines.filter((l) => l.current).map((l) => l.name) };

  const commit = useCallback((parsed: Parsed, entry: VoiceEntry) => {
    let out: Applied | null = null;
    apply((s) => { out = applyVoice(s, entry, parsed, { at: entry.spoken_at, where: where(), newId, catalog }); return out.state; });
    const r = out as Applied | null;
    if (!r) return;
    const said = [r.said, ...r.problems].filter(Boolean).join(". ");
    setResult({ said: r.said, problems: r.problems, at: Date.now(), undoable: r.status !== "kept_as_note" && !r.problems.length });
    setNow(Date.now());
    // A catch logged by voice gets the same short vibration as the Landed button.
    if (!r.problems.length && parsed.actions.some((a) => a.intent === "outcome" && a.landed)) haptic("catch");
    sayAloud(said || "Saved");
    chime(r.problems.length || r.status === "needs_fix" ? "attention" : "saved");
  }, [apply, catalog]);

  /** After the line question and the range question, the actions are saved. */
  const proceed = useCallback((parsed: Parsed, entry: VoiceEntry) => {
    if (parsed.unsure.length) { setChoose({ parsed, entry }); sayAloud(`Which line? ${parsed.unsure[0]!.options.join(" or ")}?`); chime("attention"); return; }
    const d = doubts({ trip, outbox: [], refused: [] } as LogState, parsed, tripTarget(catalog, trip.port));
    const fatal = d.find((x) => x.fatal);
    if (fatal) { setResult({ said: "", problems: [fatal.message], at: Date.now(), undoable: false }); sayAloud(fatal.message); chime("attention"); return; }
    if (d.length) { setDoubt({ parsed, entry, message: d[0]!.message }); sayAloud(d[0]!.message); chime("attention"); return; }
    commit(parsed, entry);
  }, [trip, catalog, commit]);

  const handle = useCallback(async (text: string) => {
    if (!text.trim()) return;
    setChoose(null); setDoubt(null);
    const entry: VoiceEntry = { id: newId(), text: text.trim().slice(0, 1000), spoken_at: stamp(), parser: "device" };
    const local = parseDevice(entry.text, { lines: ctx.linesNames, down: ctx.down, target: tripTarget(catalog, trip.port) });
    if (!local.rest) { proceed(local, entry); return; }
    // The phone could not place it: the model reads it now if there is a signal, or later if not.
    if (navigator.onLine) {
      setWorking(true);
      const reply = await askModel(trip, entry.text, catalog);
      setWorking(false);
      if (reply !== "later") {
        const parsed: Parsed = reply === "refused" ? { actions: [], unsure: [], rest: entry.text } : { actions: reply.actions, unsure: reply.unsure, rest: reply.rest };
        proceed(parsed, { ...entry, parser: "model" });
        return;
      }
    }
    apply((s) => holdForLater(s, { id: entry.id, text: entry.text, spoken_at: entry.spoken_at, where: where() }));
    const said = "Saved. It will be read when you have a signal";
    setResult({ said, problems: [], at: Date.now(), undoable: false });
    sayAloud(said); chime("saved");
  }, [trip, catalog, apply, proceed]);

  // ---- Hands-free: listening for "Hey Waypoint" during the trip, only where recognition runs on the phone ----
  const listenForWake = handsFree === "on" && onDevice === "available";
  useEffect(() => {
    if (!listenForWake) return;
    let stopped = false;
    const begin = () => {
      if (stopped) return;
      ears.current = recognizer({
        continuous: true, onDevice: true,
        // Words without the wake phrase are dropped here and never kept.
        onText: (t) => { const said = stripWake(t); if (said) void handle(said); },
        onEnd: () => { if (!stopped) setTimeout(begin, 300); },
        onError: () => { /* restarted by onEnd */ },
      });
      ears.current?.start();
    };
    begin();
    return () => { stopped = true; ears.current?.abort(); ears.current = null; };
  }, [listenForWake, handle]);

  // ---- Hold to talk ----
  const startTalk = async () => {
    if (listening || !supported) return;
    const local = await knowOnDevice();
    if (!navigator.onLine && local !== "available") {
      setResult({ said: "", problems: ["Talk needs a signal on this phone. Fish on and the buttons still work."], at: Date.now(), undoable: false });
      return;
    }
    ears.current?.abort();
    heard.current = [];
    if (!used) { write(TALK_USED_KEY, "yes"); setUsed(true); }
    talk.current = recognizer({
      continuous: true, onDevice: local === "available",
      onText: (t) => heard.current.push(t),
      onEnd: () => { setListening(false); const text = heard.current.join(" ").trim(); heard.current = []; if (text) void handle(text); },
      onError: (kind) => { setListening(false); if (kind === "not-allowed") setResult({ said: "", problems: ["The microphone isn't allowed for this site. Tapping still does everything."], at: Date.now(), undoable: false }); },
    });
    talk.current?.start();
    haptic("voice");
    setListening(true);
  };
  const stopTalk = () => { if (listening) talk.current?.stop(); };

  const left = result ? UNDO_SECONDS - Math.floor((now - result.at) / 1000) : 0;
  const answerHandsFree = (v: "on" | "off") => { write(HANDS_FREE_KEY, v); setHandsFree(v); };

  const flipHandsFree = async () => {
    if (handsFree === "on") { answerHandsFree("off"); return; }
    setChecking(true); const got = await knowOnDevice(); setChecking(false);
    if (got === "available") answerHandsFree("on"); else setHandsFree(null);
  };
  if (!supported) {
    const bar = dock ? <div className="lg-talkbar" data-talkbar><span /><span /><span className="lg-talk-right">{dock}</span></div> : null;
    return bar && slot ? createPortal(bar, slot) : bar;
  }
  // The first-time words and the hands-free question sit in the page; what needs an answer now, what was understood,
  // and the bar itself are pinned to the bottom (`slot`).
  const pinnedPart = (
    <div className="lg-voice" data-voice-pinned>
      {choose ? (
        <div className="voice-ask m-hint" role="group" aria-labelledby="voice-which" data-voice-choose>
          <p id="voice-which" className="font-semibold text-ink">Which line?</p>
          <div className="voice-buttons">
            {choose.parsed.unsure[0]!.options.map((o) => (
              <button key={o} type="button" className="wl-btn wl-glass-control voice-choice" onClick={() => {
                const u = choose.parsed.unsure[0]!;
                const actions = choose.parsed.actions.map((a, k) => (k === u.action ? { ...a, line: o } : a));
                setChoose(null);
                proceed({ ...choose.parsed, actions, unsure: choose.parsed.unsure.slice(1) }, choose.entry);
              }}>{o}</button>
            ))}
          </div>
          <button type="button" className="voice-link" onClick={() => setChoose(null)}>Cancel, save nothing</button>
        </div>
      ) : null}
      {doubt ? (
        <div className="voice-ask m-hint" role="group" aria-labelledby="voice-doubt" data-voice-doubt>
          <p id="voice-doubt" className="text-ink">{doubt.message}</p>
          <div className="voice-buttons">
            <button type="button" className="wl-btn wl-glass-control" onClick={() => setDoubt(null)}>Cancel</button>
            <button type="button" className="wl-btn wl-glass-control" onClick={() => { const d = doubt; setDoubt(null); commit(d.parsed, d.entry); }}>Save anyway</button>
          </div>
        </div>
      ) : null}
      {result ? (
        // What was understood: each part fades in, --stagger apart (Parsed result).
        <div key={result.at} className="voice-result m-stagger" data-voice-result>
          {result.said ? <p role="status" className="font-semibold text-ink" data-voice-said>{result.said}</p> : null}
          {result.problems.map((p) => <p key={p} role="alert" className="text-small text-alert">{p}</p>)}
          {result.undoable && left > 0 ? <button type="button" className="wl-btn wl-glass-control" onClick={() => {
            let undone = false;
            apply((s) => { const next = undoVoice(s, stamp()); undone = next !== s; return next; });
            const said = undone ? "Undone" : "Can't undo: the trip has changed since";
            setResult({ said, problems: [], at: Date.now(), undoable: false }); sayAloud(said);
          }}>Undo ({left} s)</button> : null}
        </div>
      ) : null}
      <div className="lg-talkbar" data-talkbar>
        <button type="button" className="lg-talk-side" aria-pressed={handsFree === "on"} disabled={checking} onClick={() => void flipHandsFree()}>Hey Waypoint: {handsFree === "on" ? "On" : "Off"}</button>
        <div className="lg-talk-mid">
      <button type="button" className="voice-talk lg-mic m-mic" aria-pressed={listening} data-talk
        onPointerDown={(e) => { e.preventDefault(); void startTalk(); }} onPointerUp={stopTalk} onPointerLeave={stopTalk} onPointerCancel={stopTalk}
        onKeyDown={(e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); void startTalk(); } }} onKeyUp={(e) => { if (e.key === " " || e.key === "Enter") stopTalk(); }}
        onContextMenu={(e) => e.preventDefault()}>
        {/* Listening: the button fills and a ring appears around it (Voice, Idle to listening). */}
        <span className="lg-mic-disc">{listening ? <span className="voice-ring m-ring m-value" aria-hidden="true" /> : null}<Mic size={24} strokeWidth={2.5} aria-hidden="true" /></span>
        <span key={listening ? "on" : working ? "reading" : "idle"} className="lg-mic-word m-value" data-idle={listening || working ? undefined : ""}>{listening ? "Listening… let go to save" : working ? "Reading that…" : "Hold to talk"}</span>
      </button>
        </div>
        <span className="lg-talk-right">{dock}</span>
      </div>    </div>
  );
  return (
    <>
      {!used || listenForWake || handsFree === null ? <section className="voice-panel" aria-label="Voice" data-voice>
      {!used ? <p className="text-small text-ink-2" data-mic-why>Hold Talk and say what happened. The microphone is used only while you hold it, to turn your words into text. No audio is kept.</p> : null}
      {listenForWake ? (
        <p className="voice-ears" role="status" data-listening><span className="voice-dot" aria-hidden="true" />Listening for “Hey Waypoint”
          <button type="button" className="voice-link" onClick={() => answerHandsFree("off")}><MicOff size={16} strokeWidth={2.5} aria-hidden="true" />Stop</button></p>
      ) : null}
      {handsFree === null ? (
        <div className="voice-ask" role="group" aria-labelledby="hands-free-q" data-hands-free-ask>
          <p id="hands-free-q" className="font-semibold text-ink">Listen for “Hey Waypoint” during trips?</p>
          {onDevice === null || onDevice === "available" ? (
            <>
              <p className="text-small text-ink-2">Then you can log without touching the phone: “Hey Waypoint, fish on, port rigger.” It listens only while a trip is on, and only on phones that turn speech into text on their own. Words said without “Hey Waypoint” are ignored and not kept. Others on the boat may be heard too.</p>
              <div className="voice-buttons">
                <button type="button" className="wl-btn wl-glass-control" onClick={() => answerHandsFree("off")}>No</button>
                <button type="button" className="wl-btn wl-glass-control" disabled={checking} onClick={async () => { setChecking(true); const got = await knowOnDevice(); setChecking(false); if (got === "available") answerHandsFree("on"); }}>{checking ? "Checking this phone…" : "Yes, listen"}</button>
              </div>
            </>
          ) : onDevice === "downloadable" ? (
            <>
              <p className="text-small text-ink-2">This phone can listen on its own once it downloads its speech pack. Without it, hands-free would send everything the microphone hears away to be turned into text, so it stays off.</p>
              <div className="voice-buttons"><button type="button" className="wl-btn wl-glass-control" onClick={() => answerHandsFree("off")}>Not now</button><button type="button" className="wl-btn wl-glass-control" onClick={() => void installOnDevice().then(() => onDeviceSpeech()).then((got) => { setOnDevice(got); if (got === "available") answerHandsFree("on"); })}>Download</button></div>
            </>
          ) : (
            <>
              <p className="text-small text-ink-2">This browser can only turn speech into text by sending the sound away, so hands-free listening stays off: it would send everything the microphone hears. Hold to talk works.</p>
              <div className="voice-buttons"><button type="button" className="wl-btn wl-glass-control" onClick={() => answerHandsFree("off")}>OK</button></div>
            </>
          )}
        </div>
      ) : null}
      </section> : null}
      {slot ? createPortal(pinnedPart, slot) : pinnedPart}
    </>
  );
}

/**
 * Sentences held with no signal, read when it comes back, one at a time, at the time they were said. Runs on the
 * log's home screen, so a sentence is read even after its trip has ended; then it is kept as a note on that trip.
 */
export function useHeldVoice(state: LogState | null, apply: Apply, catalog: Catalog | null) {
  const pending: PendingVoice[] = state?.voicePending ?? [];
  const trip = state?.trip ?? null;
  const reading = useRef(false);
  useEffect(() => {
    const go = async () => {
      if (reading.current || !pending.length || !navigator.onLine) return;
      reading.current = true;
      try {
        const p = pending[0]!;
        const running = trip && trip.id === p.trip_id && !trip.ended_at ? trip : null;
        let parsed: Parsed = { actions: [], unsure: [], rest: p.text };
        if (running) {
          const reply = await askModel(running, p.text, catalog);
          if (reply === "later") return;
          if (reply !== "refused") parsed = { actions: reply.actions, unsure: reply.unsure, rest: reply.rest };
        }
        apply((s) => applyHeld(s, p.id, parsed, { newId, catalog }).state);
      } finally { reading.current = false; }
    };
    void go();
    const online = () => void go();
    window.addEventListener("online", online);
    const t = setInterval(() => void go(), 20_000);
    return () => { window.removeEventListener("online", online); clearInterval(t); };
  }, [pending, trip, catalog, apply]);
}
