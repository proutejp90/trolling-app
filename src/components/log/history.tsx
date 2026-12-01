"use client";

import { Disclosure, LoadingLines, motionMs, reducedNow } from "@/components/ui/motion";
import { ArrowLeft, Check, Download, Pin } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { RankedBars } from "@/components/charts/bars";
import { ChartFrame } from "@/components/charts/frame";
import { HeatGrid } from "@/components/charts/heat-grid";
import { Meter } from "@/components/charts/meter";
import { TimelineLegend, TripTimeline } from "@/components/charts/trip-timeline";
import { Button } from "@/components/ui/button";
import { Chip, ChipRow } from "@/components/ui/chip";
import { CheckTile, Choice } from "@/components/ui/choice";
import { DataField, FieldGrid } from "@/components/ui/data-field";
import { List, ListRow, TrailValue } from "@/components/ui/list-row";
import { MutedPanel, Panel, PanelBody, PanelHeader } from "@/components/ui/panel";
import { Stepper } from "@/components/ui/stepper";
import { noteEdit, passEdit, probeEdit } from "@/lib/log-edit";
import { depthSpeedGrid, filterChoices, lureTypeBars, tripTimeline, type PersonalRow } from "@/lib/log-charts";
import { bandLabel, hitPlot, personalResults, portView, statsBy, type Best, type DataNote, type DataPass, type DataProbe, type LogData, type StatRow } from "@/lib/log-stats";
import { TYPE_NAME } from "@/lib/reasons";
import { tripDay } from "@/lib/sign-in";
import { accessToken } from "@/lib/supabase";
import { queue, UNDO_SECONDS, type LogState, type Op, type Outcome } from "@/lib/trip";
import { SPECIES } from "@/lib/trip-view";
import { Select } from "./trip-screens";
import Link from "next/link";
import { ChoicesPanel, DeletePanel } from "./account";
import { SharingCard, useSharing } from "../catches/sharing";
import { RecapCard, RecapSetting } from "./recap";

type Apply = (step: (s: LogState) => LogState) => void;
export type Loaded = LogData & { min_personal_passes: number; min_option_passes: number; personal: PersonalRow[]; progress: { port: string; passes: number }[] };
const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const dayTime = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
const minutes = (a: string, b: string) => Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 60_000));
const typeName = (t: string) => (TYPE_NAME as Record<string, string>)[t] ?? t;
const OUTCOMES: { value: Outcome; label: string }[] = [{ value: "landed", label: "Landed" }, { value: "lost", label: "Lost" }, { value: "hit", label: "Hit" }, { value: "no_hit", label: "No hit" }];
const OUTCOME_WORD: Record<string, string> = { landed: "Landed", lost: "Lost", hit: "Hit", no_hit: "No hit" };

/** Everything the angler has logged, read from the server. It needs a signal; the trip under way never does. */
export function useLogData(reloadKey: number) {
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Every load and every edit takes the next number. A load's answer is used only if nothing came after it, so a
  // reply that left the server before an edit was saved can never put the old value back on the screen.
  const latest = useRef(0);
  const load = useCallback(async () => {
    const mine = ++latest.current;
    setError(null);
    try {
      const token = await accessToken();
      const res = await fetch("/api/log/data", { headers: { authorization: `Bearer ${token ?? ""}` } });
      if (mine !== latest.current) return;
      if (res.status === 401) { setError("Your sign-in ran out. Sign out and sign in again."); return; }
      if (!res.ok) throw new Error(String(res.status));
      const body = (await res.json()) as Loaded;
      if (mine === latest.current) setData(body);
    } catch {
      if (mine === latest.current) setError(navigator.onLine ? "Couldn't load your log. Try again." : "You're offline. Your history will load when you have a signal.");
    }
  }, []);
  useEffect(() => { void load(); }, [load, reloadKey]);
  /** Shows a change at once; the server's copy replaces it when the queue has been sent, by the reload that follows. */
  const patch = useCallback((change: (d: Loaded) => Loaded) => { latest.current++; setData((d) => (d ? change(d) : d)); }, []);
  return { data, error, load, patch };
}

/**
 * Nothing is removed without an undo. A removal waits here for 30 seconds, hidden from the
 * lists, and is only put on the queue when that time is up or the angler leaves the screen.
 */
