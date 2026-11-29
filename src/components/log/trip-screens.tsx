"use client";

import { Check, CloudOff, CloudUpload, TriangleAlert } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, Panel } from "@/components/ui/card";
import { Choice } from "@/components/ui/choice";
import { LurePicture } from "@/components/ui/lure-picture";
import { Stepper } from "@/components/ui/stepper";
import { setupsForTrip, todaysRecFor } from "@/lib/last-rec";
import type { Catalog } from "@/lib/log-store";
import { addNote, addProbe, dismissHit, editTrip, endTrip, finishTrip, fishOn, presetLines, pull, resolveHit, setLine, startTrip, summary, undoHit, UNDO_SECONDS, type Clarity, type LineState, type LogState, type ProbeReading, type Setup, type SpeedSource, type TripState } from "@/lib/trip";
import { attractors, defaultSetup, depthAndSpeed, downFor, LINE_NAMES, LURE_TYPES, luresFor, setupLine, SPECIES, takesAttractor, trollingSpeed, withType } from "@/lib/trip-view";
import { useNow, usePosition, useWakeLock } from "@/lib/use-boat";
import type { SyncState } from "@/lib/use-log";

type Apply = (step: (s: LogState) => LogState) => void;
const inputClass = "h-touch w-full rounded-sm border border-border bg-surface-2 px-3 text-body text-fg hover:border-border-strong";
const CLARITIES: { value: Clarity; label: string }[] = [{ value: "clear", label: "Clear" }, { value: "stained", label: "Stained" }, { value: "murky", label: "Murky" }, { value: "unknown", label: "Not sure" }];
const SPEED_SOURCES: { value: SpeedSource; label: string }[] = [{ value: "gps", label: "Phone GPS" }, { value: "probe", label: "Probe at the ball" }];
const newId = () => crypto.randomUUID();
const stamp = () => new Date().toISOString();
const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const remember = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* not remembered */ } };
const recall = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };

/** Says plainly where the log is: on the server, or only on this phone so far. */
export function SyncBadge({ sync, waiting }: { sync: SyncState; waiting: number }) {
  if (sync === "not_stored") return <Badge tone="danger" icon={TriangleAlert}>Not saved</Badge>;
  if (sync === "synced") return <Badge tone="success" icon={Check}>Synced</Badge>;
  const offline = typeof navigator !== "undefined" && !navigator.onLine;
  return <Badge tone="warning" icon={offline ? CloudOff : CloudUpload}>Saved on this phone ({waiting})</Badge>;
}

/** A labeled picker. The label is tied by id, so its name is the label alone and not the options inside it. */
function Select({ label, value, onChange, options, none, strong }: { label: string; value: string | null; onChange: (v: string | null) => void; options: { id: string; name: string }[]; none?: string; strong?: boolean }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={strong ? "text-t3" : "text-small text-fg-secondary"}>{label}</label>
      <select id={id} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} className={inputClass}>
        {none ? <option value="">{none}</option> : null}
        {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    </div>
  );
}

