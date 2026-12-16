"use client";

import { useHideAskPill } from "@/components/ask/ask-sheet";
import { haptic, motionMs, PRESS, ScreenTransition, Sheet } from "@/components/ui/motion";
import { AlarmClock, ArrowDown, Check, CloudOff, CloudUpload, ShoppingBag, StickyNote, Thermometer, TriangleAlert } from "lucide-react";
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
import { LurePicture } from "@/components/ui/lure-picture";
import { Stepper } from "@/components/ui/stepper";
import { setupsForTrip, todaysRecFor } from "@/lib/last-rec";
import type { Catalog } from "@/lib/log-store";
import { addLines, addProbe, dismissHit, editTrip, endTrip, finishTrip, fishOn, linesOn, presetLines, pull, removeLines, resolveHit, setLine, startTrip, summary, tickBottom, touched, undoHit, UNDO_SECONDS, type Clarity, type LineState, type LogState, type Position, type ProbeReading, type Setup, type SpeedSource, type TripState } from "@/lib/trip";
import { BorderReminder } from "./border-reminder";
import { RecapCard } from "./recap";
import { LinkRow } from "@/components/quiz/home-rows";
import { shopHref, tripShopLines } from "@/lib/shop";
export type { NoteAbout } from "./trip-parts";
import { VoicePanel } from "./voice";
import { MiniColumn, MoreMenu, NoteSheet, Ring, SyncWord, syncWord, type NoteAbout } from "./trip-parts";
import { allDownCount, boatSpeed, breakOffset, downMinutes, END_NUDGE_MINUTES, endAtLabel, lastLogged, linesInSetup, setOrder, speedCellLine, staleTrip, stillOutTitle, SWAP_MINUTES, swapAlert, swapDue, swapFraction, todaysSpeedRange, type Range } from "@/lib/log-screens";
import { attractors, BOARD_OPTIONS, catalogFor, defaultSetup, deliveryAsks, deliveryLine, DELIVERY_OPTIONS, LINE_NAMES, lureTypesFor, luresFor, PLACE_OPTIONS, setupLine, speciesFor, takesAttractor, tripTarget, trollingSpeed, withDelivery, withType } from "@/lib/trip-view";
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

/**
 * A hit, in its rod's row: when it happened and one button back to the Fish on sheet (docs/FISH-ON-SHEET.md). The question
 * itself lives in the sheet, at the bottom of the screen where the FISH ON pad was tapped.
 */
function HitLine({ line, onFinish }: { line: LineState; onFinish: () => void }) {
  return (
    <div className="fo-row" data-hit-line>
      <p role="status" className="text-ui">Fish on at {clock(line.hit!.at)}.</p>
      <Button onClick={onFinish}>Finish</Button>
    </div>
  );
}

const mmss = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

/** The Fish on sheet's first step: which fish, then Landed or Lost. Undo for its first 30 seconds (docs/FISH-ON-SHEET.md, 2). */
function FishOnBody({ line, index, now, apply, catalog, onResolved, onUndone }: {
  line: LineState; index: number; now: number; apply: Apply; catalog: Catalog | null;
  onResolved: (outcome: "landed" | "lost", species: string | null) => void; onUndone: () => void;
}) {
  const fish = speciesFor(useContext(TripTarget));
  const [species, setSpecies] = useState(fish[0]!.value);
  const hit = line.hit!;
  const left = UNDO_SECONDS - Math.floor((now - Date.parse(hit.at)) / 1000);
  return (
    <section className="lg-sheet-in fo" aria-labelledby={`fo-${index}`} data-fish-on={line.name}>
      <div className="lg-sheet-top" data-sheet-handle><span className="lg-grab" aria-hidden="true" /></div>
      <div className="fo-head">
        <div className="min-w-0">
          <h2 id={`fo-${index}`} className="fo-word m-0">Fish on</h2>
          <p className="text-small text-ink-2">{line.name} · {setupLine(hit.pass, catalog)}{hit.pass.lure_depth_ft > 0 ? ` · ${hit.pass.lure_depth_ft} ft` : ""}</p>
        </div>
        {left > 0 && !line.current
          ? <Button key="undo" variant="quiet" onClick={() => { apply((s) => undoHit(s, index, stamp())); onUndone(); }}>Undo · {left} s</Button>
          // After the undo window: keep the hit without saying how it ended, as before.
          : <Button key="skip" variant="quiet" onClick={() => { apply((s) => dismissHit(s, index)); onUndone(); }}>Skip</Button>}
      </div>
      <p className="text-small text-ink-2" data-fighting>Fighting <b className="font-data text-ink">{mmss(now - Date.parse(hit.at))}</b> · time and spot saved</p>
      <div className="fo-species"><Choice legend="What is it?" options={fish} value={species} onChange={setSpecies} /></div>
      <div className="fo-pair">
        <Button className="fo-big" onClick={() => { apply((s) => resolveHit(s, index, "lost", null)); onResolved("lost", null); }}>Lost</Button>
        <Button variant="primary" className="fo-big" onClick={() => { haptic("catch"); apply((s) => resolveHit(s, index, "landed", species)); onResolved("landed", species); }}>Landed</Button>
      </div>
    </section>
  );
}

