"use client";

import { portSlug } from "@/lib/lake-map";
import Link from "next/link";
import { REVEAL_MS } from "@/components/ui/reveal";
import { Check, ChevronRight, CircleAlert, CircleCheck, CircleX, Clock, TriangleAlert } from "lucide-react";
import { useEffect, useId, useState } from "react";
import type { EngineResult, Setup, SetupLureType, Tag } from "@recommender/engine";
import type { Recommendation } from "@/server/recommend";
import type { Explanation, Reason } from "@/server/agent/schema";
import { Chip, ChipRow, CONFIDENCE, EVIDENCE_TAGS, TagButton } from "@/components/ui/chip";
import { Button } from "@/components/ui/button";
import { MutedPanel, Panel, PanelBody, PanelHeader, Zone } from "@/components/ui/panel";
import { DataField, FieldGrid } from "@/components/ui/data-field";
import { Gauge } from "@/components/ui/gauge";
import { List, ListRow } from "@/components/ui/list-row";
import { ChartFrame } from "@/components/charts/frame";
import { RangeBars } from "@/components/charts/range-bars";
import { WaterColumnChart } from "@/components/charts/water-column";
import { evidenceShare, profileBreak, speedRows, waterColumn, type ProfileSource } from "@/lib/water-column";
import { LureZoom } from "@/components/ui/lure-zoom";
import { zoomSpread } from "@/lib/lure-zoom";
import { basisRows, capBadges, conditionChips, dataAge } from "@/lib/chips";
import { monthName } from "@/lib/format";
import { caveatsToShow, FOOTER, KNOWN_LIMITS, TAG_EXPLAINER, typeName } from "@/lib/reasons";
import { coverageLimit } from "@/lib/year-round";
import { SeasonNote } from "./season-note";
import { HomeForecast } from "./forecast-panel";
import { AnswerBody, AnswerShell, WaterNow } from "./home-answer";
import { Collapsible } from "@/components/ui/collapsible";
import { useSections } from "@/lib/use-sections";
import { columnSummary, spreadDepth, whySummary } from "@/lib/home-top";
import { topReasons } from "@/lib/dashboard";
import type { ReactNode } from "react";

const CONFIDENCE_ICON = { high: CircleCheck, medium: CircleAlert, low: CircleX } as const;
type Range = { min: number; max: number };
const span = (r: Range, digits = 0) => (r.min === r.max ? r.min.toFixed(digits) : `${r.min.toFixed(digits)} to ${r.max.toFixed(digits)}`);

/**
 * One reason with its evidence tags. A tag is the one chip that is a button: tapping it opens
 * one fixed sentence about that kind of evidence under the reason, and tapping again closes it.
 * The tags sit in a fixed-width column so every reason's text starts at the same edge.
 */
function ReasonRow({ tags, text }: { tags: Tag[]; text: string }) {
  const [open, setOpen] = useState<Tag | null>(null);
  const id = useId();
  return (
    <li className="why-reason">
      <span className="why-tags">
        {tags.map((t) => (
          <TagButton key={t} tone={EVIDENCE_TAGS[t].tone} aria-expanded={open === t} aria-controls={id} onClick={() => setOpen(open === t ? null : t)}>
            {EVIDENCE_TAGS[t].label}
          </TagButton>
        ))}
      </span>
      <p className="why-text">{text}</p>
      <p id={id} className="why-explain">{open ? <span key={open} className="wl-enter block">{TAG_EXPLAINER[open]}</span> : null}</p>
    </li>
  );
}

