"use client";
/**
 * Home's details (docs/HOME-DETAILS.md): Why the app thinks so grouped by evidence (B), Why this setup against the
 * spread (B3), the tips one at a time (B), and Good to know as today, then always (B). Every sentence comes from the
 * engine, the agent or src/lib/reasons.ts; this file only lays them out.
 */
import { HOME_HIDDEN } from "./home-hidden";
import { ChevronRight, Crosshair, Info, Map as MapIcon, Palette, TriangleAlert, Users, type LucideIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { Tag } from "@recommender/engine";
import { Chip, EVIDENCE_TAGS, TagButton } from "@/components/ui/chip";
import { basisText, type BasisRow } from "@/lib/chips";
import { FOOTER, KNOWN_LIMITS, ownAndShared, SPEED_CAVEAT, standingLines, TAG_EXPLAINER } from "@/lib/reasons";
import { splitTip, tipTopic } from "@/lib/tips";
import { Disclosure, reducedNow } from "@/components/ui/motion";
import { evidenceShare } from "@/lib/water-column";

type Kind = Tag | "your_log";
export type DetailReason = { text: string; tags: readonly string[]; rule_codes?: readonly string[] };
/** The order groups and legends run in: research first, the angler's own last. */
const ORDER: Kind[] = ["science", "reports", "lore", "your_log"];
const COLOR: Record<Kind, string> = { science: "var(--sonar)", reports: "var(--warn)", lore: "var(--ink-3)", your_log: "var(--ember)" };
const label = (k: string) => (EVIDENCE_TAGS as Record<string, { label: string }>)[k]?.label ?? k;
const tone = (k: string) => (EVIDENCE_TAGS as Record<string, { tone: "sonar" | "warn" | "neutral" | "ember" }>)[k]?.tone ?? "neutral";
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ---- What these reasons rest on: one stacked bar ------------------------------------------------------------

export function EvidenceStack({ reasons }: { reasons: readonly DetailReason[] }) {
  const share = evidenceShare(reasons);
  const rows = share.rows.filter((r) => r.count > 0);
  if (!share.total) return null;
  return (
    <div className="hd-rest" data-evidence-stack="">
      <div className="hd-head-row">
        <span className="wl-label">What these reasons rest on</span>
        <span className="wl-label">{plural(share.total, "reason")}</span>
      </div>
      <div className="hd-stack" aria-hidden="true">
        {rows.map((r) => <span key={r.tag} data-kind={r.tag} style={{ flexGrow: r.count, background: COLOR[r.tag as Kind] }} />)}
      </div>
      <ul className="hd-legend" aria-label="What these reasons rest on">
        {rows.map((r) => (
          <li key={r.tag}>
            <span className="hd-dot" style={{ background: COLOR[r.tag as Kind] }} aria-hidden="true" />
            <span aria-hidden="true"><b className="font-data">{r.count}</b> {label(r.tag)}</span>
            <span className="sr-only">{label(r.tag)}, {r.count} of {plural(share.total, "reason")}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---- Based on: the inputs as tiles --------------------------------------------------------------------------

const cap = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);
/** `log` is null when no one is signed in: then nothing is said about a log (docs/HOME-DETAILS.md, 8). */
export function BasisTiles({ rows, log }: { rows: BasisRow[]; log: { passes: number; sentence: string | null } | null }) {
  return (
    <div className="hd-basis">
      <span className="wl-label">Based on</span>
      <ul className="hd-tiles" aria-label="What the setup is based on">
        {rows.map((b) => {
          // Depth has no value of its own: its source is the value, and "You gave it" says whose it is.
          const value = b.value ? cap(b.value) : cap(b.source);
          const sub = b.value ? cap(b.source) : b.source.startsWith("your ") ? "You gave it" : null;
          return (
            <li key={b.label} className="hd-tile" data-basis={b.label} data-basis-text={basisText(b)}>
              <span className="hd-tile-label">{b.label}</span>
              <span className="hd-tile-value">{value}</span>
              {sub ? <span className="hd-tile-source"><span className="hd-dot" data-tone={b.tone} aria-hidden="true" />{sub}</span> : null}
            </li>
          );
        })}
        {log ? <li className="hd-tile" data-basis="Your log" data-under={log.sentence ? undefined : ""} data-your-log={log.sentence ? "" : undefined}>
          <span className="hd-tile-log">{log.sentence ?? `Your log: ${plural(log.passes, "pass", "passes")} here yet`}</span>
        </li> : null}
      </ul>
    </div>
  );
}

// ---- Reasons, grouped by their first tag ---------------------------------------------------------------------

/** A tag that opens its one fixed sentence (TAG_EXPLAINER) where it is shown, and closes it on a second tap. */
function useExplainer() {
  const [open, setOpen] = useState<string | null>(null);
  const id = useId();
  const button = (k: string, small = false) => (
    <TagButton key={k} tone={tone(k)} className={small ? "hd-tag-small" : ""} aria-expanded={open === k} aria-controls={id} onClick={() => setOpen(open === k ? null : k)}>{label(k)}</TagButton>
  );
  const note = <p id={id} className="hd-explain text-small text-ink-2">{open ? <span key={open} className="wl-enter block">{TAG_EXPLAINER[open as Kind]}</span> : null}</p>;
  return { button, note };
}

function GroupRow({ r, kind }: { r: DetailReason; kind: Kind }) {
  const { button, note } = useExplainer();
  const rest = r.tags.filter((t, i) => i > 0 && t !== kind);
  return (
    <li className="hd-reason" data-reason={r.text}>
      <span className="hd-reason-bar" style={{ background: COLOR[kind] }} aria-hidden="true" />
      <div className="hd-reason-body">
        <p className="hd-reason-text">{r.text}{rest.length ? <> {rest.map((t) => button(t, true))}</> : null}</p>
        {note}
      </div>
    </li>
  );
}

function Group({ kind, reasons }: { kind: Kind; reasons: readonly DetailReason[] }) {
  const { button, note } = useExplainer();
  return (
    <section className="hd-group" data-group={kind} aria-label={`${label(kind)}, ${plural(reasons.length, "reason")}`}>
      <div className="hd-group-head">{button(kind)}<span className="wl-label">{plural(reasons.length, "reason")}</span></div>
      {note}
      <ul className="hd-reasons">{reasons.map((r) => <GroupRow key={r.text} r={r} kind={kind} />)}</ul>
    </section>
  );
}

/** One group per kind of evidence; each reason once, under its first tag, its other tags as small chips after it. */
export function ReasonGroups({ reasons }: { reasons: readonly DetailReason[] }) {
  return (
    <div className="hd-groups">
      {ORDER.map((k) => {
        const these = reasons.filter((r) => r.tags[0] === k);
        return these.length ? <Group key={k} kind={k} reasons={these} /> : null;
      })}
    </div>
  );
}

// ---- Why this setup, against the spread ----------------------------------------------------------------------

export function SetupWhy({ type, spread, open, onToggle }: {
  type: string;
  /** Every lure type in the spread, in spread order, with its name and its reasons. */
  spread: { type: string; name: string; reasons: readonly (DetailReason & { rule_codes: readonly string[] })[] }[];
  open: boolean; onToggle: (open: boolean) => void;
}) {
  const [showShared, setShowShared] = useState(false);
  const mine = spread.find((s) => s.type === type)?.reasons ?? [];
  const alone = spread.length < 2;
  const { own, shared } = ownAndShared(Object.fromEntries(spread.map((s) => [s.type, s.reasons.map((r) => ({ ...r, tags: r.tags as Tag[], rule_codes: [...r.rule_codes] }))])));
  const right = alone ? plural(mine.length, "reason") : `${(own[type] ?? []).length} of its own`;
  const share = evidenceShare(shared);
  const sharedId = useId();
  return (
    <details className="hd-why border-t border-border" open={open} onToggle={(e) => onToggle(e.currentTarget.open)} data-setup-why="">
      <summary className="hd-why-summary">
        <ChevronRight size={20} strokeWidth={2.5} aria-hidden="true" className={`hd-chevron ${open ? "rotate-90" : ""}`} />
        <span className="hd-why-title">Why this setup</span>
        <span className="hd-why-count text-ink-2">{right}</span>
      </summary>
      {alone ? <div className="hd-why-body"><ReasonGroups reasons={mine} /></div> : (
        <div className="hd-why-body">
          <div className="hd-apart" data-apart="">
            <span className="wl-label">What sets each lure type apart</span>
            <ul>
              {spread.map((s) => {
                const here = s.type === type, mineOwn = own[s.type] ?? [];
                return (
                  <li key={s.type} className="hd-apart-row" data-here={here ? "" : undefined} data-type={s.type}>
                    <span className="hd-apart-name"><span className="hd-apart-bar" aria-hidden="true" />{s.name}</span>
                    <div className="hd-apart-reasons">
                      {mineOwn.length ? mineOwn.map((r) => (
                        <div key={r.text} className="hd-apart-reason">
                          <p>{r.text}</p>
                          <span className="hd-apart-tags">{r.tags.map((t) => <Chip key={t} tone={tone(t)}>{label(t)}</Chip>)}{here ? <span className="hd-this-card">This card</span> : null}</span>
                        </div>
                      )) : (
                        <div className="hd-apart-reason">
                          <p>Nothing of its own: every reason is shared.</p>
                          {here ? <span className="hd-apart-tags"><span className="hd-this-card">This card</span></span> : null}
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
          {shared.length ? (
            <div className="hd-shared" data-shared="">
              <div className="hd-shared-head">
                <div>
                  <p className="hd-shared-line">{shared.length} more, shared with the spread</p>
                  <p className="text-small text-ink-2">{share.rows.filter((r) => r.count).map((r) => `${label(r.tag)} ${r.count}`).join(" · ")}</p>
                </div>
                <button type="button" className="wl-btn wl-btn-secondary hd-show" aria-expanded={showShared} aria-controls={sharedId} onClick={() => setShowShared((v) => !v)}>{showShared ? "Hide" : "Show"}</button>
              </div>
              <div className="hd-strip" aria-hidden="true">
                {shared.map((r) => (
                  <span key={r.text} className="hd-block" style={{ background: COLOR[r.tags[0] as Kind] }}>
                    {r.tags[1] ? <span className="hd-notch" style={{ background: COLOR[r.tags[1] as Kind] }} /> : null}
                  </span>
                ))}
              </div>
              <Disclosure id={sharedId} open={showShared}><ReasonGroups reasons={shared} /></Disclosure>
              {/* Points at the Home panel; said only while that panel shows (home-hidden.ts). */}
              {HOME_HIDDEN.why ? null : <p className="text-small text-ink-2">All of them are also in Why the app thinks so.</p>}
            </div>
          ) : null}
        </div>
      )}
    </details>
  );
}

// ---- How to run it / If nothing bites: one tip at a time -----------------------------------------------------

export function TipDeck({ title, tips }: { title: string; tips: readonly { text: string; rule_code: string; tags: readonly string[] }[] }) {
  const [at, setAt] = useState(0);
  const strip = useRef<HTMLUListElement>(null);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const base = useId();
  const sameTag = tips.every((t) => t.tags.length === 1 && t.tags[0] === tips[0]!.tags[0]) && tips[0]!.tags.length === 1 ? tips[0]!.tags[0]! : null;

  // Which card is in view, from the strip's own scroll position, so a swipe moves the dots and the topic buttons.
  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    const onScroll = () => {
      const cards = [...el.children] as HTMLElement[];
      const i = cards.reduce((best, c, k) => (Math.abs(c.offsetLeft - el.scrollLeft) < Math.abs(cards[best]!.offsetLeft - el.scrollLeft) ? k : best), 0);
      setAt(i);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  const go = (i: number, focus = false) => {
    const el = strip.current, card = el?.children[i] as HTMLElement | undefined;
    if (!el || !card) return;
    const reduced = reducedNow();
    el.scrollTo({ left: card.offsetLeft, behavior: reduced ? "auto" : "smooth" });
    setAt(i);
    if (focus) tabs.current[i]?.focus();
    tabs.current[i]?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: reduced ? "auto" : "smooth" });
  };

  return (
    <section className="wl-panel wl-glass-panel hd-panel" aria-labelledby={`${base}-t`} data-tips="">
      <div className="hd-panel-head">
        <div>
          <h3 id={`${base}-t`} className="hd-panel-title">{title}</h3>
          <p className="text-small text-ink-2">{tips.length === 1 ? "1 tip" : `Swipe through ${tips.length} tips`}</p>
        </div>
        {sameTag ? <Chip tone={tone(sameTag)}>{label(sameTag)}</Chip> : null}
      </div>
      <div role="region" aria-label={title}>
        <ul ref={strip} className="hd-tips">
          {tips.map((t, i) => {
            const { topic, icon: Icon } = tipTopic(t.rule_code);
            const { head, detail } = splitTip(t.text);
            return (
              <li key={t.rule_code} id={`${base}-${i}`} className="hd-tip" data-current={i === at ? "" : undefined} data-tip={t.rule_code}>
                <div className="hd-tip-top">
                  <span className="hd-tip-icon" aria-hidden="true"><Icon size={22} strokeWidth={2.25} /></span>
                  <span className="wl-label">{i + 1} of {tips.length}</span>
                </div>
                <span className="hd-tip-topic">{topic}</span>
                <p className="hd-tip-head">{head}</p>
                {detail ? <p className="hd-tip-detail">{detail}</p> : null}
                {sameTag ? null : <span className="hd-tip-tags">{t.tags.map((k) => <Chip key={k} tone={tone(k)}>{label(k)}</Chip>)}</span>}
              </li>
            );
          })}
        </ul>
      </div>
      {tips.length > 1 ? (
        <>
          <div className="hd-dots" aria-hidden="true">{tips.map((t, i) => <span key={t.rule_code} data-current={i === at ? "" : undefined} />)}</div>
          <div className="hd-topics" role="tablist" aria-label={`${title}: topics`}>
            {tips.map((t, i) => {
              const { topic, icon: Icon } = tipTopic(t.rule_code);
              return (
                <button
                  key={t.rule_code} ref={(b) => { tabs.current[i] = b; }} type="button" role="tab" className="hd-topic"
                  aria-selected={i === at} aria-controls={`${base}-${i}`} tabIndex={i === at ? 0 : -1}
                  onClick={() => go(i)}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowRight") { e.preventDefault(); go(Math.min(tips.length - 1, i + 1), true); }
                    if (e.key === "ArrowLeft") { e.preventDefault(); go(Math.max(0, i - 1), true); }
                  }}
                >
                  <Icon size={18} strokeWidth={2.25} aria-hidden="true" />
                  <span>{topic}</span>
                </button>
              );
            })}
          </div>
        </>
      ) : null}
    </section>
  );
}

// ---- Good to know: today, then always ------------------------------------------------------------------------

const STANDING_ICON: Record<string, LucideIcon> = { [SPEED_CAVEAT]: Crosshair, [KNOWN_LIMITS[0]!]: Palette, [KNOWN_LIMITS[1]!]: Users };
export const REPORT_GAP = "No Michigan DNR fishing report for this port or its neighbors in the last 21 days.";

export function GoodToKnow({ caveats, reportGap, cold }: { caveats: string[]; reportGap: boolean; cold: boolean }) {
  const today = caveats.filter((c) => c !== SPEED_CAVEAT);
  const standing = standingLines({ cold });
  const n = today.length + (reportGap ? 1 : 0);
  const tile = (icon: ReactNode, body: ReactNode, kind: string, key: string) => <li key={key} className="hd-today" data-today={kind}><span className="hd-today-icon" aria-hidden="true">{icon}</span><div>{body}</div></li>;
  return (
    <section className="wl-panel wl-glass-panel hd-panel" aria-labelledby="home-gtk" data-good-to-know="">
      <div className="hd-panel-head">
        <div>
          <h3 id="home-gtk" className="hd-panel-title">Good to know</h3>
          <p className="text-small text-ink-2">{n} for today, {standing.length} always true</p>
        </div>
      </div>
      {n ? (
        <ul className="hd-today-list">
          {reportGap ? tile(<TriangleAlert size={22} strokeWidth={2.25} />, <><span className="hd-today-kicker">Today</span><p className="hd-today-lead">No recent DNR report</p><p className="hd-today-text">{REPORT_GAP}</p></>, "gap", "gap") : null}
          {today.map((c) => tile(<Info size={22} strokeWidth={2.25} />, <p className="hd-today-lead">{c}</p>, "caveat", c))}
        </ul>
      ) : null}
      <span className="wl-label hd-works-label">How the app works</span>
      <ul className="hd-works">
        {standing.map((l) => {
          const Icon = STANDING_ICON[l.text] ?? MapIcon;
          return (
            <li key={l.text} className="hd-work" data-standing="">
              <Icon size={20} strokeWidth={2} aria-hidden="true" className="text-ink-2" />
              <p className="hd-work-lead">{l.lead}</p>
              <p className="hd-work-text">{l.text}</p>
            </li>
          );
        })}
      </ul>
      <p className="hd-close" data-footer=""><span className="hd-close-rule" aria-hidden="true" />{FOOTER}</p>
    </section>
  );
}
