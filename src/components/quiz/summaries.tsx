"use client";
/**
 * The conditions brief and the reports digest (docs/AI-SUMMARIES.md, Part 2). Each is a card with an "AI
 * summary" badge, a label saying the AI wrote it from the readings or reports, a way to the readings, and a
 * thumbs up or down. When no AI wrote it, the badge reads "From the readings" and there are no thumbs.
 * The alert row always sits above the brief, never inside it.
 */
import { Skeleton, useLoadingShown } from "@/components/ui/motion";
import { AlignLeft, ChartColumn, Clock, FileText, ThumbsDown, ThumbsUp, TrendingUp } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Chip } from "@/components/ui/chip";
import { accessToken } from "@/lib/supabase";
import type { Recommendation } from "@/server/recommend";
import type { Brief, Digest } from "@/server/summaries/schema";
import { waterNow } from "@/lib/home-top";
import { columnFor } from "./result";

const SHOW_KEY = "fathom.ai-summaries";
const DEVICE_KEY = "fathom.device-id";
const SHOW_EVENT = "fathom:ai-summaries";

/** Whether the angler shows AI summaries. On unless they turned it off; kept on this phone. */
export function useShowSummaries(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const read = () => { try { setOn(localStorage.getItem(SHOW_KEY) !== "off"); } catch { setOn(true); } };
    read();
    window.addEventListener(SHOW_EVENT, read);
    return () => window.removeEventListener(SHOW_EVENT, read);
  }, []);
  const set = useCallback((next: boolean) => {
    try { localStorage.setItem(SHOW_KEY, next ? "on" : "off"); } catch { /* not kept */ }
    setOn(next);
    window.dispatchEvent(new Event(SHOW_EVENT));
  }, []);
  return [on, set];
}

/** A random id this phone keeps, so a signed-out angler's vote and own brief are told apart. Never tied to a name. */
export function deviceId(): string | undefined {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) { id = crypto.randomUUID(); localStorage.setItem(DEVICE_KEY, id); }
    return id;
  } catch { return undefined; }
}

/** The settings row: a switch, on by default. Off hides both cards everywhere; readings, reports and alerts stay. */
export function SummariesSwitch() {
  const [on, set] = useShowSummaries();
  return (
    <label className="ai-switch-row">
      <span className="flex min-w-0 flex-col">
        <span className="font-semibold text-ink">Show AI summaries</span>
        <span className="text-small text-ink-2">Off hides the brief and the digest. Readings and reports still show.</span>
      </span>
      <input type="checkbox" role="switch" className="ai-switch" checked={on} aria-checked={on} onChange={(e) => set(e.target.checked)} />
    </label>
  );
}

export interface Summaries { brief: Brief | null; digest: Digest | null }

/** Asks for the summaries once the request is known, and again when it changes. Nothing is asked while summaries are off. */
export function useSummaries(request: object | null, place: "home" | "setup", want: ("brief" | "digest")[], enabled: boolean) {
  const [data, setData] = useState<Summaries | null>(null);
  const [loading, setLoading] = useState(false);
  // Asking again after a failure (docs/HOME-POLISH.md, 2): the same request, sent once more.
  const [again, setAgain] = useState(0);
  const retry = useCallback(() => setAgain((n) => n + 1), []);
  const latest = useRef(0);
  const body = request && enabled ? JSON.stringify({ ...request, place, want, device_id: deviceId() }) : null;
  useEffect(() => {
    if (!body) { setData(null); return; }
    const id = ++latest.current;
    setLoading(true);
    const controller = new AbortController();
    accessToken().catch(() => null)
      .then((token) => fetch("/api/summaries", { method: "POST", signal: controller.signal, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body }))
      .then((res) => (res.ok ? res.json() : { brief: null, digest: null }))
      .then((d: Summaries) => { if (id === latest.current) setData(d); })
      .catch(() => { if (id === latest.current) setData({ brief: null, digest: null }); })
      .finally(() => { if (id === latest.current) setLoading(false); });
    return () => controller.abort();
  }, [body, again]);
  /** `pending`: asked for, and no answer yet, from the first render on, so a card can hold its place before the request starts. */
  return { data, loading, pending: Boolean(body) && (data === null || loading), retry };
}

function AiBadge({ ai, from = "readings" }: { ai: boolean; from?: "readings" | "reports" }) {
  return <span className="wl-chip wl-glass-control ai-badge"><AlignLeft size={13} strokeWidth={2.5} aria-hidden="true" />{ai ? "AI summary" : `From the ${from}`}</span>;
}

