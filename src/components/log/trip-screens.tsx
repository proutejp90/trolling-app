"use client";

import { useHideAskPill } from "@/components/ask/ask-sheet";
import { haptic, motionMs, PRESS, ScreenTransition, Sheet } from "@/components/ui/motion";
import { AlarmClock, ArrowDown, Check, CloudOff, CloudUpload, NotebookPen, Thermometer, TriangleAlert } from "lucide-react";
import { cameUpLine, justDown, rodIconFor, rodOrder, sheetRods, todaysSetupFor } from "@/lib/edit-rods";
import { defaultSetupOf, setupsFor, targetOf } from "@/lib/boat";
import { clarityName, clarityOptions } from "@/lib/clarity";
import { EditRodsSheet, RodIcon } from "./edit-rods";
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Chip } from "@/components/ui/chip";
import { Button } from "@/components/ui/button";
import { MutedPanel, Panel, PanelBody, PanelHeader } from "@/components/ui/panel";
import { CheckTile, Choice } from "@/components/ui/choice";
import { DataField, FieldGrid } from "@/components/ui/data-field";
import { Stepper } from "@/components/ui/stepper";
import { setupsForTrip, todaysRecFor } from "@/lib/last-rec";
import type { Catalog } from "@/lib/log-store";
import { addLines, addProbe, dismissHit, editTrip, endTrip, finishTrip, fishOn, lastLogged, linesDown, linesOn, presetLines, pull, removeLines, resolveHit, setLine, startTrip, stillOut, summary, tickBottom, undoHit, UNDO_SECONDS, type Clarity, type LineState, type LogState, type Position, type ProbeReading, type Setup, type SpeedSource, type TripState } from "@/lib/trip";
import { BorderReminder } from "./border-reminder";
import { RecapCard } from "./recap";
export type { NoteAbout } from "./trip-parts";
import { VoicePanel } from "./voice";
import { MiniColumn, MoreMenu, NoteSheet, Ring, SyncWord, syncWord, type NoteAbout } from "./trip-parts";
import { allDownCount, boatSpeed, breakOffset, downMinutes, paceWord, rangeWord, setOrder, staleWords, SWAP_MINUTES, swapAlert, swapDue, swapFraction, todaysSpeedRange, tripStale, type Range } from "@/lib/log-screens";
import { attractors, BOARD_OPTIONS, catalogFor, defaultSetup, deliveryAsks, deliveryLine, DELIVERY_OPTIONS, LINE_NAMES, lureTypesFor, luresFor, PLACE_OPTIONS, rowSetup, setupLine, speciesFor, takesAttractor, tripTarget, trollingSpeed, withDelivery, withType } from "@/lib/trip-view";
import { useNow, usePosition, useWakeLock } from "@/lib/use-boat";
import { useMyBoat } from "@/lib/my-boat";
import { rodLineNames, type RodRow, type SetupTarget } from "@recommender/engine";
import { RodsList } from "@/components/boat/rods-list";
import type { SyncState } from "@/lib/use-log";

type Apply = (step: (s: LogState) => LogState) => void;
const inputClass = "h-touch w-full rounded-md border border-border-strong bg-surface-2 px-3 text-body text-ink hover:border-border-strong";
/**
 * What the trip is for (docs/LAKES-WALLEYE-SPEC.md, 3): the port decides. A walleye trip asks clarity as Clear,
 * Stained, Muddy, offers walleye lures and fish, and asks how each line gets down. Every other trip is as it was.
 */
const TripTarget = createContext<SetupTarget>("salmon_trout");
const SPEED_SOURCES: { value: SpeedSource; label: string }[] = [{ value: "gps", label: "Phone GPS" }, { value: "probe", label: "Probe at the ball" }];
const newId = () => crypto.randomUUID();
const stamp = () => new Date().toISOString();
const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const remember = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* not remembered */ } };
const recall = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };

/** Says plainly where the log is: on the server, or only on this phone so far. */
export function SyncBadge({ sync, waiting }: { sync: SyncState; waiting: number }) {
  if (sync === "not_stored") return <Chip tone="alert" icon={TriangleAlert}>Not saved</Chip>;
  if (sync === "synced") return <Chip tone="lume" icon={Check}>Synced</Chip>;
  const offline = typeof navigator !== "undefined" && !navigator.onLine;
  return <Chip tone="warn" icon={offline ? CloudOff : CloudUpload}>Saved on this phone ({waiting})</Chip>;
}

/** A labeled picker. The label is tied by id, so its name is the label alone and not the options inside it. */
export function Select({ label, value, onChange, options, none }: { label: string; value: string | null; onChange: (v: string | null) => void; options: { id: string; name: string }[]; none?: string }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="wl-label">{label}</label>
      <select id={id} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} className={`${inputClass} wl-glass-control`}>
        {none ? <option value="">{none}</option> : null}
        {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    </div>
  );
}

const OTHER = "__other";

function TextField({ label, value, max, onChange }: { label: string; value: string; max: number; onChange: (v: string) => void }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="wl-label">{label}</label>
      <input id={id} type="text" value={value} maxLength={max} autoComplete="off" onChange={(e) => onChange(e.target.value)} className={`${inputClass} wl-glass-control`} />
    </div>
  );
}