function useUndoDelete(apply: Apply, patch: (change: (d: Loaded) => Loaded) => void) {
  const [pending, setPending] = useState<{ op: Op; label: string; drop: (d: Loaded) => Loaded } | null>(null);
  const held = useRef(pending);
  held.current = pending;
  const commit = useCallback(() => {
    const p = held.current;
    if (!p) return;
    held.current = null;
    apply((s) => queue(s, p.op));
    patch(p.drop);
    setPending(null);
  }, [apply, patch]);
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(commit, UNDO_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, [pending, commit]);
  // Leaving the screen settles it: the removal is not lost.
  useEffect(() => () => { const p = held.current; if (p) { held.current = null; apply((s) => queue(s, p.op)); } }, [apply]);
  // List remove (docs/MOTION-SPEC.md): the row fades over --motion-fast, its height closes over --motion-base, then it is gone.
  const [removing, setRemoving] = useState<string | null>(null);
  const remove = (op: Op, label: string, drop: (d: Loaded) => Loaded) => {
    commit();
    setRemoving(op.id);
    setTimeout(() => { setRemoving(null); setPending({ op, label, drop }); }, reducedNow() ? 0 : motionMs("fast") + motionMs("height-close"));
  };
  // The undo bar rises and fades in like a toast; its 30 seconds are the undo window, not a toast's four.
  const bar = pending ? (
    <div role="status" className="m-toast flex flex-wrap items-center justify-between gap-2 rounded-md border border-border-strong bg-surface-1 px-4 py-1">
      <span>{pending.label} removed.</span>
      <Button variant="quiet" className="-mr-4" onClick={() => setPending(null)}>Undo</Button>
    </div>
  ) : null;
  return { remove, bar, hiddenId: pending?.op.id ?? null, removingId: removing };
}

const Back = ({ onBack, label = "Back" }: { onBack: () => void; label?: string }) => (
  <button type="button" onClick={onBack} className="-ml-2 inline-flex h-touch items-center gap-2 self-start rounded-md px-2 text-ink-2 hover:bg-surface-3 hover:text-ink">
    <ArrowLeft size={20} strokeWidth={2.5} aria-hidden="true" /> {label}
  </button>
);
const Actions = ({ children }: { children: ReactNode }) => <div className="flex flex-col gap-2">{children}</div>;

// ---- A trip from history ----

/** Where the hits were, drawn as a plot: north up, a mile scale, no shoreline. The list beside it has the same hits in words. */
function HitPlot({ passes }: { passes: DataPass[] }) {
  const plot = hitPlot(passes);
  if (!plot.points.length) {
    return <PanelBody><p className="text-ink-2">{plot.unplaced ? "The hits on this trip were logged without a position, so there is nothing to plot." : "No hits on this trip."}</p></PanelBody>;
  }
  const S = 240, pad = 28, scale = (S - pad * 2) / plot.span_mi;
  const x = (east: number) => S / 2 + east * scale, y = (north: number) => S / 2 - north * scale;
  return (
    <PanelBody className="flex flex-col gap-2">
      <svg viewBox={`0 0 ${S} ${S}`} role="img" className="mx-auto w-full max-w-[280px] rounded-md bg-surface-1"
        aria-label={`${plot.points.length} ${plot.points.length === 1 ? "hit" : "hits"} plotted by position, across about ${plot.span_mi} ${plot.span_mi === 1 ? "mile" : "miles"}. North is up.`}>
        <line x1={S / 2} x2={S / 2} y1={pad} y2={S - pad} stroke="var(--glass-hair)" />
        <line x1={pad} x2={S - pad} y1={S / 2} y2={S / 2} stroke="var(--glass-hair)" />
        <text x={S / 2} y={16} textAnchor="middle" fontSize="12" fill="var(--ink-2)">N</text>
        {/* One mile, to scale. */}
        <line x1={pad} x2={pad + scale} y1={S - 12} y2={S - 12} stroke="var(--ink-2)" strokeWidth="2" />
        <text x={pad + scale + 6} y={S - 8} fontSize="12" fill="var(--ink-2)">1 mi</text>
        {plot.points.map((p, i) => (
          <g key={p.id}>
            {/* A landed fish is a filled mark; a lost one or a bare hit is a ring. The number ties it to the list. */}
            <circle cx={x(p.east_mi)} cy={y(p.north_mi)} r="9" fill={p.outcome === "landed" ? "var(--lume)" : "var(--surface-2)"} stroke="var(--lume-edge)" strokeWidth="2" />
            <text x={x(p.east_mi)} y={y(p.north_mi) + 4} textAnchor="middle" fontSize="11" fontWeight="700" fill={p.outcome === "landed" ? "var(--lume-ink)" : "var(--ink)"}>{i + 1}</text>
          </g>
        ))}
      </svg>
      <ol className="flex flex-col gap-1 text-small text-ink-2">
        {plot.points.map((p, i) => <li key={p.id}>{i + 1}. {OUTCOME_WORD[p.outcome]}{p.hit_at ? `, ${clock(p.hit_at)}` : ""}: {p.label}</li>)}
      </ol>
      <p className="text-small text-ink-3">
        {plot.unplaced ? `${plot.unplaced} more ${plot.unplaced === 1 ? "hit has" : "hits have"} no position. ` : ""}A plot of where the hits were, not a chart of the lake. Not for navigation.
      </p>
    </PanelBody>
  );
}

