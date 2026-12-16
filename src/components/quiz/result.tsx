"use client";

import type { SetupTarget } from "@recommender/engine";
import { RadarForRec } from "@/components/weather/radar-card";
import { portSlug } from "@/lib/lake-map";
import { AskHomeCard } from "@/components/ask/ask-sheet";
import { setAskPort, whyQuestion } from "@/lib/ask";
import { motionMs, reducedNow } from "@/components/ui/motion";
import { CalendarDays, Check, CircleAlert, CircleCheck, CircleX, Clock, FileText, Fish, Layers, Lightbulb, Scale, Tag, TriangleAlert, Waves } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { EngineResult, Setup, SetupLureType } from "@recommender/engine";
import type { Recommendation } from "@/server/recommend";
import type { Explanation } from "@/server/agent/schema";
import { Chip, ChipRow, CONFIDENCE } from "@/components/ui/chip";
import { Button } from "@/components/ui/button";
import { Panel, PanelBody, PanelHeader } from "@/components/ui/panel";
import { Gauge } from "@/components/ui/gauge";
import { List, ListRow } from "@/components/ui/list-row";
import { WaterColumnChart } from "@/components/charts/water-column";
import { profileBreak, waterColumn, type ProfileSource } from "@/lib/water-column";
import { LureZoom } from "@/components/ui/lure-zoom";
import { chipText, lureKey } from "@/lib/prices";
import { openPrices, useOffers, type OffersState } from "@/lib/use-offers";
import { zoomSpread } from "@/lib/lure-zoom";
import { basisRows, capBadges, conditionChips, dataAge } from "@/lib/chips";
import { monthName } from "@/lib/format";
import { caveatsToShow, typeName } from "@/lib/reasons";
import { HOME_HIDDEN } from "./home-hidden";
import { BasisTiles, EvidenceStack, GoodToKnow, ReasonGroups, SetupWhy, TipDeck } from "./home-details";
import { SeasonBody } from "./season-note";
import { ForecastRow } from "./forecast-panel";
import { LinkRow, OpenRow, OutRow, SectionLabel, BoatRow } from "./home-rows";
import { usePortLimits } from "@/lib/use-limits";
import { AnswerBody, AnswerShell, WaterCard } from "./home-answer";
import { useSections } from "@/lib/use-sections";
import { storedUser } from "@/lib/supabase";
import { columnSummary, rangeText, rulesLine, spreadDepth, whySummary } from "@/lib/home-top";
import { topReasons } from "@/lib/dashboard";
import type { ReactNode } from "react";

const CONFIDENCE_ICON = { high: CircleCheck, medium: CircleAlert, low: CircleX } as const;
type Range = { min: number; max: number };
const span = (r: Range, digits = 0) => (r.min === r.max ? r.min.toFixed(digits) : `${r.min.toFixed(digits)} to ${r.max.toFixed(digits)}`);

/**
 * The offer chip (docs/PRICES.md, C4): the lowest in-stock price of this lure and its store, in one line. Tapping it
 * opens the lure drawer at Where to buy, not the store. With no offer in stock there is no chip and no gap.
 */
function OfferChip({ state, lure, name }: { state: OffersState; lure: string; name: string }) {
  const text = state.status === "ready" && state.lure ? chipText(state.lure.offers) : null;
  if (!text) return null;
  return (
    <button type="button" className="buy-chip" data-offer-chip aria-haspopup="dialog" aria-label={`${text.replace(" · ", " at ")}. Where to buy ${name}`} onClick={() => openPrices(lure)}>
      <Tag aria-hidden="true" size={14} strokeWidth={2.5} /><span>{text}</span>
    </button>
  );
}

/**
 * A lure type's panel, opened in place under its row in Run this today (docs/LURE-IN-PLACE.md): its colours best
 * first, each with its picture (which opens the lure drawer), then Why this setup. Depth and speed are said only when
 * this lure type's differ from the card's own figures above it.
 */