export function StartTrip({ catalog, apply, onCancel }: { catalog: Catalog | null; apply: Apply; onCancel: () => void }) {
  const ports = catalog?.ports ?? [];
  // The port list can arrive after this form opens, so the default is worked out on every render, not once.
  const [pickedPort, setPort] = useState<string | null>(null);
  const [lastPort] = useState(() => recall("last-port"));
  const port = pickedPort ?? (lastPort && ports.includes(lastPort) ? lastPort : ports[0] ?? "");
  const [lines, setLines] = useState<string[]>(() => {
    try { const saved = JSON.parse(recall("log-lines") ?? "null") as string[] | null; if (saved?.length) return saved.filter((n) => LINE_NAMES.includes(n)); } catch { /* use the default */ }
    return LINE_NAMES.slice(0, 4);
  });
  const [clarity, setClarity] = useState<Clarity | null>(null);
  const [speedSource, setSpeedSource] = useState<SpeedSource>("gps");
  const toggle = (name: string) => setLines((now) => (now.includes(name) ? now.filter((n) => n !== name) : LINE_NAMES.filter((n) => n === name || now.includes(n))));
  // Today's recommendation for this port, if the phone has one: its setups can wait on the lines.
  const advice = useMemo(() => (port ? todaysRecFor(port) : null), [port]);
  const [useAdvice, setUseAdvice] = useState(true);
  const begin = () => {
    remember("log-lines", JSON.stringify(lines));
    apply((s) => {
      const started = startTrip(s, { port, lines, clarity, speed_source: speedSource }, stamp(), newId);
      return advice && useAdvice ? presetLines(started, setupsForTrip(advice.rec)) : started;
    });
  };

  if (!ports.length) return <Panel><p className="text-fg-secondary">The port list has not loaded on this phone yet. Connect once to start a trip.</p></Panel>;
  return (
    <Card>
      <CardHeader title="Start a trip" level="h2" />
      <div className="flex flex-col gap-5 p-4">
        <Select strong label="Port" value={port} onChange={(v) => setPort(v ?? port)} options={ports.map((p) => ({ id: p, name: p }))} />
        <fieldset className="flex flex-col gap-2" aria-label="Lines">
          <span className="text-t3">Lines</span>
          <p className="text-small text-fg-tertiary">The lines you will run today. Each gets its own Fish on button.</p>
          <div className="grid grid-cols-2 gap-2">
            {LINE_NAMES.map((name) => {
              const on = lines.includes(name);
              return (
                <label key={name} className={`flex min-h-touch cursor-pointer items-center gap-2 rounded-sm border px-3 transition-colors duration-100 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus ${on ? "border-border-strong bg-accent-soft text-fg" : "border-border bg-surface-2 text-fg-secondary hover:border-border-strong"}`}>
                  <input type="checkbox" checked={on} onChange={() => toggle(name)} className="sr-only" />
                  <span aria-hidden="true" className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-xs border ${on ? "border-accent bg-accent text-accent-on" : "border-border-strong"}`}>{on ? <Check size={12} strokeWidth={2.5} /> : null}</span>
                  <span className={on ? "font-medium" : ""}>{name}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
        {advice ? (
          <label className={`flex min-h-touch cursor-pointer items-center gap-2 rounded-sm border px-3 transition-colors duration-100 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus ${useAdvice ? "border-border-strong bg-accent-soft text-fg" : "border-border bg-surface-2 text-fg-secondary hover:border-border-strong"}`}>
            <input type="checkbox" checked={useAdvice} onChange={() => setUseAdvice(!useAdvice)} className="sr-only" />
            <span aria-hidden="true" className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-xs border ${useAdvice ? "border-accent bg-accent text-accent-on" : "border-border-strong"}`}>{useAdvice ? <Check size={12} strokeWidth={2.5} /> : null}</span>
            <span className={useAdvice ? "font-medium" : ""}>Start with today&apos;s {advice.rec.engine.setups.length === 1 ? "setup" : `${advice.rec.engine.setups.length} setups`}</span>
          </label>
        ) : null}
        <Choice legend="Water clarity" hint="Asked once per trip. You can change it later." options={CLARITIES} value={clarity} onChange={setClarity} />
        <Choice legend="Speed comes from" options={SPEED_SOURCES} value={speedSource} onChange={setSpeedSource} />
        <div className="flex flex-col gap-2">
          <Button variant="primary" size="touch" disabled={!lines.length} onClick={begin}>Start trip</Button>
          <Button variant="ghost" size="touch" onClick={onCancel}>Cancel</Button>
        </div>
      </div>
    </Card>
  );
}

function SetLineForm({ line, start, catalog, phoneSpeed, onSave, onCancel }: { line: LineState; start: Setup; catalog: Catalog | null; phoneSpeed: number | null; onSave: (s: Setup) => void; onCancel: () => void }) {
  const [setup, setSetup] = useState<Setup>(start);
  const set = (change: Partial<Setup>) => setSetup((s) => ({ ...s, ...change }));
  const lures = luresFor(catalog, setup.lure_type), lure = lures.find((l) => l.id === setup.lure_id);
  const flashers = attractors(catalog), flasher = flashers.find((l) => l.id === setup.attractor_id);
  return (
    <div className="flex flex-col gap-4 p-4">
      <Choice legend="Lure type" options={LURE_TYPES} value={setup.lure_type} onChange={(type) => setSetup((s) => withType(s, type))} />
      {lures.length ? <Select label="Lure" value={setup.lure_id} none="Not recorded" options={lures} onChange={(id) => set({ lure_id: id, finish_id: null })} /> : null}
      {lure?.finishes.length ? <Select label="Finish" value={setup.finish_id} none="Not recorded" options={lure.finishes} onChange={(id) => set({ finish_id: id })} /> : null}
      {takesAttractor(setup.lure_type) ? (
        <>
          {flashers.length ? <Select label="Attractor" value={setup.attractor_id} none="Not recorded" options={flashers} onChange={(id) => set({ attractor_id: id, attractor_finish_id: null })} /> : null}
          {flasher?.finishes.length ? <Select label="Attractor finish" value={setup.attractor_finish_id} none="Not recorded" options={flasher.finishes} onChange={(id) => set({ attractor_finish_id: id })} /> : null}
          <Stepper label="Leader" value={setup.leader_in} onChange={(v) => set({ leader_in: v })} step={2} min={6} max={120} unit="in" start={24} />
        </>
      ) : null}
      <Stepper label="Depth" value={setup.lure_depth_ft} onChange={(v) => set({ lure_depth_ft: v })} step={5} min={0} max={400} unit="ft" />
      <Stepper label="Speed" value={setup.speed_mph} onChange={(v) => set({ speed_mph: v })} step={0.1} min={0.5} max={6} unit="mph" digits={1} />
      {phoneSpeed !== null && phoneSpeed !== setup.speed_mph ? <Button size="touch" onClick={() => set({ speed_mph: phoneSpeed })}>Use phone speed, {phoneSpeed.toFixed(1)} mph</Button> : null}
      <Stepper label="Water depth" value={setup.water_depth_ft ?? null} onChange={(v) => set({ water_depth_ft: v })} step={10} min={10} max={1000} unit="ft" start={100} />
      <Stepper label="Break depth" value={setup.break_depth_ft ?? null} onChange={(v) => set({ break_depth_ft: v })} step={5} min={5} max={400} unit="ft" start={50} />
      <div className="flex flex-col gap-2">
        <Button variant="primary" size="touch" onClick={() => onSave(setup)}>{line.current ? "Change it" : "Line down"}</Button>
        <Button variant="ghost" size="touch" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}

function HitPrompt({ line, index, now, apply }: { line: LineState; index: number; now: number; apply: Apply }) {
  const [species, setSpecies] = useState("chinook");
  const hit = line.hit!;
  const left = UNDO_SECONDS - Math.floor((now - Date.parse(hit.at)) / 1000);
  return (
    <div className="flex flex-col gap-3 border-b border-border-subtle p-4">
      <p role="status" className="text-t3">Fish on at {clock(hit.at)}.</p>
      <Select label="Species" value={species} onChange={(v) => setSpecies(v ?? species)} options={SPECIES.map((x) => ({ id: x.value, name: x.label }))} />
      <div className="grid grid-cols-2 gap-2">
        <Button size="touch" onClick={() => apply((s) => resolveHit(s, index, "landed", species))}>Landed</Button>
        <Button size="touch" onClick={() => apply((s) => resolveHit(s, index, "lost", null))}>Lost</Button>
      </div>
      {left > 0 && !line.current
        ? <Button variant="ghost" size="touch" onClick={() => apply((s) => undoHit(s, index, stamp()))}>Undo Fish on ({left} s)</Button>
        : <Button variant="ghost" size="touch" onClick={() => apply((s) => dismissHit(s, index))}>Skip</Button>}
    </div>
  );
}

function LineCard({ trip, line, index, now, catalog, apply, position }: { trip: TripState; line: LineState; index: number; now: number; catalog: Catalog | null; apply: Apply; position: ReturnType<typeof usePosition> }) {
  const [editing, setEditing] = useState(false);
  const where = () => position.current?.where ?? null;
  const phoneSpeed = trip.speed_source === "gps" ? trollingSpeed(position.current?.speed) : null;
  const put = (setup: Setup) => { apply((s) => setLine(s, index, setup, stamp(), newId, where())); setEditing(false); };
  const start = (): Setup => {
    const base = defaultSetup(line.current ?? line.last, trip.lines.map((l) => l.current ?? l.last));
    // A fresh line with no history starts at the speed the boat is making now.
    return !line.current && !line.last && phoneSpeed !== null ? { ...base, speed_mph: phoneSpeed } : base;
  };
  const down = line.current;
  const downLook = down?.finish_id ? catalog?.lures.find((l) => l.id === down.lure_id)?.finishes.find((f) => f.id === down.finish_id)?.look ?? null : null;
  return (
    <Card>
      <CardHeader title={line.name} right={down ? <span className="text-small text-fg-secondary tabular-nums">Down {downFor(down.started_at, now)}</span> : <span className="text-small text-fg-tertiary">Up</span>} />
      {line.hit ? <HitPrompt line={line} index={index} now={now} apply={apply} /> : null}
      {editing ? <SetLineForm line={line} start={start()} catalog={catalog} phoneSpeed={phoneSpeed} onSave={put} onCancel={() => setEditing(false)} />
        : down ? (
          <div className="flex flex-col gap-3 p-4">
            <div className="flex items-center gap-3">
              {/* The color in the water, drawn, when the angler picked one from the catalog. */}
              {downLook ? <LurePicture picture={{ look: downLook, photo: null }} /> : null}
              <div className="min-w-0">
                <p className="text-t3">{setupLine(down, catalog)}</p>
                <p className="text-fg-secondary tabular-nums">{depthAndSpeed(down)}</p>
              </div>
            </div>
            {/* Every Fish on is accent-filled: it is the one action that cannot be missed. */}
            <Button variant="primary" size="touch-lg" aria-label={`Fish on, ${line.name}`} onClick={() => apply((s) => fishOn(s, index, stamp(), where()))}>Fish on</Button>
            <div className="grid grid-cols-2 gap-2">
              <Button size="touch" onClick={() => setEditing(true)}>Change</Button>
              <Button size="touch" onClick={() => apply((s) => pull(s, index, stamp()))}>Pull, no hit</Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2 p-4">
            {line.last ? <Button size="touch" onClick={() => put(line.last!)}>Reset: {setupLine(line.last, catalog)}, {line.last.lure_depth_ft} ft</Button> : null}
            <Button size="touch" onClick={() => setEditing(true)}>{line.last ? "Set something else" : "Set line"}</Button>
          </div>
        )}
    </Card>
  );
}

/**
 * One screen for what the probe says: the break, or temperature at up to six depths, with speed
 * and depth at the ball. Surface speed and position come from the phone. Nothing is typed.
 */
function ProbeForm({ trip, phoneSpeed, onSave, onCancel }: { trip: TripState; phoneSpeed: number | null; onSave: (r: ProbeReading) => void; onCancel: () => void }) {
  const [breakFt, setBreakFt] = useState<number | null>(trip.probe?.break_depth_ft ?? trip.break_depth_ft ?? null);
  const [rows, setRows] = useState<{ depth_ft: number; temp_f: number }[]>([]);
  const [ballSpeed, setBallSpeed] = useState<number | null>(trip.probe?.speed_at_ball_mph ?? null);
  const [ballDepth, setBallDepth] = useState<number | null>(trip.probe?.ball_depth_ft ?? null);
  const setRow = (i: number, change: Partial<{ depth_ft: number; temp_f: number }>) => setRows((now) => now.map((r, k) => (k === i ? { ...r, ...change } : r)));
  // A new row starts 20 ft below the last and a little colder, so most readings are a few taps away.
  const addRow = () => setRows((now) => [...now, now.length ? { depth_ft: Math.min(400, now.at(-1)!.depth_ft + 20), temp_f: Math.max(32, now.at(-1)!.temp_f - 2) } : { depth_ft: 20, temp_f: 60 }]);
  const ready = breakFt !== null || rows.length > 0;
  return (
    <Card>
      <CardHeader title="Probe reading" />
      <div className="flex flex-col gap-4 p-4">
        <p className="text-fg-secondary">Enter what the probe shows. The break depth alone is enough.</p>
        <Stepper label="Break depth" value={breakFt} onChange={setBreakFt} step={5} min={5} max={400} unit="ft" start={50} />
        {rows.map((r, i) => (
          <fieldset key={i} aria-label={`Temperature ${i + 1}`} className="flex flex-col gap-2 border-t border-border-subtle pt-4">
            <Stepper label={`Depth ${i + 1}`} value={r.depth_ft} onChange={(v) => setRow(i, { depth_ft: v })} step={5} min={0} max={400} unit="ft" />
            <Stepper label={`Temperature ${i + 1}`} value={r.temp_f} onChange={(v) => setRow(i, { temp_f: v })} step={1} min={32} max={85} unit="°F" />
            <Button variant="ghost" size="touch" onClick={() => setRows((now) => now.filter((_, k) => k !== i))}>Remove temperature {i + 1}</Button>
          </fieldset>
        ))}
        {rows.length < 6 ? <Button size="touch" onClick={addRow}>Add a temperature at depth</Button> : <p className="text-small text-fg-tertiary">Six depths is the most a reading holds.</p>}
        <div className="flex flex-col gap-4 border-t border-border-subtle pt-4">
          <Stepper label="Speed at the ball" value={ballSpeed} onChange={setBallSpeed} step={0.1} min={0.5} max={6} unit="mph" digits={1} start={phoneSpeed ?? 2.4} />
          <Stepper label="Ball depth" value={ballDepth} onChange={setBallDepth} step={5} min={5} max={400} unit="ft" start={breakFt ?? 50} />
        </div>
        <div className="flex flex-col gap-2">
          <Button variant="primary" size="touch" disabled={!ready} onClick={() => onSave({ break_depth_ft: breakFt, profile: rows.length ? rows : null, speed_at_ball_mph: ballSpeed, ball_depth_ft: ballDepth, surface_speed_mph: phoneSpeed })}>Save reading</Button>
          <Button variant="ghost" size="touch" onClick={onCancel}>Cancel</Button>
        </div>
      </div>
    </Card>
  );
}

export interface NoteAbout { key: string; label: string; about: Parameters<typeof addNote>[1]["about"]; pinnable: boolean }

/**
 * A note in the angler's own words, typed or dictated with the phone's keyboard. It sits beside
 * whatever else is on screen: nothing is closed, ended or pulled to write one.
 */
export function NoteForm({ options, apply, onDone }: { options: NoteAbout[]; apply: Apply; onDone: (saved: boolean) => void }) {
  const [body, setBody] = useState("");
  const [key, setKey] = useState(options[0]!.key);
  const [pinned, setPinned] = useState(false);
  const field = useId();
  const chosen = options.find((o) => o.key === key) ?? options[0]!;
  const save = () => { apply((s) => addNote(s, { about: chosen.about, body, pinned: pinned && chosen.pinnable }, stamp(), newId)); onDone(true); };
  return (
    <Card>
      <CardHeader title="Note" />
      <div className="flex flex-col gap-4 p-4">
        <div className="flex flex-col gap-1">
          <label htmlFor={field} className="text-small text-fg-secondary">Your note</label>
          <textarea id={field} value={body} onChange={(e) => setBody(e.target.value)} rows={4} maxLength={4000} className="w-full rounded-sm border border-border bg-surface-2 p-3 text-body text-fg hover:border-border-strong" />
          <p className="text-small text-fg-tertiary">Type it, or use the microphone on the keyboard.</p>
        </div>
        <Select label="About" value={key} onChange={(v) => setKey(v ?? key)} options={options.map((o) => ({ id: o.key, name: o.label }))} />
        {chosen.pinnable ? (
          <label className={`flex min-h-touch cursor-pointer items-center gap-2 rounded-sm border px-3 transition-colors duration-100 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus ${pinned ? "border-border-strong bg-accent-soft text-fg" : "border-border bg-surface-2 text-fg-secondary hover:border-border-strong"}`}>
            <input type="checkbox" checked={pinned} onChange={() => setPinned(!pinned)} className="sr-only" />
            <span aria-hidden="true" className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-xs border ${pinned ? "border-accent bg-accent text-accent-on" : "border-border-strong"}`}>{pinned ? <Check size={12} strokeWidth={2.5} /> : null}</span>
            <span className={pinned ? "font-medium" : ""}>Pin it: show it with my setups</span>
          </label>
        ) : null}
        <div className="flex flex-col gap-2">
          <Button variant="primary" size="touch" disabled={!body.trim()} onClick={save}>Save note</Button>
          <Button variant="ghost" size="touch" onClick={() => onDone(false)}>Cancel</Button>
        </div>
      </div>
    </Card>
  );
}

/** "Break 62 ft, 10:14 AM" for the reading in use on this trip. */
const probeLine = (p: NonNullable<TripState["probe"]>) =>
  `${p.break_depth_ft !== null ? `Break ${p.break_depth_ft} ft` : `${p.profile?.length ?? 0} temperatures`}${p.speed_at_ball_mph !== null ? `, ${p.speed_at_ball_mph.toFixed(1)} mph at the ball` : ""}, ${clock(p.taken_at)}`;

export function ActiveTrip({ trip, catalog, apply, sync, waiting }: { trip: TripState; catalog: Catalog | null; apply: Apply; sync: SyncState; waiting: number }) {
  const now = useNow(true);
  const position = usePosition(true);
  useWakeLock(true);
  const [ending, setEnding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [probing, setProbing] = useState(false);
  const [noting, setNoting] = useState(false);
  const [noteSaved, setNoteSaved] = useState(false);
  const down = trip.lines.filter((l) => l.current).length;
  // What a note can be about, here: this trip, its port, any lure in the water, or nothing in particular.
  const lureIds = [...new Set(trip.lines.flatMap((l) => (l.current?.lure_id ? [l.current.lure_id] : [])))];
  const noteOptions: NoteAbout[] = [
    { key: "trip", label: "This trip", about: { kind: "trip", trip_id: trip.id }, pinnable: false },
    { key: "port", label: trip.port, about: { kind: "port", port: trip.port }, pinnable: true },
    ...lureIds.map((lure_id) => ({ key: `lure:${lure_id}`, label: catalog?.lures.find((l) => l.id === lure_id)?.name ?? "A lure in the water", about: { kind: "lure" as const, lure_id }, pinnable: true })),
    { key: "pattern", label: "A pattern, on its own", about: { kind: "pattern" }, pinnable: false },
  ];
  if (probing) {
    return (
      <ProbeForm
        trip={trip} phoneSpeed={trollingSpeed(position.current?.speed)} onCancel={() => setProbing(false)}
        onSave={(reading) => { apply((s) => addProbe(s, reading, stamp(), newId, position.current?.where ?? null)); setProbing(false); }}
      />
    );
  }
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-t2">{trip.port}</h2>
          <p className="text-small text-fg-secondary">Started {clock(trip.started_at)}</p>
        </div>
        <SyncBadge sync={sync} waiting={waiting} />
      </div>
      {sync === "not_stored" ? <p role="alert" className="rounded-sm bg-danger-soft p-3 text-danger">This phone would not store the log. Keep this page open until it shows Synced.</p> : null}
      {/* Probe is one of the two 56px controls. It is not accent-filled: on this screen that is Fish on alone. */}
      <Button size="touch-lg" onClick={() => setProbing(true)}>Probe</Button>
      {/* The note form opens in place. Every line below stays as it is, Fish on included. */}
      {noting ? <NoteForm options={noteOptions} apply={apply} onDone={(saved) => { setNoting(false); setNoteSaved(saved); }} />
        : <Button size="touch" onClick={() => { setNoting(true); setNoteSaved(false); }}>Add a note</Button>}
      {noteSaved ? <p role="status" className="text-small text-fg-secondary">Note saved.</p> : null}
      {trip.probe ? <p role="status" className="text-small text-fg-secondary">Your probe: {probeLine(trip.probe)}. New lines carry it, and your next setup uses it.</p> : null}
      {trip.lines.map((line, i) => <LineCard key={line.name} trip={trip} line={line} index={i} now={now} catalog={catalog} apply={apply} position={position} />)}
      <Card>
        <CardHeader title="This trip" />
        {editing ? (
          <div className="flex flex-col gap-4 p-4">
            <Choice legend="Water clarity" options={CLARITIES} value={trip.clarity} onChange={(clarity) => apply((s) => editTrip(s, { clarity }))} />
            <Choice legend="Speed comes from" options={SPEED_SOURCES} value={trip.speed_source} onChange={(speed_source) => apply((s) => editTrip(s, { speed_source }))} />
            <Button size="touch" onClick={() => setEditing(false)}>Done</Button>
          </div>
        ) : (
          <div className="flex min-h-touch items-center justify-between gap-3 pl-4 pr-1">
            <span className="text-fg-secondary">{trip.clarity ? `${CLARITIES.find((c) => c.value === trip.clarity)!.label} water` : "Clarity not set"} · {trip.speed_source === "probe" ? "probe speed" : "GPS speed"}</span>
            <Button variant="ghost" size="touch" onClick={() => setEditing(true)}>Edit</Button>
          </div>
        )}
      </Card>
      {ending ? (
        <Panel className="flex flex-col gap-3">
          <p>End the trip?{down ? ` ${down === 1 ? "The line still down closes" : `The ${down} lines still down close`} with no hit.` : ""}</p>
          <Button size="touch" variant="danger" onClick={() => apply((s) => endTrip(s, stamp()))}>End trip</Button>
          <Button size="touch" variant="ghost" onClick={() => setEnding(false)}>Keep fishing</Button>
        </Panel>
      ) : <Button size="touch" onClick={() => setEnding(true)}>End trip</Button>}
    </>
  );
}

export function TripSummary({ state, apply, sync, waiting }: { state: LogState; apply: Apply; sync: SyncState; waiting: number }) {
  const trip = state.trip!;
  const s = summary(state);
  const row = (label: string, value: string) => (
    <li className="flex min-h-touch items-center justify-between gap-3 px-4"><span className="text-fg-secondary">{label}</span><span className="text-t3 tabular-nums">{value}</span></li>
  );
  return (
    <>
      <Card>
        <CardHeader title="Trip ended" level="h2" right={<SyncBadge sync={sync} waiting={waiting} />} />
        <ul className="divide-y divide-border-subtle">
          {row("Port", trip.port)}
          {row("On the water", `${clock(trip.started_at)} to ${clock(trip.ended_at!)}`)}
          {row("Hours", s.hours.toFixed(1))}
          {row("Passes", String(s.passes))}
          {row("Hits", String(s.hits))}
          {row("Landed", String(s.landed))}
        </ul>
      </Card>
      {sync !== "synced" ? <p className="text-small text-fg-secondary">The trip is saved on this phone and will sync when there is a signal. You can close the app.</p> : null}
      <Button variant="primary" size="touch" onClick={() => apply(finishTrip)}>Done</Button>
    </>
  );
}