export function StartTrip({ catalog, apply, onCancel }: { catalog: Catalog | null; apply: Apply; onCancel: () => void }) {
  useHideAskPill();
  const ports = catalog?.ports ?? [];
  // The port list can arrive after this form opens, so the default is worked out on every render, not once.
  const [pickedPort, setPort] = useState<string | null>(null);
  const [lastPort] = useState(() => recall("last-port"));
  const port = pickedPort ?? (lastPort && ports.includes(lastPort) ? lastPort : ports[0] ?? "");
  const [lines, setLines] = useState<string[]>(() => {
    try { const saved = JSON.parse(recall("log-lines") ?? "null") as string[] | null; if (saved?.length) return saved.filter((n) => LINE_NAMES.includes(n)); } catch { /* use the default */ }
    return LINE_NAMES.slice(0, 4);
  });
  const target = tripTarget(catalog, port);
  const [clarity, setClarity] = useState<Clarity | null>(null);
  const [speedSource, setSpeedSource] = useState<SpeedSource>("gps");
  // A saved boat setup (docs/SETUP-FLOW-SPEC.md): its rods are the lines, and the trip records which setup it used.
  const { boat, save } = useMyBoat();
  const setups = boat?.setups ?? [];
  const [setupPick, setSetupPick] = useState<string | null>(null);
  const setupKey = (i: number) => setups[i]?.id ?? `device-${i}`;
  // Only the setups for what the port is fished for are offered: walleye rods at a walleye port, salmon and trout rods elsewhere.
  const usual = defaultSetupOf(boat, target);
  const defaultPick = usual ? setupKey(setups.indexOf(usual)) : null;
  const picked = setupPick !== null && (setupPick === "none" || setups.some((x, i) => setupKey(i) === setupPick && targetOf(x) === target)) ? setupPick : null;
  const pick = picked ?? defaultPick;
  const chosenSetup = setups.find((x, i) => setupKey(i) === pick && targetOf(x) === target) ?? null;
  const names = chosenSetup ? rodLineNames(chosenSetup.rods) : LINE_NAMES;
  const [setupLines, setSetupLines] = useState<Record<string, string[]>>({});
  const shown = chosenSetup ? setupLines[pick!] ?? names : lines;
  const toggle = (name: string) => {
    const flip = (now: string[]) => (now.includes(name) ? now.filter((n) => n !== name) : names.filter((n) => n === name || now.includes(n)));
    if (chosenSetup) setSetupLines((m) => ({ ...m, [pick!]: flip(shown) })); else setLines(flip);
  };
  // Edit rods opens the same rods list as the boat card on Home, and saves to My boat the same way: into the chosen
  // setup, or as a first "My rods" setup. The chosen setup's lines then start over from its new rods.
  const [rodsOpen, setRodsOpen] = useState(false);
  const saveRods = (rows: RodRow[]) => {
    if (!boat) return;
    const at = setups.findIndex((_, i) => setupKey(i) === pick);
    void save(at >= 0
      ? { ...boat, setups: boat.setups.map((x, i) => (i === at ? { ...x, rods: rows } : x)) }
      : { ...boat, setups: rows.length ? [...boat.setups, { id: null, name: target === "walleye" ? "Walleye rods" : "My rods", is_default: !setupsFor(boat, target).length, people_fishing: boat.people_fishing, rods: rows, ...(target === "walleye" ? { target } : {}) }] : boat.setups });
    if (at >= 0 && pick) setSetupLines((m) => { const rest = { ...m }; delete rest[pick]; return rest; });
    // A first setup becomes the default, so it is the one picked once My boat saves it.
    else if (rows.length) setSetupPick(null);
  };
  // Today's recommendation for this port, if the phone has one: its setups can wait on the lines.
  const advice = useMemo(() => (port ? todaysRecFor(port) : null), [port]);
  const [useAdvice, setUseAdvice] = useState(true);
  const begin = () => {
    if (!chosenSetup) remember("log-lines", JSON.stringify(lines));
    apply((s) => {
      const started = startTrip(s, { port, lines: shown, clarity, speed_source: speedSource, setup_id: chosenSetup?.id ?? null }, stamp(), newId);
      return advice && useAdvice ? presetLines(started, setupsForTrip(advice.rec)) : started;
    });
  };

  if (!ports.length) return <MutedPanel><p className="text-ink-2">The port list has not loaded on this phone yet. Connect once to start a trip.</p></MutedPanel>;
  return (
    <Panel>
      <PanelHeader title="Start a trip" level="h2" />
      <PanelBody className="flex flex-col gap-5">
        <Select label="Port" value={port} onChange={(v) => setPort(v ?? port)} options={ports.map((p) => ({ id: p, name: p }))} />
        {setups.length ? (
          <Choice legend="Setup" hint="Your rods from My boat. Its rods are today's lines."
            options={[...setups.map((x, i) => ({ value: setupKey(i), label: x.name, target: targetOf(x) })).filter((o) => o.target === target).map(({ value, label }) => ({ value, label })), { value: "none", label: "Pick lines one by one" }]} value={pick ?? "none"} onChange={setSetupPick} />
        ) : null}
        <fieldset className="flex flex-col gap-2" aria-label="Lines">
          <div className="flex items-center justify-between gap-3">
            <span className="wl-label">Lines</span>
            <button type="button" className="wl-btn wl-glass-control shrink-0" aria-haspopup="dialog" onClick={() => setRodsOpen(true)} disabled={!boat}>{chosenSetup?.rods.length ? "Edit rods" : "Set up my rods"}</button>
          </div>
          <p className="text-small text-ink-2">The lines you will run today. Each gets its own Fish on button.</p>
          <div className="wl-choices">
            {names.map((name) => <CheckTile key={name} checked={shown.includes(name)} onChange={() => toggle(name)}>{name}</CheckTile>)}
          </div>
        </fieldset>
        {advice ? (
          <CheckTile checked={useAdvice} onChange={() => setUseAdvice(!useAdvice)}>Start with today&apos;s {advice.rec.engine.setups.length === 1 ? "setup" : `${advice.rec.engine.setups.length} setups`}</CheckTile>
        ) : null}
        <Choice legend="Water clarity" hint="Asked once per trip. You can change it later." options={clarityOptions(target)} value={clarity} onChange={setClarity} />
        <Choice legend="Speed comes from" options={SPEED_SOURCES} value={speedSource} onChange={setSpeedSource} />
        <div className="flex flex-col gap-2">
          <Button variant="primary" disabled={!shown.length} onClick={begin}>Start trip</Button>
          <Button variant="quiet" onClick={onCancel}>Cancel</Button>
        </div>
      </PanelBody>
      <Sheet open={rodsOpen} onClose={() => setRodsOpen(false)} className="lg-sheet" aria-label="My rods">
        <div className="lg-sheet-in">
          <div className="lg-sheet-top" data-sheet-handle><span className="lg-grab" aria-hidden="true" /></div>
          <RodsList rows={chosenSetup?.rods ?? []} onChange={saveRods} target={target} />
          <button type="button" className="wl-btn wl-glass-control" onClick={() => setRodsOpen(false)}>Done</button>
        </div>
      </Sheet>
    </Panel>
  );
}

/** A number typed in, 48px tall, with its unit. Empty is no value. */
function NumberField({ label, unit, value, onChange, max, step = "1", hint }: { label: string; unit: string; value: number | null; onChange: (v: number | null) => void; max: number; step?: string; hint?: string }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="wl-label">{label}</label>
      <span className="flex items-center gap-2">
        <input id={id} type="number" inputMode="decimal" min={0} max={max} step={step} className={inputClass} value={value ?? ""} aria-describedby={hint ? `${id}-hint` : undefined}
          onChange={(e) => { const v = e.target.value === "" ? null : Number(e.target.value); onChange(v === null || !Number.isFinite(v) || v < 0 ? null : Math.min(max, v)); }} />
        <span className="shrink-0 text-small text-ink-2">{unit}</span>
      </span>
      {hint ? <p id={`${id}-hint`} className="text-small text-ink-2">{hint}</p> : null}
    </div>
  );
}

/**
 * Ticked bottom (docs/LAKES-WALLEYE-SPEC.md, 7): the lure touched bottom, so the water depth right now is how deep
 * it ran. It needs that depth and the feet of line out; with a lure named it is kept in My depths.
 */
function TickBottomForm({ pass, onSave, onCancel }: { pass: Setup; onSave: (at: { water_depth_ft: number; lead_ft: number }) => void; onCancel: () => void }) {
  const [water, setWater] = useState<number | null>(pass.water_depth_ft ?? null);
  const [lead, setLead] = useState<number | null>(pass.lead_ft ?? null);
  const ok = Boolean(water && water > 0 && water <= 400 && lead && lead > 0);
  return (
    <div className="flex flex-col gap-3 p-3" data-tick-form>
      <p className="text-small text-ink-2">The lure touched bottom. The water depth right now is how deep it ran, and it is kept in My depths.</p>
      <NumberField label="Water depth now" unit="ft" value={water} max={400} onChange={setWater} />
      <NumberField label="Feet out" unit="ft" value={lead} max={1000} onChange={setLead} />
      <Button disabled={!ok} onClick={() => onSave({ water_depth_ft: water!, lead_ft: lead! })}>{ok ? "Save ticked bottom" : "Type both numbers"}</Button>
      <Button variant="quiet" onClick={onCancel}>Cancel</Button>
    </div>
  );
}

