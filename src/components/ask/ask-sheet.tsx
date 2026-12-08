"use client";
/**
 * Ask Waypoint (docs/ASK-TERN.md, 4): the top bar's search icon and the sheet it opens. The answer is laid out as the
 * owner's Y3 artboard: the answer and its source, then numbered cards, then the shared-catches footer, missing notes
 * and follow-ups. Every word and number comes from /api/ask; the cards are built on the server from the lookups.
 */
import { ChevronRight, Mic, Search, Sparkles, ThumbsDown, ThumbsUp, TriangleAlert, X, ArrowUp, Loader2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { AskAnswer } from "@/server/ask/ask";
import type { AskCard } from "@/server/ask/answer";
import { Sheet } from "@/components/ui/motion";
import { deviceId } from "@/components/quiz/summaries";
import { askPillHidden, askPort, emphasize, hideAskPill, onAskPill, onOpenAsk, openAsk, pillAfterScroll, recentQuestions, rememberQuestion } from "@/lib/ask";
import { readHomePort } from "@/lib/home-port";
import { recognizer, speechSupported, type Recognizer } from "@/lib/voice/speech";

async function token(): Promise<string | null> {
  try { const { accessToken } = await import("@/lib/supabase"); return await accessToken(); } catch { return null; }
}
const timeZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined; } catch { return undefined; } };

/** Whether this browser can hear a question, read after the first render so the server and phone agree. */
function useSpeech() {
  const [ok, setOk] = useState(false);
  useEffect(() => setOk(speechSupported()), []);
  return ok;
}

/** The search icon in the top bar, and the sheet. Lume while the sheet is open. On the phone the icon is hidden and
 * the Ask Waypoint button at the foot of the screen opens the sheet instead; the sheet still lives here. */
export function AskButton() {
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState<string | null>(null);
  useEffect(() => onOpenAsk((o) => { setOpen(true); setAsking(o.question ?? null); }), []);
  // The Ask Waypoint button steps aside while the sheet is open.
  useEffect(() => (open ? hideAskPill() : undefined), [open]);
  return (
    <>
      <button type="button" aria-label="Ask Waypoint" title="Ask Waypoint" aria-expanded={open} data-ask-open={open ? "" : undefined} className="appbar-icon ask-icon" onClick={() => { setAsking(null); setOpen(true); }}>
        <Search size={20} strokeWidth={2.5} aria-hidden />
      </button>
      <AskSheet open={open} first={asking} onClose={() => setOpen(false)} />
    </>
  );
}

/** A screen that owns the foot of the page hides the Ask Waypoint button while it is mounted. */
export function useHideAskPill() { useEffect(() => hideAskPill(), []); }

/** The Ask Waypoint button pinned to the foot of the phone screens (docs/ASK-TERN.md, Ask Waypoint button (N4)). Glass, not
 * lume, so each screen keeps its one lume button. Hidden from 1024px, where the top bar icon is the way in. */
export function AskPill() {
  const [hidden, setHidden] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); const sync = () => setHidden(askPillHidden()); sync(); return onAskPill(sync); }, []);
  useEffect(() => {
    const el = document.documentElement;
    if (hidden || !mounted) delete el.dataset.askPill; else el.dataset.askPill = "";
    return () => { delete el.dataset.askPill; };
  }, [hidden, mounted]);
  // Tucked away while scrolling down, back on the way up, near the top, and once scrolling stops (docs/MOBILE-POLISH.md, 5).
  const [shown, setShown] = useState(true);
  useEffect(() => {
    if (hidden || !mounted) return;
    let last = window.scrollY, rest = 0;
    const onScroll = () => {
      const y = window.scrollY, prev = last;
      last = y;
      setShown((was) => pillAfterScroll(prev, y, was));
      window.clearTimeout(rest);
      rest = window.setTimeout(() => setShown(true), 1200);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { window.removeEventListener("scroll", onScroll); window.clearTimeout(rest); };
  }, [hidden, mounted]);
  if (hidden || !mounted) return null;
  // On the body, so a page transition's transform can't become the button's containing block.
  // Tucked, it stays in the page for keyboard users: focusing it brings it back.
  return createPortal(
    <button type="button" className="ask-pill" data-tucked={shown ? undefined : ""} aria-haspopup="dialog" onFocus={() => setShown(true)} onClick={() => openAsk()}>
      <Sparkles size={18} strokeWidth={2.5} aria-hidden /> Ask Waypoint
    </button>,
    document.body,
  );
}