/** The sheet's second step: what was saved, then the rod's next job, one tap (docs/FISH-ON-SHEET.md, 3). */
function AfterFish({ line, outcome, species, landedToday, onDown, onChange, onLeave }: {
  line: LineState; outcome: "landed" | "lost"; species: string | null; landedToday: number;
  onDown: (() => void) | null; onChange: () => void; onLeave: () => void;
}) {
  const fish = speciesFor(useContext(TripTarget));
  const name = fish.find((f) => f.value === species)?.label ?? "Fish";
  const nth = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th"}`;
  return (
    <section className="lg-sheet-in fo" aria-labelledby="fo-after" data-after-fish={outcome}>
      <div className="lg-sheet-top" data-sheet-handle><span className="lg-grab" aria-hidden="true" /></div>
      <div className="fo-done">
        <span className="fo-done-mark" aria-hidden="true"><Check size={24} strokeWidth={3} /></span>
        <div>
          <h2 id="fo-after" className="text-title-3 m-0">{outcome === "landed" ? `${name} landed` : "Lost one"}</h2>
          <p className="text-small text-ink-2">{line.name}{outcome === "landed" ? ` · ${nth(landedToday)} fish today` : " · saved as a hit"}</p>
        </div>
      </div>
      <span className="wl-label">{line.name} is up</span>
      {onDown ? <Button variant="primary" className="fo-big" onClick={onDown}><ArrowDown size={20} strokeWidth={2.5} aria-hidden="true" />Back down, same lure</Button> : null}
      <div className="fo-pair">
        <Button onClick={onChange}>Change lure</Button>
        <Button onClick={onLeave}>Leave it up</Button>
      </div>
    </section>
  );
}

const lookOf = (setup: Setup, catalog: Catalog | null) => (setup.finish_id ? catalog?.lures.find((l) => l.id === setup.lure_id)?.finishes.find((f) => f.id === setup.finish_id)?.look ?? null : null);

/** A rod that is down, opened from its row: the depth against the break, the Down tile, then Change and Pull. */
function RodDetail({ trip, line, index, now, catalog, apply, boatMph, where, onClose, fresh = false }: {
  trip: TripState; line: LineState; index: number; now: number; catalog: Catalog | null; apply: Apply; boatMph: number | null; where: () => Position | null;
  /** The rod came up: its row closes, so its form doesn't open in the card's place. */
  onClose: () => void;
  /** Just put down from Edit rods: it says so until the next change. */
  fresh?: boolean;
}) {
  const target = useContext(TripTarget);
  const [editing, setEditing] = useState(false);
  const [ticking, setTicking] = useState(false);
  const down = line.current;
  if (!down) return null;
  const brk = trip.probe?.break_depth_ft ?? null;
  const put = (setup: Setup) => { apply((s) => setLine(s, index, setup, stamp(), newId, where())); setEditing(false); };
  const max = Math.max(down.lure_depth_ft, brk ?? 0) + 20;
  const due = swapDue(down.started_at, now);
  if (editing) return <SetLineForm line={line} start={defaultSetup(down, trip.lines.map((l) => l.current ?? l.last), target)} catalog={catalog} boatMph={boatMph} onSave={put} onCancel={() => setEditing(false)} />;
  return (
    <div className="lg-row-detail">
      <div className="lg-grid">
        <div className="lg-tile lg-span-3" data-tile="depth">
          <span className="wl-label">Depth</span>
          <span className="lg-tile-row">
            <span className="lg-tile-value"><b className="font-data">{down.lure_depth_ft}</b> ft</span>
            <MiniColumn depth={down.lure_depth_ft} brk={brk} max={max} />
          </span>
          {breakOffset(down.lure_depth_ft, brk) ? <span className="lg-tile-sub lg-sonar">{breakOffset(down.lure_depth_ft, brk)}</span> : null}
        </div>
        <div className={`lg-tile lg-span-3${due ? " lg-tile-due" : ""}`} data-tile="down" data-due={due ? "" : undefined}>
          <span className="wl-label">Down</span>
          <span className="lg-tile-value"><b className="font-data">{downMinutes(down.started_at, now)}</b> min</span>
          {/* Past the swap time the words and an icon say so, not the colour alone. */}
          {due
            ? <span className="lg-tile-sub lg-due"><AlarmClock size={14} strokeWidth={2.5} aria-hidden="true" />Consider changing baits</span>
            : fresh ? <span className="lg-tile-sub text-lume-text" data-just-down>Just down</span>
            : <span className="lg-tile-sub text-ink-3">Swap at {SWAP_MINUTES} min</span>}
        </div>
      </div>
      <div className="lg-grid">
        <Button className="lg-span-3" onClick={() => setEditing(true)}>Change</Button>
        <Button className="lg-span-3" onClick={() => { apply((s) => pull(s, index, stamp())); onClose(); }}>Pull, no hit</Button>
        {target === "walleye" && !ticking ? <Button className="lg-span-6" onClick={() => setTicking(true)} data-tick-bottom>{down.ticked_bottom ? "Ticked bottom: change it" : "Ticked bottom"}</Button> : null}
      </div>
      {target === "walleye" && ticking ? <TickBottomForm pass={down} onCancel={() => setTicking(false)} onSave={(at) => { apply((s) => tickBottom(s, index, at)); setTicking(false); }} /> : null}
    </div>
  );
}