/**
 * Today's set-line form (docs/LOG-SCREENS.md, 2.4 and 10.1). It asks for no speed: the boat runs one speed for every
 * line, and the pass takes the boat's speed when it goes down. A rod with a last setup offers Reset at the top.
 */
function SetLineForm({ line, start, catalog, boatMph, onSave, onCancel, fromToday = false, cancelLabel = "Cancel" }: {
  line: LineState; start: Setup; catalog: Catalog | null; boatMph: number | null; onSave: (s: Setup) => void; onCancel: () => void;
  /** The starting setup is the one today's recommendation gives this rod (docs/TRIP-EDIT-RODS.md, section 3). */
  fromToday?: boolean; cancelLabel?: string;
}) {
  const target = useContext(TripTarget), walleye = target === "walleye";
  // A walleye line always says how it gets down: a flat line with no board until the angler says otherwise.
  const [setup, setSetup] = useState<Setup>(() => (walleye && !start.delivery_method ? { ...start, delivery_method: "flat_line", board: "none" } : start));
  const set = (change: Partial<Setup>) => setSetup((s) => ({ ...s, ...change }));
  const asks = deliveryAsks(setup.delivery_method);
  // A walleye line's depth is typed: the app has no depth to start it from.
  const depthOk = !walleye || setup.lure_depth_ft > 0;
  const lures = luresFor(catalog, setup.lure_type), lure = lures.find((l) => l.id === setup.lure_id);
  const flashers = attractors(catalog), flasher = flashers.find((l) => l.id === setup.attractor_id);
  // Typing a lure the catalog lacks: the name is needed; size and colour are optional.
  const typing = setup.lure_name_text !== null && setup.lure_name_text !== undefined;
  const typedOk = !typing || Boolean(setup.lure_name_text?.trim());
  const atBoat = (s: Setup): Setup => (boatMph !== null ? { ...s, speed_mph: boatMph } : s);
  const save = () => onSave(atBoat(typing ? { ...setup, lure_name_text: setup.lure_name_text!.trim(), lure_size_text: setup.lure_size_text?.trim() || null, lure_color_text: setup.lure_color_text?.trim() || null } : setup));
  return (
    <div className="flex flex-col gap-4 p-3">
      {line.last && !line.current && !fromToday ? <Button onClick={() => onSave(atBoat(line.last!.ticked_bottom ? { ...line.last!, ticked_bottom: false } : line.last!))}>Reset: {setupLine(line.last, catalog)}, {line.last.lure_depth_ft} ft</Button> : null}
      <Choice legend="Lure type" tag={fromToday ? <span className="text-small font-semibold text-lume-text" data-from-today>· from today&apos;s setup</span> : undefined} options={lureTypesFor(target)} value={setup.lure_type} onChange={(type) => setSetup((s) => withType(s, type))} />
      <Select
        label="Lure" value={typing ? OTHER : setup.lure_id} none="Not recorded" options={[...lures, { id: OTHER, name: "Not in the list: type it" }]}
        onChange={(id) => (id === OTHER ? set({ lure_id: null, finish_id: null, lure_name_text: setup.lure_name_text ?? "" }) : set({ lure_id: id, finish_id: null, lure_name_text: null, lure_size_text: null, lure_color_text: null }))}
      />
      {typing ? (
        <div className="flex flex-col gap-3 rounded-md border border-border p-3" data-typed-lure>
          <p className="text-small text-ink-2">In your own words. Lures several anglers log are reviewed for the catalog, without your name, if you said yes to improving the app.</p>
          <TextField label="Lure name" value={setup.lure_name_text ?? ""} max={80} onChange={(v) => set({ lure_name_text: v })} />
          <TextField label="Size (optional)" value={setup.lure_size_text ?? ""} max={40} onChange={(v) => set({ lure_size_text: v || null })} />
          <TextField label="Colour (optional)" value={setup.lure_color_text ?? ""} max={60} onChange={(v) => set({ lure_color_text: v || null })} />
        </div>
      ) : null}
      {lure?.finishes.length ? <Select label="Finish" value={setup.finish_id} none="Not recorded" options={lure.finishes} onChange={(id) => set({ finish_id: id })} /> : null}
      {takesAttractor(setup.lure_type) ? (
        <>
          {flashers.length ? <Select label="Attractor" value={setup.attractor_id} none="Not recorded" options={flashers} onChange={(id) => set({ attractor_id: id, attractor_finish_id: null })} /> : null}
          {flasher?.finishes.length ? <Select label="Attractor finish" value={setup.attractor_finish_id} none="Not recorded" options={flasher.finishes} onChange={(id) => set({ attractor_finish_id: id })} /> : null}
          <Stepper label="Leader" value={setup.leader_in} onChange={(v) => set({ leader_in: v })} step={2} min={6} max={120} unit="in" start={24} />
        </>
      ) : null}
      {walleye ? (
        <div className="flex flex-col gap-4" data-delivery>
          <Select label="How it gets down" value={setup.delivery_method ?? "flat_line"} options={DELIVERY_OPTIONS} onChange={(m) => setSetup((s) => withDelivery(s, { delivery_method: (m ?? "flat_line") as Setup["delivery_method"] }))} />
          {asks.weight ? <NumberField label="Weight" unit="oz" value={setup.weight_oz ?? null} max={64} step="0.25" onChange={(v) => set({ weight_oz: v })} /> : null}
          {asks.colors ? <NumberField label="Lead core colors" unit="colors" value={setup.leadcore_colors ?? null} max={10} onChange={(v) => set({ leadcore_colors: v })} /> : null}
          {asks.diver ? (
            <>
              <TextField label="Diver (optional)" value={setup.diver_model ?? ""} max={60} onChange={(v) => set({ diver_model: v || null })} />
              <NumberField label="Diver setting (optional)" unit="setting" value={setup.diver_setting ?? null} max={10} step="0.5" onChange={(v) => set({ diver_setting: v })} />
            </>
          ) : null}
          <NumberField label="Feet out" unit="ft" value={setup.lead_ft ?? null} max={1000} onChange={(v) => set({ lead_ft: v })} hint="From the lure to the weight, the board or the rod tip." />
          <Choice legend="Board" options={BOARD_OPTIONS} value={setup.board ?? "none"} onChange={(board) => setSetup((s) => withDelivery(s, { board }))} />
          {setup.board && setup.board !== "none" ? <Choice legend="Place on its side" options={PLACE_OPTIONS} value={setup.board_position ?? null} onChange={(board_position) => set({ board_position })} /> : null}
          <NumberField label="Depth" unit="ft" value={setup.lure_depth_ft || null} max={400} onChange={(v) => set({ lure_depth_ft: v ?? 0 })} hint="How deep the lure runs." />
          <NumberField label="Water depth" unit="ft" value={setup.water_depth_ft ?? null} max={1000} onChange={(v) => set({ water_depth_ft: v })} />
        </div>
      ) : (
        <>
          <Stepper label="Depth" value={setup.lure_depth_ft} onChange={(v) => set({ lure_depth_ft: v })} step={5} min={0} max={400} unit="ft" />
          <Stepper label="Water depth" value={setup.water_depth_ft ?? null} onChange={(v) => set({ water_depth_ft: v })} step={10} min={10} max={1000} unit="ft" start={100} />
          <Stepper label="Break depth" value={setup.break_depth_ft ?? null} onChange={(v) => set({ break_depth_ft: v })} step={5} min={5} max={400} unit="ft" start={50} />
        </>
      )}
      <div className="flex flex-col gap-2">
        <Button disabled={!typedOk || !depthOk} onClick={save}>{!typedOk ? "Type the lure's name" : !depthOk ? "Type the depth" : line.current ? "Change it" : "Line down"}</Button>
        <Button variant="quiet" onClick={onCancel}>{cancelLabel}</Button>
      </div>
    </div>
  );
}