type State = { kind: "empty" } | { kind: "loading"; question: string } | { kind: "answer"; a: AskAnswer } | { kind: "error"; question: string; message: string };

function AskSheet({ open, first, onClose }: { open: boolean; first: string | null; onClose: () => void }) {
  const [text, setText] = useState("");
  const [state, setState] = useState<State>({ kind: "empty" });
  const [recent, setRecent] = useState<string[]>([]);
  const [listening, setListening] = useState(false);
  const rec = useRef<Recognizer | null>(null);
  const seq = useRef(0);
  const home = typeof window === "undefined" ? null : readHomePort();
  const mic = useSpeech();

  const ask = useCallback(async (q: string) => {
    const question = q.trim().slice(0, 300);
    if (!question) return;
    const n = ++seq.current;
    setText(question);
    setState({ kind: "loading", question });
    rememberQuestion(question);
    try {
      const t = await token();
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) },
        body: JSON.stringify({ question, port: askPort() ?? readHomePort() ?? undefined, time_zone: timeZone(), device_id: t ? undefined : deviceId() }),
      });
      const body = await res.json().catch(() => null);
      if (n !== seq.current) return;
      if (!res.ok || !body) setState({ kind: "error", question, message: body?.error ?? "Couldn't answer that. Try again." });
      else setState({ kind: "answer", a: body as AskAnswer });
    } catch {
      if (n === seq.current) setState({ kind: "error", question, message: "No signal. Try again when you have one." });
    }
  }, []);

  useEffect(() => {
    if (!open) { rec.current?.abort(); setListening(false); return; }
    setRecent(recentQuestions());
    if (first) void ask(first); else { setText(""); setState({ kind: "empty" }); }
  }, [open, first, ask]);

  const listen = () => {
    if (listening) { rec.current?.stop(); return; }
    const r = recognizer({ continuous: false, onDevice: false, onText: (said) => { setText(said); void ask(said); }, onEnd: () => setListening(false), onError: () => setListening(false) });
    if (!r) return;
    rec.current = r; setListening(true); r.start();
  };

  const port = home ?? "Ludington";
  const examples = [`What's working out of ${port}?`, "Where's the break today?", "Is it fishable Saturday?", "What worked for me in August?"];

  return (
    <Sheet open={open} onClose={onClose} className="lg-sheet ask-sheet" aria-label="Ask Waypoint">
      <div className="lg-sheet-in ask-in">
        <div className="lg-sheet-top" data-sheet-handle><span className="lg-grab" aria-hidden="true" /></div>
        <div className="ask-head">
          <h2 className="ask-title">Ask Waypoint</h2>
          <button type="button" className="ask-close" aria-label="Close" onClick={onClose}><X size={20} strokeWidth={2.5} aria-hidden /></button>
        </div>
        <form className="ask-box" role="search" onSubmit={(e) => { e.preventDefault(); void ask(text); }}>
          <Search size={18} strokeWidth={2.5} aria-hidden className="ask-box-icon" />
          <input className="ask-input" value={text} onChange={(e) => setText(e.target.value)} maxLength={300} enterKeyHint="search" aria-label="Your question" placeholder="Ask about the water or your log" />
          {text.trim() ? (
            <button type="submit" className="ask-send" aria-label="Ask"><ArrowUp size={20} strokeWidth={2.5} aria-hidden /></button>
          ) : mic ? (
            <button type="button" className="ask-mic" aria-label={listening ? "Stop listening" : "Ask by voice"} aria-pressed={listening} onClick={listen}><Mic size={20} strokeWidth={2.5} aria-hidden /></button>
          ) : <span />}
        </form>
        {listening ? <p role="status" className="ask-note">Listening…</p> : null}

        <div className="ask-body" aria-live="polite" aria-busy={state.kind === "loading"}>
          {state.kind === "empty" ? (
            <>
              <p className="ask-label">Try asking</p>
              <div className="ask-tries">{examples.map((q) => <button key={q} type="button" className="ask-try" onClick={() => ask(q)}>{q}</button>)}</div>
              {recent.length ? (
                <>
                  <p className="ask-label">Your last questions</p>
                  <div className="ask-recent">{recent.map((q) => <button key={q} type="button" className="ask-row" onClick={() => ask(q)}>{q}</button>)}</div>
                </>
              ) : null}
            </>
          ) : state.kind === "loading" ? <Skeleton /> : state.kind === "error" ? (
            <div role="alert" className="ask-error"><p>{state.message}</p><button type="button" className="ask-row" onClick={() => ask(state.question)}>Try again</button></div>
          ) : <Answer a={state.a} onAsk={ask} />}
        </div>
      </div>
    </Sheet>
  );
}