function LurePanel({ type, setups, spread, traits, whyOpen, onWhy, spreadSpeed, spreadDepth: allDepth, offers }: {
  type: SetupLureType; setups: Setup[]; /** Each lure's offers, for the offer chip (docs/PRICES.md, C4). */ offers: ReturnType<typeof useOffers>["of"]; spread: Parameters<typeof SetupWhy>[0]["spread"]; traits: Recommendation["traits"];
  whyOpen: boolean; onWhy: (open: boolean) => void; spreadSpeed: Range | null; spreadDepth: Range | null;
}) {
  const first = setups[0]!;
  const same = (a: Range | null, b: Range) => Boolean(a && a.min === b.min && a.max === b.max);
  const own = [same(allDepth, first.depth_ft) ? null : `${span(first.depth_ft)} ft down`, same(spreadSpeed, first.speed_mph) ? null : `${span(first.speed_mph, 1)} mph at the lure`].filter(Boolean);
  return (
    <div className="lp" id={`setup-${type}`} data-lure-panel={type}>
      {own.length ? <p className="lp-own" data-lure-own>This lure: {own.join(" · ")}</p> : null}
      <p className="wl-label lp-label">{setups.length === 1 ? "Color" : "Colors, best first"}</p>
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
              lead={t ? <LureZoom priceKey={lureKey(s.finish_id, s.lure_id)} spread={zoomSpread(all, traits)} at={all.filter((x) => traits[x.finish_id]).indexOf(s)} picture={t} size={44} name={s.finish_name} kicker={`${typeName(s.lure_type, s.body_style)}${i === 0 ? " · top pick" : ""}`} lure={`${s.lure_name} · ${typeName(s.lure_type, s.body_style)}`} marks={[t.glow ? "Glow" : null, t.uv ? "UV" : null, t.house_brand ? "House brand" : null].filter((m): m is string => Boolean(m))} /> : undefined}
              title={<span>{s.finish_name}</span>}
              chips={<>{badges.shown}{badges.more ? <Chip>+{badges.more}</Chip> : null}</>}
              sub={
                <>
                  {s.lure_name}
                  {s.attractor_name ? `, behind a ${s.attractor_finish_name?.toLowerCase()} ${s.attractor_name}` : ""}
                  {s.leader_in ? `, ${s.leader_in} inch leader` : ""}
                  {s.breaks_rule ? <span className="block text-warn">Closest match. Breaks rule {s.breaks_rule}.</span> : null}
                  {t ? <OfferChip state={offers(lureKey(s.finish_id, s.lure_id))} lure={lureKey(s.finish_id, s.lure_id)} name={s.finish_name} /> : null}
                </>
              }
            />
          );
        })}
      </List>
      {/* Why this setup, against the spread (docs/HOME-DETAILS.md, 3): what this lure type has of its own, and what it shares. */}
      {HOME_HIDDEN.setupWhy ? null : <SetupWhy type={type} spread={spread} open={whyOpen} onToggle={onWhy} />}
    </div>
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
                      ? `Your own results moved ${own.best!.level === "finish" ? own.best!.name : own.best!.name.toLowerCase()} to the top.${HOME_HIDDEN.setupWhy ? "" : " The counts are under Why this setup."}`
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

export function Result({ rec, explanation, writing, modeAnswered, onConditions, date = "", isToday = true, brief = null, from = null, startTrip = null, checked = null, readingsFrom = null, boatLine = null, fishedFor = "salmon_trout" }: {
  rec: Recommendation; explanation: Explanation; writing: boolean; modeAnswered: boolean;
  onConditions: () => void;
  /** The trip date and whether it is today; the brief at the top of the answer card, the From row at its foot, and Start a trip under it. */
  date?: string; isToday?: boolean; brief?: ReactNode; from?: ReactNode; startTrip?: ReactNode; /** My boat row's summary; no row without it. */ boatLine?: string | null;
  /** When the app checked and when the readings are from, in the port's time: the water card's note. */
  checked?: string | null; readingsFrom?: string | null;
  /** What the port is fished for: a walleye port's answers are shown in its own words ("muddy"). */
  fishedFor?: SetupTarget;
}) {
  return <PhoneResult {...{ rec, explanation, writing, modeAnswered, onConditions, date, isToday, brief, from, startTrip, checked, readingsFrom, boatLine, fishedFor }} />;
}