/** Set a rod for a rod just turned on with Edit rods: at the top of In the water, edged in lume so it reads as the one to finish. */
function NewRodCard({ trip, index, fromToday, catalog, boatMph, onSave, onLater }: {
  trip: TripState; index: number; fromToday: boolean; catalog: Catalog | null; boatMph: number | null; onSave: (setup: Setup) => void; onLater: () => void;
}) {
  const line = trip.lines[index]!, target = useContext(TripTarget);
  const base = defaultSetup(line.last, trip.lines.map((l) => l.current ?? l.last), target);
  return (
    <section className="lg-card lg-rod er-new" aria-labelledby={`new-rod-${index}`} data-new-rod={line.name}>
      <div className="lg-rod-head">
        <span className="lg-rod-pic er-new-pic"><RodIcon kind={rodIconFor(line.name)} size={24} /></span>
        <div className="lg-rod-name"><h3 id={`new-rod-${index}`} className="er-new-name">{line.name}</h3><p className="text-small text-ink-2">New on this trip</p></div>
      </div>
      <SetLineForm key={line.name} line={line} start={base} catalog={catalog} boatMph={boatMph} fromToday={fromToday} cancelLabel="Not now" onSave={onSave} onCancel={onLater} />
    </section>
  );
}

function HitPrompt({ line, index, now, apply }: { line: LineState; index: number; now: number; apply: Apply }) {
  const fish = speciesFor(useContext(TripTarget));
  const [species, setSpecies] = useState(fish[0]!.value);
  const hit = line.hit!;
  const left = UNDO_SECONDS - Math.floor((now - Date.parse(hit.at)) / 1000);
  return (
    <div className="flex flex-col gap-3 p-3">
      <p role="status" className="text-ui">Fish on at {clock(hit.at)}.</p>
      <Select label="Species" value={species} onChange={(v) => setSpecies(v ?? species)} options={fish.map((x) => ({ id: x.value, name: x.label }))} />
      <div className="grid grid-cols-2 gap-3">
        <Button onClick={() => { haptic("catch"); apply((s) => resolveHit(s, index, "landed", species)); }}>Landed</Button>
        <Button onClick={() => apply((s) => resolveHit(s, index, "lost", null))}>Lost</Button>
      </div>
      {left > 0 && !line.current
        ? <Button key="undo" variant="quiet" onClick={() => apply((s) => undoHit(s, index, stamp()))}>Undo Fish on ({left} s)</Button>
        : <Button key="skip" variant="quiet" className="m-value" onClick={() => apply((s) => dismissHit(s, index))}>Skip</Button>}
    </div>
  );
}


/** What a rod's row offers before it goes in: the setup, and whether today's recommendation gave it. */
interface RowStart { setup: Setup | null; fromToday: boolean }
/**
 * The setup a rod that is up shows (docs/TRIP-LINES-FIRST.md, 3): today's recommendation for this rod, then its last
 * setup. Once the rod has run on this trip, its last setup is what the angler chose, so it comes first.
 */
function rowStart(line: LineState, today: Setup | null): RowStart {
  if (line.ran && line.last) return { setup: line.last, fromToday: false };
  return today ? { setup: today, fromToday: true } : { setup: line.last, fromToday: false };
}

/**
 * One rod's row in the trip's single card (docs/TRIP-LINES-FIRST.md, 3 and 4). Down: its lure, depth and a ring of
 * minutes, and a tap opens the depth against the break, Change and Pull, no hit. Up: its setup with Down, or Set
 * when it has none; a tap on the row opens the set-line form, filled.
 */
