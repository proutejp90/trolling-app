"use client";

import { Check, ChevronRight, CircleAlert, CircleCheck, CircleX, Clock, TriangleAlert } from "lucide-react";
import { useId, useState } from "react";
import type { EngineResult, Setup, SetupLureType, Tag } from "@recommender/engine";
import type { Recommendation } from "@/server/recommend";
import type { Explanation, Reason } from "@/server/agent/schema";
import { Chip, ChipRow, CONFIDENCE, EVIDENCE_TAGS, TagButton } from "@/components/ui/chip";
import { Button } from "@/components/ui/button";
import { MutedPanel, Panel, PanelBody, PanelHeader, Zone } from "@/components/ui/panel";
import { DataField, FieldGrid } from "@/components/ui/data-field";
import { Gauge } from "@/components/ui/gauge";
import { List, ListRow } from "@/components/ui/list-row";
import { ZoneBar } from "@/components/ui/zone-bar";
import type { TempBand } from "@/lib/temp-bands";
import { LurePicture } from "@/components/ui/lure-picture";
import { capBadges, conditionChips, dataAge } from "@/lib/chips";
import { measuredNow, monthName } from "@/lib/format";
import { nextSeasonStart } from "@/lib/home";
import { AlertNotice } from "./conditions-view";
import { caveatsToShow, FOOTER, KNOWN_LIMITS, TAG_EXPLAINER, TYPE_NAME } from "@/lib/reasons";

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
    <li>
      <div className="flex items-start gap-3">
        <span className="flex w-24 shrink-0 flex-col items-start">
          {tags.map((t) => (
            <TagButton key={t} tone={EVIDENCE_TAGS[t].tone} aria-expanded={open === t} aria-controls={id} onClick={() => setOpen(open === t ? null : t)}>
              {EVIDENCE_TAGS[t].label}
            </TagButton>
          ))}
        </span>
        <span className="flex min-h-touch items-center text-ink-2">{text}</span>
      </div>
      <p id={id} className="ml-[108px] text-small text-ink-3">{open ? TAG_EXPLAINER[open] : null}</p>
    </li>
  );
}

