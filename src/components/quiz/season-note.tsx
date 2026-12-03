"use client";
/**
 * The top of a result, all year (docs/YEAR-ROUND.md): the period's targets, which rules applied and what
 * decided it, and the cold season's notes. Kept small so it doesn't push the setup down: one row of species
 * chips, then one tappable line for the rules that opens to the details. Nothing here rates the day or says
 * a launch is open. The owner removed the cold-water safety notice (2026-11-30).
 */
import { ChevronDown, ExternalLink, Fish, Snowflake } from "lucide-react";
import { useState } from "react";
import { Chip } from "@/components/ui/chip";
import { TargetsLine } from "./target-picker";
import { rulesLine } from "@/lib/home-top";
import { REGULATIONS_LINK_TEXT, REGULATIONS_NOTE, REGULATIONS_URL, targetsLine } from "@/lib/year-round";
import type { Recommendation } from "@/server/recommend";

/** `chips` false on the phone Home, where the visible Targets line sits under Fishing for; the sentence for screen readers stays here. */
export function SeasonNote({ rec, chips = true }: { rec: Recommendation; chips?: boolean }) {
  // The details are drawn only while open, so closed text never sits hidden on the page.
  const [open, setOpen] = useState(false);
  const season = rec.season, notices = rec.notices;
  // A result kept on the phone from before this was built has neither.
  if (!season || !notices) return null;
  // With a trout target, that fish's rules apply in any water, so the cold-water notes about where to fish are not shown.
  const trout = (rec.engine.target ?? "chinook") !== "chinook";
  const more = Boolean(season.cold || season.line || notices.ice || notices.regulations);
  const RulesIcon = season.cold && !trout ? Snowflake : Fish;
  return (
    <section aria-label="Season" className="flex flex-col gap-1" data-season={trout ? rec.engine.target : season.cold ? "cold" : "chinook"}>
      <div className="flex flex-wrap items-center gap-2">
        {chips ? <span className="wl-label">Targets</span> : null}
        {/* Read as one sentence; the chips are the same words, drawn. */}
        <span className="sr-only" data-season-targets>{targetsLine(season.targets)}</span>
        {chips ? <ol aria-hidden="true" className="m-0 flex list-none flex-wrap gap-2 p-0">
          {season.targets.map((t, i) => (
            <li key={t}><Chip tone={i === 0 ? "sonar" : "neutral"} icon={Fish}>{t}</Chip></li>
          ))}
        </ol> : null}
      </div>
      {more ? (
        <details className="group" data-season-more open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
          <summary className="flex min-h-touch cursor-pointer list-none items-center gap-2 text-small text-ink-2 [&::-webkit-details-marker]:hidden">
            <RulesIcon aria-hidden="true" size={16} strokeWidth={2.5} className="shrink-0" />
            {/* On the phone Home the rules are named once, on the Run this today card (docs/MOBILE-POLISH.md, 2). */}
            <span>{chips ? rulesLine(season, rec.engine.target) : "Season notes"}</span>
            <ChevronDown aria-hidden="true" size={16} strokeWidth={2.5} className="m-chev shrink-0 group-open:rotate-180" />
          </summary>
          {open ? <div className="flex flex-col gap-2 pb-2 text-small text-ink-2">
            {season.cold && !trout ? <p>{season.where}</p> : null}
            {season.line ? <p data-season-line>{season.line}</p> : null}
            {notices.ice ? <p data-ice>{notices.ice}</p> : null}
            {notices.regulations ? (
              <div className="flex flex-col gap-1" data-regulations>
                <p>{REGULATIONS_NOTE}</p>
                <a href={REGULATIONS_URL} target="_blank" rel="noreferrer" className="wl-btn wl-btn-ghost self-start px-0 text-ink underline underline-offset-2">
                  {REGULATIONS_LINK_TEXT} <ExternalLink aria-hidden="true" size={18} strokeWidth={2.5} />
                </a>
              </div>
            ) : null}
          </div> : null}
        </details>
      ) : null}
    </section>
  );
}

/**
 * Season notes in Home's Go deeper list (docs/HOME-H1C.md, 6): the season's fish as the targets line, the rules that
 * built the setup, then the cold season's notes, the ice and the regulations. The row above it opens and closes it.
 */
export function SeasonBody({ rec }: { rec: Recommendation }) {
  const season = rec.season, notices = rec.notices;
  if (!season || !notices) return null;
  const trout = (rec.engine.target ?? "chinook") !== "chinook";
  return (
    <section aria-label="Season" className="flex flex-col gap-2 text-small text-ink-2" data-season={trout ? rec.engine.target : season.cold ? "cold" : "chinook"}>
      <span className="sr-only" data-season-targets>{targetsLine(season.targets)}</span>
      <TargetsLine targets={season.targets} />
      <p className="text-ink" data-answer-rules>{rulesLine(season, rec.engine.target)}</p>
      {season.cold && !trout ? <p>{season.where}</p> : null}
      {season.line ? <p data-season-line>{season.line}</p> : null}
      {notices.ice ? <p data-ice>{notices.ice}</p> : null}
      {notices.regulations ? (
        <div className="flex flex-col gap-1" data-regulations>
          <p>{REGULATIONS_NOTE}</p>
          <a href={REGULATIONS_URL} target="_blank" rel="noreferrer" className="wl-btn wl-btn-ghost self-start px-0 text-ink underline underline-offset-2">
            {REGULATIONS_LINK_TEXT} <ExternalLink aria-hidden="true" size={18} strokeWidth={2.5} />
          </a>
        </div>
      ) : null}
    </section>
  );
}