/** A setup in a row's line: the lure, then for a walleye rod how it gets down, then the depth when asked. */
const rowSetup = (setup: Setup, catalog: Catalog | null, depth: boolean) => {
  const how = deliveryLine(setup);
  return [setupLine(setup, catalog), how, depth ? (setup.lure_depth_ft > 0 ? `${setup.lure_depth_ft} ft` : null) : null].filter(Boolean).join(" · ");
};

/**
 * One rod's row (docs/TRIP-LINES-FIRST.md, 3 and 4). A rod up shows its setup and Down, or Set with none; a tap on the
 * row opens the set-line form, filled. A rod down shows its lure, depth and minutes, and opens to its card.
 */
function TripRow({ trip, line, index, now, catalog, apply, boatMph, where, setup, fishing, open, onOpen, fresh, onHit }: {
  trip: TripState; line: LineState; index: number; now: number; catalog: Catalog | null; apply: Apply; boatMph: number | null; where: () => Position | null;
  /** What Down puts in: today's setup, else the rod's last. Null shows Set. */
  setup: Setup | null;
  /** In the water (a rod is down) rather than Lines in. */
  fishing: boolean; open: boolean; onOpen: (open: boolean) => void; fresh: boolean;
  /** Opens the Fish on sheet for this rod's hit (docs/FISH-ON-SHEET.md). */
  onHit: (index: number) => void;
}) {
  const target = useContext(TripTarget);
  const headId = `rod-${index}`;
  const down = line.current, shown = down ?? line.hit?.pass ?? null;
  const atBoat = (x: Setup): Setup => (boatMph !== null ? { ...x, speed_mph: boatMph } : x);
  const goDown = (x: Setup) => { apply((s) => setLine(s, index, atBoat(x), stamp(), newId, where())); onOpen(false); };
  if (shown) {
    const due = down ? swapDue(down.started_at, now) : false;
    const mins = down ? downMinutes(down.started_at, now) : 0;
    const look = lookOf(shown, catalog);
    const sub = due ? `Swap now · ${mins} min` : setupLine(shown, catalog);
    const how = deliveryLine(shown);
    return (
      <section className="lg-row" aria-labelledby={headId} data-rod-row={line.name} data-down={down ? "" : undefined}>
        <div className="lg-row-line">
          <span className="lg-row-icon">{look ? <LurePicture picture={{ look, photo: null }} size={40} /> : <RodIcon kind={rodIconFor(line.name)} size={22} />}</span>
          <span className="lg-row-words">
            <h3 id={headId} className="lg-row-name">{line.name}</h3>
            <span className={`lg-row-sub${due ? " lg-due" : ""}`} data-row-sub>{due ? <AlarmClock size={14} strokeWidth={2.5} aria-hidden="true" /> : null}{sub}</span>
            {how ? <span className="lg-row-sub" data-line-delivery>{how}{shown.ticked_bottom ? " · ticked bottom" : ""}</span> : null}
          </span>
          <span className="lg-row-depth"><b className="font-data">{shown.lure_depth_ft > 0 ? shown.lure_depth_ft : "—"}</b>{shown.lure_depth_ft > 0 ? " ft" : ""}</span>
          <span className="lg-row-ring">{down ? <Ring fraction={swapFraction(down.started_at, now)} size={44} tone={due ? "warn" : "lume"} label={`${mins} minutes down`}><b className="font-data">{mins}</b></Ring> : null}</span>
          {down ? <button type="button" className="lg-row-hit" aria-expanded={open} aria-label={`${line.name}, ${mins} minutes down`} onClick={() => onOpen(!open)} /> : null}
        </div>
        {line.hit ? <HitLine line={line} onFinish={() => onHit(index)} /> : null}
        {open && down ? <RodDetail trip={trip} line={line} index={index} now={now} catalog={catalog} apply={apply} boatMph={boatMph} where={where} fresh={fresh} onClose={() => onOpen(false)} /> : null}
      </section>
    );
  }
  const start = setup ?? defaultSetup(line.last, trip.lines.map((l) => l.current ?? l.last), target);
  return (
    <section className={`lg-row${fishing ? " lg-row-up" : ""}`} aria-labelledby={headId} data-rod-row={line.name}>
      <div className="lg-row-line">
        <span className="lg-row-icon"><RodIcon kind={rodIconFor(line.name)} size={22} /></span>
        <span className="lg-row-words">
          <h3 id={headId} className="lg-row-name">{line.name}</h3>
          <span className="lg-row-sub" data-row-sub>{fishing ? "Up · " : ""}{setup ? rowSetup(setup, catalog, true) : "Not set yet"}</span>
        </span>
        <button type="button" className="lg-row-hit lg-row-hit-up" aria-expanded={open} aria-label={`${line.name}: change the setup`} onClick={() => onOpen(!open)} />
        <Button className="lg-row-go" onClick={() => (setup ? goDown(setup) : onOpen(true))} aria-label={setup ? `Down, ${line.name}` : `Set, ${line.name}`}>
          {setup ? <><ArrowDown size={18} strokeWidth={2.5} aria-hidden="true" />Down</> : "Set"}
        </Button>
      </div>
      {open ? <SetLineForm key={line.name} line={line} start={start} catalog={catalog} boatMph={boatMph} fromToday={Boolean(setup)} onSave={goDown} onCancel={() => onOpen(false)} /> : null}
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

/** The strip (docs/TRIP-LINES-FIRST.md, 2): the boat's one speed with today's range, rods down, and the break. */
function InfoBar({ trip, speed, range }: { trip: TripState; speed: number | null; range: Range | null }) {
  const on = linesOn(trip).map(({ line }) => line);
  const down = on.filter((l) => l.current).length;
  const brk = trip.probe?.break_depth_ft ?? null;
  const small = speedCellLine(speed, range);
  return (
    <div className="lg-info wl-glass-panel" data-info-bar>
      <div className="lg-span-2 lg-info-cell" data-cell="speed">
        <span className="lg-info-label">Speed · {trip.speed_source === "probe" ? "Probe" : "GPS"}</span>
        <span className="lg-info-value"><b className="font-data">{speed === null ? "—" : speed.toFixed(1)}</b> mph</span>
        {small ? <span className="lg-info-small" data-speed-line>{small}</span> : null}
      </div>
      <div className="lg-span-2 lg-info-cell" data-cell="rods">
        <span className="lg-info-label">Rods down</span>
        <span className="lg-info-value"><b className="font-data">{down}/{on.length}</b></span>
      </div>
      <div className="lg-span-2 lg-info-cell" data-cell="break">
        <span className="lg-info-label">Break</span>
        {brk !== null
          ? <span className="lg-info-value lg-sonar"><b className="font-data">{brk}</b> ft</span>
          : <span className="lg-info-value text-ink-3">{trip.probe ? `${trip.probe.profile?.length ?? 0} temps` : "No probe"}</span>}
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
function ActiveTripIn({ trip, catalog, apply: applyRaw, sync, waiting }: ActiveTripProps) {
  useHideAskPill();
  // Every step on this screen is the angler logging something: the trip keeps when, for "Still out?" (docs/TRIP-LINES-FIRST.md, 5).
  const apply: Apply = useCallback((step) => applyRaw((s) => touched(s, step(s), stamp())), [applyRaw]);
  const now = useNow(true);
  const position = usePosition(true);
  useWakeLock(true);
  const [ending, setEnding] = useState(false);
  // End trip's end time: now, or the last thing logged when that was a while ago (docs/FISH-ON-SHEET.md, 5).
  const [endAt, setEndAt] = useState<"now" | "last">("now");
  // The Fish on sheet (docs/FISH-ON-SHEET.md): the rod whose hit it asks about, then what was saved and the rod's next job.
  const [hitFor, setHitFor] = useState<number | null>(null);
  const [afterFish, setAfterFish] = useState<{ index: number; outcome: "landed" | "lost"; species: string | null } | null>(null);
  const [editing, setEditing] = useState(false);
  const [probing, setProbing] = useState(false);
  const [noting, setNoting] = useState(false);
  const [noteSaved, setNoteSaved] = useState(false);
  // One rod open at a time: its card when down, the set-line form when up.
  const [openRod, setOpenRod] = useState<number | null>(null);
  const [stillOut, setStillOut] = useState<string | null>(() => recall(stillOutKey(trip.id)));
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
  const rec = todaysRecFor(trip.port)?.rec ?? null;
  const target = useContext(TripTarget);
  // Rods in the order crews set them (section 3a), down ones first once fishing; the pads follow the same order.
  const ordered = setOrder(rodOrder(linesOn(trip)));
  const fishing = ordered.some(({ line }) => line.current || line.hit);
  const rows = fishing ? [...ordered.filter(({ line }) => line.current || line.hit), ...ordered.filter(({ line }) => !line.current && !line.hit)] : ordered;
  // A pad a rod down, and a rod with a hit still to finish keeps its pad, solid, with the fight's clock.
  const pads = ordered.filter(({ line }) => line.current || line.hit);
  // What Down puts in: today's setup, else the rod's last. A walleye rod needs a depth to go straight in.
  const setups = new Map(ordered.map(({ line, index }) => {
    const x = linesInSetup(todaysSetupFor(line.name, rec, boatRows), line.last, line.ran);
    return [index, x && (target !== "walleye" || x.lure_depth_ft > 0) ? x : null] as const;
  }));
  const upRows = rows.filter(({ line, index }) => !line.current && !line.hit && index !== setting1);
  const allN = allDownCount(upRows.map(({ index }) => setups.get(index) ?? null));
  const allDown = () => {
    const at = stamp(), w = where();
    apply((s) => upRows.reduce((acc, { index }) => {
      const x = setups.get(index);
      return x ? setLine(acc, index, speed !== null ? { ...x, speed_mph: speed } : x, at, newId, w) : acc;
    }, s));
    setOpenRod(null);
  };
  const downN = ordered.filter(({ line }) => line.current).length, upN = ordered.length - downN;
  const clarity = trip.clarity ? `${clarityName(trip.clarity, target)} water` : "Clarity not set";
  const stale = staleTrip(trip, now, stillOut);
  // Every rod up for 20 minutes after some fishing: the nudge to end (docs/FISH-ON-SHEET.md, 4).
  const lastAt = lastLogged(trip);
  const upFor = Math.floor((now - Date.parse(lastAt)) / 60_000);
  const nudge = !stale && trip.tally.passes > 0 && downN === 0 && !ordered.some(({ line }) => line.hit) && upFor >= END_NUDGE_MINUTES;
  // End at the last thing logged, when that was more than 10 minutes ago.
  const lastIsEarlier = now - Date.parse(lastAt) > 10 * 60_000;
  const openEnd = () => { setEndAt(nudge && lastIsEarlier ? "last" : "now"); setEnding(true); setEditing(false); setRodsOpen(false); };
  const hitLine = hitFor !== null ? trip.lines[hitFor] ?? null : null;
  const afterLine = afterFish ? trip.lines[afterFish.index] ?? null : null;
  const closeFish = () => { setHitFor(null); setAfterFish(null); };
  return (
    <ScreenTransition id="trip" dir="back" className="lg-page lg-trip">
      <div className="lg-head lg-grid">
        <div className="lg-span-3 min-w-0">
          <h2 className="truncate text-title-2">{trip.port}</h2>
          <p className="text-small text-ink-2">{outFor(trip.started_at, now)} · {clarity} · {syncWord(sync, waiting)}</p>
        </div>
        <button type="button" className={`lg-icon-btn lg-span-1 ${PRESS}`} aria-label="Probe" title="Probe" onClick={() => setProbing(true)}><Thermometer size={22} strokeWidth={2.5} aria-hidden="true" className="lg-sonar" /></button>
        <button type="button" className={`lg-icon-btn lg-span-1 ${PRESS}`} aria-label="Note" title="Note" onClick={() => { setNoting(true); setNoteSaved(false); }}><StickyNote size={22} strokeWidth={2.5} aria-hidden="true" /></button>
        <div className="lg-span-1 lg-head-more" data-trip-more><MoreMenu title="Trip" items={[{ key: "rods", label: <span className="er-menu-item"><RodIcon kind="rigger" />Edit rods</span>, onSelect: () => { setRodsOpen(true); setEditing(false); setEnding(false); } }, { key: "edit", label: "Edit trip", onSelect: () => { setEditing(true); setEnding(false); } }, { key: "end", label: "End trip", tone: "alert", onSelect: () => { setEnding(true); setEditing(false); } }]} /></div>
      </div>
      {stale ? <StillOut trip={trip} since={stale.since} now={now} apply={apply} onStillOut={() => { const at = stamp(); remember(stillOutKey(trip.id), at); setStillOut(at); }} /> : null}
      {sync === "not_stored" ? <p role="alert" className="rounded-md bg-alert-soft p-3 text-alert">This phone would not store the log. Keep this page open until it shows Synced.</p> : null}
      <BorderReminder port={trip.port} tripId={trip.id} position={position} />
      <InfoBar trip={trip} speed={speed} range={range} />
      {cameUp ? <p role="status" className="er-quiet wl-glass-panel text-small" data-came-up><Check size={18} strokeWidth={2.5} aria-hidden="true" />{cameUp}</p> : null}
      {/* A rod past its swap time: one alert line, said once each time the rods due change. */}
      {swapText ? <p key={swapText} role="alert" className="lg-swap" data-swap-alert><AlarmClock size={18} strokeWidth={2.5} aria-hidden="true" />{swapText}</p> : null}
      {trip.probe && probeShown ? (
        <p role="status" className="lg-under text-small text-ink-2" data-leaving={probeShown === "leaving" ? "" : undefined}>Your probe: {probeLine(trip.probe)}. New lines carry it, and your next setup uses it.</p>
      ) : null}
      {noteSaved ? <p role="status" className="text-small text-ink-2">Note saved.</p> : null}
      <div className="lg-label">
        <h3>{fishing ? "In the water" : "Lines in"}</h3>
        <span data-rods-on>{fishing ? `${downN} down · ${upN} up` : "Today's setup"}</span>
      </div>
      {setting1 >= 0 ? (
        <NewRodCard trip={trip} index={setting1} fromToday={toSet[0]!.fromToday} catalog={catalog} boatMph={speed}
          onSave={(setup) => { apply((s) => setLine(s, setting1, setup, stamp(), newId, where())); setToSet((q) => q.slice(1)); }}
          onLater={() => setToSet((q) => q.slice(1))} />
      ) : null}
      <div className="lg-card lg-lines" data-lines={fishing ? "in-the-water" : "lines-in"}>
        {rows.filter(({ index }) => index !== setting1).map(({ line, index }) => (
          <TripRow key={line.name} trip={trip} line={line} index={index} now={now} catalog={catalog} apply={apply} boatMph={speed} where={where}
            setup={setups.get(index) ?? null} fishing={fishing} fresh={justDown(line, now)} open={openRod === index} onOpen={(o) => setOpenRod(o ? index : null)}
            onHit={(i) => { setAfterFish(null); setHitFor(i); }} />
        ))}
        {!fishing && !stale && allN ? (
          <div className="lg-lines-foot">
            <Button variant="primary" className="lg-all-down" onClick={allDown}><ArrowDown size={20} strokeWidth={2.5} aria-hidden="true" />All {allN} down now</Button>
            <p className="text-small text-ink-2">Or tap Down as each one goes in. Change a lure or depth by tapping the rod.</p>
          </div>
        ) : null}
      </div>
      {/* Every rod up a while: ask once whether the day is done (docs/FISH-ON-SHEET.md, 4). */}
      {nudge ? (
        <section className="lg-card fo-nudge" aria-labelledby="fo-nudge" data-end-nudge>
          <h3 id="fo-nudge" className="text-ui m-0">All lines are up · {upFor} min</h3>
          <p className="text-small text-ink-2">Done for today? Ending saves the trip and stops the clock.</p>
          <Button className="fo-end" onClick={openEnd}>End trip</Button>
        </section>
      ) : null}
      {/* End trip is on the screen, outlined in red so it is never taken for FISH ON (docs/FISH-ON-SHEET.md, 4). */}
      {nudge ? null : <Button className="fo-end" onClick={openEnd} data-end-trip>End trip</Button>}
      {/* Voice: hold Talk, or "Hey Waypoint" when hands-free is on. Tapping still does everything above. */}
      <VoicePanel trip={trip} catalog={catalog} apply={apply} position={position} dock={<SyncWord sync={sync} waiting={waiting} />} slot={slot} />
      {/* Room for the pinned bottom, so nothing hides under it. */}
      <div aria-hidden="true" className="lg-dock-room" style={{ height: dockHeight }} />
      {/* On the body, not in the page: the screen's slide-in animation would otherwise carry a fixed bar with the scroll. */}
      {createPortal(<div ref={dock} className="lg-page lg-dock" data-dock>
        {pads.length ? (
          <div className="lg-pads">
            {/* Fish on is the screen's one primary action once a rod is down: a 96px pad a rod down. */}
            {pads.map(({ line, index }) => line.hit && !line.current ? (
              <button key={line.name} type="button" className={`lg-pad lg-pad-fight ${PRESS}${pads.length === 1 ? " lg-span-6" : " lg-span-3"}`} aria-label={`Finish the fish, ${line.name}`} data-fighting-pad
                onClick={() => { setAfterFish(null); setHitFor(index); }}>
                <span className="lg-pad-word">FIGHTING {mmss(now - Date.parse(line.hit.at))}</span><span className="lg-pad-rod">{line.name} · tap to finish</span>
              </button>
            ) : (
              <button key={line.name} type="button" className={`lg-pad ${PRESS}${pads.length === 1 ? " lg-span-6" : " lg-span-3"}`} aria-label={`Fish on, ${line.name}`}
                onClick={() => { apply((s) => fishOn(s, index, stamp(), where())); setOpenRod((o) => (o === index ? null : o)); setAfterFish(null); setHitFor(index); }}>
                <span className="lg-pad-word">FISH ON</span><span className="lg-pad-rod">{line.name}</span>
              </button>
            ))}
          </div>
        ) : null}
        {/* Talk's bar, its questions and what it understood land here from VoicePanel, below. */}
        <div ref={setSlot} />
      </div>, document.body)}
      {/* Edit trip and End trip open as drawers, so the screen under them never moves. */}
      <Sheet open={editing} onClose={() => setEditing(false)} className="lg-sheet" aria-label="Edit trip">
        <section className="lg-sheet-in" aria-labelledby="this-trip">
          <div className="lg-sheet-top" data-sheet-handle><span className="lg-grab" aria-hidden="true" /></div>
          <h2 id="this-trip" className="text-title-3 m-0">This trip</h2>
          <Choice legend="Water clarity" options={clarityOptions(target)} value={trip.clarity} onChange={(clarity) => apply((s) => editTrip(s, { clarity }))} />
          <Choice legend="Speed comes from" options={SPEED_SOURCES} value={trip.speed_source} onChange={(speed_source) => apply((s) => editTrip(s, { speed_source }))} />
          <Button onClick={() => setEditing(false)}>Done</Button>
        </section>
      </Sheet>
      <Sheet open={Boolean(hitLine?.hit) || Boolean(afterLine)} onClose={closeFish} className="lg-sheet" aria-label="Fish on">
        {hitLine?.hit && hitFor !== null ? (
          <FishOnBody key={`${hitFor}-${hitLine.hit.at}`} line={hitLine} index={hitFor} now={now} apply={apply} catalog={catalog}
            onUndone={closeFish} onResolved={(outcome, species) => { setAfterFish({ index: hitFor, outcome, species }); setHitFor(null); }} />
        ) : afterFish && afterLine ? (
          <AfterFish line={afterLine} outcome={afterFish.outcome} species={afterFish.species} landedToday={trip.tally.landed}
            onDown={afterLine.last && !afterLine.current ? () => { const x = afterLine.last!; apply((s) => setLine(s, afterFish.index, speed !== null ? { ...x, speed_mph: speed } : x, stamp(), newId, where())); closeFish(); } : null}
            onChange={() => { setOpenRod(afterFish.index); closeFish(); }} onLeave={closeFish} />
        ) : null}
      </Sheet>
      <Sheet open={ending} onClose={() => setEnding(false)} className="lg-sheet" aria-label="End trip">
        <section className="lg-sheet-in" aria-labelledby="fo-end">
          <div className="lg-sheet-top" data-sheet-handle><span className="lg-grab" aria-hidden="true" /></div>
          <h2 id="fo-end" className="text-title-3 m-0">End the trip?</h2>
          <div className="fo-tally" data-end-tally>
            <div><b className="font-data">{outFor(trip.started_at, now).replace(/ out$/, "")}</b><span>out</span></div>
            <div><b className="font-data">{trip.tally.landed}</b><span>landed</span></div>
            <div><b className="font-data">{Math.max(0, trip.tally.hits - trip.tally.landed)}</b><span>lost</span></div>
          </div>
          {lastIsEarlier ? (
            <div role="radiogroup" aria-label="Ends at" className="fo-pair" data-ends-at>
              <button type="button" role="radio" aria-checked={endAt === "now"} className={`wl-btn wl-glass-control fo-seg ${PRESS}`} onClick={() => setEndAt("now")}>Now · {clock(new Date(now).toISOString())}</button>
              <button type="button" role="radio" aria-checked={endAt === "last"} className={`wl-btn wl-glass-control fo-seg ${PRESS}`} onClick={() => setEndAt("last")}>Last log · {clock(lastAt)}</button>
            </div>
          ) : null}
          <p className="text-small text-ink-2">{down ? `${down === 1 ? "The line still down closes" : `The ${down} lines still down close`} with no hit.` : "Nothing is down."} The trip saves to your log.</p>
          <Button variant="danger" className="fo-big" onClick={() => { setEnding(false); const at = endAt === "last" && lastIsEarlier ? lastAt : stamp(); apply((s) => endTrip(s, at)); }}>End trip</Button>
          <Button variant="quiet" onClick={() => setEnding(false)}>Keep fishing</Button>
        </section>
      </Sheet>
      <EditRodsSheet open={rodsOpen} rods={rods} now={now} onCancel={closeRods} onDone={rodsDone} />
      <NoteSheet open={noting} options={noteOptions} apply={apply} onClose={(saved) => { setNoting(false); setNoteSaved(saved); }} />
    </ScreenTransition>
  );
}

const stillOutKey = (tripId: string) => `waypoint.stillOut.${tripId}`;
/** "2026-12-04T11:58" in the phone's own time, for the end-time picker. */
const localInput = (ms: number) => { const d = new Date(ms); return new Date(ms - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };

/** A trip left open (docs/TRIP-LINES-FIRST.md, 5): end it at the last thing logged, at a time picked, or keep going. */
function StillOut({ trip, since, now, apply, onStillOut }: { trip: TripState; since: string; now: number; apply: Apply; onStillOut: () => void }) {
  const [picking, setPicking] = useState(false);
  const [at, setAt] = useState(() => localInput(Date.parse(since)));
  const picked = Date.parse(at);
  const ok = Number.isFinite(picked) && picked >= Date.parse(since) - 60_000 && picked <= now;
  return (
    <section className="lg-stale" aria-labelledby="still-out" data-still-out>
      <h3 id="still-out" className="lg-stale-title"><TriangleAlert size={20} strokeWidth={2.5} aria-hidden="true" />{stillOutTitle(trip.started_at, now)}</h3>
      <p className="text-small">This trip started {endAtLabel(trip.started_at, now)}. Nothing logged since {endAtLabel(since, now)}.</p>
      {picking ? (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1 text-small font-semibold">End time
            <input type="datetime-local" className={inputClass} value={at} min={localInput(Date.parse(since))} max={localInput(now)} onChange={(e) => setAt(e.target.value)} />
          </label>
          <Button disabled={!ok} onClick={() => apply((s) => endTrip(s, new Date(Math.max(picked, Date.parse(since))).toISOString()))}>{ok ? "End the trip then" : "Pick a time after the last thing logged"}</Button>
          <Button variant="quiet" onClick={() => setPicking(false)}>Back</Button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <Button onClick={() => apply((s) => endTrip(s, since))}>End it at {endAtLabel(since, now)}</Button>
          <Button onClick={() => setPicking(true)}>Pick an end time</Button>
          <Button variant="quiet" onClick={onStillOut}>I&apos;m still out</Button>
        </div>
      )}
    </section>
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
      {/* Shop this setup (docs/PRICES.md, C2): the lures that were on the lines, priced at the stores. */}
      {(() => {
        const lines = tripShopLines(trip.lines);
        return lines.length ? (
          <div className="wl-panel wl-glass-panel h1c-list" data-trip-shop>
            <LinkRow icon={<ShoppingBag size={20} strokeWidth={2.5} />} title="Shop this setup" summary={`${lines.length} ${lines.length === 1 ? "lure" : "lures"} from your lines`} href={shopHref(lines)} data="shop" />
          </div>
        ) : null;
      })()}
      {sync !== "synced" ? <p className="text-small text-ink-2">The trip is saved on this phone and will sync when there is a signal. You can close the app.</p> : null}
      <Button variant="primary" onClick={() => apply(finishTrip)}>Done</Button>
    </>
  );
}