/** Two 48px round buttons. A pressed one gets a lume edge; the status line says the answer was saved. */
function Thumbs({ summaryId, onSaved }: { summaryId: string; onSaved: (saved: boolean) => void }) {
  const [vote, setVote] = useState<"up" | "down" | null>(null);
  const send = async (v: "up" | "down") => {
    setVote(v);
    const token = await accessToken().catch(() => null);
    const res = await fetch("/api/summaries/vote", { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ summary_id: summaryId, vote: v, ...(token ? {} : { device_id: deviceId() }) }) }).catch(() => null);
    onSaved(Boolean(res?.ok));
  };
  return (
    <span className="flex gap-2">
      <button type="button" className="ai-thumb" aria-label="This summary helped" aria-pressed={vote === "up"} onClick={() => void send("up")}><ThumbsUp size={18} strokeWidth={2.5} aria-hidden="true" /></button>
      <button type="button" className="ai-thumb" aria-label="This summary was wrong or unhelpful" aria-pressed={vote === "down"} onClick={() => void send("down")}><ThumbsDown size={18} strokeWidth={2.5} aria-hidden="true" /></button>
    </span>
  );
}

function Row({ icon, label, children }: { icon?: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className={`ai-row ${icon ? "ai-row-icon" : ""}`}>
      {icon ? <span className="ai-row-mark" aria-hidden="true">{icon}</span> : null}
      <div className="flex min-w-0 flex-col gap-1">
        <span className="wl-label ai-row-label">{label}</span>
        {children}
      </div>
    </div>
  );
}

const time = (iso: string, timeZone: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone });

/**
 * The conditions brief. `heading` is "Today at Muskegon" or "Thursday at Muskegon"; `onReadings` goes to the
 * readings it used; `onRule` opens a rule's reason in Why the app thinks so (set only where rules fired).
 */
export function BriefCard({ brief, loading, heading, timeZone, onReadings, onRule, desk = false, readingsFrom = null }: {
  brief: Brief | null; loading: boolean; heading: string; timeZone: string; onReadings: () => void; onRule?: (code: string) => void; desk?: boolean;
  /** When the readings are from, "1:00 AM": said in place of their age (docs/MOBILE-POLISH.md, 1). */
  readingsFrom?: string | null;
}) {
  const [saved, setSaved] = useState<boolean | null>(null);
  useEffect(() => setSaved(null), [brief?.id]);
  if (!brief) {
    if (!loading) return null;
    return <SummaryLoading label="Conditions brief" heading={heading} />;
  }
  const ai = brief.source === "agent";
  const when = brief.label_time ? (brief.label_kind === "model_run" ? ` · model run ${time(brief.label_time, timeZone)}` : brief.old_hours ? ` · readings from ${time(brief.label_time, timeZone)}` : ` · ${time(brief.label_time, timeZone)}`) : "";
  const changed = brief.what_changed ? <Row icon={<TrendingUp size={18} strokeWidth={2.5} className="text-sonar" />} label="What changed"><span className="ai-row-text">{brief.what_changed}</span></Row> : null;
  const meaning = brief.fishing_meaning ? (
    <Row icon={<ChartColumn size={18} strokeWidth={2.5} className="text-ink-2" />} label="For the spread">
      <span className="ai-row-text">{brief.fishing_meaning.text}</span>
      {onRule && brief.fishing_meaning.rules.length ? (
        <span className="flex flex-wrap gap-2 pt-1">
          {brief.fishing_meaning.rules.map((r) => (
            <button key={r.code} type="button" className="wl-chip-btn ai-rule" onClick={() => onRule(r.code)} aria-label={`Rule ${r.code}, ${tagWord(r.tag)}: open its reason`}>
              <span className="wl-chip wl-glass-control"><span className="text-lume-text">{r.code}</span>{tagWord(r.tag)}</span>
            </button>
          ))}
        </span>
      ) : null}
    </Row>
  ) : null;
  return (
    <section className="wl-panel wl-glass-panel ai-card m-block" aria-label="Conditions brief" data-brief={brief.source}>
      <div className="dash-head"><span className="wl-label">{heading}</span><AiBadge ai={ai} /></div>
      <div className="ai-body">
        <h2 className="text-title-2 ai-headline">{brief.headline}</h2>
        {brief.brief ? <p>{brief.brief}</p> : null}
        {!ai ? <p className="text-small text-ink-2">The AI summary isn&apos;t available, so this line is filled in straight from the readings.</p> : null}
        {brief.old_hours ? <span className="self-start"><Chip tone="warn" icon={Clock}>{readingsFrom ? `Readings from ${readingsFrom}` : `Readings ${brief.old_hours} h old`}</Chip></span> : null}
        {saved !== null ? <p role="status" className="text-small text-ink-2">{saved ? "Thanks. Your answer was saved with this summary." : "Your answer could not be saved. Try again later."}</p> : <p role="status" className="sr-only" />}
      </div>
      {desk && changed && meaning ? <div className="ai-pair">{changed}{meaning}</div> : <>{changed}{meaning}</>}
      {ai ? <div className="ai-row ai-label"><p className="text-small text-ink-2">Summary written by AI from the readings below{when}</p></div> : null}
      <div className="ai-foot">
        <button type="button" className="home-link -ml-2" onClick={onReadings}>See the readings</button>
        {ai && brief.id ? <Thumbs summaryId={brief.id} onSaved={setSaved} /> : null}
      </div>
    </section>
  );
}

