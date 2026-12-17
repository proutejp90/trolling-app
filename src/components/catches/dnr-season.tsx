"use client";
/**
 * What's working from the DNR's weekly reports and the lake model, with no anglers needed (docs/CATCHES-DNR.md, 2).
 * Every figure says where it came from; the DNR's own words show when a report is tapped.
 */
import { CalendarX2 } from "lucide-react";
import { useState } from "react";
import { ChartFrame } from "@/components/charts/frame";
import { vizColor } from "@/components/charts/hatch";
import { Chip } from "@/components/ui/chip";
import { ZoneBar } from "@/components/ui/zone-bar";
import type { DnrSeason, SeasonReport } from "@/lib/catches-dnr";
import type { LakeToday } from "@/server/catches";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;
const range = (r: { min: number; max: number }) => (r.min === r.max ? `${r.min}` : `${r.min}–${r.max}`);
const words = (r: { min: number; max: number }) => (r.min === r.max ? `${r.min} ft` : `${r.min} to ${r.max} ft`);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const SOURCE = "Michigan DNR weekly reports";

function Fig({ label, value, unit, sub, tone }: { label: string; value: string; unit?: string; sub: string; tone?: "lume" | "depth" | "sonar" }) {
  return (
    <div className="dnr-fig">
      <span className="wl-label">{label}</span>
      <p className={`dnr-fig-num wl-num${tone === "lume" ? " dnr-fig-lume" : ""}`} style={tone === "depth" ? { color: vizColor(4) } : tone === "sonar" ? { color: "var(--sonar)" } : undefined}>{value}{unit ? <small> {unit}</small> : null}</p>
      <span className="text-small text-ink-2">{sub}</span>
    </div>
  );
}

/** The last reports in the window, summed up, each figure with how many reports gave it. */
export function DnrRecent({ season }: { season: DnrSeason }) {
  const r = season.recent;
  if (!r) return null;
  return (
    <section className="catches-section" aria-labelledby="dnr-recent" data-dnr-recent>
      <div className="catches-label">
        <h2 id="dnr-recent" className="wl-label m-0">{r.reports === 1 ? "The last DNR report" : `The last ${r.reports} DNR reports`}</h2>
        <Chip kind="source">DNR · {r.from === r.to ? day(r.to) : `${day(r.from)}–${day(r.to)}`}</Chip>
      </div>
      <div className="wl-panel wl-glass-panel dnr-card">
        <div className="dnr-figs">
          {r.lure ? <Fig label="Lure" value={r.lure.name} sub={`${r.lure.n} of ${r.reports}`} tone="lume" /> : null}
          {r.down ? <Fig label="Down" value={range(r.down)} unit="ft" sub={`${r.down.n} of ${r.reports}`} tone="sonar" /> : null}
          {r.water ? <Fig label="Water" value={range(r.water)} unit="ft" sub={`${r.water.n} of ${r.reports}`} tone="sonar" /> : null}
        </div>
        {r.color ? <p className="text-small text-ink">{cap(r.color.name)} named in {r.color.n} of {r.reports}.</p> : null}
      </div>
    </section>
  );
}

/** The chart's depth scale: 0 to the deepest number, in steps of 50 ft, ticks every 100 (or 50 under 200). */
export function depthScale(reports: SeasonReport[]) {
  const deepest = Math.max(...reports.map((r) => Math.max(r.water?.max ?? 0, r.down?.max ?? 0)), 50);
  const scale = Math.ceil(deepest / 50) * 50;
  const every = scale > 200 ? 100 : 50;
  return { scale, ticks: Array.from({ length: Math.floor(scale / every) + 1 }, (_, i) => i * every) };
}

/** The chart's headline: the tapped report, or the newest one, in words. */
export function depthHeadline(r: SeasonReport) {
  if (!r.down) return r.water ? `No depth down given, in ${words(r.water)} of water` : "No depths given";
  return `${words(r.down)} down${r.water ? `, in ${words(r.water)} of water` : ""}`;
}