function PassEditor({ pass, onSave, onDelete, onCancel }: { pass: DataPass; onSave: (change: Parameters<typeof passEdit>[1]) => void; onDelete: () => void; onCancel: () => void }) {
  const [depth, setDepth] = useState<number | null>(pass.lure_depth_ft);
  const [speed, setSpeed] = useState<number | null>(pass.speed_mph);
  const [outcome, setOutcome] = useState<Outcome>(pass.outcome as Outcome);
  const [species, setSpecies] = useState(pass.species ?? "chinook");
  return (
    <div className="flex flex-col gap-4 border-t border-border bg-surface-1 p-4">
      <Stepper label="Depth" value={depth} onChange={setDepth} step={5} min={0} max={400} unit="ft" />
      <Stepper label="Speed" value={speed} onChange={setSpeed} step={0.1} min={0.5} max={6} unit="mph" digits={1} />
      <Choice legend="How it ended" options={OUTCOMES} value={outcome} onChange={setOutcome} />
      <Disclosure open={outcome === "landed"}><Select label="Species" value={species} onChange={(v) => setSpecies(v ?? species)} options={SPECIES.map((x) => ({ id: x.value, name: x.label }))} /></Disclosure>
      <Actions>
        <Button variant="primary" onClick={() => onSave({ ...(depth !== null ? { lure_depth_ft: depth } : {}), ...(speed !== null ? { speed_mph: speed } : {}), outcome, species: outcome === "landed" ? species : null })}>Save changes</Button>
        <Button variant="danger" onClick={onDelete}>Remove this pass</Button>
        <Button variant="quiet" onClick={onCancel}>Cancel</Button>
      </Actions>
    </div>
  );
}