function SetupCard({ type, setups, reasons, traits, bands, startOpen }: { type: SetupLureType; setups: Setup[]; reasons: Reason[]; traits: Recommendation["traits"]; bands: TempBand[] | null; startOpen: boolean }) {
  const first = setups[0]!;
  const [open, setOpen] = useState(startOpen);
  const mid = Math.round((first.depth_ft.min + first.depth_ft.max) / 2);
  return (
    <Panel>
      <PanelHeader
        title={TYPE_NAME[type]}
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
      {/* Drawn only from a measured profile. The marker is the middle of the depth above. */}
      {bands ? (
        <div className="border-t border-border px-4 py-3">
          <ZoneBar
            label="Water by depth, measured" bands={bands} marker={mid}
            describe={`Measured water by depth. ${bands.map((b) => b.label).join(". ")}. The lure runs at ${span(first.depth_ft)} ft.`}
          />
        </div>
      ) : null}
      <div className="border-t border-border">
        <List>
          {setups.map((s, i) => {
            const t = traits[s.finish_id];
            const badges = capBadges([
              ...(i === 0 ? [<Chip key="top" tone="lume">Top pick</Chip>] : []),
              ...(t?.glow ? [<Chip key="glow" kind="source">Glow</Chip>] : []),
              ...(t?.uv ? [<Chip key="uv" kind="source">UV</Chip>] : []),
              ...(t?.house_brand ? [<Chip key="house" kind="source" tone="lume">House brand</Chip>] : []),
            ]);
            return (
              <ListRow
                key={s.rank} rank={s.rank} lead={t ? <LurePicture picture={t} size={44} /> : undefined}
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
      <details className="border-t border-border px-4" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="flex min-h-touch cursor-pointer list-none items-center gap-2 rounded-md text-ink [&::-webkit-details-marker]:hidden">
          <ChevronRight size={20} strokeWidth={2.5} aria-hidden="true" className={`shrink-0 text-ink-3 transition-transform duration-150 ${open ? "rotate-90" : ""}`} />
          Why this setup
        </summary>
        <ul className="flex flex-col pb-2">
          {reasons.map((r) => <ReasonRow key={r.text} tags={r.tags} text={r.text} />)}
        </ul>
      </details>
    </Panel>
  );
}

export function Result({ rec, explanation, writing, portName, date, modeAnswered, onConditions, onEdit, onTryDate }: {
  rec: Recommendation; explanation: Explanation; writing: boolean; portName: string; date: string; modeAnswered: boolean;
  onConditions: () => void; onEdit: () => void; onTryDate: (date: string) => void;
}) {
  const result: EngineResult = rec.engine;
  if (rec.status === "out_of_season") {
    const opening = nextSeasonStart(date);
    const measured = rec.day.is_today ? measuredNow(rec.conditions) : [];
    return (
      <Panel>
        <PanelHeader level="h2" title="Out of season" />
        <PanelBody className="flex flex-col gap-3">
          <p className="text-ink-2">
            {monthName(date)} is outside the season. The rules cover April through October. Pick a date in that range, or see the setup for opening day.
          </p>
          {/* No setup to give, but what the stations in range are measuring is still worth a glance. */}
          {measured.length ? (
            <div className="rounded-md bg-surface-1 p-3">
              <p className="wl-label">Measured near {portName} now</p>
              <ul className="mt-1 flex flex-col gap-1 text-ink-2">{measured.map((line) => <li key={line}>{line}</li>)}</ul>
            </div>
          ) : null}
          <Button variant="primary" onClick={() => onTryDate(opening)}>Show {monthName(opening)}</Button>
          {/* The buoys, wind and forecast are still worth seeing with no setup to give. */}
          <Button onClick={onConditions}>See conditions at {portName}</Button>
        </PanelBody>
      </Panel>
    );
  }
  const groups: { type: SetupLureType; setups: Setup[] }[] = [];
  for (const s of result.setups) {
    const last = groups[groups.length - 1];
    if (last && last.type === s.lure_type) last.setups.push(s); else groups.push({ type: s.lure_type, setups: [s] });
  }
  const confidence = CONFIDENCE[rec.confidence];
  const c = rec.conditions;
  const modeled = c.temp_source_level === "1m";
  const age = dataAge(c.age_minutes, c.limits.fresh_hours, modeled ? { forecast: Boolean(c.model?.is_forecast) } : null);
  const chips = conditionChips({
    // The chip says whose number it is: a buoy's when one is reporting, the model's otherwise.
    water: { temp_f: c.water_temp_surface_f, has_station: c.surface_source === "Measured", modeled: c.surface_source === "Modeled" }, inputs: rec.inputs, sources: rec.sources, upwelling: Boolean(result.upwelling_likely),
  });
  const lines = result.setups.length;
  const leftOut = [...result.dropped_types.map((d) => d.reason), ...result.dropped_lures.map((d) => `${d.name}: ${d.reason}`), ...result.notes];
  return (
    <div className="flex flex-col gap-8">
      {/* Zone 1, the plan. No label: it is the top of the page. */}
      <div className="flex flex-col gap-3">
        {/* An active alert for the port's zone, word for word, above everything else. */}
        {c.forecast_panel.alerts.map((a) => <AlertNotice key={a.headline} alert={a} timeZone={c.forecast_panel.time_zone} />)}
        {/* The page's h1, the port and date, is at the top of Home. */}
        <p className="text-ink-2">
          {explanation.conditions_summary}
          {/* Said only when the angler chose where to fish. In other months the summary already places the fish. */}
          {modeAnswered ? (result.mode === "staging" ? " This setup is for staging fish." : " This setup is for offshore fish.") : ""}
          {result.water_depth_ft ? ` Fish over ${result.water_depth_ft.min} to ${result.water_depth_ft.max} ft of water.` : ""}
        </p>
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
        <Panel>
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
      </div>

      <Zone label={`Your spread · ${lines} ${lines === 1 ? "line" : "lines"}`}>
        {groups.map((g, i) => (
          <SetupCard key={g.type} type={g.type} setups={g.setups} traits={rec.traits} bands={rec.temp_bands ?? null} startOpen={i === 0} reasons={explanation.groups.find((x) => x.lure_type === g.type)?.reasons ?? []} />
        ))}
        {lines === 0 ? (
          <Panel>
            <PanelHeader title="No setup fits" />
            <PanelBody><p className="text-ink-2">Nothing in the catalog passes the rules for these conditions.</p></PanelBody>
          </Panel>
        ) : null}
        {leftOut.length ? (
          <MutedPanel>
            <h3 className="wl-panel-title">Left out</h3>
            <ul className="mt-2 flex list-disc flex-col gap-2 pl-5 text-ink-2">{leftOut.map((text) => <li key={text}>{text}</li>)}</ul>
          </MutedPanel>
        ) : null}
      </Zone>

      {explanation.report_notes.length ? (
        <Zone label="Recent reports">
          <Panel className="p-4">
            <ul className="flex flex-col gap-3">
              {explanation.report_notes.map((n) => (
                <li key={n.text} className="flex items-start gap-3">
                  <Chip tone={n.agrees ? "lume" : "warn"} icon={n.agrees ? Check : TriangleAlert}>{n.agrees ? "Agrees" : "Conflicts"}</Chip>
                  <span className="text-ink-2">{n.text} <span className="text-ink-3">Michigan DNR, {monthName(n.report_date)}.</span></span>
                </li>
              ))}
            </ul>
          </Panel>
        </Zone>
      ) : null}

      {result.tips.length ? (
        <Zone label="If nothing bites">
          <Panel className="px-4 py-2">
            <ul className="flex flex-col">{result.tips.map((tip) => <ReasonRow key={tip.rule_code} tags={["lore"]} text={tip.text} />)}</ul>
          </Panel>
        </Zone>
      ) : null}

      <Zone label="Good to know">
        <MutedPanel className="text-small text-ink-2">
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {[...caveatsToShow(explanation.caveats, rec.sources.depth), ...(rec.reports_apply && rec.reports.length === 0 ? ["No Michigan DNR fishing report for this port or its neighbors in the last 21 days."] : []), ...KNOWN_LIMITS].map((line) => <li key={line}>{line}</li>)}
          </ul>
          <p className="mt-3 border-t border-border pt-3">{FOOTER}</p>
        </MutedPanel>
      </Zone>
    </div>
  );
}