function Skeleton() {
  return (
    <div className="ask-skeleton" data-ask-skeleton aria-label="Looking it up">
      <span className="m-skeleton" style={{ height: 12, width: "20%" }} />
      <span className="m-skeleton" style={{ height: 28, width: "100%" }} />
      <span className="m-skeleton" style={{ height: 28, width: "70%" }} />
      <span className="m-skeleton" style={{ height: 160, width: "100%", borderRadius: 16 }} />
      <span className="m-skeleton" style={{ height: 96, width: "100%", borderRadius: 16 }} />
    </div>
  );
}

function Answer({ a, onAsk }: { a: AskAnswer; onAsk: (q: string) => void }) {
  if (a.sign_in) return <div className="ask-answer"><p className="ask-text">{a.answer}</p><Link href="/log" className="ask-row">Sign in</Link></div>;
  return (
    <div className="ask-answer" data-ask-answer>
      <section aria-label="Answer">
        <p className="ask-label ask-label-spark"><Sparkles size={14} strokeWidth={2.5} aria-hidden /> Answer</p>
        <p className="ask-text">{emphasize(a.answer, a.emphasis).map((p, i) => p.strong ? <strong key={i}>{p.text}</strong> : <span key={i}>{p.text}</span>)}</p>
        <div className="ask-source">
          <span>{a.source_line}</span>
          {a.id ? <Thumbs id={a.id} /> : null}
        </div>
      </section>
      {a.cards.map((c, i) => <Card key={`${c.kind}-${i}`} n={i + 1} card={c} />)}
      {a.footer ? <p className="ask-footer"><TriangleAlert size={16} strokeWidth={2.5} aria-hidden /> {a.footer}</p> : null}
      {/* A note the answer already says is not said twice. */}
      {a.missing.filter((m) => !a.answer.includes(m)).map((m) => <p key={m} className="ask-note">{m}</p>)}
      {a.followups.length ? (
        <div className="ask-follow">{a.followups.slice(0, 3).map((q) => <button key={q} type="button" className="ask-row" onClick={() => onAsk(q)}>{q}</button>)}</div>
      ) : null}
    </div>
  );
}

function Thumbs({ id }: { id: string }) {
  const [v, setV] = useState<"up" | "down" | null>(null);
  const send = async (f: "up" | "down") => {
    const next = v === f ? null : f;
    setV(next);
    const t = await token();
    void fetch("/api/ask/feedback", { method: "POST", headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) }, body: JSON.stringify({ id, feedback: next, device_id: t ? undefined : deviceId() }) }).catch(() => {});
  };
  return (
    <span className="ask-thumbs">
      <button type="button" aria-label="Good answer" aria-pressed={v === "up"} onClick={() => send("up")}><ThumbsUp size={18} strokeWidth={2.5} aria-hidden /></button>
      <button type="button" aria-label="Bad answer" aria-pressed={v === "down"} onClick={() => send("down")}><ThumbsDown size={18} strokeWidth={2.5} aria-hidden /></button>
    </span>
  );
}

