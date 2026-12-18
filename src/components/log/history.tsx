"use client";

import { Disclosure, motionMs, reducedNow } from "@/components/ui/motion";
import { ArrowLeft, Check } from "lucide-react";
import Link from "next/link";
import { isBoardSpecies } from "@/lib/board";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChartFrame } from "@/components/charts/frame";
import { TimelineLegend, TripTimeline } from "@/components/charts/trip-timeline";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { CheckTile, Choice } from "@/components/ui/choice";
import { DataField, FieldGrid } from "@/components/ui/data-field";
import { MutedPanel, Panel, PanelBody, PanelHeader } from "@/components/ui/panel";
import { Stepper } from "@/components/ui/stepper";
import { noteEdit, passEdit, probeEdit } from "@/lib/log-edit";
import { tripTimeline, type PersonalRow } from "@/lib/log-charts";
import { hitPlot, type DataNote, type DataPass, type DataProbe, type LogData } from "@/lib/log-stats";
import { TYPE_NAME } from "@/lib/reasons";
import { tripDay } from "@/lib/sign-in";
import { accessToken } from "@/lib/supabase";
import { queue, UNDO_SECONDS, type LogState, type Op, type Outcome } from "@/lib/trip";
import { speciesFor } from "@/lib/trip-view";
import { Select } from "./trip-screens";
import { RecapCard } from "./recap";

type Apply = (step: (s: LogState) => LogState) => void;
export type Loaded = LogData & { min_personal_passes: number; min_option_passes: number; personal: PersonalRow[]; progress: { port: string; passes: number }[] };
const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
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
export function useUndoDelete(apply: Apply, patch: (change: (d: Loaded) => Loaded) => void) {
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

export const Back = ({ onBack, label = "Back" }: { onBack: () => void; label?: string }) => (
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
            <text x={x(p.east_mi)} y={y(p.north_mi) + 4} textAnchor="middle" fontSize="12" fontWeight="700" fill={p.outcome === "landed" ? "var(--lume-ink)" : "var(--ink)"}>{i + 1}</text>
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

export function PassEditor({ pass, onSave, onDelete, onCancel }: { pass: DataPass; onSave: (change: Parameters<typeof passEdit>[1]) => void; onDelete: () => void; onCancel: () => void }) {
  const [depth, setDepth] = useState<number | null>(pass.lure_depth_ft);
  const [speed, setSpeed] = useState<number | null>(pass.speed_mph);
  const [outcome, setOutcome] = useState<Outcome>(pass.outcome as Outcome);
  // A walleye pass (a walleye landed, or a crankbait or harness run) offers the walleye trip's fish; every other pass is as it was.
  const SPECIES = speciesFor(pass.species === "walleye" || pass.lure_type === "crankbait" || pass.lure_type === "crawler_harness" ? "walleye" : "salmon_trout");
  const [species, setSpecies] = useState(pass.species ?? SPECIES[0]!.value);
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
                {p.outcome === "landed" && isBoardSpecies(p.species) ? <Link href={`/log/board/add?pass=${p.id}`} className="lg-board-link px-4" data-board-send-link>Send to the port board</Link> : null}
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
      {landed ? <Link href="/log/board" className="lg-board-link">My board entries</Link> : null}
    </>
  );
}

// ---- My data ----

export function ProbeEditor({ probe, onSave, onDelete, onCancel }: { probe: DataProbe; onSave: (change: Parameters<typeof probeEdit>[1]) => void; onDelete: () => void; onCancel: () => void }) {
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

export function NoteEditor({ note, onSave, onDelete, onCancel }: { note: DataNote; onSave: (change: Parameters<typeof noteEdit>[1]) => void; onDelete: () => void; onCancel: () => void }) {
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

export interface AccountProps { userId: string; email: string | null; onLogDeleted: () => void; onAccountDeleted: () => void }
