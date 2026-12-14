"use client";
/**
 * What's working from the DNR's weekly reports and the lake model, with no anglers needed (docs/CATCHES-DNR.md, 2).
 * Every figure says where it came from; the DNR's own words show when a report is tapped.
 */
import { useState } from "react";
import { ChartFrame } from "@/components/charts/frame";
import { vizColor } from "@/components/charts/hatch";
import { Chip } from "@/components/ui/chip";
import type { DnrSeason, SeasonReport } from "@/lib/catches-dnr";
import type { LakeToday } from "@/server/catches";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;
const range = (r: { min: number; max: number }) => (r.min === r.max ? `${r.min}` : `${r.min}–${r.max}`);
const words = (r: { min: number; max: number }) => (r.min === r.max ? `${r.min} ft` : `${r.min} to ${r.max} ft`);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const SOURCE = "Michigan DNR weekly reports";

function Fig({ label, value, unit, sub, tone }: { label: string; value: string; unit?: string; sub: string; tone?: "lume" | "depth" }) {
  return (
    <div className="dnr-fig">
      <span className="wl-label">{label}</span>
      <p className={`dnr-fig-num wl-num${tone === "lume" ? " dnr-fig-lume" : ""}`} style={tone === "depth" ? { color: vizColor(4) } : undefined}>{value}{unit ? <small> {unit}</small> : null}</p>
      <span className="text-small text-ink-2">{sub}</span>
    </div>
  );
}

/** The last reports in the window, summed up, each figure with how many reports gave it. */
export function DnrRecent({ season }: { season: DnrSeason }) {
  const r = season.recent;
  if (!r) return null;
  return (
    <section className="wl-panel wl-glass-panel dnr-card" aria-labelledby="dnr-recent" data-dnr-recent>
      <div className="dnr-head">
        <h2 id="dnr-recent" className="wl-label m-0">{r.reports === 1 ? "The last DNR report" : `The last ${r.reports} DNR reports`}</h2>
        <Chip kind="source">DNR · {r.from === r.to ? day(r.to) : `${day(r.from)}–${day(r.to)}`}</Chip>
      </div>
      <div className="dnr-figs">
        {r.lure ? <Fig label="Lure" value={r.lure.name} sub={`${r.lure.n} of ${r.reports}`} tone="lume" /> : null}
        {r.down ? <Fig label="Down" value={range(r.down)} unit="ft" sub={`${r.down.n} of ${r.reports}`} tone="depth" /> : null}
        {r.water ? <Fig label="Water" value={range(r.water)} unit="ft" sub={`${r.water.n} of ${r.reports}`} /> : null}
      </div>
      {r.color ? <p className="text-small text-ink">{cap(r.color.name)} named in {r.color.n} of {r.reports}.</p> : null}
    </section>
  );
}

/** Every boat report of the season as a bar: how far down over the water depth fished. Tap one for the DNR's words. */
export function DnrSeasonChart({ season }: { season: DnrSeason }) {
  const reports = season.reports;
  const [picked, setPicked] = useState<string | null>(null);
  if (!reports.length) return null;
  const deepest = Math.max(...reports.map((r) => Math.max(r.water?.max ?? 0, r.down?.max ?? 0)), 50);
  const scale = Math.ceil(deepest / 50) * 50;
  const pct = (ft: number) => `${(ft / scale) * 100}%`;
  const shown: SeasonReport | undefined = reports.find((r) => r.report_date === picked);
  return (
    <section className="wl-panel wl-glass-panel dnr-card" data-dnr-season>
      <ChartFrame title="How far down, this season" hint="Tap a report" source={`${SOURCE} · boat reports with depths`}
        table={{ caption: "Each DNR report: how far down and the water depth fished", head: ["Report", "Down", "Water"],
          rows: reports.map((r) => [day(r.report_date), r.down ? words(r.down) : "Not given", r.water ? words(r.water) : "Not given"]) }}>
        <div className="dnr-season" style={{ gridTemplateColumns: `repeat(${reports.length}, minmax(0, 1fr))` }} role="list" aria-label="DNR reports this season, oldest first">
          {reports.map((r) => (
            <button key={r.report_date} type="button" role="listitem" className="dnr-col" aria-pressed={picked === r.report_date} data-report={r.report_date}
              aria-label={`${day(r.report_date)}: ${r.down ? `${words(r.down)} down` : "no depth down"}${r.water ? ` in ${words(r.water)} of water` : ""}`}
              onClick={() => setPicked((p) => (p === r.report_date ? null : r.report_date))}>
              <span className="dnr-track" aria-hidden="true">
                {r.water ? <span className="dnr-water" style={{ top: pct(r.water.min), height: pct(Math.max(2, r.water.max - r.water.min)) }} /> : null}
                {r.down ? <span className="dnr-down" style={{ top: pct(r.down.min), height: pct(Math.max(3, r.down.max - r.down.min)), background: vizColor(4) }} /> : null}
              </span>
              <span className="dnr-date" aria-hidden="true">{reports.length > 8 ? Number(r.report_date.slice(8, 10)) : day(r.report_date)}</span>
            </button>
          ))}
        </div>
        <p className="dnr-key text-small text-ink-2">
          <span><i className="dnr-key-down" style={{ background: vizColor(4) }} aria-hidden="true" />How far down</span>
          <span><i className="dnr-key-water" aria-hidden="true" />Water depth fished</span>
          <span>0 to {scale} ft · {day(reports[0]!.report_date)} to {day(reports.at(-1)!.report_date)}</span>
        </p>
      </ChartFrame>
      {shown ? (
        <div className="dnr-quote" role="status" data-dnr-quote>
          <span className="wl-label">DNR · {day(shown.report_date)}</span>
          {/* The DNR's own words, shown as plain text. Nothing in them is acted on. */}
          <p className="text-ink">{shown.text ?? "The DNR's words for this report weren't stored."}</p>
          <span className="text-small text-ink-3">Shown as the DNR wrote it</span>
        </div>
      ) : null}
    </section>
  );
}

/** No report in the window: say why, and show the lake model's water today. */
export function DnrOffSeason({ season, lake, port }: { season: DnrSeason; lake: LakeToday | null; port: string }) {
  if (season.recent) return null;
  return (
    <section className="wl-panel wl-glass-panel dnr-card" aria-labelledby="dnr-off" data-dnr-off>
      <h2 id="dnr-off" className="text-ui m-0">No DNR report for {port} lately</h2>
      <p className="text-small text-ink-2">The DNR&apos;s weekly reports run from spring to fall.{season.last_report ? ` The last one for ${port} was ${day(season.last_report)}.` : ""}</p>
      {lake ? (
        <>
          <div className="dnr-head"><span className="wl-label">The lake today</span><Chip kind="source">Lake model</Chip></div>
          <div className="dnr-figs" data-lake-today>
            {lake.surface_f !== null ? <Fig label="Surface" value={`${lake.surface_f}`} unit="°F" sub="mid point" /> : null}
            <Fig label="Break" value={lake.break_ft !== null ? `${lake.break_ft}` : "None"} unit={lake.break_ft !== null ? "ft" : undefined} sub="modeled" tone="depth" />
            <Fig label="Water" value={`${lake.bottom_ft}`} unit="ft" sub="mid point" />
          </div>
        </>
      ) : null}
    </section>
  );
}