/**
 * The brief on Home (docs/HOME-POLISH.md, 2 and 6): its own compact card above the answer, at a fixed closed height so it never pushes
 * the answer or the button. The heading is a label and the source tag; the text is cut at two lines. More (always
 * offered) shows the rest in place (what changed, what it means for the spread, the AI label, the readings link and
 * the thumbs); Less folds it back. The choice isn't remembered.
 *
 * The card holds its closed height from the first paint: a skeleton while the summary is on its way, the text when it
 * lands, or one line with Retry when it could not be read. Nothing below it moves.
 */
export function BriefBlock({ brief, loading, heading, timeZone, onReadings, readingsFrom = null, onRetry }: {
  brief: Brief | null; /** Asked for and not answered yet. */ loading: boolean; heading: string; timeZone: string; onReadings: () => void; readingsFrom?: string | null;
  /** Asks for the summary again after it could not be read. */ onRetry?: () => void;
}) {
  const [saved, setSaved] = useState<boolean | null>(null);
  const [more, setMore] = useState(false);
  useEffect(() => { setSaved(null); setMore(false); }, [brief?.id, brief?.headline]);
  // The bars wait 300ms like every skeleton (docs/MOTION-SPEC.md, Loading); the card's place is held from the start.
  const shown = useLoadingShown(!brief && loading);
  if (!brief) {
    return (
      <section className="wl-panel wl-glass-panel home-brief" aria-label="Conditions brief" aria-busy={loading} data-brief={loading ? "loading" : "unavailable"} {...(loading ? { "data-skeleton": "" } : {})}>
        <div className="home-brief-head"><span className="wl-label">{heading}</span></div>
        {loading ? (
          <>
            <p role="status" className="sr-only">Writing the summary…</p>
            <div className="home-brief-hold">{shown ? <><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-4/5" /></> : null}</div>
            <div className="home-brief-foot" aria-hidden="true" />
          </>
        ) : (
          <>
            <p className="home-brief-text home-brief-hold" role="status" data-brief-unavailable>Summary unavailable</p>
            <div className="home-brief-foot">{onRetry ? <button type="button" className="home-link home-brief-more -ml-2" onClick={onRetry}>Retry</button> : null}</div>
          </>
        )}
      </section>
    );
  }
  const ai = brief.source === "agent";
  const when = brief.label_time ? (brief.label_kind === "model_run" ? ` · model run ${time(brief.label_time, timeZone)}` : brief.old_hours ? ` · readings from ${time(brief.label_time, timeZone)}` : ` · ${time(brief.label_time, timeZone)}`) : "";
  return (
    <section className="wl-panel wl-glass-panel home-brief m-value" aria-label="Conditions brief" data-brief={brief.source}>
      <div className="home-brief-head"><span className="wl-label">{heading}</span><AiBadge ai={ai} /></div>
      <p className={`home-brief-text ${more ? "" : "home-brief-cut home-brief-hold"}`} data-brief-text>
        <strong className="text-ink">{brief.headline}</strong>{brief.brief ? <> {brief.brief}</> : null}
      </p>
      {more ? (
        <div className="flex flex-col gap-2" data-brief-more>
          {brief.what_changed ? <p className="text-small"><span className="wl-label block">What changed</span>{brief.what_changed}</p> : null}
          {brief.fishing_meaning ? <p className="text-small"><span className="wl-label block">For the spread</span>{brief.fishing_meaning.text}</p> : null}
          {brief.old_hours ? <span className="self-start"><Chip tone="warn" icon={Clock}>{readingsFrom ? `Readings from ${readingsFrom}` : `Readings ${brief.old_hours} h old`}</Chip></span> : null}
          <p className="text-small text-ink-2">{ai ? `Summary written by AI from the readings below${when}` : "The AI summary isn't available, so this line is filled in straight from the readings."}</p>
          <div className="flex items-center justify-between gap-2">
            <button type="button" className="home-link -ml-2" onClick={onReadings}>See the readings</button>
            {ai && brief.id ? <Thumbs summaryId={brief.id} onSaved={setSaved} /> : null}
          </div>
        </div>
      ) : null}
      {saved !== null ? <p role="status" className="text-small text-ink-2">{saved ? "Thanks. Your answer was saved with this summary." : "Your answer could not be saved. Try again later."}</p> : <p role="status" className="sr-only" />}
      {/* Always offered: the rest always holds at least the AI label and the way to the readings. */}
      <div className="home-brief-foot"><button type="button" className="home-link home-brief-more -ml-2" aria-expanded={more} onClick={() => setMore(!more)}>{more ? "Less" : "More"}</button></div>
    </section>
  );
}

const tagWord = (tag: string) => (tag === "science" ? "Science" : tag === "reports" ? "Reports" : "Experience");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const shortDate = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;
const SPECIES: Record<string, string> = { chinook: "Chinook", coho: "Coho", steelhead: "Steelhead", lake_trout: "Lake trout", brown_trout: "Brown trout", trout: "Trout", salmon: "Salmon", atlantic_salmon: "Atlantic salmon", pink_salmon: "Pink salmon" };
const LURES: Record<string, string> = { spoon: "Spoon", plug: "Plug", flasher_fly: "Flasher and fly", meat_rig: "Meat rig" };
const SCALE_FT = 150;

/** The reports digest: the AI's sentences, then species, depth and lures as worked out in code. */
export function DigestCard({ digest, loading, onReports, reportsLabel, short = false }: { digest: Digest | null; loading: boolean; onReports?: () => void; /** "Jump to the list" on the reports screen; elsewhere "See all {n} reports". */ reportsLabel?: string; /** The port page's short form: the text, the depth bar and the counts line (docs/PORT-MAP-REPORTS.md, 2.2). */ short?: boolean }) {
  const [saved, setSaved] = useState<boolean | null>(null);
  useEffect(() => setSaved(null), [digest?.id]);
  if (!digest) {
    if (!loading) return null;
    return <SummaryLoading label="Reports digest" heading="Reports, last 21 days" />;
  }
  if (digest.source === "empty") {
    return (
      <section className="wl-panel wl-glass-panel ai-card m-block" aria-label="Reports digest" data-digest="empty">
        <div className="dash-head"><span className="wl-label">Reports, last 21 days</span></div>
        <div className="ai-body ai-row-icon">
          <FileText size={20} strokeWidth={2.5} aria-hidden="true" className="text-ink-2" />
          <div className="flex flex-col gap-1">
            <p className="font-semibold">No reports for this port in the last 21 days</p>
            <p className="text-small text-ink-2">Reports from the DNR and anglers on this app will show here.</p>
          </div>
        </div>
      </section>
    );
  }
  const ai = digest.source === "agent";
  const d = digest.depth_ft;
  const pct = (ft: number) => `${(Math.min(ft, SCALE_FT) / SCALE_FT) * 100}%`;
  return (
    <section className="wl-panel wl-glass-panel ai-card m-block" aria-label="Reports digest" data-digest={digest.source}>
      <div className="dash-head"><span className="wl-label">Reports, last 21 days</span><AiBadge ai={ai} from="reports" /></div>
      <div className="ai-body">
        <p>{digest.digest}</p>
        {saved !== null ? <p role="status" className="text-small text-ink-2">{saved ? "Thanks. Your answer was saved with this summary." : "Your answer could not be saved. Try again later."}</p> : <p role="status" className="sr-only" />}
      </div>
      {digest.species.length && !short ? (
        <Row label="Species"><span className="flex flex-wrap gap-2">{digest.species.map((s) => <Chip key={s}>{SPECIES[s] ?? s}</Chip>)}</span></Row>
      ) : null}
      {d ? (
        <Row label="Depth in reports">
          <span className="font-data ai-depth-num">{d.min}–{d.max} <span className="wl-label">ft</span></span>
          <span className="ai-depth" role="img" aria-label={`Reports put fish from ${d.min} to ${d.max} feet, on a scale from the surface to ${SCALE_FT} feet`}>
            <span className="ai-depth-fill" style={{ left: pct(d.min), width: `calc(${pct(d.max)} - ${pct(d.min)})` }} />
          </span>
          <span className="flex justify-between text-small text-ink-2" aria-hidden="true"><span>Surface</span><span>{SCALE_FT} ft</span></span>
        </Row>
      ) : null}
      {digest.lure_types.length && !short ? (
        <Row label="Lures named"><span className="flex flex-wrap gap-2">{digest.lure_types.map((t) => <span key={t} className="wl-chip wl-glass-control text-ink-2">{LURES[t] ?? t}</span>)}</span></Row>
      ) : null}
      <div className="ai-row ai-label flex flex-col gap-1">
        <p className="text-small text-ink-2">{digest.report_count} {digest.report_count === 1 ? "report" : "reports"}{digest.newest_report ? ` · newest ${shortDate(digest.newest_report)}` : ""}{digest.sources.length ? ` · ${digest.sources.join(", ")}` : ""}</p>
        {ai ? <p className="text-small text-ink-2">Summary written by AI from the reports below</p> : <p className="text-small text-ink-2">The AI summary isn&apos;t available, so this line is filled in straight from the reports.</p>}
      </div>
      <div className="ai-foot">
        {onReports ? <button type="button" className="home-link -ml-2" onClick={onReports}>{reportsLabel ?? `See all ${digest.report_count} reports`}</button> : <span />}
        {ai && digest.id ? <Thumbs summaryId={digest.id} onSaved={setSaved} /> : null}
      </div>
    </section>
  );
}

/**
 * "The readings": surface, wind and break, under the brief before a setup exists. These are the readings
 * "below" that the brief's label means. They show whether or not AI summaries are on.
 */
export function ReadingTiles({ rec, onConditions }: { rec: Recommendation; onConditions: () => void }) {
  const c = rec.conditions;
  const now = waterNow(c);
  const brk = columnFor(rec).column.break_ft;
  const tile = (label: string, value: string, unit: string, sub: string) => (
    <div className="wl-glass-inner ai-tile">
      <span className="wl-label ai-row-label">{label}</span>
      <span className="ai-tile-num font-data">{value}{unit ? <span className="wl-label ml-1">{unit}</span> : null}</span>
      <span className="text-small text-ink-2">{sub}</span>
    </div>
  );
  return (
    <section aria-label="The readings" className="flex flex-col gap-2" data-ai-readings>
      <div className="flex items-center justify-between">
        <span className="wl-label">The readings</span>
        <button type="button" className="home-link -mr-2" onClick={onConditions}>Full conditions</button>
      </div>
      <div className="ai-tiles">
        {tile("Surface", now.water.value, now.water.unit, c.surface_source ?? "No reading")}
        {tile("Wind", now.wind.value, now.wind.unit, now.wind.source === "buoy" ? "Measured" : now.wind.value === "—" ? "No reading" : "Forecast")}
        {tile("Break", brk ? (brk.min === brk.max ? String(brk.min) : `${brk.min}–${brk.max}`) : "—", brk ? "ft" : "", brk ? (c.temp_source_level === "1m" ? "Modeled" : "Measured") : "None found")}
      </div>
    </section>
  );
}

/**
 * A summary on its way (docs/MOTION-SPEC.md, Loading): nothing for the first 300ms, then a skeleton in the card's
 * shape. The words then fade in as one block, with no typewriter effect.
 */
function SummaryLoading({ label, heading }: { label: string; heading: string }) {
  const shown = useLoadingShown(true);
  if (!shown) return null;
  return (
    <section className="wl-panel wl-glass-panel ai-card" aria-label={label} aria-busy="true" data-skeleton>
      <div className="dash-head"><span className="wl-label">{heading}</span></div>
      <p role="status" className="sr-only">Writing the summary…</p>
      <div className="ai-body flex flex-col gap-2">
        <Skeleton className="h-6 w-4/5" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-3/5" />
      </div>
    </section>
  );
}