/** Every boat report of the season as a column: how far down over the water depth fished. Tap one for the DNR's words. */
export function DnrSeasonChart({ season }: { season: DnrSeason }) {
  const reports = season.reports;
  const [picked, setPicked] = useState<string | null>(null);
  if (!reports.length) return null;
  const { scale, ticks } = depthScale(reports);
  const pct = (ft: number) => `${(ft / scale) * 100}%`;
  const shown: SeasonReport | undefined = reports.find((r) => r.report_date === picked);
  const head = shown ?? reports.at(-1)!;
  return (
    <section className="catches-section" aria-labelledby="dnr-season-title" data-dnr-season>
      <div className="catches-label"><h2 id="dnr-season-title" className="wl-label m-0">How far down, this season</h2><span className="text-small text-ink-3">Tap a report</span></div>
      <div className="wl-panel wl-glass-panel dnr-card">
        <div className="dnr-headline" aria-live="polite" data-dnr-headline>
          <p className={`season-kicker ${shown ? "dnr-kicker-on" : ""}`}>{shown ? `${day(head.report_date)} report` : `Last report · ${day(head.report_date)}`}</p>
          <p className="dnr-headline-text">{depthHeadline(head)}</p>
        </div>
        <ChartFrame title="Feet down" source={`${SOURCE} · boat reports with depths · ${day(reports[0]!.report_date)} to ${day(reports.at(-1)!.report_date)}`}
          table={{ caption: "Each DNR report: how far down and the water depth fished", head: ["Report", "Down", "Water"],
            rows: reports.map((r) => [day(r.report_date), r.down ? words(r.down) : "Not given", r.water ? words(r.water) : "Not given"]) }}>
          <div className="dnr-plot">
            <div className="dnr-ticks" aria-hidden="true">{ticks.map((t) => <span key={t} style={{ top: pct(t) }}>{t}</span>)}</div>
            <div className="dnr-season" style={{ gridTemplateColumns: `repeat(${reports.length}, minmax(0, 1fr))` }} role="list" aria-label="DNR reports this season, oldest first">
              {reports.map((r) => (
                <button key={r.report_date} type="button" role="listitem" className="dnr-col" aria-pressed={picked === r.report_date} data-report={r.report_date}
                  aria-label={`${day(r.report_date)}: ${r.down ? `${words(r.down)} down` : "no depth down"}${r.water ? ` in ${words(r.water)} of water` : ""}`}
                  onClick={() => setPicked((p) => (p === r.report_date ? null : r.report_date))}>
                  <span className="dnr-track" aria-hidden="true">
                    {ticks.slice(1, -1).map((t) => <i key={t} className="dnr-grid" style={{ top: pct(t) }} />)}
                    {r.water ? <span className="dnr-water" style={{ top: pct(r.water.min), height: pct(Math.max(2, r.water.max - r.water.min)) }} /> : null}
                    {r.down ? <span className="dnr-down" style={{ top: pct(r.down.min), height: pct(Math.max(3, r.down.max - r.down.min)) }} /> : <span className="dnr-none">none</span>}
                  </span>
                  <span className="dnr-date" aria-hidden="true">{reports.length > 8 ? Number(r.report_date.slice(8, 10)) : day(r.report_date)}</span>
                </button>
              ))}
            </div>
          </div>
          <p className="dnr-key text-small text-ink-2">
            <span><i className="dnr-key-down" aria-hidden="true" />How far down</span>
            <span><i className="dnr-key-water" aria-hidden="true" />Water depth fished</span>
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
      </div>
    </section>
  );
}

/** The water column today as warm and cold bands either side of the modeled break, each labelled. */
export function lakeBands(lake: LakeToday) {
  if (lake.break_ft === null || lake.break_ft <= 0 || lake.break_ft >= lake.bottom_ft) return null;
  return [
    { kind: "warm" as const, label: `Warm · 0 to ${lake.break_ft} ft`, from: 0, to: lake.break_ft },
    { kind: "cold" as const, label: `Cold · ${lake.break_ft} to ${lake.bottom_ft} ft`, from: lake.break_ft, to: lake.bottom_ft },
  ];
}

/** No report in the window: say why, and show the lake model's water today. */
export function DnrOffSeason({ season, lake, port }: { season: DnrSeason; lake: LakeToday | null; port: string }) {
  if (season.recent) return null;
  const bands = lake ? lakeBands(lake) : null;
  return (
    <section className="catches-section" aria-labelledby="dnr-off" data-dnr-off>
      <div className="catches-label"><span className="wl-label">The lake today</span>{lake ? <Chip kind="source" tone="sonar">Lake model</Chip> : null}</div>
      <div className="wl-panel wl-glass-panel dnr-card">
        <div className="dnr-off-head">
          <Chip tone="warn" icon={CalendarX2}>Out of season</Chip>
          <h2 id="dnr-off" className="dnr-headline-text m-0">No DNR report for {port} lately</h2>
          <p className="text-small text-ink-2 m-0">The DNR&apos;s weekly reports run from spring to fall.{season.last_report ? ` The last one for ${port} was ${day(season.last_report)}.` : ""}</p>
        </div>
        {lake ? (
          <>
            <div className="dnr-figs" data-lake-today>
              {lake.surface_f !== null ? <Fig label="Surface" value={`${lake.surface_f}`} unit="°F" sub="mid point" tone="sonar" /> : null}
              <Fig label="Break" value={lake.break_ft !== null ? `${lake.break_ft}` : "None"} unit={lake.break_ft !== null ? "ft" : undefined} sub="modeled" tone="sonar" />
              <Fig label="Water" value={`${lake.bottom_ft}`} unit="ft" sub="mid point" tone="sonar" />
            </div>
            {bands ? <div data-lake-zones><ZoneBar label="Water column" bands={bands} describe={`Warm water from the surface to the break at ${lake.break_ft} ft, cold below it to the bottom at ${lake.bottom_ft} ft. Modeled.`} /></div> : null}
          </>
        ) : null}
      </div>
    </section>
  );
}
