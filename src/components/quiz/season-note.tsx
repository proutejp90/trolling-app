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
import { REGULATIONS_LINK_TEXT, REGULATIONS_NOTE, REGULATIONS_URL, targetsLine } from "@/lib/year-round";
import type { Recommendation } from "@/server/recommend";

export function SeasonNote({ rec }: { rec: Recommendation }) {
  // The details are drawn only while open, so closed text never sits hidden on the page.
  const [open, setOpen] = useState(false);
  const season = rec.season, notices = rec.notices;
  // A result kept on the phone from before this was built has neither.
  if (!season || !notices) return null;
  const temp = season.temp_f === null ? null : Math.round(season.temp_f);
  // The surface temperature that decided, when a station or the model gave one.
  const decided = temp !== null && (season.basis === "measured" || season.basis === "modeled" || (season.basis === "summer_guard" && season.line)) ? ` · surface ${temp} °F` : "";
  const more = Boolean(season.cold || season.line || notices.ice || notices.regulations);
  const RulesIcon = season.cold ? Snowflake : Fish;
  return (
    <section aria-label="Season" className="flex flex-col gap-1" data-season={season.cold ? "cold" : "chinook"}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="wl-label">Targets</span>
        {/* Read as one sentence; the chips are the same words, drawn. */}
        <span className="sr-only" data-season-targets>{targetsLine(season.targets)}</span>
        <ol aria-hidden="true" className="m-0 flex list-none flex-wrap gap-2 p-0">
          {season.targets.map((t, i) => (
            <li key={t}><Chip tone={i === 0 ? "sonar" : "neutral"} icon={Fish}>{t}</Chip></li>
          ))}
        </ol>
      </div>
      {more ? (
        <details className="group" data-season-more open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
          <summary className="flex min-h-touch cursor-pointer list-none items-center gap-2 text-small text-ink-2 [&::-webkit-details-marker]:hidden">
            <RulesIcon aria-hidden="true" size={16} strokeWidth={2.5} className="shrink-0" />
            <span>{season.cold ? "Cold-water rules" : "Chinook rules"}{decided}</span>
            <ChevronDown aria-hidden="true" size={16} strokeWidth={2.5} className="shrink-0 transition-transform group-open:rotate-180" />
          </summary>
          {open ? <div className="flex flex-col gap-2 pb-2 text-small text-ink-2">
            {season.cold ? <p>{season.where}</p> : null}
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