export function TripView({ data, tripId, apply, patch, onBack }: { data: Loaded; tripId: string; apply: Apply; patch: (change: (d: Loaded) => Loaded) => void; onBack: () => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  const undo = useUndoDelete(apply, patch);
  const trip = data.trips.find((t) => t.id === tripId);
  if (!trip) return <><Back onBack={onBack} /><MutedPanel><p className="text-ink-2">That trip is no longer in your log.</p></MutedPanel></>;
  const passes = data.passes.filter((p) => p.trip_id === tripId && p.id !== undo.hiddenId).sort((a, b) => a.started_at.localeCompare(b.started_at));
  const hits = passes.filter((p) => p.outcome !== "no_hit").length, landed = passes.filter((p) => p.outcome === "landed").length;
  const hours = trip.ended_at ? (Date.parse(trip.ended_at) - Date.parse(trip.started_at)) / 3_600_000 : null;
  const save = (p: DataPass, change: Parameters<typeof passEdit>[1]) => {
    const op = passEdit(p, change);
    apply((s) => queue(s, op));
    patch((d) => ({ ...d, passes: d.passes.map((x) => (x.id === p.id ? { ...x, lure_depth_ft: op.lure_depth_ft, speed_mph: op.speed_mph, outcome: op.outcome, hit_at: op.hit_at, species: op.species } : x)) }));
    setEditing(null);
  };
  return (
    <>
      <Back onBack={onBack} label="All trips" />
      <div>
        <h2 className="text-title-2" tabIndex={-1}>{trip.port}, {tripDay(trip.started_at)}</h2>
        <p className="text-small text-ink-2">{clock(trip.started_at)}{trip.ended_at ? ` to ${clock(trip.ended_at)}` : ", not ended"}{trip.clarity ? ` · ${trip.clarity} water` : ""}</p>
      </div>
      <Panel>
        <FieldGrid cols={4}>
          <DataField label="Hours" value={hours === null ? null : hours.toFixed(1)} />
          <DataField label="Passes" value={passes.length} />
          <DataField label="Hits" value={hits} />
          <DataField label="Landed" value={landed} />
        </FieldGrid>
      </Panel>
      {trip.ended_at ? <RecapCard tripId={trip.id} ready /> : null}
      {passes.length ? (() => {
        const timeline = tripTimeline(trip, passes, data.probes.filter((r) => r.trip_id === tripId));
        return (
          <Panel>
            <PanelHeader title={`${tripDay(trip.started_at)} · ${trip.port}`} level="h3" right={<span className="font-data text-ui text-ink">{timeline.summary}</span>} />
            <PanelBody>
              <ChartFrame
                title="The trip, line by line" hint="Tap a pass" source={`Your log · ${passes.length} ${passes.length === 1 ? "pass" : "passes"}`}
                table={{ caption: "Passes by line", head: ["Line", "Lure", "From", "To", "Ended"], rows: passes.map((p) => [p.line_name ?? "Line not named", p.lure_name ?? typeName(p.lure_type), clock(p.started_at), clock(p.ended_at), OUTCOME_WORD[p.outcome] ?? p.outcome]) }}
              >
                <TripTimeline timeline={timeline} label={`Passes on each line through the trip: ${timeline.summary}`} />
                <TimelineLegend probes={timeline.probes.length > 0} />
              </ChartFrame>
            </PanelBody>
          </Panel>
        );
      })() : null}
      <Panel>
        <PanelHeader title="Where the hits were" level="h3" />
        <HitPlot passes={passes} />
      </Panel>
      {undo.bar}
      <Panel>
        <PanelHeader title="Passes" level="h3" right={<Chip>{passes.length}</Chip>} />
        {passes.length ? (
          <ul className="wl-list">
            {passes.map((p) => (
              <li key={p.id} className={`wl-row-item${p.id === undo.removingId ? " m-row-remove" : ""}`}>
                <button type="button" className="wl-row w-full text-left" aria-expanded={editing === p.id} onClick={() => setEditing(editing === p.id ? null : p.id)}>
                  <span className="wl-row-main">
                    <span className="wl-row-title">
                      <span>{[p.lure_name ?? typeName(p.lure_type), p.finish_name].filter(Boolean).join(", ")}</span>
                      <Chip tone={p.outcome === "landed" ? "lume" : "neutral"} icon={p.outcome === "landed" ? Check : undefined}>{OUTCOME_WORD[p.outcome]}{p.outcome === "landed" && p.species ? `, ${p.species}` : ""}</Chip>
                    </span>
                    <span className="wl-row-sub block">{p.line_name ? `${p.line_name} · ` : ""}{clock(p.started_at)}, {minutes(p.started_at, p.ended_at)} min · {p.lure_depth_ft ?? "—"} ft · {p.speed_mph === null ? "—" : p.speed_mph.toFixed(1)} mph</span>
                  </span>
                  <span className="wl-row-trail text-small text-lume-text">{editing === p.id ? "Close" : "Edit"}</span>
                </button>
                <Disclosure open={editing === p.id}>
                  <PassEditor
                    pass={p} onCancel={() => setEditing(null)} onSave={(change) => save(p, change)}
                    onDelete={() => { setEditing(null); undo.remove({ type: "pass_delete", id: p.id }, "Pass", (d) => ({ ...d, passes: d.passes.filter((x) => x.id !== p.id) })); }}
                  />
                </Disclosure>
              </li>
            ))}
          </ul>
        ) : <PanelBody><p className="text-ink-2">No passes on this trip.</p></PanelBody>}
      </Panel>
    </>
  );
}

// ---- Stats ----

function StatRows({ rows }: { rows: StatRow[] }) {
  return (
    <List>
      {rows.map((r) => (
        <ListRow
          key={r.key} title={<span>{r.name}</span>}
          sub={
            <>
              {r.passes} {r.passes === 1 ? "pass" : "passes"} · {r.hours.toFixed(1)} h fished · {r.hits_per_hour === null ? "no time logged" : `${r.hits_per_hour.toFixed(2)} hits per hour`}
              <span className="block">{r.best_depth ? `Most hits at ${bandLabel(r.best_depth, "ft")} and ${r.best_speed ? bandLabel(r.best_speed, "mph", 1) : "no speed logged"}` : "No hits yet, so no depth or speed to name"}</span>
            </>
          }
          trail={<TrailValue value={r.hits} sub={r.hits === 1 ? "hit" : "hits"} />}
        />
      ))}
    </List>
  );
}

/** What has worked, as counts. Each line says how many passes and hits it stands on. */
function BestFields({ best }: { best: Best }) {
  const counted = (c: { passes: number; hits: number } | null) => (c ? `${c.hits} ${c.hits === 1 ? "hit" : "hits"} in ${c.passes} ${c.passes === 1 ? "pass" : "passes"}` : "No hits yet");
  return (
    <>
      <FieldGrid>
        <DataField label="Lure type" size="sm" value={best.lure_type?.name ?? null} sub={counted(best.lure_type)} />
        <DataField label="Lure" size="sm" value={best.lure?.name ?? null} sub={counted(best.lure)} />
      </FieldGrid>
      <div className="border-t border-border">
        <FieldGrid>
          <DataField label="Depth band" size="sm" value={best.depth ? `${best.depth.from} to ${best.depth.to}` : null} unit="ft" sub={counted(best.depth)} />
          <DataField label="Speed band" size="sm" value={best.speed ? `${best.speed.from.toFixed(1)} to ${best.speed.to.toFixed(1)}` : null} unit="mph" sub={counted(best.speed)} />
        </FieldGrid>
      </div>
    </>
  );
}

export function StatsView({ data, onBack }: { data: Loaded; onBack: () => void }) {
  const ports = [...new Set(data.trips.map((t) => t.port))];
  return (
    <>
      <Back onBack={onBack} />
      <h2 className="text-title-2" tabIndex={-1}>Stats</h2>
      {data.passes.length === 0 ? <MutedPanel><p className="text-ink-2">No passes logged yet. Stats appear after your first trip.</p></MutedPanel> : (
        <>
          <p className="text-small text-ink-2">Counts from your own log: {data.passes.length} {data.passes.length === 1 ? "pass" : "passes"} on {data.trips.length} {data.trips.length === 1 ? "trip" : "trips"}. A hit is a fish on, landed or not.</p>
          <Panel><PanelHeader title="By lure type" level="h3" /><StatRows rows={statsBy(data.passes, "lure_type")} /></Panel>
          <Panel><PanelHeader title="By lure" level="h3" /><StatRows rows={statsBy(data.passes, "lure")} /></Panel>
          {ports.map((port) => {
            const v = portView(data.passes, port, data.min_personal_passes);
            return (
              <Panel key={port}>
                <PanelHeader title={v.best ? `What has worked at ${port}` : `At ${port}`} level="h3" right={<Chip>{v.passes} {v.passes === 1 ? "pass" : "passes"}</Chip>} />
                {v.best ? <BestFields best={v.best} /> : <PanelBody><p className="text-ink-2">{v.needed} more {v.needed === 1 ? "pass" : "passes"} at {port} before this shows. It waits for {data.min_personal_passes}, so one good day does not pass for a pattern.</p></PanelBody>}
              </Panel>
            );
          })}
        </>
      )}
    </>
  );
}

// ---- My data ----

function ProbeEditor({ probe, onSave, onDelete, onCancel }: { probe: DataProbe; onSave: (change: Parameters<typeof probeEdit>[1]) => void; onDelete: () => void; onCancel: () => void }) {
  const [breakFt, setBreakFt] = useState<number | null>(probe.break_depth_ft);
  const [ball, setBall] = useState<number | null>(probe.speed_at_ball_mph);
  return (
    <div className="flex flex-col gap-4 border-t border-border bg-surface-1 p-4">
      <Stepper label="Break depth" value={breakFt} onChange={setBreakFt} step={5} min={5} max={400} unit="ft" start={50} />
      <Stepper label="Speed at the ball" value={ball} onChange={setBall} step={0.1} min={0.5} max={6} unit="mph" digits={1} start={2.4} />
      <Actions>
        <Button variant="primary" disabled={breakFt === null && !probe.profile?.length} onClick={() => onSave({ break_depth_ft: breakFt, speed_at_ball_mph: ball })}>Save changes</Button>
        <Button variant="danger" onClick={onDelete}>Remove this reading</Button>
        <Button variant="quiet" onClick={onCancel}>Cancel</Button>
      </Actions>
    </div>
  );
}

function NoteEditor({ note, onSave, onDelete, onCancel }: { note: DataNote; onSave: (change: Parameters<typeof noteEdit>[1]) => void; onDelete: () => void; onCancel: () => void }) {
  const [body, setBody] = useState(note.body);
  const [pinned, setPinned] = useState(note.pinned);
  const pinnable = note.subject_type === "port" || note.subject_type === "lure";
  return (
    <div className="flex flex-col gap-4 border-t border-border bg-surface-1 p-4">
      <label className="flex flex-col gap-1">
        <span className="wl-label">Your note</span>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} maxLength={4000} className="w-full rounded-md border border-border-strong bg-surface-2 p-3 text-body text-ink" />
      </label>
      {pinnable ? <CheckTile checked={pinned} onChange={() => setPinned(!pinned)}>Pin it: show it with my setups</CheckTile> : null}
      <Actions>
        <Button variant="primary" disabled={!body.trim()} onClick={() => onSave({ body, pinned: pinnable && pinned })}>Save changes</Button>
        <Button variant="danger" onClick={onDelete}>Remove this note</Button>
        <Button variant="quiet" onClick={onCancel}>Cancel</Button>
      </Actions>
    </div>
  );
}

