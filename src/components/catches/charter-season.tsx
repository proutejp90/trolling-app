"use client";
/**
 * Charter season on the catches page (docs/SEASON-CARD.md, "Full season"): every fish across the port's charter
 * months, kept fish per 100 angler hours, on the season card's rules. Month chips pick a month; three views show
 * the same numbers: each fish on its own scale, all fish on one scale, and the table. History, not a forecast.
 */
import { Star } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type CSSProperties } from "react";
import { MONTH_NAMES } from "@/lib/charter";
import { fishColor } from "@/lib/fish";
import { SEASON_CREDIT, seasonPath, type FullSeason, type SeasonFish } from "@/lib/season-card";

type View = "each" | "together" | "table";
const short = (m: number) => MONTH_NAMES[m - 1]!.slice(0, 3);
const letter = (m: number) => MONTH_NAMES[m - 1]!.charAt(0);
/** A rate as the table prints it: whole numbers from 10, one decimal under, "<0.1" for a trace, 0 for none. */
export const rateText = (n: number) => (n === 0 ? "0" : n < 0.1 ? "<0.1" : n >= 10 ? `${Math.round(n)}` : `${Math.round(n * 10) / 10}`);
const color = (f: SeasonFish) => fishColor(f.species) ?? "var(--ink-2)";
const listJoin = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/** The month the page opens on: ?month= from the season card's link, else this month, else none (off season). */
function startMonth(months: number[], month: number): number | null {
  const asked = typeof window === "undefined" ? NaN : Number(new URLSearchParams(window.location.search).get("month"));
  if (months.includes(asked)) return asked;
  return months.includes(month) ? month : null;
}

export function CharterSeason({ full, port, month }: { full: FullSeason | null; port: string; /** 1 to 12, the port's month today. */ month: number }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [view, setView] = useState<View>("each");
  const months = full?.months ?? [];
  const key = months.join(",");
  // Read on the client: the link from Home may name a month.
  useEffect(() => { setPicked(startMonth(key ? key.split(",").map(Number) : [], month)); }, [key, month]);
  if (!full) return null;
  const years = `${full.from_year}–${String(full.to_year).slice(2)}`;
  const drawn = full.fish.filter((f) => f.shown);
  const left = full.fish.filter((f) => !f.shown).map((f) => f.name);
  const at = picked === null ? -1 : months.indexOf(picked);
  const order = at < 0 ? drawn : [...drawn].sort((a, b) => b.rates[at]! - a.rates[at]!);
  const run = `Charters here run ${MONTH_NAMES[months[0]! - 1]} to ${MONTH_NAMES[months.at(-1)! - 1]}.`;
  const lead = order[0];
  const tint = lead ? ({ "--season-fish": color(lead) } as CSSProperties) : undefined;
  return (
    <section className="catches-section" aria-labelledby="charter-season" data-charter-season>
      <div className="catches-label"><h2 id="charter-season" className="wl-label m-0">Charter season</h2><span className="text-small text-ink-3">{years}</span></div>
      <div className="cs-months" role="group" aria-label="Pick a month">
        {months.map((m) => (
          <button key={m} type="button" className="cs-month" aria-pressed={picked === m} data-month={m} onClick={() => setPicked((p) => (p === m ? null : m))}>
            <span aria-hidden="true">{short(m)}</span><span className="sr-only">{MONTH_NAMES[m - 1]}</span>
          </button>
        ))}
      </div>
      <div className="cs-lead" aria-live="polite" data-season-line>
        <p className="season-kicker">{picked === null ? `${MONTH_NAMES[month - 1]} · ${months.includes(month) ? "pick a month" : "no charter season"}` : MONTH_NAMES[picked - 1]}</p>
        <p className="cs-line">{picked === null ? run : full.lines[picked]}</p>
      </div>
      <div role="tablist" aria-label="How to show the season" className="cs-views">
        {(["each", "together", "table"] as const).map((v) => (
          <button key={v} type="button" role="tab" aria-selected={view === v} aria-controls="cs-panel" className="cs-view" onClick={() => setView(v)} data-view={v}>
            {v === "each" ? "Each fish" : v === "together" ? "Together" : "Table"}
          </button>
        ))}
      </div>
      <div id="cs-panel" role="tabpanel" aria-label={view === "each" ? "Each fish" : view === "together" ? "Together" : "Table"}
        className={`wl-panel wl-glass-panel cs-card ${lead && view !== "table" ? "season-tinted" : ""}`} style={tint} data-season-view={view}>
        {view === "each" ? <EachFish fish={order} months={months} at={at} /> : null}
        {view === "together" ? <Together fish={order} months={months} at={at} /> : null}
        {view === "table" ? <SeasonTable full={full} at={at} port={port} /> : null}
        {left.length && view !== "table" ? (
          <p className="cs-note" data-left-off>{listJoin(left)} {left.length > 1 ? "are" : "is"} left off: under 3 kept per 100 angler hours in every month here. See the table.</p>
        ) : null}
      </div>
      <p className="cs-note cs-out">An angler hour is one person fishing for one hour. Months with too few charter hours get no rate.</p>
      <p className="season-credit" data-season-credit>
        {`${SEASON_CREDIT[0]} ${SEASON_CREDIT[1]} `}
        <Link href="/sources" className="season-about" data-sources-link>About this data</Link>
      </p>
    </section>
  );
}

function PeakNow() {
  return <span className="cs-peak"><Star aria-hidden="true" size={11} strokeWidth={2.5} fill="currentColor" />Peak now</span>;
}

