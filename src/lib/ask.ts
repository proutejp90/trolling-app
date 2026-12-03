"use client";
/**
 * The ways into Ask Waypoint (docs/ASK-TERN.md, 4): the top bar's search icon and Home's "Ask about today" card both open
 * the one sheet. Home tells it which port is on screen; a tapped question opens it and asks at once.
 */
const OPEN = "tern:ask";
const RECENT = "tern.ask.recent";
let portOnScreen: string | null = null;

export interface AskOpen { question?: string; port?: string | null }

/** Opens the sheet; with a question, asks it straight away. */
export function openAsk(o: AskOpen = {}) { window.dispatchEvent(new CustomEvent<AskOpen>(OPEN, { detail: o })); }
export function onOpenAsk(fn: (o: AskOpen) => void): () => void {
  const h = (e: Event) => fn((e as CustomEvent<AskOpen>).detail ?? {});
  window.addEventListener(OPEN, h);
  return () => window.removeEventListener(OPEN, h);
}

/** Screens that own the foot of the page (the trip, Start a trip, first-time setup) hide the Ask Waypoint button while
 * they are up (docs/ASK-TERN.md, Ask Waypoint button). A count, so two such screens at once still hide it. */
const PILL = "tern:ask-pill";
let pillHiders = 0;
export function hideAskPill(): () => void {
  pillHiders += 1; window.dispatchEvent(new Event(PILL));
  return () => { pillHiders = Math.max(0, pillHiders - 1); window.dispatchEvent(new Event(PILL)); };
}
export const askPillHidden = () => pillHiders > 0;
export function onAskPill(fn: () => void): () => void { window.addEventListener(PILL, fn); return () => window.removeEventListener(PILL, fn); }

/**
 * Whether the Ask Waypoint pill shows after a scroll from `prev` to `next` (docs/MOBILE-POLISH.md, 5): it tucks away while
 * the angler scrolls down, so it stops covering links, and comes back on the way up and near the top. A few pixels'
 * jitter keeps it as it was. The sheet shows it again once scrolling stops (ask-sheet.tsx).
 */
export function pillAfterScroll(prev: number, next: number, shown: boolean): boolean {
  if (next < 80) return true;
  if (Math.abs(next - prev) < 6) return shown;
  return next < prev;
}

/** Home sets the port it shows; the sheet sends it when the question names none. */
export const setAskPort = (name: string | null) => { portOnScreen = name; };
export const askPort = () => portOnScreen;

/** The angler's last five questions, kept on this phone only. */
export function recentQuestions(): string[] {
  try { const v = JSON.parse(localStorage.getItem(RECENT) ?? "[]"); return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 5) : []; } catch { return []; }
}
export function rememberQuestion(q: string) {
  const t = q.trim();
  if (!t) return;
  try { localStorage.setItem(RECENT, JSON.stringify([t, ...recentQuestions().filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, 5))); } catch { /* private window */ }
}

/** The answer split into plain text and its emphasis phrases, in order, for the stronger style. */
export function emphasize(answer: string, emphasis: string[]): { text: string; strong: boolean }[] {
  const marks = emphasis.filter((e) => e && answer.includes(e)).sort((a, b) => b.length - a.length);
  const out: { text: string; strong: boolean }[] = [];
  let rest = answer;
  while (rest) {
    let at = -1, hit = "";
    for (const m of marks) { const i = rest.indexOf(m); if (i >= 0 && (at < 0 || i < at)) { at = i; hit = m; } }
    if (at < 0) { out.push({ text: rest, strong: false }); break; }
    if (at > 0) out.push({ text: rest.slice(0, at), strong: false });
    out.push({ text: hit, strong: true });
    rest = rest.slice(at + hit.length);
  }
  return out;
}

/** The first question on Home's card, built from the top setup's lure type: "Why spoons today?". */
export function whyQuestion(typeName: string | null): string {
  if (!typeName) return "Why this setup today?";
  const n = typeName.toLowerCase();
  const plural = /s$/.test(n) ? n : n === "flasher and fly" ? "flashers and flies" : `${n}s`;
  return `Why ${plural} today?`;
}