/** How much of a setup's reasoning rests on each kind of evidence: one row per tag on the 6-column grid, name, bar, count. */
function EvidenceMeter({ reasons }: { reasons: Reason[] }) {
  const share = evidenceShare(reasons);
  if (!share.total) return null;
  return (
    <div className="why-section">
      <p className="wl-label why-head">What these reasons rest on<span className="why-head-n">{share.total} {share.total === 1 ? "reason" : "reasons"}</span></p>
      <ul className="why-meter">
        {share.rows.map((r) => (
          <li key={r.tag}>
            <span className="why-meter-name">{r.label}</span>
            <span className="why-meter-track" aria-hidden="true">{r.count ? <span style={{ width: `${(r.count / share.total) * 100}%` }} /> : null}</span>
            <span className="sr-only"> · </span>
            <span className="why-meter-n">{r.count}{r.count ? <span className="sr-only"> of {share.total} {share.total === 1 ? "reason" : "reasons"}</span> : null}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SetupCard({ type, setups, reasons, traits, open, onToggle }: { type: SetupLureType; setups: Setup[]; reasons: Reason[]; traits: Recommendation["traits"]; open: boolean; onToggle: (open: boolean) => void }) {
  const first = setups[0]!;
  return (
    <Panel id={`setup-${type}`}>
      <PanelHeader
        title={typeName(type, first.body_style)}
        right={
          <ChipRow>
            {first.position === "deepest" ? <Chip>Deepest lines</Chip> : null}
            <Chip>{setups.length} {setups.length === 1 ? "line" : "lines"}</Chip>
          </ChipRow>
        }
      />
      <FieldGrid>
        <DataField label="Depth" size="lg" value={span(first.depth_ft)} unit="ft down" />
        <DataField label="Speed at the lure" size="lg" value={span(first.speed_mph, 1)} unit="mph" />
      </FieldGrid>
      <div className="border-t border-border">
        <List>
          {setups.map((s, i, all) => {
            const t = traits[s.finish_id];
            const badges = capBadges([
              ...(i === 0 ? [<Chip key="top" tone="lume">Top pick</Chip>] : []),
              ...(t?.glow ? [<Chip key="glow" kind="source">Glow</Chip>] : []),
              ...(t?.uv ? [<Chip key="uv" kind="source">UV</Chip>] : []),
              ...(t?.house_brand ? [<Chip key="house" kind="source" tone="lume">House brand</Chip>] : []),
            ]);
            return (
              <ListRow
                key={s.rank} rank={s.rank}
                lead={t ? <LureZoom spread={zoomSpread(all, traits)} at={all.filter((x) => traits[x.finish_id]).indexOf(s)} picture={t} size={44} name={s.finish_name} kicker={`${typeName(s.lure_type, s.body_style)}${i === 0 ? " · top pick" : ""}`} lure={`${s.lure_name} · ${typeName(s.lure_type, s.body_style)}`} marks={[t.glow ? "Glow" : null, t.uv ? "UV" : null, t.house_brand ? "House brand" : null].filter((m): m is string => Boolean(m))} /> : undefined}
                title={<span>{s.finish_name}</span>}
                chips={<>{badges.shown}{badges.more ? <Chip>+{badges.more}</Chip> : null}</>}
                sub={
                  <>
                    {s.lure_name}
                    {s.attractor_name ? `, behind a ${s.attractor_finish_name?.toLowerCase()} ${s.attractor_name}` : ""}
                    {s.leader_in ? `, ${s.leader_in} inch leader` : ""}
                    {s.breaks_rule ? <span className="block text-warn">Closest match. Breaks rule {s.breaks_rule}.</span> : null}
                  </>
                }
              />
            );
          })}
        </List>
      </div>
      <details className="border-t border-border px-4" open={open} onToggle={(e) => onToggle(e.currentTarget.open)}>
        <summary className="flex min-h-touch cursor-pointer list-none items-center gap-2 rounded-md text-ink [&::-webkit-details-marker]:hidden">
          <ChevronRight size={20} strokeWidth={2.5} aria-hidden="true" className={`shrink-0 text-ink-3 transition-transform duration-150 ${open ? "rotate-90" : ""}`} />
          Why this setup
        </summary>
        <ul className="flex flex-col pb-2">
          {reasons.map((r) => <ReasonRow key={r.text} tags={r.tags} text={r.text} />)}
        </ul>
        <EvidenceMeter reasons={reasons} />
      </details>
    </Panel>
  );
}

/** The plan: the speed gauge, how many lines, how sure the app is and why, and what the setup is based on. */
export function PlanPanel({ rec, explanation, writing, onConditions, onEdit, className = "" }: {
  rec: Recommendation; explanation: Explanation; writing: boolean; onConditions: () => void; onEdit: () => void; className?: string;
}) {
  const result: EngineResult = rec.engine;
  const confidence = CONFIDENCE[rec.confidence];
  const c = rec.conditions;
  const modeled = c.temp_source_level === "1m";
  const age = dataAge(c.age_minutes, c.limits.fresh_hours, modeled ? { forecast: Boolean(c.model?.is_forecast) } : null);
  const chips = conditionChips({
    // The chip says whose number it is: a buoy's when one is reporting, the model's otherwise.
    water: { temp_f: c.water_temp_surface_f, has_station: c.surface_source === "Measured", modeled: c.surface_source === "Modeled" }, inputs: rec.inputs, sources: rec.sources, upwelling: Boolean(result.upwelling_likely),
  });
  const lines = result.setups.length;
  const own = result.personal ?? null;
  return (
    <Panel className={className}>
          <div className="flex flex-wrap items-center gap-4 border-b border-border p-4">
            {result.spread_speed_mph ? (
              <Gauge
                label="Speed" range={result.spread_speed_mph} unit="mph"
                describe={`Run the whole spread at ${span(result.spread_speed_mph, 1)} mph at the lure, on a scale from 1 to 4 mph.`}
              />
            ) : null}
            <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
              {result.spread_speed_mph ? (
                <div>
                  <p className="wl-label">Run the whole spread</p>
                  <p className="text-ink-2">at the lure, on {lines} {lines === 1 ? "line" : "lines"}</p>
                </div>
              ) : null}
              <Chip tone={confidence.tone} icon={CONFIDENCE_ICON[rec.confidence]}>{confidence.label}</Chip>
              <Chip tone={age.tone} icon={Clock}>{age.text}</Chip>
            </div>
          </div>
          <PanelBody className="flex flex-col gap-3">
            {/* The one place that says where depth came from and why confidence is what it is. */}
            <p className="text-ink-2">{explanation.confidence_reason}</p>
            {/* The angler's own log: what it did to this spread, or how far it is from being used. Shown only to them. */}
            {own && (own.status !== "too_few" || own.passes > 0) ? (
              <div data-your-log className="flex flex-col items-start gap-1 rounded-md bg-surface-1 p-3">
                <Chip tone="ember">Your log</Chip>
                <p className="text-small text-ink-2">
                  {own.status === "too_few"
                    ? `${own.passes} of ${own.passes + own.needed} passes at this depth, near here, around this time of year. ${own.needed} more before your own results are used.`
                    : own.status === "applied"
                      ? `Your own results moved ${own.best!.level === "finish" ? own.best!.name : own.best!.name.toLowerCase()} to the top. The counts are under Why this setup.`
                      : `${own.passes} passes at this depth, near here, around this time of year. The rules' order stands.`}
                  {own.speed ? ` Speed narrowed to ${own.speed.band.min.toFixed(1)} to ${own.speed.band.max.toFixed(1)} mph, inside the rules' ${own.speed.from.min.toFixed(1)} to ${own.speed.from.max.toFixed(1)}.` : ""}
                </p>
              </div>
            ) : null}
            {writing ? (
              <p role="status" aria-live="polite" className="flex items-center gap-2 text-small text-ink-3">
                <span aria-hidden="true" className="pulse h-2 w-2 rounded-full bg-lume" />Writing reasons…
              </p>
            ) : <p role="status" aria-live="polite" className="sr-only" />}
            <ul className="wl-chiprow" aria-label="What the setup is based on">
              {chips.map((chip) => <li key={chip.text} className="flex"><Chip kind="source" tone={chip.tone}>{chip.text}</Chip></li>)}
            </ul>
            <div className="-mx-4 -mb-2 flex flex-wrap">
              <Button variant="quiet" onClick={onConditions}>View conditions</Button>
              <Button variant="quiet" onClick={onEdit}>Change conditions</Button>
            </div>
          </PanelBody>
        </Panel>
  );
}

/** The water column for a result: the lures against the same profile the depth came from (the angler's probe, a buoy, or the lake model). */
export function columnFor(rec: Recommendation) {
  const c = rec.conditions, result = rec.engine;
  const point = c.model?.points.find((x) => x.label === c.model!.point) ?? null;
  const probed = rec.probe?.used ? rec.probe : null;
  const measured = !probed && rec.temp_source_level === 1 && c.temp_profile ? c.temp_profile : null;
  const modelPt = !probed && rec.temp_source_level === "1m" && c.model && point ? point : null;
  const source: ProfileSource | null = probed ? { kind: "probe", minutes_ago: probed.minutes_ago }
    : measured ? { kind: "buoy", station: c.temp_station?.name ?? "A buoy", age_minutes: c.age_minutes }
    : modelPt ? { kind: "model", point: c.model!.point, age_hours: c.model!.age_hours, forecast: c.model!.is_forecast } : null;
  const one = (d: number | null) => (d === null ? null : { min: d, max: d });
  const column = waterColumn({
    setups: result.setups, profile: probed ? probed.profile : measured ?? modelPt?.profile ?? null,
    break_ft: probed ? one(probed.break_depth_ft) : measured ? one(profileBreak(measured, c.limits.break_min_drop_f ?? 0)) : modelPt?.break_ft ?? null,
    source, depth_kind: rec.sources.depth_kind,
  });
  // Why there is no break, when the profile is there but the water is mixed: its coldest and warmest readings.
  const temps = (probed ? probed.profile : measured ?? modelPt?.profile ?? null)?.map((p) => p.temp_f) ?? [];
  const mixed = !column.break_ft && !probed && temps.length >= 2 ? { min_f: Math.min(...temps), max_f: Math.max(...temps) } : null;
  return { column, source, point, mixed };
}

export function Result({ rec, explanation, writing, modeAnswered, onConditions, onEdit, desk = false, date = "", isToday = true, youSaid = null }: {
  rec: Recommendation; explanation: Explanation; writing: boolean; modeAnswered: boolean;
  /** On the desktop dashboard the plan panel and the water column are drawn in its rows above, so they are left out here. Everything else stays. */
  desk?: boolean;
  onConditions: () => void; onEdit: () => void;
  /** Phone only: the trip date, whether it is today, and the You said row, which sits under the season row. */
  date?: string; isToday?: boolean; youSaid?: ReactNode;
}) {
  if (!desk) return <PhoneResult {...{ rec, explanation, writing, modeAnswered, onConditions, onEdit, date, isToday, youSaid }} />;
  return <DeskRest {...{ rec, explanation, writing, modeAnswered, onConditions, onEdit }} />;
}

/** The desktop dashboard's lower rows: everything the phone result shows that the dashboard's cards above do not. */
function DeskRest({ rec, explanation, writing, modeAnswered, onConditions, onEdit }: {
  rec: Recommendation; explanation: Explanation; writing: boolean; modeAnswered: boolean; onConditions: () => void; onEdit: () => void;
}) {
  const desk = true;
  const result: EngineResult = rec.engine;
  const c = rec.conditions;
  const lines = result.setups.length;
  const { column } = columnFor(rec);
  const speeds = speedRows(result.setups);
  void writing; void onEdit; void onConditions;
  // The lines themselves, their pictures, flashers and reasons are in the cards above: Lure details and Why the app thinks so.
  const toLure = (type: string) => document.getElementById(`setup-${type}`)?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  return (
    <div className={desk ? "dash-rest" : "flex flex-col gap-8"}>
      {/* Zone 1, the plan. No label: it is the top of the page. */}
      <div className="flex flex-col gap-3">
        {/* The page's h1, the port and date, is at the top of Home. On the dashboard the season sits under its header. */}
        {desk ? null : <SeasonNote rec={rec} />}
        {/* Said only when the angler chose where to fish. Where the fish are this time of year is the brief's to say. */}
        {modeAnswered || result.water_depth_ft ? (
          <p className="text-ink-2">
            {modeAnswered ? (result.mode === "staging" ? "This setup is for staging fish. " : "This setup is for offshore fish. ") : ""}
            {result.water_depth_ft ? `Fish over ${result.water_depth_ft.min} to ${result.water_depth_ft.max} ft of water.` : ""}
          </p>
        ) : null}
        {/* The angler's pinned notes, in their own words and under their own heading. Plain text: nothing in a note is acted on. */}
        {rec.notes?.length ? (
          <Panel>
            <PanelHeader title="Your notes" right={<Chip tone="neutral">Your own words</Chip>} />
            <ul className="divide-y divide-border">
              {rec.notes.map((n) => (
                <li key={n.id} className="flex flex-col gap-1 p-4">
                  <p className="whitespace-pre-wrap break-words">{n.body}</p>
                  <p className="text-small text-ink-3">{n.subject}, {new Date(n.written_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</p>
                </li>
              ))}
            </ul>
          </Panel>
        ) : null}
        {/* A reading of the angler's own that was set aside: said here, so the fall back down the ladder is no surprise. */}
        {rec.probe && !rec.probe.used ? <p role="status" className="rounded-md bg-warn-soft p-3 text-warn">{c.messages.find((m) => m.startsWith("Your probe reading")) ?? "Your probe reading was not used."}</p> : null}
      </div>

      {lines && speeds ? <Zone label={`Your spread · ${lines} ${lines === 1 ? "line" : "lines"}`}>
        {lines && (!desk || speeds) ? (
          <Panel>
            <PanelBody className="flex flex-col gap-6">
              {desk ? null : <WaterColumnChart column={column} onLure={toLure} />}
              {/* With one lure type the gauge already says the speed. */}
              {speeds ? (
                <ChartFrame
                  title="Speed by lure type" source="At the lure, from the rules for this spread."
                  table={{ caption: "Speed at the lure by lure type", head: ["Lure type", "From", "To"], rows: [...speeds.map((r) => [r.label, `${r.min.toFixed(1)} mph`, `${r.max.toFixed(1)} mph`]), ...(result.spread_speed_mph ? [["Whole spread", `${result.spread_speed_mph.min.toFixed(1)} mph`, `${result.spread_speed_mph.max.toFixed(1)} mph`]] : [])] }}
                >
                  <RangeBars
                    label="Speed at the lure by lure type" unit="mph" band={result.spread_speed_mph} bandLabel={result.spread_speed_mph ? `Whole spread ${span(result.spread_speed_mph, 1).replace(" to ", "–")} mph` : undefined}
                    rows={speeds.map((r) => ({ ...r, tap: `${r.label}: ${r.min.toFixed(1)} to ${r.max.toFixed(1)} mph at the lure` }))}
                  />
                </ChartFrame>
              ) : null}
            </PanelBody>
          </Panel>
        ) : null}
      </Zone> : null}

      {explanation.report_notes.length ? (
        <Zone label="Recent reports">
          <Panel className="p-4">
            <ul className="flex flex-col gap-3">
              {explanation.report_notes.map((n) => (
                <li key={n.text} className="flex items-start gap-3">
                  {/* A note with no verdict only says what the report held. */}
                  {n.agrees === null ? <Chip tone="neutral">Report</Chip> : <Chip tone={n.agrees ? "lume" : "warn"} icon={n.agrees ? Check : TriangleAlert}>{n.agrees ? "Agrees" : "Conflicts"}</Chip>}
                  <span className="text-ink-2">{n.text} <span className="text-ink-2">Michigan DNR, {monthName(n.report_date)}.</span></span>
                </li>
              ))}
            </ul>
          </Panel>
        </Zone>
      ) : null}

      {/* No report recent enough to use: said plainly, with the last one and its date. It did not shape the setup. */}
      {rec.reports_paused ? (
        <Zone label="Last report">
          <Panel className="flex flex-col gap-2 p-4" data-reports-paused>
            <p>{rec.reports_paused.line}</p>
            {rec.reports_paused.note ? <p className="text-ink-2">{rec.reports_paused.note} <span>Michigan DNR, {monthName(rec.reports_paused.last_date)}.</span></p> : null}
            <p className="text-small text-ink-2">It is too old to use, so it did not shape this setup.</p>
          </Panel>
        </Zone>
      ) : null}

      <Zone label="Good to know">
        <MutedPanel className="text-small text-ink-2">
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {[...caveatsToShow(explanation.caveats, rec.sources.depth), ...(rec.reports_apply && rec.reports.length === 0 && !rec.reports_paused ? ["No Michigan DNR fishing report for this port or its neighbors in the last 21 days."] : []), coverageLimit(result.season ?? { cold: false }), ...KNOWN_LIMITS].map((line) => <li key={line}>{line}</li>)}
          </ul>
          <p className="mt-3 border-t border-border pt-3">{FOOTER}</p>
        </MutedPanel>
      </Zone>

    </div>
  );
}

type PanelKey = "column" | "why" | "details";
/** Scrolls to a section; `afterOpen` waits for a panel that is just opening to finish growing, so the scroll lands where the section ends up. */
const scrollTo = (id: string, afterOpen = false) => {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const go = () => document.getElementById(id)?.scrollIntoView({ block: "start", behavior: reduced ? "auto" : "smooth" });
  if (afterOpen && !reduced) setTimeout(go, REVEAL_MS + 30); else requestAnimationFrame(go);
};

/**
 * The phone result (docs/HOME-TOP.md): the answer, today's water, the forecast, who the setup is for, what the angler said,
 * then the evidence in three closed panels. Nothing the result showed before is gone; most of it is in the panels.
 */
function PhoneResult({ rec, explanation, writing, modeAnswered, onConditions, onEdit, date, isToday, youSaid }: {
  rec: Recommendation; explanation: Explanation; writing: boolean; modeAnswered: boolean; onConditions: () => void; onEdit: () => void; date: string; isToday: boolean; youSaid: ReactNode;
}) {
  const result: EngineResult = rec.engine;
  const c = rec.conditions;
  const [openType, setOpenType] = useState<Record<string, boolean>>({});
  // Each panel is remembered on its own, like the Forecast toggle.
  const column = useSections<"open">("home-column-open", { open: false });
  const why = useSections<"open">("home-why-open", { open: false });
  const details = useSections<"open">("home-details-open", { open: false });
  const panel: Record<PanelKey, ReturnType<typeof useSections<"open">>> = { column, why, details };
  /** Opens a panel; true when it was closed, so a scroll into it waits for it to open. */
  const show = (k: PanelKey) => { const closed = !panel[k].open.open; if (closed) panel[k].setAll(true); return closed; };

  const groups: { type: SetupLureType; setups: Setup[] }[] = [];
  for (const s of result.setups) {
    const last = groups[groups.length - 1];
    if (last && last.type === s.lure_type) last.setups.push(s); else groups.push({ type: s.lure_type, setups: [s] });
  }
  const lines = result.setups.length;
  const { column: col, point } = columnFor(rec);
  const speeds = speedRows(result.setups);
  const isOpen = (type: string, i: number) => openType[type] ?? i === 0;
  const toLure = (type: string) => { const opened = show("details"); scrollTo(`setup-${type}`, opened); };
  const toWhy = () => { const opened = show("why"); scrollTo("home-why", opened); };
  // A rule chip on the brief opens its reason in Why the app thinks so.
  useEffect(() => { const open = () => toWhy(); window.addEventListener("fathom:open-why", open); return () => window.removeEventListener("fathom:open-why", open); });
  const depth = spreadDepth(result.setups);
  const reasons = topReasons(explanation.groups, 99);
  const basis = basisRows({
    water: { temp_f: c.water_temp_surface_f, has_station: c.surface_source === "Measured", modeled: c.surface_source === "Modeled" }, inputs: rec.inputs, sources: rec.sources, upwelling: Boolean(result.upwelling_likely),
  });
  const own = result.personal ?? null;
  const age = dataAge(c.age_minutes, c.limits.fresh_hours, c.temp_source_level === "1m" ? { forecast: Boolean(c.model?.is_forecast) } : null);

  return (
    <div className="home-top" data-phone-result>
      {/* A reading of the angler's own that was set aside: said ahead of the answer it changed. */}
      {rec.probe && !rec.probe.used ? <p role="status" className="rounded-md bg-warn-soft p-3 text-warn">{c.messages.find((m) => m.startsWith("Your probe reading")) ?? "Your probe reading was not used."}</p> : null}

      <AnswerShell rec={rec} date={date} isToday={isToday}>
        <AnswerBody rec={rec} breakFt={col.break_ft} waterFt={point?.water_depth_ft ?? null} onLure={toLure} onWhy={toWhy} />
      </AnswerShell>

      <WaterNow rec={rec} date={date} onConditions={onConditions} />
      <HomeForecast c={c} />
      <SeasonNote rec={rec} chips={false} />
      {youSaid}

      {lines ? (
        <Collapsible title="Water column" summary={depth ? columnSummary(depth, col.break_ft) : undefined} open={column.open.open} onToggle={() => column.toggle("open")}>
          <div className="p-4" data-panel="column"><WaterColumnChart column={col} onLure={toLure} /></div>
        </Collapsible>
      ) : null}

      <div id="home-why">
        <Collapsible title="Why the app thinks so" summary={whySummary(reasons.all)} open={why.open.open} onToggle={() => why.toggle("open")}>
          <div className="why" data-panel="why">
            {/* How old the data is, what kind of fish, and why confidence is what it is: the lead, in plain words. */}
            <div className="why-lead">
              <ChipRow>
                <Chip tone={age.tone} icon={Clock}>{age.text}</Chip>
              </ChipRow>
              {modeAnswered || result.water_depth_ft ? (
                <p className="why-text">
                  {modeAnswered ? (result.mode === "staging" ? "This setup is for staging fish. " : "This setup is for offshore fish. ") : ""}
                  {result.water_depth_ft ? `Fish over ${result.water_depth_ft.min} to ${result.water_depth_ft.max} ft of water.` : ""}
                </p>
              ) : null}
              <p className="why-text text-ink-2">{explanation.confidence_reason}</p>
            </div>
            {own && (own.status !== "too_few" || own.passes > 0) ? (
              <div data-your-log className="why-own">
                <Chip tone="ember">Your log</Chip>
                <p className="text-small text-ink-2">
                  {own.status === "too_few"
                    ? `${own.passes} of ${own.passes + own.needed} passes at this depth, near here, around this time of year. ${own.needed} more before your own results are used.`
                    : own.status === "applied"
                      ? `Your own results moved ${own.best!.level === "finish" ? own.best!.name : own.best!.name.toLowerCase()} to the top. The counts are under Why this setup.`
                      : `${own.passes} passes at this depth, near here, around this time of year. The rules' order stands.`}
                  {own.speed ? ` Speed narrowed to ${own.speed.band.min.toFixed(1)} to ${own.speed.band.max.toFixed(1)} mph, inside the rules' ${own.speed.from.min.toFixed(1)} to ${own.speed.from.max.toFixed(1)}.` : ""}
                </p>
              </div>
            ) : null}
            {basis.length ? (
              <div className="why-section">
                <p className="wl-label why-head">Based on</p>
                {/* One input a row: what it is, its value, where it came from. The dot repeats the source word. */}
                <ul className="why-basis" aria-label="What the setup is based on">
                  {basis.map((b) => (
                    <li key={b.label}>
                      <span className="why-basis-label">{b.label}</span>
                      {b.value ? <span className="why-basis-value"> {b.value}</span> : null}
                      <span className="sr-only"> · </span>
                      <span className="why-basis-source"><span className={`why-dot why-dot-${b.tone}`} aria-hidden="true" /><span className="why-basis-word">{b.source}</span></span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <div className="why-section">
              <p className="wl-label why-head">Reasons<span className="why-head-n">{reasons.all.length}</span></p>
              {writing ? (
                <p role="status" aria-live="polite" className="flex items-center gap-2 text-small text-ink-3">
                  <span aria-hidden="true" className="pulse h-2 w-2 rounded-full bg-lume" />Writing reasons…
                </p>
              ) : <p role="status" aria-live="polite" className="sr-only" />}
              <ul className="why-reasons">{reasons.all.map((r) => <ReasonRow key={r.text} tags={r.tags as Tag[]} text={r.text} />)}</ul>
            </div>
            <EvidenceMeter reasons={reasons.all.map((r) => ({ text: r.text, tags: r.tags as Tag[], rule_codes: [] }))} />
            <div className="why-actions">
              <Button onClick={onEdit}>Change conditions</Button>
              {/* Every report behind the setup, on the reports screen (docs/REPORTS-SCREEN.md). */}
              <Link href={`/port/${portSlug(c.port.name)}/reports`} className="wl-btn wl-glass-control">Fishing reports</Link>
            </div>
          </div>
        </Collapsible>
      </div>

      <Collapsible title="Lure details" summary="Colours, lures and how to run them" open={details.open.open} onToggle={() => details.toggle("open")}>
        <div className="flex flex-col gap-6 p-3" data-panel="details">
          {speeds ? (
            <Panel>
              <PanelBody>
                <ChartFrame
                  title="Speed by lure type" source="At the lure, from the rules for this spread."
                  table={{ caption: "Speed at the lure by lure type", head: ["Lure type", "From", "To"], rows: [...speeds.map((r) => [r.label, `${r.min.toFixed(1)} mph`, `${r.max.toFixed(1)} mph`]), ...(result.spread_speed_mph ? [["Whole spread", `${result.spread_speed_mph.min.toFixed(1)} mph`, `${result.spread_speed_mph.max.toFixed(1)} mph`]] : [])] }}
                >
                  <RangeBars
                    label="Speed at the lure by lure type" unit="mph" band={result.spread_speed_mph} bandLabel={result.spread_speed_mph ? `Whole spread ${span(result.spread_speed_mph, 1).replace(" to ", "–")} mph` : undefined}
                    rows={speeds.map((r) => ({ ...r, tap: `${r.label}: ${r.min.toFixed(1)} to ${r.max.toFixed(1)} mph at the lure` }))}
                  />
                </ChartFrame>
              </PanelBody>
            </Panel>
          ) : null}
          {groups.map((g, i) => (
            <SetupCard key={g.type} type={g.type} setups={g.setups} traits={rec.traits} open={isOpen(g.type, i)} onToggle={(o) => setOpenType((now) => ({ ...now, [g.type]: o }))} reasons={explanation.groups.find((x) => x.lure_type === g.type)?.reasons ?? []} />
          ))}
          {rec.notes?.length ? (
            <Panel>
              <PanelHeader title="Your notes" right={<Chip tone="neutral">Your own words</Chip>} />
              <ul className="divide-y divide-border">
                {rec.notes.map((n) => (
                  <li key={n.id} className="flex flex-col gap-1 p-4">
                    <p className="whitespace-pre-wrap break-words">{n.body}</p>
                    <p className="text-small text-ink-3">{n.subject}, {new Date(n.written_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</p>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
          {explanation.report_notes.length ? (
            <section className="flex flex-col gap-3">
              <h3 className="wl-label">Recent reports</h3>
              <Panel className="p-4">
                <ul className="flex flex-col gap-3">
                  {explanation.report_notes.map((n) => (
                    <li key={n.text} className="flex items-start gap-3">
                      {n.agrees === null ? <Chip tone="neutral">Report</Chip> : <Chip tone={n.agrees ? "lume" : "warn"} icon={n.agrees ? Check : TriangleAlert}>{n.agrees ? "Agrees" : "Conflicts"}</Chip>}
                      <span className="text-ink-2">{n.text} <span className="text-ink-2">Michigan DNR, {monthName(n.report_date)}.</span></span>
                    </li>
                  ))}
                </ul>
              </Panel>
            </section>
          ) : null}
          {result.tips.length ? (
            <section className="flex flex-col gap-3">
              <h3 className="wl-label">{result.season?.cold ? "How to run it" : "If nothing bites"}</h3>
              <Panel className="px-4 py-2">
                <ul className="flex flex-col">{result.tips.map((tip) => <ReasonRow key={tip.rule_code} tags={["lore"]} text={tip.text} />)}</ul>
              </Panel>
            </section>
          ) : null}
          {rec.reports_paused ? (
            <section className="flex flex-col gap-3">
              <h3 className="wl-label">Last report</h3>
              <Panel className="flex flex-col gap-2 p-4" data-reports-paused>
                <p>{rec.reports_paused.line}</p>
                {rec.reports_paused.note ? <p className="text-ink-2">{rec.reports_paused.note} <span>Michigan DNR, {monthName(rec.reports_paused.last_date)}.</span></p> : null}
                <p className="text-small text-ink-2">It is too old to use, so it did not shape this setup.</p>
              </Panel>
            </section>
          ) : null}
          <section className="flex flex-col gap-3">
            <h3 className="wl-label">Good to know</h3>
            <MutedPanel className="text-small text-ink-2">
              <ul className="flex list-disc flex-col gap-1 pl-5">
                {[...caveatsToShow(explanation.caveats, rec.sources.depth), ...(rec.reports_apply && rec.reports.length === 0 && !rec.reports_paused ? ["No Michigan DNR fishing report for this port or its neighbors in the last 21 days."] : []), coverageLimit(result.season ?? { cold: false }), ...KNOWN_LIMITS].map((line) => <li key={line}>{line}</li>)}
              </ul>
              <p className="mt-3 border-t border-border pt-3">{FOOTER}</p>
            </MutedPanel>
          </section>
        </div>
      </Collapsible>
    </div>
  );
}