function Card({ n, card }: { n: number; card: AskCard }) {
  const max = Math.max(1, ...(card.bands ?? []).map((b) => b.reports));
  return (
    <section className="ask-card" data-ask-card={card.kind} aria-label={card.title}>
      {/* An agency's or a forecast's own page opens beside the app, never in place of it. */}
      {(() => {
        const head = (
          <>
            <span className="ask-num" aria-hidden="true">{n}</span>
            <span className="ask-card-title"><span>{card.title}</span><span className="ask-card-sub">{card.header}</span></span>
            <ChevronRight size={20} strokeWidth={2.5} aria-hidden className="ask-chev" />
          </>
        );
        const label = `${card.title}: ${card.link.label}`;
        return /^https?:/.test(card.link.href)
          ? <a href={card.link.href} target="_blank" rel="noopener noreferrer" className="ask-card-head" aria-label={`${label}, opens in a new tab`}>{head}</a>
          : <Link href={card.link.href} className="ask-card-head" aria-label={label}>{head}</Link>;
      })()}
      {card.numbers?.length ? (
        <dl className="ask-nums">
          {card.numbers.map((x) => (
            <div key={x.label} data-tone={x.label === "Depth" ? "lume" : x.label === "Break" ? "sonar" : undefined}><dt>{x.label}</dt><dd>{x.value}</dd></div>
          ))}
        </dl>
      ) : null}
      {card.bands?.length ? (
        <div className="ask-bands">
          <p className="ask-label ask-bands-head"><span>Depth in reports</span><span>Reports</span></p>
          {card.bands.map((b) => (
            <div key={b.label} className="ask-band">
              <span>{b.label}</span>
              <span className="ask-bar" aria-hidden="true">{[0, 1, 2, 3].map((i) => <i key={i} data-on={b.reports > 0 && i < Math.ceil((b.reports / max) * 4) ? "" : undefined} />)}</span>
              <span className="ask-count">{b.reports}</span>
            </div>
          ))}
        </div>
      ) : null}
      {card.today_line ? <p className="ask-today">{card.today_line}</p> : null}
      {card.lures?.length ? (
        <ul className="ask-lures">
          {card.lures.map((l) => (
            <li key={l.name}>
              {l.photo ? <img src={l.photo} alt="" width={40} height={40} loading="lazy" /> : <span className="ask-lure-tile" aria-hidden="true">{l.name.slice(0, 1)}</span>}
              <span><span className="ask-lure-name">{l.name}</span><span className="ask-card-sub">{l.line}</span></span>
            </li>
          ))}
        </ul>
      ) : null}
      {card.reasons?.length ? <ul className="ask-reasons">{card.reasons.map((r) => <li key={r.code}>{r.text}</li>)}</ul> : null}
      {card.line ? <p className="ask-line">{card.line}</p> : null}
    </section>
  );
}

/** Home's "Ask about today" (N3): three questions about the result above, and a field of one's own with the mic. */
export function AskHomeCard({ port, why }: { port: string; why: string }) {
  const [text, setText] = useState("");
  const [asking, setAsking] = useState<string | null>(null);
  const go = async (q: string) => {
    if (!q.trim()) return;
    setAsking(q);
    const { openAsk, setAskPort } = await import("@/lib/ask");
    setAskPort(port);
    openAsk({ question: q, port });
    setTimeout(() => setAsking(null), 600);
  };
  const listen = () => {
    const r = recognizer({ continuous: false, onDevice: false, onText: (said) => { setText(said); void go(said); }, onEnd: () => {}, onError: () => {} });
    r?.start();
  };
  const mic = useSpeech();
  const qs = [why, "Where's the break?", "What's working here this week?"];
  return (
    <section className="ask-home" data-ask-home aria-label="Ask about today">
      <h2 className="ask-home-head"><Sparkles size={18} strokeWidth={2.5} aria-hidden /><span>Ask about today</span></h2>
      <div className="ask-home-qs">
        {qs.map((q, i) => (
          <button key={q} type="button" className="ask-chip" data-wide={i === 2 ? "" : undefined} data-asking={asking === q ? "" : undefined} onClick={() => go(q)}>
            <span>{q}</span>{asking === q ? <Loader2 size={18} strokeWidth={2.5} aria-hidden className="ask-spin m-loop" /> : null}
          </button>
        ))}
      </div>
      <form className="ask-box" onSubmit={(e) => { e.preventDefault(); void go(text); }}>
        <Search size={18} strokeWidth={2.5} aria-hidden className="ask-box-icon" />
        <input className="ask-input" value={text} onChange={(e) => setText(e.target.value)} maxLength={300} enterKeyHint="search" aria-label="Or ask your own" placeholder="Or ask your own" />
        {text.trim() ? <button type="submit" className="ask-send" aria-label="Ask"><ArrowUp size={20} strokeWidth={2.5} aria-hidden /></button>
          : mic ? <button type="button" className="ask-mic" aria-label="Ask by voice" onClick={listen}><Mic size={20} strokeWidth={2.5} aria-hidden /></button> : <span />}
      </form>
    </section>
  );
}