/** A row that opens its editor underneath. One is open at a time, so the screen has one Save. */
function EditRow({ open, onToggle, title, chips, sub, children, removing = false }: { open: boolean; onToggle: () => void; title: ReactNode; chips?: ReactNode; sub: ReactNode; children: ReactNode; removing?: boolean }) {
  return (
    <li className={`wl-row-item${removing ? " m-row-remove" : ""}`}>
      <button type="button" className="wl-row w-full text-left" aria-expanded={open} onClick={onToggle}>
        <span className="wl-row-main">
          <span className="wl-row-title"><span>{title}</span>{chips}</span>
          <span className="wl-row-sub block whitespace-pre-wrap break-words">{sub}</span>
        </span>
        <span className="wl-row-trail text-small text-lume-text">{open ? "Close" : "Edit"}</span>
      </button>
      <Disclosure open={open}>{children}</Disclosure>
    </li>
  );
}

export interface AccountProps { userId: string; email: string | null; onLogDeleted: () => void; onAccountDeleted: () => void }

export function DataView({ data, apply, patch, onBack, onTrip, account }: { data: Loaded; apply: Apply; patch: (change: (d: Loaded) => Loaded) => void; onBack: () => void; onTrip: (id: string) => void; account: AccountProps }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [exporting, setExporting] = useState<"idle" | "busy" | "failed">("idle");
  const undo = useUndoDelete(apply, patch);
  const toggle = (id: string) => setEditing(editing === id ? null : id);
  const learned = personalResults(data.passes, data.min_personal_passes);
  // The charts read the personal results view's own rows, filtered here. A filter changes what is counted, never a bar's colour.
  const [port, setPort] = useState<string | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const choices = filterChoices(data.personal), filter = { port, month: month ? Number(month) : null };
  const bars = lureTypeBars(data.personal, filter, data.min_option_passes), grid = depthSpeedGrid(data.personal, filter, data.min_option_passes);
  const counted = bars.reduce((sum, b) => sum + b.passes, 0);
  const scope = `${counted} ${counted === 1 ? "pass" : "passes"}${port ? ` at ${port}` : ""}${month ? ` in ${choices.months.find((m) => String(m.month) === month)?.name ?? ""}` : ""}`;
  const probes = data.probes.filter((r) => r.id !== undo.hiddenId), notes = data.notes.filter((n) => n.id !== undo.hiddenId);

  async function exportCsv() {
    setExporting("busy");
    try {
      const token = await accessToken();
      const res = await fetch("/api/log/export", { headers: { authorization: `Bearer ${token ?? ""}` } });
      if (!res.ok) throw new Error(String(res.status));
      const url = URL.createObjectURL(await res.blob());
      const link = Object.assign(document.createElement("a"), { href: url, download: "trolling-log.csv" });
      document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setExporting("idle");
    } catch { setExporting("failed"); }
  }

  return (
    <>
      <Back onBack={onBack} />
      <h2 className="text-title-2" tabIndex={-1}>My data</h2>
      <p className="text-small text-ink-2">Everything you have logged. It is yours alone: no other angler sees it.</p>
      <Link href="/privacy" className="-mt-3 inline-flex h-touch items-center self-start text-small text-lume-text underline underline-offset-2">Privacy page</Link>

      <Panel>
        <PanelHeader title="Your own results" level="h3" />
        <PanelBody className="flex flex-col gap-4">
          {data.progress.length ? data.progress.map((p) => {
            const need = Math.max(0, data.min_personal_passes - p.passes);
            return (
              <Meter
                key={p.port} label={p.port} value={p.passes} max={data.min_personal_passes} figure={`${p.passes} of ${data.min_personal_passes} passes`} done={need === 0} doneText="Your own results count here"
                sub={`${need} more ${need === 1 ? "pass" : "passes"} before your own results count here`}
              />
            );
          }) : <p className="text-ink-2">No passes logged yet.</p>}
          <p className="text-small text-ink-3">Counted the way your own results are chosen: passes at the port and its neighbours, within a month either side of today's date, in any year. A setup also looks only at passes in its own depth band, so its count can be lower. Your results re-order what the rules allow; they never bring back a lure or color a rule leaves out.</p>
        </PanelBody>
      </Panel>

      <Panel>
        <PanelHeader title="What produced hits" level="h3" />
        <PanelBody className="flex flex-col gap-6">
          {data.personal.length ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Select label="Port" value={port} none="All ports" onChange={setPort} options={choices.ports.map((p) => ({ id: p, name: p }))} />
                <Select label="Month" value={month} none="All months" onChange={setMonth} options={choices.months.map((m) => ({ id: String(m.month), name: m.name }))} />
              </div>
              {/* A filter changes what is counted: the charts crossfade to the new counts (Value refresh, no tint). */}
              <ChartFrame
                key={`bars:${port}:${month}`} className="m-value" title="Hits per hour by lure type" hint="Tap a bar" source={`Your log · ${scope}`} empty={bars.length ? null : "No passes logged for this port and month."}
                table={{ caption: "Hits per hour by lure type", head: ["Lure type", "Hits", "Passes", "Hours", "Hits per hour"], rows: bars.map((b) => [b.name, b.hits, b.passes, b.hours.toFixed(1), b.rate.toFixed(2)]) }}
              >
                <RankedBars label="Hits per hour by lure type, highest first" items={bars.map((b) => ({ key: b.key, label: b.label, value: b.rate, few: b.few, figure: `${b.rate.toFixed(2)} / h`, tap: `${b.rate.toFixed(2)} hits per hour: ${b.label.split(" · ")[1]}${b.few ? ". Few passes." : ""}` }))} />
              </ChartFrame>
              <ChartFrame
                key={`grid:${port}:${month}`} className="m-value" title="Depth and speed that produced hits" hint="Tap a cell" source={`Your log · ${scope}. Each cell is hits over passes.`} empty={grid.cells.length ? null : "No passes with a depth and speed logged for this port and month."}
                table={{ caption: "Hits and passes by depth and speed", head: ["Depth", "Speed from, mph", "Hits/passes"], rows: grid.cells.map((c) => [c.row, c.col, `${c.text}${c.few ? ", few passes" : ""}`]) }}
              >
                <p className="text-ink-2">{grid.most}</p>
                <HeatGrid label="Hits per hour by depth and speed" rowTitle="Depth" colTitle="Speed at the lure, mph, from" rows={grid.rows} cols={grid.cols} cells={grid.cells} />
                {grid.cells.some((c) => c.few) ? <p className="text-small text-ink-3">Hatched cells have few passes: fewer than {data.min_option_passes}.</p> : null}
              </ChartFrame>
            </>
          ) : (
            <>
              {/* With nothing logged, each chart is one plain line: no empty axes. */}
              <ChartFrame title="Hits per hour by lure type" source="" empty="No passes logged yet"><span /></ChartFrame>
              <ChartFrame title="Depth and speed that produced hits" source="" empty="No passes logged yet"><span /></ChartFrame>
            </>
          )}
        </PanelBody>
      </Panel>

      <Panel>
        <PanelHeader title="What your log shows" level="h3" />
        <PanelBody className="border-b border-border"><p className="text-small text-ink-2">Counted by port and month, with the passes and hits each figure stands on.</p></PanelBody>
        {learned.length ? learned.map((g) => (
          <section key={`${g.port}/${g.month}`} className="border-b border-border last:border-b-0">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <h4 className="text-ui">{g.port}, {g.month_name}</h4>
              <ChipRow><Chip>{g.passes} {g.passes === 1 ? "pass" : "passes"}</Chip><Chip>{g.hits} {g.hits === 1 ? "hit" : "hits"}</Chip></ChipRow>
            </div>
            <div className="border-t border-border"><BestFields best={g.best} /></div>
          </section>
        )) : <PanelBody><p className="text-ink-2">No passes logged yet.</p></PanelBody>}
      </Panel>

      {undo.bar}
      <Panel>
        <PanelHeader title="Probe readings" level="h3" right={<Chip>{probes.length}</Chip>} />
        {probes.length ? (
          <ul className="wl-list">
            {probes.map((r) => (
              <EditRow
                key={r.id} removing={r.id === undo.removingId} open={editing === r.id} onToggle={() => toggle(r.id)} title={dayTime(r.taken_at)}
                sub={[r.port, r.break_depth_ft !== null ? `Break ${r.break_depth_ft} ft` : null, r.profile?.length ? `${r.profile.length} ${r.profile.length === 1 ? "temperature" : "temperatures"}` : null, r.speed_at_ball_mph !== null ? `${r.speed_at_ball_mph.toFixed(1)} mph at the ball` : null].filter(Boolean).join(" · ")}
              >
                <ProbeEditor
                  probe={r} onCancel={() => setEditing(null)}
                  onSave={(change) => { const op = probeEdit(r, change); apply((s) => queue(s, op)); patch((d) => ({ ...d, probes: d.probes.map((x) => (x.id === r.id ? { ...x, break_depth_ft: op.break_depth_ft, speed_at_ball_mph: op.speed_at_ball_mph } : x)) })); setEditing(null); }}
                  onDelete={() => { setEditing(null); undo.remove({ type: "probe_delete", id: r.id }, "Reading", (d) => ({ ...d, probes: d.probes.filter((x) => x.id !== r.id) })); }}
                />
              </EditRow>
            ))}
          </ul>
        ) : <PanelBody><p className="text-ink-2">No probe readings yet.</p></PanelBody>}
      </Panel>

      <Panel>
        <PanelHeader title="Notes" level="h3" right={<Chip>{notes.length}</Chip>} />
        {notes.length ? (
          <ul className="wl-list">
            {notes.map((n) => (
              <EditRow
                key={n.id} removing={n.id === undo.removingId} open={editing === n.id} onToggle={() => toggle(n.id)} title={n.subject ?? "A note"} chips={n.pinned ? <Chip tone="lume" icon={Pin}>Pinned</Chip> : undefined}
                sub={<>{n.body}<span className="block text-ink-3">{tripDay(n.written_at)}</span></>}
              >
                <NoteEditor
                  note={n} onCancel={() => setEditing(null)}
                  onSave={(change) => { const op = noteEdit(n, change); apply((s) => queue(s, op)); patch((d) => ({ ...d, notes: d.notes.map((x) => (x.id === n.id ? { ...x, body: op.body, pinned: op.pinned } : x)) })); setEditing(null); }}
                  onDelete={() => { setEditing(null); undo.remove({ type: "note_delete", id: n.id }, "Note", (d) => ({ ...d, notes: d.notes.filter((x) => x.id !== n.id) })); }}
                />
              </EditRow>
            ))}
          </ul>
        ) : <PanelBody><p className="text-ink-2">No notes yet.</p></PanelBody>}
      </Panel>

      <Panel>
        <PanelHeader title="Passes" level="h3" right={<Chip>{data.passes.length}</Chip>} />
        {data.trips.length ? (
          <List>
            {data.trips.map((t) => {
              const count = data.passes.filter((p) => p.trip_id === t.id).length;
              return <ListRow key={t.id} title={<span>{t.port}</span>} sub={<>{tripDay(t.started_at)} · {count} {count === 1 ? "pass" : "passes"} to edit or remove</>} onOpen={() => onTrip(t.id)} openLabel={`Passes on the trip at ${t.port}, ${tripDay(t.started_at)}`} />;
            })}
          </List>
        ) : <PanelBody><p className="text-ink-2">No passes logged yet.</p></PanelBody>}
      </Panel>

      <Panel>
        <PanelHeader title="Export" level="h3" />
        <PanelBody className="flex flex-col gap-3">
          <p className="text-ink-2">One CSV file with every trip, pass, probe reading and note. It opens in any spreadsheet.</p>
          <Button disabled={exporting === "busy"} onClick={() => void exportCsv()}><Download aria-hidden="true" /> <span key={exporting === "busy" ? "busy" : "idle"} className="m-value">{exporting === "busy" ? "Preparing…" : "Export everything as CSV"}</span></Button>
          {exporting === "failed" ? <p role="alert" className="rounded-md bg-alert-soft p-3 text-alert">{typeof navigator !== "undefined" && !navigator.onLine ? "You're offline. Export when you have a signal." : "Couldn't export your log. Try again."}</p> : null}
        </PanelBody>
      </Panel>

      <ChoicesPanel userId={account.userId} />
      <MyDataSharing />
      <RecapSetting />
      <DeletePanel
        email={account.email} userId={account.userId} exportCsv={() => void exportCsv()} exporting={exporting === "busy"}
        onLogDeleted={account.onLogDeleted} onAccountDeleted={account.onAccountDeleted}
      />
    </>
  );
}

/** The Sharing settings card in My data (docs/PORT-MAP-REPORTS.md, 5.3), with "What is shared" above the switch. */
function MyDataSharing() {
  const { read, setOn, deleteShared } = useSharing();
  if (read.state === "loading") return <LoadingLines label="Loading your sharing choice…" lines={2} />;
  if (read.state === "failed") return <p className="text-ink-2">Your sharing choice loads when you have a signal.</p>;
  if (read.state !== "ready") return null;
  return <SharingCard sharing={read.sharing} setOn={setOn} deleteShared={deleteShared} explain />;
}