type PanelKey = "column" | "why" | "details";
/** Scrolls to a section; `afterOpen` waits for a panel that is just opening to finish growing, so the scroll lands where the section ends up. */
const scrollTo = (id: string, afterOpen = false) => {
  const reduced = reducedNow();
  const go = () => document.getElementById(id)?.scrollIntoView({ block: "start", behavior: reduced ? "auto" : "smooth" });
  // The panel grows over --motion-height and its content fades in after --motion-delay-content: scroll once it has its full height.
  if (afterOpen && !reduced) setTimeout(go, motionMs("height") + motionMs("base") + 30); else requestAnimationFrame(go);
};

/**
 * The phone result (docs/HOME-H1C.md): the answer card, Start a trip, the water card, then Go deeper's list.
 * Nothing the result showed before is gone; most of it is in the list's rows.
 */
function PhoneResult({ rec, explanation, writing, modeAnswered, onConditions, date, isToday, brief, from, startTrip, checked, readingsFrom, boatLine, fishedFor }: {
  rec: Recommendation; explanation: Explanation; writing: boolean; modeAnswered: boolean; onConditions: () => void; date: string; isToday: boolean;
  brief: ReactNode; from: ReactNode; startTrip: ReactNode; checked: string | null; readingsFrom: string | null; boatLine: string | null; fishedFor: SetupTarget;
}) {
  const result: EngineResult = rec.engine;
  const c = rec.conditions;
  const limits = usePortLimits(c.port.name);
  // Every lure in the spread is asked about once, so a chip and the drawer's Where to buy read one answer (docs/PRICES.md, C4).
  const offerKeys = useMemo(() => result.setups.filter((s) => rec.traits[s.finish_id]).map((s) => lureKey(s.finish_id, s.lure_id)), [result.setups, rec.traits]);
  const offers = useOffers(offerKeys).of;
  const [openType, setOpenType] = useState<Record<string, boolean>>({});
  // Whether an angler is signed in on this phone: the Your log tile shows for them even before their first pass.
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => setSignedIn(Boolean(storedUser())), []);
  // Ask Waypoint asks about the port on screen when a question names none.
  useEffect(() => { setAskPort(c.port.name); return () => setAskPort(null); }, [c.port.name]);
  // Each panel is remembered on its own, like the Forecast toggle.
  const column = useSections<"open">("home-column-open", { open: false });
  const why = useSections<"open">("home-why-open", { open: false });
  const details = useSections<"open">("home-details-open", { open: false });
  const seasonOpen = useSections<"open">("home-season-open", { open: false });
  const panel: Record<PanelKey, ReturnType<typeof useSections<"open">>> = { column, why, details };
  /** Opens a panel; true when it was closed, so a scroll into it waits for it to open. */
  const show = (k: PanelKey) => { const closed = !panel[k].open.open; if (closed) panel[k].setAll(true); return closed; };

  const groups: { type: SetupLureType; setups: Setup[] }[] = [];
  for (const s of result.setups) {
    const last = groups[groups.length - 1];
    if (last && last.type === s.lure_type) last.setups.push(s); else groups.push({ type: s.lure_type, setups: [s] });
  }
  const lines = result.setups.length;
  const { column: col } = columnFor(rec);
  // A lure opens in place, under its row in Run this today: from the row itself, or from a bar in the water column.
  const [lureOpen, setLureOpen] = useState<string | null>(null);
  const toLure = (type: string) => { setLureOpen(type); scrollTo(`lure-${type}`, lureOpen !== type); };
  const toWhy = () => { const opened = show("why"); scrollTo("home-why", opened); };
  // A rule chip on the brief opens its reason in Why the app thinks so.
  useEffect(() => { if (HOME_HIDDEN.why) return; const open = () => toWhy(); window.addEventListener("fathom:open-why", open); return () => window.removeEventListener("fathom:open-why", open); });
  const depth = spreadDepth(result.setups);
  const reasons = topReasons(explanation.groups, 99);
  const own = result.personal ?? null;
  const age = dataAge(c.age_minutes, c.limits.fresh_hours, c.temp_source_level === "1m" ? { forecast: Boolean(c.model?.is_forecast) } : null);
  // The inputs as tiles: the same words as the chips (basisRows), and the angler's own log as the last tile.
  const basis = basisRows({
    water: { temp_f: c.water_temp_surface_f, has_station: c.surface_source === "Measured", modeled: c.surface_source === "Modeled" }, inputs: rec.inputs, sources: rec.sources, upwelling: Boolean(result.upwelling_likely),
    }, fishedFor);
  const ownSentence = own && own.status !== "too_few"
    ? (own.status === "applied"
      ? `Your own results moved ${own.best!.level === "finish" ? own.best!.name : own.best!.name.toLowerCase()} to the top.${HOME_HIDDEN.setupWhy ? "" : " The counts are under Why this setup."}`
      : `${own.passes} passes at this depth, near here, around this time of year. The rules' order stands.`) + (own.speed ? ` Speed narrowed to ${own.speed.band.min.toFixed(1)} to ${own.speed.band.max.toFixed(1)} mph, inside the rules' ${own.speed.from.min.toFixed(1)} to ${own.speed.from.max.toFixed(1)}.` : "")
    : null;
  // Every lure type in the spread with its reasons, for Why this setup's comparison.
  const spread = groups.map((g) => ({ type: g.type, name: typeName(g.type, g.setups[0]!.body_style), reasons: explanation.groups.find((x) => x.lure_type === g.type)?.reasons ?? [] }));

  return (
    <div className="home-top m-value" data-phone-result>
      {/* A reading of the angler's own that was set aside: said ahead of the answer it changed. */}
      {rec.probe && !rec.probe.used ? <p role="status" className="rounded-md bg-warn-soft p-3 text-warn">{c.messages.find((m) => m.startsWith("Your probe reading")) ?? "Your probe reading was not used."}</p> : null}

      <AnswerShell rec={rec} date={date} isToday={isToday} brief={brief} reason={explanation.confidence_reason} fallbackReason={rec.explanation.confidence_reason} foot={from}>
        <AnswerBody rec={rec} brk={col.break_ft} open={lureOpen} onToggle={(type) => setLureOpen((o) => (o === type ? null : type))}
          panel={(type) => {
            const g = groups.find((x) => x.type === type);
            return g ? <LurePanel offers={offers} type={g.type} setups={g.setups} traits={rec.traits} spread={spread} spreadSpeed={result.spread_speed_mph ?? null} spreadDepth={depth ?? null}
              whyOpen={openType[g.type] ?? false} onWhy={(o) => setOpenType((now) => ({ ...now, [g.type]: o }))} /> : null;
          }} />
      </AnswerShell>
      {startTrip}

      {/* Ask about today (docs/ASK-TERN.md, Ways in N3): the plain card, until the owner picks K1, K2 or K3. */}
      {HOME_HIDDEN.askToday ? null : <AskHomeCard port={c.port.name} why={whyQuestion(groups[0] ? typeName(groups[0].type, groups[0].setups[0]!.body_style) : null)} />}
      <WaterCard rec={rec} date={date} checked={checked} readingsFrom={readingsFrom} onConditions={onConditions} forecast={<ForecastRow c={c} />} />
      {/* The radar card, its own card right after the water card (docs/WEATHER-RADAR.md, 3). */}
      {/* Home's advisory row says any warning; the radar card doesn't repeat it. */}
      <RadarForRec c={c} showAlert={false} />

      {/* Go deeper (docs/HOME-H1C.md, 6): one card, one list. Rows that open in place keep their home-*-open keys. */}
      <section aria-label="Go deeper" className="h1c-section" data-go-deeper>
        <SectionLabel>Go deeper</SectionLabel>
        <div className="wl-panel wl-glass-panel h1c-list">
          {lines ? (
            <OpenRow icon={<Layers size={20} strokeWidth={2.5} />} title="Water column" summary={depth ? `Where ${rangeText(depth)} ft sits today` : undefined} open={column.open.open} onToggle={() => column.toggle("open")} data="column">
              <div className="p-3" data-panel="column">
                {depth ? <p className="pb-2 text-small text-ink-2" data-column-summary>{columnSummary(depth, col.break_ft)}</p> : null}
                <WaterColumnChart column={col} onLure={toLure} />
              </div>
            </OpenRow>
          ) : null}
          {HOME_HIDDEN.why ? null : (
            <OpenRow id="home-why" icon={<Lightbulb size={20} strokeWidth={2.5} />} title="Why the app thinks so" summary={whySummary(reasons.all)} open={why.open.open} onToggle={() => why.toggle("open")} data="why">
              <div className="flex flex-col gap-3 p-3" data-panel="why">
                <ChipRow><Chip tone={age.tone} icon={Clock}>{age.text}</Chip></ChipRow>
                {modeAnswered || result.water_depth_ft ? (
                  <p className="text-ink">
                    {modeAnswered ? (result.mode === "staging" ? "This setup is for staging fish. " : "This setup is for offshore fish. ") : ""}
                    {result.water_depth_ft ? `Fish over ${result.water_depth_ft.min} to ${result.water_depth_ft.max} ft of water.` : ""}
                  </p>
                ) : null}
                <p className="hd-lead-reason">{explanation.confidence_reason}</p>
                <EvidenceStack reasons={reasons.all} />
                <BasisTiles rows={basis} log={own || signedIn ? { passes: own?.passes ?? 0, sentence: ownSentence } : null} />
                {writing ? (
                  <p role="status" aria-live="polite" className="flex items-center gap-2 text-small text-ink-3">
                    <span aria-hidden="true" className="pulse h-2 w-2 rounded-full bg-lume" />Writing reasons…
                  </p>
                ) : <p role="status" aria-live="polite" className="sr-only" />}
                <div key={reasons.all.map((r) => r.text).join("|")} className="m-value"><ReasonGroups reasons={reasons.all} /></div>
              </div>
            </OpenRow>
          )}
          <OpenRow icon={<Fish size={20} strokeWidth={2.5} />} title="Tips and notes" summary="Tips, DNR reports and notes" open={details.open.open} onToggle={() => details.toggle("open")} data="details">
        <div className="flex flex-col gap-6 p-3" data-panel="details">
          {/* The lure types themselves open in place in Run this today (docs/LURE-IN-PLACE.md); what is left here is how to run it. */}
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
          {result.tips.length ? <TipDeck title={result.season?.cold ? "How to run it" : "If nothing bites"} tips={result.tips} /> : null}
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
          {HOME_HIDDEN.goodToKnow ? null : <GoodToKnow caveats={caveatsToShow(explanation.caveats, rec.sources.depth)} reportGap={Boolean(rec.reports_apply && rec.reports.length === 0 && !rec.reports_paused)} cold={Boolean(result.season?.cold)} />}
        </div>
          </OpenRow>
          <LinkRow icon={<FileText size={20} strokeWidth={2.5} />} title="Fishing reports" summary={`What's working near ${c.port.name}`} href={`/port/${portSlug(c.port.name)}/reports`} data="reports" />
          {/* The agency that sets the limits, and Lake Erie's seasonal forecasts: a link each, never a number (spec 8 and 9). */}
          {limits?.link ? <OutRow icon={<Scale size={20} strokeWidth={2.5} />} title="Check current limits" summary="Opens the agency's own page" href={limits.link.url} data="limits" /> : null}
          {(limits?.notices ?? []).map((n) => <OutRow key={n.kind} icon={<Waves size={20} strokeWidth={2.5} />} title={n.text} summary="Opens NOAA's forecast" href={n.url} data={`notice-${n.kind}`} />)}
          {rec.season && rec.notices ? (
            <OpenRow icon={<CalendarDays size={20} strokeWidth={2.5} />} title="Season notes" summary={rulesLine(rec.season, rec.engine.target)} open={seasonOpen.open.open} onToggle={() => seasonOpen.toggle("open")} data="season">
              <div className="p-3"><SeasonBody rec={rec} /></div>
            </OpenRow>
          ) : null}
          {boatLine ? <BoatRow summary={boatLine} /> : null}
        </div>
      </section>
    </div>
  );
}
