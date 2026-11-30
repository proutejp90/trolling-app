"use client";
/**
 * The top of a result, all year (docs/YEAR-ROUND.md): the period's targets, which rules applied and what
 * decided it, and in cold water the standing notices. A status is never colour alone: the notice has a
 * word and an icon. Nothing here rates the day or says a launch is open.
 */
import { ExternalLink, Snowflake } from "lucide-react";
import { REGULATIONS_LINK_TEXT, REGULATIONS_NOTE, REGULATIONS_URL, targetsLine } from "@/lib/year-round";
import type { Recommendation } from "@/server/recommend";

export function SeasonNote({ rec }: { rec: Recommendation }) {
  const season = rec.season, notices = rec.notices;
  // A result kept on the phone from before this was built has neither.
  if (!season || !notices) return null;
  return (
    <section aria-label="Season" className="flex flex-col gap-3" data-season={season.cold ? "cold" : "chinook"}>
      <div className="flex flex-col gap-1">
        <p className="wl-label">Targets</p>
        <p className="text-title-2" data-season-targets>{targetsLine(season.targets)}</p>
        {season.cold ? <p className="text-ink-2">{season.where}</p> : null}
        {season.line ? <p className="text-small text-ink-2" data-season-line>{season.line}</p> : null}
      </div>
      {notices.cold_water ? (
        <div role="note" data-cold-notice className="flex gap-3 rounded-lg border border-border-strong bg-warn-soft p-4 text-ink">
          <Snowflake aria-hidden="true" className="mt-1 shrink-0" size={22} strokeWidth={2.5} />
          <div className="flex flex-col gap-1">
            <p className="text-title-2">Cold water</p>
            <p>{notices.cold_water}</p>
            {notices.ice ? <p>{notices.ice}</p> : null}
          </div>
        </div>
      ) : null}
      {notices.regulations ? (
        <div className="flex flex-col gap-1 text-small text-ink-2" data-regulations>
          <p>{REGULATIONS_NOTE}</p>
          <a href={REGULATIONS_URL} target="_blank" rel="noreferrer" className="wl-btn wl-btn-ghost self-start px-0 text-ink underline underline-offset-2">
            {REGULATIONS_LINK_TEXT} <ExternalLink aria-hidden="true" size={18} strokeWidth={2.5} />
          </a>
        </div>
      ) : null}
    </section>
  );
}
