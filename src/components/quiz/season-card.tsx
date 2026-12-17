"use client";
/**
 * Home's season card (docs/SEASON-CARD.md), the owner's option C: the fish charters keep most this month leads, with
 * its season as a curve and this month marked; the other fish follow with a signal meter each. History, not a
 * forecast: it never changes the recommendation. The card is worked out when the charter months are loaded; this
 * reads it once per port and month from /api/season.
 */
import { ChevronRight, Star } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type CSSProperties } from "react";
import { MONTH_NAMES } from "@/lib/charter";
import { fishColor } from "@/lib/fish";
import { portSlug } from "@/lib/lake-map";
import { SEASON_CREDIT, seasonCurve, seasonHeader, seasonMeter, seasonRegion, seasonRibbon, seasonRowLabel, seasonSummary, type SeasonCard } from "@/lib/season-card";
import { SectionLabel } from "./home-rows";

type State = { kind: "loading" } | { kind: "none" } | { kind: "ok"; card: SeasonCard };
const LETTERS = "JFMAMJJASOND";

export function SeasonCardSection({ port, portId, month }: { port: string; portId: string | null; month: number }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  useEffect(() => {
    let live = true;
    setState((s) => (s.kind === "ok" ? s : { kind: "loading" }));
    fetch(`/api/season?port=${encodeURIComponent(portId ?? port)}&month=${month}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`season card: ${r.status}`))))
      .then((d: { card: SeasonCard | null }) => { if (live) setState(d.card ? { kind: "ok", card: d.card } : { kind: "none" }); })
      // An error hides the card; Home carries on without it.
      .catch((err) => { console.error(err); if (live) setState({ kind: "none" }); });
    return () => { live = false; };
  }, [port, portId, month]);

  if (state.kind === "none") return null;
  const lead = state.kind === "ok" && state.card.state === "normal" ? state.card.rows[0] : undefined;
  const tint = lead ? ({ "--season-fish": fishColor(lead.species) ?? "var(--ink-2)" } as CSSProperties) : undefined;
  return (
    <section aria-label={seasonRegion(month, port)} className="h1c-section season" data-season-card={state.kind}>
      <SectionLabel>{seasonHeader(month, port)}</SectionLabel>
      <div className={`wl-panel wl-glass-panel season-card ${lead ? "season-tinted" : ""}`} style={tint}>
        {state.kind === "loading" ? <SeasonSkeleton /> : <SeasonBody key={`${port}-${month}`} card={state.card} port={port} />}
      </div>
      <p className="season-credit" data-season-credit>
        {`${SEASON_CREDIT[0]} ${SEASON_CREDIT[1]} `}
        <Link href="/sources" className="season-about">About this data</Link>
      </p>
    </section>
  );
}

function PeakTag({ small = false }: { small?: boolean }) {
  return <span className={`season-peak ${small ? "season-peak-sm" : ""}`}><Star aria-hidden="true" size={small ? 11 : 12} strokeWidth={2.5} fill="currentColor" />Peak</span>;
}

function SeasonBody({ card, port }: { card: SeasonCard; port: string }) {
  const full = <Link href={`/port/${portSlug(port)}/catches?month=${card.month}#charter-season`} className="season-link" data-season-link><span>See full season</span><ChevronRight aria-hidden="true" size={20} strokeWidth={2.5} /></Link>;
  if (card.state === "thin") {
    const r = seasonRibbon(card.months, card.month);
    return (
      <div className="season-in" data-season-state="thin">
        <p className="season-kicker">Off season here</p>
        <p className="season-thin-head">{card.line}</p>
        <p className="season-thin">{card.run}</p>
        <svg className="season-ribbon" viewBox={`0 0 ${r.width} 60`} aria-hidden="true" preserveAspectRatio="xMidYMid meet">
          <rect x="0" y="22" width={r.width} height="6" rx="3" className="season-ribbon-track" />
          {r.run ? <rect x={r.run.x} y="18" width={r.run.w} height="14" rx="7" className="season-ribbon-run" /> : null}
          <circle cx={r.now} cy="25" r="10" className="season-ribbon-ring" />
          <circle cx={r.now} cy="25" r="3.5" className="season-ribbon-dot" />
          <text x={r.now} y="8" textAnchor="middle" className="season-ribbon-now">Now</text>
          {r.ticks.map((t) => <text key={t.month} x={t.x} y="54" textAnchor="middle" className={`season-tick ${t.lit ? "season-tick-lit" : ""} ${t.month === card.month ? "season-tick-now" : ""}`}>{LETTERS[t.month - 1]}</text>)}
        </svg>
        {full}
      </div>
    );
  }
  const [lead, ...rest] = card.rows;
  if (!lead) return <div className="season-in"><p className="season-thin">No salmon or trout show up in the charter logs here in {MONTH_NAMES[card.month - 1]}.</p>{full}</div>;
  const c = seasonCurve(card.season, card.month);
  return (
    <div className="season-in" data-season-state="normal">
      <div className="season-hero" data-season-row={lead.species}>
        <span className="sr-only">{seasonRowLabel(lead)}</span>
        <span className="season-tile" aria-hidden="true" />
        <span className="season-hero-words" aria-hidden="true">
          <span className="season-kicker">Most kept</span>
          <span className="season-hero-name">{lead.name}</span>
        </span>
        <span aria-hidden="true">{lead.peak ? <PeakTag /> : null}</span>
      </div>
      {card.sentence ? <p className="season-sentence" data-season-sentence>{card.sentence}</p> : null}
      <p className="sr-only">{seasonSummary(lead.name, card.season, card.month)}</p>
      <svg className="season-curve" viewBox={`0 0 ${c.width} ${c.height}`} aria-hidden="true" preserveAspectRatio="xMidYMid meet" data-season-curve>
        <defs>
          <linearGradient id="season-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" className="season-fill-top" /><stop offset="1" className="season-fill-bottom" /></linearGradient>
          <radialGradient id="season-glow"><stop offset="0" className="season-glow-in" /><stop offset="1" className="season-glow-out" /></radialGradient>
        </defs>
        <line x1="0" y1={c.base} x2={c.width} y2={c.base} className="season-axis" />
        <path d={c.area} fill="url(#season-fill)" />
        <path d={c.line} className="season-line" />
        {c.now ? (
          <>
            <line x1={c.now.x} y1={c.now.y} x2={c.now.x} y2={c.base} className="season-drop" />
            <circle cx={c.now.x} cy={c.now.y} r="14" fill="url(#season-glow)" />
            <circle cx={c.now.x} cy={c.now.y} r="5.5" className="season-dot" />
            <g transform={`translate(${c.now.pill} ${Math.max(c.now.y - 20, 9)})`}>
              <rect x="-20" y="-10" width="40" height="18" rx="9" className="season-pill" />
              <text x="0" y="3" textAnchor="middle" className="season-pill-text">{MONTH_NAMES[card.month - 1]!.slice(0, 3)}</text>
            </g>
          </>
        ) : null}
        {c.ticks.map((t) => <text key={t.month} x={t.x} y={c.height - 4} textAnchor="middle" className={`season-tick ${t.month === card.month ? "season-tick-now" : ""}`}>{LETTERS[t.month - 1]}</text>)}
      </svg>
      {rest.length ? (
        <>
          <p className="season-also" aria-hidden="true">Also biting</p>
          <ul className="season-rows" aria-label="Also biting">
            {rest.map((r) => (
              <li key={r.species} className="season-row" data-season-row={r.species} style={{ "--row-fish": fishColor(r.species) ?? "var(--ink-2)" } as CSSProperties}>
                <span className="sr-only">{seasonRowLabel(r)}</span>
                <span className="season-name" aria-hidden="true"><span className="season-square" />{r.name}</span>
                <span className="season-meter" aria-hidden="true">
                  {[0, 1, 2, 3, 4].map((i) => <span key={i} className={i < seasonMeter(r.bar) ? "on" : ""} style={{ height: 8 + i * 4 }} />)}
                </span>
                <span className="season-badge" aria-hidden="true">{r.peak ? <PeakTag small /> : null}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {full}
    </div>
  );
}

/** A three-fish card's shapes at their loaded heights, so nothing moves when the data arrives. */
function SeasonSkeleton() {
  return (
    <div aria-hidden="true" data-season-skeleton>
      <div className="season-hero"><span className="season-tile season-ghost-tile" /><span className="season-hero-words"><span className="season-ghost" style={{ width: 56, height: 10 }} /><span className="season-ghost" style={{ width: 120, height: 22 }} /></span><span /></div>
      <p className="season-sentence"><span className="season-ghost" style={{ width: "75%" }} /></p>
      <svg className="season-curve" viewBox="0 0 342 128" preserveAspectRatio="xMidYMid meet"><path d="M0,100 C40,94 60,36 100,38 C150,40 170,84 220,82 C270,80 300,70 342,74 L342,104 L0,104Z" className="season-ghost-wave" /></svg>
      <p className="season-also"><span className="season-ghost" style={{ width: 72, height: 10 }} /></p>
      <ul className="season-rows">
        {[0, 1].map((i) => <li key={i} className="season-row"><span className="season-name"><span className="season-ghost" style={{ width: 88 }} /></span><span /><span /></li>)}
      </ul>
      <div className="season-link"><span className="season-ghost" style={{ width: 112 }} /></div>
    </div>
  );
}