function RodRow({ trip, line, index, now, catalog, apply, boatMph, where, open, form, onOpen, start, anyDown, fresh = false }: {
  trip: TripState; line: LineState; index: number; now: number; catalog: Catalog | null; apply: Apply; boatMph: number | null; where: () => Position | null;
  /** This rod's row is the one open, and whether what is open is the set-line form. */
  open: boolean; form: boolean; onOpen: (open: false | "card" | "form") => void;
  start: RowStart; anyDown: boolean;
  /** Just put down from Edit rods: it says so until its first minute is up. */
  fresh?: boolean;
}) {
  const target = useContext(TripTarget), walleye = target === "walleye";
  const [ticking, setTicking] = useState(false);
  const down = line.current;
  const shown = down ?? line.hit?.pass ?? null;
  const brk = trip.probe?.break_depth_ft ?? null;
  const others = trip.lines.map((l) => l.current ?? l.last);
  const put = (setup: Setup) => { apply((s) => setLine(s, index, setup, stamp(), newId, where())); onOpen(false); };
  const id = `rod-${index}`, body = `rod-body-${index}`;
  const icon = <RodIcon kind={rodIconFor(line.name)} size={24} />;
  if (shown) {
    const due = down ? swapDue(down.started_at, now) : false;
    const how = deliveryLine(shown);
    const max = Math.max(shown.lure_depth_ft, brk ?? 0) + 20;
    const words = (
      <>
        <span className="lg-line-icon">{icon}</span>
        <span className="lg-line-words">
          <h3 id={id} className="lg-line-name">{line.name}</h3>
          {/* Past the swap time the words and an icon say so, not the colour alone. */}
          {due ? <span className="lg-line-sub lg-due" data-swap-now><AlarmClock size={14} strokeWidth={2.5} aria-hidden="true" />Swap now · {downMinutes(down!.started_at, now)} min</span>
            : fresh ? <span className="lg-line-sub text-lume-text" data-just-down>Just down</span>
            : <span className="lg-line-sub">{setupLine(shown, catalog)}{how ? <> · <span data-line-delivery>{how}{shown.ticked_bottom ? " · ticked bottom" : ""}</span></> : shown.ticked_bottom ? " · ticked bottom" : ""}</span>}
        </span>
        <span className="lg-line-depth" data-depth>{shown.lure_depth_ft > 0 ? <><b className="font-data">{shown.lure_depth_ft}</b><small>ft</small></> : <b className="font-data" aria-label="Depth not known">—</b>}</span>
        {down ? <span className="lg-line-ring" data-ring data-due={due ? "" : undefined}><Ring fraction={swapFraction(down.started_at, now)} size={44} tone={due ? "warn" : "lume"}><b className="font-data">{downMinutes(down.started_at, now)}</b></Ring><span className="sr-only"> min down</span></span> : <span />}
      </>
    );
    return (
      <section className="lg-line" aria-labelledby={id} data-rod={line.name} data-state={down ? "down" : "hit"}>
        <div className="lg-line-row lg-line-down">
          {words}
          {/* The whole row is the button: its name is the rod's, so the rod's heading stays a heading. */}
          {down ? <button type="button" className={`lg-line-open ${PRESS}`} data-row-open aria-label={`${line.name}, ${open ? "close" : "open"}`} aria-expanded={open} aria-controls={open ? body : undefined} onClick={() => onOpen(open ? false : "card")} /> : null}
        </div>
        {line.hit ? <div className="m-row-add"><div><HitPrompt line={line} index={index} now={now} apply={apply} /></div></div> : null}
        {open && down ? (
          <div id={body} className="lg-line-body m-row-add"><div>
            {form ? (
              <SetLineForm line={line} start={defaultSetup(down, others, target)} catalog={catalog} boatMph={boatMph} onSave={put} onCancel={() => onOpen("card")} />
            ) : (
              <>
                <div className="lg-grid lg-rod-tiles">
                  <div className="lg-tile lg-span-3" data-tile="depth">
                    <span className="wl-label">Depth</span>
                    <span className="lg-tile-row">
                      <span className="lg-tile-value"><b className="font-data">{down.lure_depth_ft > 0 ? down.lure_depth_ft : "—"}</b> ft</span>
                      <MiniColumn depth={down.lure_depth_ft} brk={brk} max={max} />
                    </span>
                    {breakOffset(down.lure_depth_ft, brk) ? <span className="lg-tile-sub lg-sonar">{breakOffset(down.lure_depth_ft, brk)}</span> : null}
                  </div>
                  <div className={`lg-tile lg-span-3${due ? " lg-tile-due" : ""}`} data-tile="down" data-due={due ? "" : undefined}>
                    <span className="wl-label">Down</span>
                    <span className="lg-tile-value"><b className="font-data">{downMinutes(down.started_at, now)}</b> min</span>
                    {due
                      ? <span className="lg-tile-sub lg-due"><AlarmClock size={14} strokeWidth={2.5} aria-hidden="true" />Consider changing baits</span>
                      : <span className="lg-tile-sub text-ink-3">Swap at {SWAP_MINUTES} min</span>}
                  </div>
                </div>
                <div className="lg-grid lg-rod-actions">
                  <Button className="lg-span-3" onClick={() => onOpen("form")}>Change</Button>
                  <Button className="lg-span-3" onClick={() => { apply((s) => pull(s, index, stamp())); onOpen(false); }}>Pull, no hit</Button>
                  {walleye && !ticking ? <Button className="lg-span-6" onClick={() => setTicking(true)} data-tick-bottom>{down.ticked_bottom ? "Ticked bottom: change it" : "Ticked bottom"}</Button> : null}
                </div>
                {walleye && ticking ? <TickBottomForm pass={down} onCancel={() => setTicking(false)} onSave={(at) => { apply((s) => tickBottom(s, index, at)); setTicking(false); }} /> : null}
              </>
            )}
          </div></div>
        ) : null}
      </section>
    );
  }
  // Up. Down logs the pass at once with the setup shown and the boat's speed: the same step as saving the form.
  const { setup, fromToday } = start;
  return (
    <section className="lg-line" aria-labelledby={id} data-rod={line.name} data-state="up">
      <div className="lg-line-row lg-line-up">
        <span className={`lg-line-icon${anyDown ? " lg-line-icon-up" : ""}`}>{icon}</span>
        <span className="lg-line-words">
          <h3 id={id} className="lg-line-name">{line.name}</h3>
          <span className="lg-line-sub" data-row-setup>{anyDown ? "Up · " : ""}{setup ? rowSetup(setup, catalog) : "Not set yet"}</span>
        </span>
        {/* A tap anywhere on the row outside Down opens the set-line form, filled with the setup shown. */}
        <button type="button" className={`lg-line-open ${PRESS}`} data-row-open aria-label={`${line.name}, change its setup`} aria-expanded={open} aria-controls={open ? body : undefined} onClick={() => onOpen(open ? false : "form")} />
        {setup
          ? <Button className="lg-line-act" aria-label={`Down, ${line.name}`} onClick={() => put(readySetup(setup, walleye, boatMph))}><ArrowDown size={18} strokeWidth={2.5} aria-hidden="true" />Down</Button>
          : <Button className="lg-line-act" aria-label={`Set, ${line.name}`} onClick={() => onOpen("form")}>Set</Button>}
      </div>
      {open ? (
        <div id={body} className="lg-line-body m-row-add"><div>
          <SetLineForm key={line.name} line={line} start={setup ? { ...setup, ...(setup.ticked_bottom ? { ticked_bottom: false } : {}) } : defaultSetup(line.last, others, target)} fromToday={fromToday}
            catalog={catalog} boatMph={boatMph} onSave={put} onCancel={() => onOpen(false)} />
        </div></div>
      ) : null}
    </section>
  );
}
/** A row's setup as Down logs it: at the boat's speed, not marked as having ticked bottom, and a walleye line saying how it gets down. */
function readySetup(setup: Setup, walleye: boolean, boatMph: number | null): Setup {
  const fresh: Setup = { ...setup, ...(setup.ticked_bottom ? { ticked_bottom: false } : {}), ...(walleye && !setup.delivery_method ? { delivery_method: "flat_line" as const, board: "none" as const } : {}) };
  return boatMph !== null ? { ...fresh, speed_mph: boatMph } : fresh;
}