/** One small curve a fish, each on its own scale: the shape of its season, the picked month marked. */
function EachFish({ fish, months, at }: { fish: SeasonFish[]; months: number[]; at: number }) {
  const W = 220, H = 56;
  return (
    <>
      <ul className="cs-rows" aria-label="Each fish's season">
        {fish.map((f) => {
          const p = seasonPath(f.rates, Math.max(...f.rates), W, H);
          const mark = at >= 0 ? p.pts[at]! : p.pts[months.indexOf(f.best)]!;
          const peakNow = at >= 0 && f.peaks.includes(months[at]!);
          return (
            <li key={f.species} className="cs-row" style={{ "--row-fish": color(f) } as CSSProperties} data-fish={f.species}>
              <span className="cs-name"><span className="season-square" aria-hidden="true" /><span className="min-w-0"><span className="cs-fish">{f.name}</span>
                <span className="cs-sub">{peakNow ? <PeakNow /> : `Best in ${short(f.best)}`}</span></span></span>
              <svg className="cs-spark" viewBox={`0 0 ${W} ${H}`} aria-hidden="true" preserveAspectRatio="none">
                <defs><linearGradient id={`cs-fill-${f.species}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" className="cs-fill-top" /><stop offset="1" className="cs-fill-bottom" /></linearGradient></defs>
                <line x1="0" x2={W} y1={p.base} y2={p.base} className="season-axis" />
                <path d={p.area} fill={`url(#cs-fill-${f.species})`} />
                <path d={p.line} className="cs-line-path" />
                {at >= 0 ? <line x1={mark.x} x2={mark.x} y1={mark.y} y2={p.base} className="cs-drop" /> : null}
                <circle cx={mark.x} cy={mark.y} r={at >= 0 ? 4.5 : 3.5} className={at >= 0 ? "cs-dot" : "cs-best"} />
              </svg>
              <span className="sr-only">{`${f.name}: best in ${MONTH_NAMES[f.best - 1]}${at >= 0 ? `; ${rateText(f.rates[at]!)} kept per 100 angler hours in ${MONTH_NAMES[months[at]! - 1]}${peakNow ? ", a peak month" : ""}` : ""}.`}</span>
            </li>
          );
        })}
      </ul>
      <div className="cs-axis" aria-hidden="true">
        <span />
        <div>{months.map((m, i) => <span key={m} className={i === at ? "on" : ""}>{letter(m)}</span>)}</div>
      </div>
    </>
  );
}

/** Every fish on one scale: which fish is biggest, month by month. */
function Together({ fish, months, at }: { fish: SeasonFish[]; months: number[]; at: number }) {
  const W = 320, H = 200, top = 16, base = H - 28;
  const hi = Math.max(...fish.flatMap((f) => f.rates));
  const step = W / months.length;
  const ticks = [10, 20, 30, 40].filter((t) => t < hi).slice(0, 3);
  const y = (v: number) => base - ((base - top) * v) / hi;
  return (
    <>
      <svg className="cs-together" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Every fish's season on one scale. The table view has the numbers.">
        {at >= 0 ? <rect x={step * at} y={top - 8} width={step} height={base - top + 8} rx="8" className="cs-col" /> : null}
        {ticks.map((t) => <g key={t}><line x1="0" x2={W} y1={y(t)} y2={y(t)} className="season-axis" /><text x="0" y={y(t) - 4} className="season-tick">{t}</text></g>)}
        <line x1="0" x2={W} y1={base} y2={base} className="season-axis" />
        {fish.map((f) => {
          const p = seasonPath(f.rates, hi, W, H, { top, base: H - base });
          return (
            <g key={f.species} style={{ "--row-fish": color(f) } as CSSProperties}>
              <path d={p.line} className="cs-line-path" />
              {at >= 0 ? <circle cx={p.pts[at]!.x} cy={p.pts[at]!.y} r="4.5" className="cs-dot" /> : null}
            </g>
          );
        })}
        {months.map((m, i) => <text key={m} x={step * (i + 0.5)} y={H - 8} textAnchor="middle" className={`season-tick ${i === at ? "season-tick-now" : ""}`}>{letter(m)}</text>)}
      </svg>
      <ul className="cs-legend" aria-label="Fish">
        {fish.map((f) => (
          <li key={f.species} style={{ "--row-fish": color(f) } as CSSProperties}>
            <span className="cs-swatch" aria-hidden="true" />{f.name}
            {at >= 0 && f.peaks.includes(months[at]!) ? <PeakNow /> : null}
          </li>
        ))}
      </ul>
    </>
  );
}

/** The numbers behind both views: every fish, every charter month, the picked month lit, * on a peak. */
function SeasonTable({ full, at, port }: { full: FullSeason; at: number; port: string }) {
  return (
    <div className="cs-table-wrap">
      <table className="cs-table">
        <caption className="sr-only">Kept fish per 100 charter angler hours at {port}, by month, {full.from_year} to {full.to_year}</caption>
        <thead><tr><th scope="col">Fish</th>{full.months.map((m, i) => <th key={m} scope="col" className={i === at ? "on" : ""}>{short(m)}</th>)}</tr></thead>
        <tbody>
          {full.fish.map((f) => (
            <tr key={f.species} style={{ "--row-fish": color(f) } as CSSProperties}>
              <th scope="row"><span className="cs-swatch" aria-hidden="true" />{f.name}</th>
              {f.rates.map((r, i) => {
                const peak = f.peaks.includes(full.months[i]!);
                return <td key={full.months[i]} className={i === at ? "on" : ""}>{rateText(r)}{peak ? <span className="cs-star">*<span className="sr-only"> peak</span></span> : null}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="cs-note"><span className="cs-star" aria-hidden="true">*</span> Peak: at least 85% of that fish&apos;s best month here.</p>
    </div>
  );
}
