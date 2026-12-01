"use client";
/**
 * The browser's speech recognition, wrapped (docs/VOICE-AND-RECAP.md, "How it works" 1). Only text ever comes back:
 * the app never records or keeps audio, and makes no use of MediaRecorder.
 *
 * Where the browser offers it (Chrome 139 and later, once its language pack is installed), recognition runs on the
 * phone with no signal: `processLocally`. Elsewhere the browser's own service turns speech into text, which needs a
 * signal and sends the sound to that service (Google for Chrome, Apple for Safari). Hands-free listening is offered
 * only where recognition runs on the phone, so nothing said without the wake phrase ever leaves it.
 *
 * Tests replace the engine with `window.__fathomSpeech`.
 */

export interface Recognizer { start(): void; stop(): void; abort(): void }
export interface RecognizerOptions { continuous: boolean; onDevice: boolean; onText: (text: string) => void; onEnd: () => void; onError: (kind: string) => void }
export type OnDevice = "available" | "downloadable" | "unavailable";

interface SpeechResultEvent { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }
interface NativeRecognition {
  lang: string; continuous: boolean; interimResults: boolean; processLocally?: boolean;
  onresult: ((e: SpeechResultEvent) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null;
  start(): void; stop(): void; abort(): void;
}
interface NativeCtor { new (): NativeRecognition; available?: (o: { langs: string[]; processLocally: boolean }) => Promise<string>; install?: (o: { langs: string[]; processLocally: boolean }) => Promise<boolean> }
interface Fake { create(o: RecognizerOptions): Recognizer; onDevice?: OnDevice }

const LANG = "en-US";
const fake = (): Fake | null => (typeof window !== "undefined" ? ((window as unknown as { __fathomSpeech?: Fake }).__fathomSpeech ?? null) : null);
const native = (): NativeCtor | null => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: NativeCtor; webkitSpeechRecognition?: NativeCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

/** Whether this browser can turn speech into text at all. */
export const speechSupported = () => Boolean(fake() ?? native());

/** Whether recognition can run on the phone itself, with no signal and nothing sent away. */
export async function onDeviceSpeech(): Promise<OnDevice> {
  const f = fake();
  if (f) return f.onDevice ?? "unavailable";
  const ctor = native();
  if (!ctor?.available) return "unavailable";
  try {
    const got = await ctor.available({ langs: [LANG], processLocally: true });
    return got === "available" ? "available" : got === "downloadable" || got === "downloading" ? "downloadable" : "unavailable";
  } catch { return "unavailable"; }
}

/** Downloads the language pack so recognition can run on the phone. Needs a tap and a signal, once. */
export async function installOnDevice(): Promise<boolean> {
  const ctor = native();
  if (!ctor?.install) return false;
  try { return await ctor.install({ langs: [LANG], processLocally: true }); } catch { return false; }
}

export function recognizer(o: RecognizerOptions): Recognizer | null {
  const f = fake();
  if (f) return f.create(o);
  const ctor = native();
  if (!ctor) return null;
  const r = new ctor();
  r.lang = LANG;
  r.continuous = o.continuous;
  r.interimResults = false;
  if (o.onDevice && "processLocally" in r) r.processLocally = true;
  r.onresult = (e) => {
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const res = e.results[i]!;
      if (res.isFinal) o.onText(res[0].transcript.trim());
    }
  };
  r.onend = () => o.onEnd();
  r.onerror = (e) => o.onError(e.error);
  return r;
}

/** A short spoken confirmation, so the angler need not look. Speech synthesis works offline on phones. */
export function sayAloud(text: string) {
  try {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = LANG; u.rate = 1.1;
    window.speechSynthesis.speak(u);
  } catch { /* no voice on this phone: the line on screen still says it */ }
}

/** Two short tones: saved (rising) or needs a look (low). */
export function chime(kind: "saved" | "attention") {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const notes = kind === "saved" ? [660, 880] : [330, 330];
    notes.forEach((hz, i) => {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.frequency.value = hz;
      gain.gain.setValueAtTime(0.12, ctx.currentTime + i * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.12 + 0.11);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.12);
      osc.stop(ctx.currentTime + i * 0.12 + 0.12);
    });
    setTimeout(() => void ctx.close(), 600);
  } catch { /* sound is a nicety */ }
}