/** A time as a `datetime-local` field holds it, on the phone's own clock. */
const fieldTime = (ms: number) => { const d = new Date(ms), p = (v: number) => String(v).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
/**
 * A trip left open (docs/TRIP-LINES-FIRST.md, 5): nothing logged for the stale time. End it ends the trip at the last
 * thing logged; Pick an end time takes any time from then to now; I'm still out puts the card away.
 */
function StillOut({ trip, now, apply }: { trip: TripState; now: number; apply: Apply }) {
  const words = staleWords(trip, now);
  const from = Date.parse(lastLogged(trip));
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState(() => fieldTime(from));
  const field = useId();
  const at = Date.parse(picked);
  // The field counts in minutes: a time inside the last entry's minute ends the trip at that entry.
  const ok = Number.isFinite(at) && at >= Math.floor(from / 60_000) * 60_000 && at <= now;
  return (
    <section className="lg-stale" aria-labelledby="still-out" data-still-out>
      <h3 id="still-out" className="lg-stale-title"><TriangleAlert size={20} strokeWidth={2.5} aria-hidden="true" />{words.title}</h3>
      <p className="text-ink-2">{words.body}</p>
      <Button onClick={() => apply((s) => endTrip(s, words.end_at))}>{words.end}</Button>
      {picking ? (
        <div className="m-row-add"><div className="flex flex-col gap-2">
          <label htmlFor={field} className="wl-label">End time</label>
          <input id={field} type="datetime-local" className={`${inputClass} wl-glass-control`} value={picked} min={fieldTime(from)} max={fieldTime(now)} onChange={(e) => setPicked(e.target.value)} />
          <p className="text-small text-ink-2">Any time from the last thing you logged to now.</p>
          <Button disabled={!ok} onClick={() => apply((s) => endTrip(s, new Date(Math.max(at, from)).toISOString()))}>{ok ? "End the trip then" : "Pick a time in that span"}</Button>
        </div></div>
      ) : <Button onClick={() => setPicking(true)}>Pick an end time</Button>}
      <Button variant="quiet" onClick={() => apply((s) => stillOut(s, stamp()))}>I&apos;m still out</Button>
    </section>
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
    <Panel>
      <PanelHeader title="Probe reading" />
      <div className="flex flex-col gap-4 p-4">
        <p className="text-ink-2">Enter what the probe shows. The break depth alone is enough.</p>
        <Stepper label="Break depth" value={breakFt} onChange={setBreakFt} step={5} min={5} max={400} unit="ft" start={50} />
        {rows.map((r, i) => (
          <fieldset key={i} aria-label={`Temperature ${i + 1}`} className="m-value flex flex-col gap-2 border-t border-border pt-4">
            <Stepper label={`Depth ${i + 1}`} value={r.depth_ft} onChange={(v) => setRow(i, { depth_ft: v })} step={5} min={0} max={400} unit="ft" />
            <Stepper label={`Temperature ${i + 1}`} value={r.temp_f} onChange={(v) => setRow(i, { temp_f: v })} step={1} min={32} max={85} unit="°F" />
            <Button variant="quiet" onClick={() => setRows((now) => now.filter((_, k) => k !== i))}>Remove temperature {i + 1}</Button>
          </fieldset>
        ))}
        {rows.length < 6 ? <Button onClick={addRow}>Add a temperature at depth</Button> : <p className="text-small text-ink-3">Six depths is the most a reading holds.</p>}
        <div className="flex flex-col gap-4 border-t border-border pt-4">
          <Stepper label="Speed at the ball" value={ballSpeed} onChange={setBallSpeed} step={0.1} min={0.5} max={6} unit="mph" digits={1} start={phoneSpeed ?? 2.4} />
          <Stepper label="Ball depth" value={ballDepth} onChange={setBallDepth} step={5} min={5} max={400} unit="ft" start={breakFt ?? 50} />
        </div>
        <div className="flex flex-col gap-2">
          <Button variant="primary" disabled={!ready} onClick={() => onSave({ break_depth_ft: breakFt, profile: rows.length ? rows : null, speed_at_ball_mph: ballSpeed, ball_depth_ft: ballDepth, surface_speed_mph: phoneSpeed })}>Save reading</Button>
          <Button variant="quiet" onClick={onCancel}>Cancel</Button>
        </div>
      </div>
    </Panel>
  );
}

/** "Break 62 ft, 10:14 AM" for the reading in use on this trip. */
const probeLine = (p: NonNullable<TripState["probe"]>) =>
  `${p.break_depth_ft !== null ? `Break ${p.break_depth_ft} ft` : `${p.profile?.length ?? 0} temperatures`}${p.speed_at_ball_mph !== null ? `, ${p.speed_at_ball_mph.toFixed(1)} mph at the ball` : ""}, ${clock(p.taken_at)}`;
/** How long a new probe reading's sentence stays under the info bar. */
const PROBE_LINE_MS = 10_000;

/** "1:12 out" since the trip started. */
const outFor = (startedAt: string, now: number) => { const m = Math.max(0, Math.floor((now - Date.parse(startedAt)) / 60_000)); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")} out`; };

/** The strip (docs/TRIP-LINES-FIRST.md, 2): the boat's one speed with today's range under it, rods down, and the break. */
function InfoBar({ trip, speed, range }: { trip: TripState; speed: number | null; range: Range | null }) {
  const on = linesOn(trip).map(({ line }) => line);
  const down = on.filter((l) => l.current).length;
  const brk = trip.probe?.break_depth_ft ?? null;
  const pace = paceWord(speed, range), span = rangeWord(range);
  return (
    <div className="lg-info lg-strip wl-glass-panel" data-info-bar>
      <div className="lg-span-2 lg-info-cell" data-cell="speed">
        <span className="lg-info-label">Speed · {trip.speed_source === "probe" ? "Probe" : "GPS"}</span>
        <span className="lg-info-value"><b className="font-data">{speed === null ? "—" : speed.toFixed(1)}</b> mph</span>
        {/* Outside today's range the small line says so in words; inside it, it gives the range. */}
        {pace ? <span className="lg-strip-sub text-ink" data-pace title={span ?? undefined}>{pace}</span> : span ? <span className="lg-strip-sub" data-range>{span}</span> : null}
      </div>
      <div className="lg-span-2 lg-info-cell" data-cell="rods">
        <span className="lg-info-label">Rods down</span>
        <span className="lg-info-value"><b className="font-data">{down}/{on.length}</b></span>
      </div>
      <div className="lg-span-2 lg-info-cell" data-cell="break">
        <span className="lg-info-label">Break</span>
        {brk !== null ? <span className="lg-info-value lg-sonar"><b className="font-data">{brk}</b> ft</span>
          : <span className="lg-strip-none">{trip.probe ? `${trip.probe.profile?.length ?? 0} temperatures` : "No probe"}</span>}
      </div>
    </div>
  );
}

type ActiveTripProps = { trip: TripState; catalog: Catalog | null; apply: Apply; sync: SyncState; waiting: number };
/** The trip in progress. Its port decides what it is for, and with that the lures, fish and words every part of it uses. */
export function ActiveTrip(props: ActiveTripProps) {
  const target = tripTarget(props.catalog, props.trip.port);
  const catalog = useMemo(() => catalogFor(props.catalog, target), [props.catalog, target]);
  return <TripTarget.Provider value={target}><ActiveTripIn {...props} catalog={catalog} /></TripTarget.Provider>;
}
function ActiveTripIn({ trip, catalog, apply, sync, waiting }: ActiveTripProps) {
  useHideAskPill();
  const target = useContext(TripTarget), walleye = target === "walleye";
  const now = useNow(true);
  const position = usePosition(true);
  useWakeLock(true);
  const [ending, setEnding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [probing, setProbing] = useState(false);
  const [noting, setNoting] = useState(false);
  const [noteSaved, setNoteSaved] = useState(false);
  // One rod's row is open at a time: its card, or the set-line form.
  const [opened, setOpened] = useState<{ index: number; form: boolean } | null>(null);
  // A trip left open is looked for when the screen opens and when it comes back to the front, not while it is watched.
  const [seenAt, setSeenAt] = useState(() => Date.now());
  useEffect(() => {
    const seen = () => { if (document.visibilityState === "visible") setSeenAt(Date.now()); };
    document.addEventListener("visibilitychange", seen);
    return () => document.removeEventListener("visibilitychange", seen);
  }, []);
  const where = () => position.current?.where ?? null;
  const down = linesOn(trip).filter(({ line }) => line.current).length;
  // Edit rods (docs/TRIP-EDIT-RODS.md): the boat's rods, from the setup the trip started with, else the default one.
  const { boat } = useMyBoat();
  const boatRows = (boat?.setups.find((x) => x.id && x.id === trip.setup_id) ?? defaultSetupOf(boat))?.rods ?? [];
  const boatNames = boatRows.length ? rodLineNames(boatRows) : [];
  const rods = sheetRods(trip, boatNames);
  const [rodsOpen, setRodsOpen] = useState(false);
  // Rods just turned on, waiting for their Set a rod form in turn.
  const [toSet, setToSet] = useState<{ name: string; fromToday: boolean }[]>([]);
  const [cameUp, setCameUp] = useState<string | null>(null);
  // The quiet line after Done leaves at the angler's next tap.
  useEffect(() => {
    if (!cameUp) return;
    const clear = () => setCameUp(null);
    const t = setTimeout(() => document.addEventListener("pointerdown", clear, { once: true }), 0);
    return () => { clearTimeout(t); document.removeEventListener("pointerdown", clear); };
  }, [cameUp]);
  const closeRods = () => { setRodsOpen(false); requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-trip-more] .lg-more")?.focus()); };
  const rodsDone = ({ off, on }: { off: string[]; on: string[] }) => {
    const rec = todaysRecFor(trip.port)?.rec ?? null;
    const wasDown = off.filter((name) => trip.lines.find((l) => l.name === name)?.current);
    const adds = on.map((name) => {
      const today = todaysSetupFor(name, rec, boatRows);
      // Today's setup first, for a rod turned off and on again too (docs/TRIP-EDIT-RODS.md, 3); else its last setup.
      return { name, start: today, fromToday: Boolean(today) };
    });
    const at = stamp();
    apply((s) => addLines(removeLines(s, off, at), adds.map(({ name, start }) => ({ name, start })), at));
    setCameUp(cameUpLine(wasDown, off.filter((n) => !wasDown.includes(n))));
    setToSet(adds.map(({ name, fromToday }) => ({ name, fromToday })));
    closeRods();
  };
  const setting1 = toSet[0] ? trip.lines.findIndex((l) => l.name === toSet[0]!.name && !l.off) : -1;
  // The boat's one speed (section 10): the phone's GPS, or the probe at the ball when the trip says so.
  const gps = trollingSpeed(position.current?.speed);
  const speed = boatSpeed(trip.speed_source, gps, trip.probe);
  const range = useMemo(() => todaysSpeedRange(todaysRecFor(trip.port)?.rec ?? null), [trip.port]);
  // A new probe reading's sentence shows under the info bar, then fades after ten seconds.
  const probeAt = trip.probe?.taken_at ?? null;
  const [probeShown, setProbeShown] = useState<"on" | "leaving" | null>(null);
  useEffect(() => {
    if (!probeAt || Date.now() - Date.parse(probeAt) > PROBE_LINE_MS) return;
    setProbeShown("on");
    const a = setTimeout(() => setProbeShown("leaving"), PROBE_LINE_MS - motionMs("base"));
    const b = setTimeout(() => setProbeShown(null), PROBE_LINE_MS);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [probeAt]);
  // The pinned bottom (Fish on pads and Talk) never covers the page: the page is padded by its height.
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  // A callback ref: the dock leaves the page while the probe form is open, and is watched again when it comes back.
  const [dockHeight, setDockHeight] = useState(0);
  const watching = useRef<ResizeObserver | null>(null);
  const dock = useCallback((el: HTMLDivElement | null) => {
    watching.current?.disconnect();
    watching.current = null;
    if (!el || typeof ResizeObserver === "undefined") return;
    // Scrolling to a control (a keyboard's Tab, a screen reader) keeps it clear of the pinned bottom too.
    const ro = new ResizeObserver(() => { const h = el.getBoundingClientRect().height; setDockHeight(h); document.documentElement.style.scrollPaddingBottom = `${h + 12}px`; });
    ro.observe(el);
    watching.current = ro;
  }, []);
  useEffect(() => () => { watching.current?.disconnect(); document.documentElement.style.removeProperty("scroll-padding-bottom"); }, []);
  // What a note can be about, here: this trip, its port, any lure in the water, or nothing in particular.
  const lureIds = [...new Set(trip.lines.flatMap((l) => (l.current?.lure_id ? [l.current.lure_id] : [])))];
  const noteOptions: NoteAbout[] = [
    { key: "trip", label: "This trip", about: { kind: "trip", trip_id: trip.id }, pinnable: false },
    { key: "port", label: trip.port, about: { kind: "port", port: trip.port }, pinnable: true },
    ...lureIds.map((lure_id) => ({ key: `lure:${lure_id}`, label: catalog?.lures.find((l) => l.id === lure_id)?.name ?? "A lure in the water", about: { kind: "lure" as const, lure_id }, pinnable: true })),
    { key: "pattern", label: "A pattern, on its own", about: { kind: "pattern" }, pinnable: false },
  ];
  // The probe form is a screen of its own, deeper than the trip; saving or cancelling slides the trip back in.
  if (probing) {
    return (
      <ScreenTransition id="probe" dir="forward" className="flex flex-col gap-4">
      <ProbeForm
        trip={trip} phoneSpeed={gps} onCancel={() => setProbing(false)}
        onSave={(reading) => { apply((s) => addProbe(s, reading, stamp(), newId, where())); setProbing(false); }}
      />
      </ScreenTransition>
    );
  }
  const swapText = swapAlert(trip.lines, now);
  const clarity = trip.clarity ? `${clarityName(trip.clarity, target)} water` : "Clarity not set";
  // Every rod on the trip is one row, in the order crews set lines: rods down (or waiting on landed or lost) first, then rods up.
  const on = setOrder(rodOrder(linesOn(trip)));
  const inWater = on.filter(({ line }) => line.current || line.hit), up = on.filter(({ line }) => !line.current && !line.hit && trip.lines.indexOf(line) !== setting1);
  const pads = on.filter(({ line }) => line.current);
  const anyDown = pads.length > 0;
  const rec = todaysRecFor(trip.port)?.rec ?? null;
  const starts = new Map(up.map(({ line, index }) => [index, rowStart(line, todaysSetupFor(line.name, rec, boatRows))]));
  const ready = up.flatMap(({ index }) => { const setup = starts.get(index)!.setup; return setup ? [{ index, setup: readySetup(setup, walleye, speed) }] : []; });
  const stale = tripStale(trip, seenAt);
  // "All N down now" is the screen's one lume button: only while no rod is down, from two rods with a setup, and never beside the Still out card.
  const all = !anyDown && !stale ? allDownCount(up.map(({ index }) => Boolean(starts.get(index)!.setup))) : null;
  const fromToday = up.some(({ index }) => starts.get(index)!.fromToday);
  const openRow = (index: number) => (to: false | "card" | "form") => setOpened(to ? { index, form: to === "form" } : null);
  const row = ({ line, index }: { line: LineState; index: number }) => (
    <RodRow key={line.name} trip={trip} line={line} index={index} now={now} catalog={catalog} apply={apply} boatMph={speed} where={where} fresh={justDown(line, now)}
      open={opened?.index === index} form={opened?.index === index && opened.form} onOpen={openRow(index)} start={starts.get(index) ?? { setup: null, fromToday: false }} anyDown={anyDown} />
  );
  return (
    <ScreenTransition id="trip" dir="back" className="lg-page lg-trip">
      <div className="lg-head">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-title-2">{trip.port}</h2>
          <p className="text-small text-ink-2">{outFor(trip.started_at, now)} · {clarity} · {syncWord(sync, waiting)}</p>
        </div>
        {/* Probe and Note sit in the head (docs/TRIP-LINES-FIRST.md, 1): 48px icon buttons, named for screen readers and on hover. */}
        <button type="button" className={`lg-more wl-glass-control lg-sonar ${PRESS}`} aria-label="Probe" title="Probe" onClick={() => setProbing(true)}><Thermometer size={22} strokeWidth={2.5} aria-hidden="true" /></button>
        <button type="button" className={`lg-more wl-glass-control ${PRESS}`} aria-label="Note" title="Note" aria-haspopup="dialog" onClick={() => { setNoting(true); setNoteSaved(false); }}><NotebookPen size={22} strokeWidth={2.5} aria-hidden="true" /></button>
        <div data-trip-more><MoreMenu items={[{ key: "rods", label: <span className="er-menu-item"><RodIcon kind="rigger" />Edit rods</span>, onSelect: () => { setRodsOpen(true); setEditing(false); setEnding(false); } }, { key: "edit", label: "Edit trip", onSelect: () => { setEditing(true); setEnding(false); } }, { key: "end", label: "End trip", onSelect: () => { setEnding(true); setEditing(false); } }]} /></div>
      </div>
      {sync === "not_stored" ? <p role="alert" className="rounded-md bg-alert-soft p-3 text-alert">This phone would not store the log. Keep this page open until it shows Synced.</p> : null}
      {stale ? <StillOut trip={trip} now={seenAt} apply={apply} /> : null}
      <BorderReminder port={trip.port} tripId={trip.id} position={position} />
      {editing ? (
        <section className="lg-card m-row-add" aria-labelledby="this-trip"><div className="flex flex-col gap-4 p-3">
          <h3 id="this-trip" className="text-ui">This trip</h3>
          <Choice legend="Water clarity" options={clarityOptions(target)} value={trip.clarity} onChange={(clarity) => apply((s) => editTrip(s, { clarity }))} />
          <Choice legend="Speed comes from" options={SPEED_SOURCES} value={trip.speed_source} onChange={(speed_source) => apply((s) => editTrip(s, { speed_source }))} />
          <Button onClick={() => setEditing(false)}>Done</Button>
        </div></section>
      ) : null}
      {ending ? (
        <MutedPanel className="m-row-add flex flex-col gap-3">
          <p>End the trip?{down ? ` ${down === 1 ? "The line still down closes" : `The ${down} lines still down close`} with no hit.` : ""}</p>
          <Button variant="danger" onClick={() => apply((s) => endTrip(s, stamp()))}>End trip</Button>
          <Button variant="quiet" onClick={() => setEnding(false)}>Keep fishing</Button>
        </MutedPanel>
      ) : null}
      <InfoBar trip={trip} speed={speed} range={range} />
      {cameUp ? <p role="status" className="er-quiet wl-glass-panel text-small" data-came-up><Check size={18} strokeWidth={2.5} aria-hidden="true" />{cameUp}</p> : null}
      {/* A rod past its swap time: one alert line, said once each time the rods due change. */}
      {swapText ? <p key={swapText} role="alert" className="lg-swap" data-swap-alert><AlarmClock size={18} strokeWidth={2.5} aria-hidden="true" />{swapText}</p> : null}
      {trip.probe && probeShown ? (
        <p role="status" className="lg-under text-small text-ink-2" data-leaving={probeShown === "leaving" ? "" : undefined}>Your probe: {probeLine(trip.probe)}. New lines carry it, and your next setup uses it.</p>
      ) : null}
      {noteSaved ? <p role="status" className="text-small text-ink-2">Note saved.</p> : null}
      {/* Lines in until a rod is down, then In the water (docs/TRIP-LINES-FIRST.md, 3 and 4). */}
      <div className="lg-label"><h3>{anyDown ? "In the water" : "Lines in"}</h3>
        {anyDown ? <span data-rods-on>{pads.length} down · {on.length - pads.length} up</span> : fromToday ? <span data-todays-setup>Today&apos;s setup</span> : null}</div>
      {setting1 >= 0 ? (
        <NewRodCard trip={trip} index={setting1} fromToday={toSet[0]!.fromToday} catalog={catalog} boatMph={speed}
          onSave={(setup) => { apply((s) => setLine(s, setting1, setup, stamp(), newId, where())); setToSet((q) => q.slice(1)); }}
          onLater={() => setToSet((q) => q.slice(1))} />
      ) : null}
      {inWater.length + up.length ? <div className="lg-card lg-lines" data-lines>{inWater.map(row)}{up.map(row)}</div> : null}
      {all !== null ? <Button variant="primary" data-all-down onClick={() => { apply((s) => linesDown(s, ready, stamp(), newId, where())); setOpened(null); }}>All {all} down now</Button> : null}
      {!anyDown && ready.length ? <p className="text-small text-ink-2" data-lines-hint>{all !== null ? "Or tap Down as each one goes in." : "Tap Down as each one goes in."} Change a lure or depth by tapping the rod.</p> : null}
      {/* Voice: hold Talk, or "Hey Waypoint" when hands-free is on. Tapping still does everything above. */}
      <VoicePanel trip={trip} catalog={catalog} apply={apply} position={position} dock={<SyncWord sync={sync} waiting={waiting} />} slot={slot} />
      {/* Room for the pinned bottom, so nothing hides under it. */}
      <div aria-hidden="true" className="lg-dock-room" style={{ height: dockHeight }} />
      {/* On the body, not in the page: the screen's slide-in animation would otherwise carry a fixed bar with the scroll. */}
      {createPortal(<div ref={dock} className="lg-page lg-dock" data-dock>
        {pads.length ? (
          <div className="lg-pads">
            {/* Fish on is the fishing screen's one primary action: a 96px pad a rod down, lume edge and lume words on a dark fill. */}
            {pads.map(({ line, index }) => (
              <button key={line.name} type="button" className={`lg-pad ${PRESS}${pads.length === 1 ? " lg-span-6" : " lg-span-3"}`} aria-label={`Fish on, ${line.name}`}
                onClick={() => apply((s) => fishOn(s, index, stamp(), where()))}>
                <span className="lg-pad-word">FISH ON</span><span className="lg-pad-rod">{line.name}</span>
              </button>
            ))}
          </div>
        ) : null}
        {/* Talk's bar, its questions and what it understood land here from VoicePanel, below. */}
        <div ref={setSlot} />
      </div>, document.body)}
      <EditRodsSheet open={rodsOpen} rods={rods} now={now} onCancel={closeRods} onDone={rodsDone} />
      <NoteSheet open={noting} options={noteOptions} apply={apply} onClose={(saved) => { setNoting(false); setNoteSaved(saved); }} />
    </ScreenTransition>
  );
}

export function TripSummary({ state, apply, sync, waiting }: { state: LogState; apply: Apply; sync: SyncState; waiting: number }) {
  const trip = state.trip!;
  const s = summary(state);
  return (
    <>
      <Panel>
        <PanelHeader title="Trip ended" level="h2" right={<SyncBadge sync={sync} waiting={waiting} />} />
        <FieldGrid>
          <DataField label="Port" size="sm" value={trip.port} />
          <DataField label="On the water" size="sm" value={`${clock(trip.started_at)} to ${clock(trip.ended_at!)}`} />
        </FieldGrid>
        <div className="border-t border-border">
          <FieldGrid cols={4}>
            <DataField label="Hours" value={s.hours.toFixed(1)} />
            <DataField label="Passes" value={s.passes} />
            <DataField label="Hits" value={s.hits} />
            <DataField label="Landed" value={s.landed} />
          </FieldGrid>
        </div>
      </Panel>
      {/* The recap is asked for once the trip has reached the server; until then the totals stand alone. */}
      <RecapCard tripId={trip.id} ready={sync === "synced"} first />
      {sync !== "synced" ? <p className="text-small text-ink-2">The trip is saved on this phone and will sync when there is a signal. You can close the app.</p> : null}
      <Button variant="primary" onClick={() => apply(finishTrip)}>Done</Button>
    </>
  );
}
