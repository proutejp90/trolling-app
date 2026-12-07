"use client";

import { AlertTriangle, ArrowLeft, Check, ChevronRight, Info, MapPin, Minus, Plus, Ship } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  addRod, MAX_RODS, rodKey, rodTypeName, rodTypesFor, rodWithDefaults, setRodCount, totalRods, typicalBoatFor, updateRod,
  type RodRow, type RodType, type SetupTarget,
} from "@recommender/engine";
import { LoadingLines, Sheet } from "@/components/ui/motion";
import { RodIcon } from "@/components/log/edit-rods";
import { defaultSetupOf, makeDefault, PREFS, removeSetup, setupsFor, targetOf, type Boat, type BoatSetup, type Pref } from "@/lib/boat";
import { rodIconFor } from "@/lib/edit-rods";
import { fishColor } from "@/lib/fish";
import type { PortOption } from "@/lib/home";
import { useMyBoat } from "@/lib/my-boat";
import { pickerPort, type PickerLake } from "@/lib/port-picker";
import { useOfferedPorts } from "@/lib/use-ports";
import { backToDefault, boatRows, changeEverywhere, countWords, inSetup, isYours, overBy, QUICK, rodsAllowed, rowDetails, rowTitle, tileLabel, tileNames } from "@/lib/my-boat-view";
import { AddDepth, MyDepthsCard, useMyDepths } from "./my-depths";
import { RodDetails } from "./rods-list";

/**
 * My boat (docs/MY-BOAT.md, design D2): home port, people and the rods on, the setups, a card per rod row with a tile
 * per rod, fish you're after, then More. Every change is kept at once: on the device, and on the account when signed in.
 */
type View = { kind: "page" } | { kind: "add" } | { kind: "depth" } | { kind: "rod"; key: string | null; draft: RodRow };

const kindOf = (t: RodType) => rodIconFor(rodTypeName(t));
const SQUARE: Record<Pref, string> = { salmon: "chinook", steelhead: "steelhead", brown_trout: "brown_trout", lake_trout: "lake_trout" };
const detailsOf = (r: RodRow): Partial<RodRow> => Object.fromEntries(Object.entries(r).filter(([k]) => k !== "count" && k !== "rod_type"));

const TARGETS: readonly { value: SetupTarget; label: string }[] = [{ value: "salmon_trout", label: "Salmon and trout" }, { value: "walleye", label: "Walleye" }];
const WORDS: Record<SetupTarget, { first: string; title: string; hint: string; typical: string }> = {
  salmon_trout: { first: "My rods", title: "Add your rods", hint: "Most boats here run 2 riggers, 4 divers and 2 coppers. Start there and change what's different.", typical: "Use a typical boat" },
  walleye: { first: "Walleye rods", title: "Add your walleye rods", hint: "Most walleye boats here run 4 board rods and 2 divers. Start there and change what's different.", typical: "Use a typical walleye boat" },
};

export function MyBoatScreen({ ports, lakes = [], rodLimit }: { ports: PortOption[]; lakes?: PickerLake[]; rodLimit: number }) {
  const mine = useMyBoat();
  // What the setups on screen are for. The choice is shown only where a walleye port is offered, or a walleye setup is already kept.
  const [target, setTarget] = useState<SetupTarget>("salmon_trout");
  const listed = useMemo(() => ports.map(pickerPort), [ports]);
  const offered = useOfferedPorts(listed, lakes);
  const [picked, setPicked] = useState(-1);
  const [view, setView] = useState<View>({ kind: "page" });
  const [quick, setQuick] = useState<string | null>(null);
  const [people, setPeople] = useState(false);
  const [status, setStatus] = useState<"idle" | "saved" | "failed">("idle");
  const boat = mine.boat;
  // The angler's own dive depths, on the walleye side only, so nothing is asked for on a salmon and trout boat.
  const depths = useMyDepths(target === "walleye" && mine.signedIn);
  if (!boat) return <LoadingLines label="Loading your boat…" lines={4} />;

  const put = (next: Boat) => { setStatus("idle"); void mine.save(next).then((ok) => setStatus(ok ? "saved" : "failed")); };
  const setups = boat.setups, words = WORDS[target];
  // The chosen setup when it is one of this target's; else the target's default (the screen opens on it).
  const chosen = setups[picked];
  const at = chosen && targetOf(chosen) === target ? picked : setups.indexOf(defaultSetupOf(boat, target)!);
  const current: BoatSetup | null = setups[at] ?? null;
  const mineCount = setupsFor(boat, target).length;
  const walleye = setups.some((s) => targetOf(s) === "walleye") || offered.ports.some((p) => p.target_species?.includes("walleye"));
  const setCurrentRods = (rods: RodRow[], b: Boat = boat) => {
    if (at < 0) put({ ...b, setups: [...b.setups, { id: null, name: words.first, is_default: true, target, people_fishing: b.people_fishing, rods }] });
    else put({ ...b, setups: b.setups.map((s, i) => (i === at ? { ...s, rods } : s)) });
  };
  const rows = boatRows({ setups: setupsFor(boat, target) });
  const peopleNow = current?.people_fishing ?? boat.people_fishing ?? 1;
  const allowed = rodsAllowed(peopleNow, rodLimit);
  const on = totalRods(current?.rods ?? []);

  if (view.kind === "depth") return <AddDepth mine={depths} onBack={() => setView({ kind: "page" })} />;
  if (view.kind === "add") return <AddRod target={target} onBack={() => setView({ kind: "page" })} onPick={(t) => setView({ kind: "rod", key: null, draft: rodWithDefaults(t) })} />;
  if (view.kind === "rod") {
    const others = on - (view.key ? inSetup(current, view.key) : 0);
    return (
      <RodSettings draft={view.draft} isNew={view.key === null} max={Math.max(1, MAX_RODS - others)} setupName={current?.name ?? words.first}
        onBack={() => setView({ kind: "page" })}
        onSave={(row) => {
          if (view.key === null) setCurrentRods(addRod(current?.rods ?? [], row));
          else {
            // The details change in every setup that has the row; the count is the chosen setup's.
            const changed = changeEverywhere(boat, view.key, detailsOf(row), updateRod);
            const k = rodKey(row), mineNow = changed.setups[at]?.rods ?? [];
            setCurrentRods(mineNow.some((r) => rodKey(r) === k) ? setRodCount(mineNow, k, row.count) : addRod(mineNow, row), changed);
          }
          setView({ kind: "page" });
        }}
        onRemove={view.key ? () => { setCurrentRods(setRodCount(current?.rods ?? [], view.key!, 0)); setView({ kind: "page" }); } : null} />
    );
  }

  const openRod = (row: RodRow) => {
    const key = rodKey(row);
    if (QUICK.includes(row.rod_type)) setQuick(key);
    else setView({ kind: "rod", key, draft: { ...row, count: Math.max(1, inSetup(current, key)) } });
  };
  const tap = (row: RodRow, isOn: boolean) => {
    const key = rodKey(row), n = inSetup(current, key), rods = current?.rods ?? [];
    setCurrentRods(n === 0 ? addRod(rods, { ...row, count: 1 }) : setRodCount(rods, key, isOn ? n - 1 : n + 1));
  };
  const newSetup = () => { put({ ...boat, setups: [...setups, { id: null, name: `Setup ${setups.length + 1}`, is_default: false, target, people_fishing: boat.people_fishing, rods: [] }] }); setPicked(setups.length); };
  const quickRow = quick ? rows.find((r) => rodKey(r) === quick) ?? null : null;

  return (
    <div className="boat-page lg-page mb-page">
      <div className="mb-head">
        <h1 className="text-title-1" tabIndex={-1} data-screen-heading>My boat</h1>
        {mine.signedIn ? null : <p className="text-small text-ink-2">Kept on this phone until you sign in.</p>}
      </div>
      {mine.told ? <p role="status" className="rounded-md bg-surface-2 p-3 text-ink">{mine.told}</p> : null}

      <HomePort ports={ports} value={boat.default_port} onChange={(default_port) => put({ ...boat, default_port })} />

      {walleye ? (
        <div role="radiogroup" aria-label="Fishing for" className="mb-segs mb-segs-2" data-setup-target>
          {TARGETS.map((t) => <button key={t.value} type="button" role="radio" aria-checked={t.value === target} className="mb-seg" onClick={() => { setTarget(t.value); setPicked(-1); }}><span className="truncate">{t.label}</span></button>)}
        </div>
      ) : null}

      {current ? (
        <>
          <div className="lg-grid mb-stats" data-mb-stats>
            <PeopleTile people={peopleNow} allowed={allowed} onOpen={() => setPeople(true)} />
            <RodsOnTile on={on} allowed={allowed} />
          </div>
          {mineCount > 1 ? <Setups boat={boat} target={target} picked={at} onPick={setPicked} onNew={newSetup} put={put} /> : null}
          {rows.map((row) => <RodCard key={rodKey(row)} row={row} inThis={inSetup(current, rodKey(row))} onOpen={() => openRod(row)} onTap={(isOn) => tap(row, isOn)} />)}
          <button type="button" className="wl-btn wl-glass-control mb-add" onClick={() => setView({ kind: "add" })}><Plus size={18} strokeWidth={2.5} aria-hidden="true" />Add a rod</button>
          {mineCount === 1 ? <button type="button" className="lg-chip mb-new-setup" onClick={newSetup}><Plus size={16} strokeWidth={2.5} aria-hidden="true" />New setup</button> : null}
          <p className="mb-limit text-small text-ink-2"><Info size={16} strokeWidth={2.5} aria-hidden="true" />Michigan allows up to {rodLimit} lines per angler. Check the current rules before you fish.</p>
        </>
      ) : (
        <>
          <section className="lg-card mb-card mb-first" aria-labelledby="add-your-rods" data-first-visit>
            <span className="mb-icon"><Ship size={20} strokeWidth={2.25} aria-hidden="true" /></span>
            <div className="min-w-0">
              <h2 id="add-your-rods" className="text-title-3">{words.title}</h2>
              <p className="text-small text-ink-2">We build today&apos;s spread from the rods you own.</p>
            </div>
            <p className="mb-hint text-small text-ink-2">{words.hint}</p>
            <button type="button" className="wl-btn wl-btn-primary mb-span6" onClick={() => setCurrentRods([...typicalBoatFor(target)])}>{words.typical}</button>
            <button type="button" className="wl-btn wl-glass-control mb-span6" onClick={() => setView({ kind: "add" })}>Add rods one at a time</button>
          </section>
          <div className="lg-grid"><PeopleTile people={peopleNow} allowed={allowed} onOpen={() => setPeople(true)} wide /></div>
        </>
      )}

      {target === "walleye" ? <MyDepthsCard mine={depths} signedIn={mine.signedIn} onAdd={() => setView({ kind: "depth" })} /> : null}

      <FishCard value={boat.preferred_targets} onChange={(preferred_targets) => put({ ...boat, preferred_targets })} />

      <nav className="lg-card mb-card mb-more" aria-label="More">
        <Link href="/?run-setup=1" className="mb-link-row"><span className="text-body font-semibold text-ink">Run setup again</span><span className="mb-link-end text-small text-ink-2">4 steps<ChevronRight size={18} strokeWidth={2.5} aria-hidden="true" /></span></Link>
        <Link href="/log#my-data" className="mb-link-row"><span className="text-body font-semibold text-ink">My data</span><span className="mb-link-end text-small text-ink-2">Export, sharing, delete<ChevronRight size={18} strokeWidth={2.5} aria-hidden="true" /></span></Link>
      </nav>

      {status === "saved" ? <p role="status" className="text-small text-ink-2">Saved.</p> : null}
      {status === "failed" ? <p role="alert" className="rounded-md bg-alert-soft p-3 text-alert">Saved on this phone. It reaches your account when you have a signal.</p> : null}

      <QuickSheet row={quickRow} onClose={() => setQuick(null)}
        onSave={(change) => { if (quick) put(changeEverywhere(boat, quick, change, updateRod)); setQuick(null); }}
        onMore={(draft) => { setQuick(null); setView({ kind: "rod", key: quick, draft: { ...draft, count: Math.max(1, inSetup(current, quick!)) } }); }} />
      <PeopleSheet open={people} people={peopleNow} perAngler={rodLimit} onClose={() => setPeople(false)}
        onChange={(n) => put({ ...boat, people_fishing: n, setups: setups.map((s, i) => (i === at ? { ...s, people_fishing: n } : s)) })} />
    </div>
  );
}

function HomePort({ ports, value, onChange }: { ports: PortOption[]; value: string | null; onChange: (v: string | null) => void }) {
  return (
    <section className="lg-card mb-card mb-port" data-home-port>
      <div className="mb-row lg-grid">
        <span className={`mb-icon lg-span-1 ${value ? "mb-pin-set" : "mb-pin-unset"}`}><MapPin size={20} strokeWidth={2.5} aria-hidden="true" /></span>
        <span className="lg-span-4 min-w-0">
          <span className="wl-label block">Home port</span>
          <span className={`block truncate text-body font-semibold ${value ? "text-ink" : "text-ink-2"}`} data-port-name>{value ?? "Not picked yet"}</span>
        </span>
        <ChevronRight className="lg-span-1 justify-self-end text-ink-2" size={20} strokeWidth={2.5} aria-hidden="true" />
        {/* The row is the existing port choice: a native list over the whole row. */}
        <select aria-label="Home port" className="mb-port-select" value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}>
          <option value="">Not picked yet</option>
          {ports.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
        </select>
      </div>
      <p className="text-small text-ink-2">{value ? "Opens on this port's water and reports." : "Pick one and the app opens on its water and reports."}</p>
    </section>
  );
}

function PeopleTile({ people, allowed, onOpen, wide = false }: { people: number; allowed: number; onOpen: () => void; wide?: boolean }) {
  return (
    <button type="button" className={`lg-card mb-stat ${wide ? "lg-span-6" : "lg-span-3"}`} onClick={onOpen} aria-label={`People: ${people}, ${allowed} rods allowed`} data-people>
      <span className="wl-label">People</span>
      <span className="mb-stat-line"><b className="mb-num font-data">{people}</b><span className="text-small text-ink-2">{allowed} rods allowed</span></span>
    </button>
  );
}

function RodsOnTile({ on, allowed }: { on: number; allowed: number }) {
  const over = overBy(on, allowed);
  return (
    <div className="lg-card mb-stat lg-span-3" data-rods-on>
      <span className="wl-label">Rods on</span>
      <span className="mb-stat-line"><b className="mb-num font-data">{on}</b><span className="text-small text-ink-2">of {allowed} allowed</span></span>
      <span className="mb-bar" aria-hidden="true">{Array.from({ length: Math.max(on, allowed) }, (_, i) => <i key={i} className={i < Math.min(on, allowed) ? "on" : i < on ? "over" : undefined} />)}</span>
      {over ? <span className="mb-over text-small" data-over><AlertTriangle size={14} strokeWidth={2.5} aria-hidden="true" />Over by {over}</span> : null}
    </div>
  );
}

function Setups({ boat, target, picked, onPick, onNew, put }: { boat: Boat; target: SetupTarget; picked: number; onPick: (i: number) => void; onNew: () => void; put: (b: Boat) => void }) {
  const setups = boat.setups, current = setups[picked]!;
  return (
    <section className="mb-setups" aria-label="Setups">
      <div role="radiogroup" aria-label="Setup" className="mb-segs">
        {setups.map((s, i) => targetOf(s) !== target ? null : (
          <button key={s.id ?? `new-${i}`} type="button" role="radio" aria-checked={i === picked} className="mb-seg" onClick={() => onPick(i)}>
            <span className="truncate">{s.name}</span>{s.is_default ? <span className="mb-seg-sub">Default</span> : null}
          </button>
        ))}
      </div>
      <div className="lg-grid mb-setup-actions">
        <label className="lg-span-6 flex flex-col gap-1">
          <span className="wl-label">Setup name</span>
          <input className="boat-select wl-glass-control" maxLength={40} defaultValue={current.name} key={current.id ?? picked}
            onBlur={(e) => { const name = e.target.value.trim(); if (name && name !== current.name) put({ ...boat, setups: setups.map((s, i) => (i === picked ? { ...s, name } : s)) }); }} />
        </label>
        <button type="button" className="lg-chip lg-span-2" onClick={onNew}><Plus size={16} strokeWidth={2.5} aria-hidden="true" />New setup</button>
        {current.is_default ? null : <button type="button" className="wl-btn wl-glass-control lg-span-2" onClick={() => put(makeDefault(boat, picked))}>Make default</button>}
        <button type="button" className="wl-btn wl-glass-control text-alert lg-span-2" onClick={() => { put(removeSetup(boat, picked)); onPick(-1); }}>Remove</button>
      </div>
    </section>
  );
}

function Tag({ yours }: { yours: boolean }) {
  return yours
    ? <span className="mb-tag" data-tag="yours"><i className="wl-ember-dot mb-dot" aria-hidden="true" />Yours</span>
    : <span className="mb-tag" data-tag="default">Default</span>;
}

function RodCard({ row, inThis, onOpen, onTap }: { row: RodRow; inThis: number; onOpen: () => void; onTap: (isOn: boolean) => void }) {
  const names = tileNames(row), title = rowTitle(row);
  return (
    <section className="lg-card mb-card mb-rod" aria-label={title} data-rod-card={rodKey(row)}>
      <button type="button" className="mb-rod-head lg-grid" onClick={onOpen} aria-label={`${title}, ${rowDetails(row)}: change`}>
        <span className="mb-icon lg-span-1 text-ink-2"><RodIcon kind={kindOf(row.rod_type)} /></span>
        <span className="lg-span-3 min-w-0 text-left">
          <span className="block truncate text-body font-semibold text-ink">{title}</span>
          <span className="block truncate text-small text-ink-2" data-details>{rowDetails(row)}</span>
        </span>
        <span className="lg-span-2 mb-rod-end"><Tag yours={isYours(row)} /><ChevronRight size={18} strokeWidth={2.5} aria-hidden="true" className="text-ink-2" /></span>
      </button>
      <div className="lg-grid">
        {names.map((name, i) => {
          const isOn = i < inThis;
          return (
            <button key={name} type="button" aria-pressed={isOn} className={`mb-tile ${names.length % 2 && i === names.length - 1 ? "lg-span-6" : "lg-span-3"}`} onClick={() => onTap(isOn)} data-tile={name} aria-label={name}>
              <span className="truncate">{tileLabel(name, names.length)}</span>
              {isOn ? <span className="mb-check" aria-hidden="true"><Check size={14} strokeWidth={3.5} /></span> : <span className="mb-circle" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function FishCard({ value, onChange }: { value: readonly Pref[]; onChange: (next: Pref[]) => void }) {
  return (
    <section className="lg-card mb-card" aria-labelledby="fish-after">
      <h2 id="fish-after" className="wl-label">Fish you&apos;re after</h2>
      <p className="text-small text-ink-2">The season still decides what&apos;s offered on a given day. With none on, we use the season&apos;s.</p>
      <div className="lg-grid" role="group" aria-label="Targets" data-target-toggles>
        {PREFS.map((p) => {
          const isOn = value.includes(p.value);
          return (
            <button key={p.value} type="button" aria-pressed={isOn} className="mb-tile mb-fish lg-span-3" data-pref={p.value}
              onClick={() => onChange(isOn ? value.filter((v) => v !== p.value) : PREFS.map((x) => x.value).filter((v) => v === p.value || value.includes(v)))}>
              <span className="mb-fish-name"><span aria-hidden="true" className="fish-square" style={{ "--fish": fishColor(SQUARE[p.value]) ?? "var(--ink-2)" } as CSSProperties} /><span className="truncate">{p.label}</span></span>
              {isOn ? <Check className="mb-ember-check" size={18} strokeWidth={3} aria-hidden="true" /> : <span className="mb-circle" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** A number on the card's grid: label across six, then minus, the value and plus at two columns each. */
function GridStepper({ label, hint, value, unit, min, max, onChange }: { label: string; hint?: string; value: number; unit?: string; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <div className="lg-grid mb-stepper" role="group" aria-label={label}>
      <div className="lg-span-6"><span className="wl-label block">{label}</span>{hint ? <span className="block text-small text-ink-2">{hint}</span> : null}</div>
      <button type="button" className="wl-btn wl-glass-control lg-span-2" aria-label={`Fewer: ${label}`} disabled={value <= min} onClick={() => onChange(value - 1)}><Minus size={18} strokeWidth={2.5} aria-hidden="true" /></button>
      <output className="lg-span-2 mb-step-value font-data" aria-live="polite">{value}{unit ? <span className="text-small text-ink-2"> {unit}</span> : null}</output>
      <button type="button" className="wl-btn wl-glass-control lg-span-2" aria-label={`More: ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)}><Plus size={18} strokeWidth={2.5} aria-hidden="true" /></button>
    </div>
  );
}

function SheetHead({ title, sub, aside, id }: { title: ReactNode; sub: ReactNode; aside?: ReactNode; id: string }) {
  return (
    <div className="lg-sheet-top lg-grid" data-sheet-handle>
      <span className="lg-grab lg-span-6" aria-hidden="true" />
      <div className="lg-span-4 min-w-0"><h2 id={id} className="text-title-3">{title}</h2><p className="text-small text-ink-2">{sub}</p></div>
      <div className="lg-span-2 mb-rod-end">{aside}</div>
    </div>
  );
}

function QuickSheet({ row, onClose, onSave, onMore }: { row: RodRow | null; onClose: () => void; onSave: (change: Partial<RodRow>) => void; onMore: (draft: RodRow) => void }) {
  return (
    <Sheet open={row !== null} onClose={onClose} className="lg-sheet lg-sheet-float" aria-labelledby="quick-title" data-quick-sheet>
      {row ? <QuickBody key={rodKey(row)} row={row} onSave={onSave} onMore={onMore} /> : <span />}
    </Sheet>
  );
}
function QuickBody({ row, onSave, onMore }: { row: RodRow; onSave: (change: Partial<RodRow>) => void; onMore: (draft: RodRow) => void }) {
  const [change, setChange] = useState<Partial<RodRow>>({});
  const draft = { ...row, ...change };
  return (
    <div className="lg-sheet-in">
      <SheetHead id="quick-title" title={rowTitle(row)} sub={countWords(row)} aside={<Tag yours={isYours(draft)} />} />
      <RodDetails row={draft} quick onChange={(c) => setChange((was) => ({ ...was, ...c }))} />
      <button type="button" className="mb-link-row" onClick={() => onMore(draft)}><span className="text-body font-semibold text-ink">More settings</span><ChevronRight size={18} strokeWidth={2.5} aria-hidden="true" className="text-ink-2" /></button>
      <div className="lg-sheet-actions">
        <button type="button" className="wl-btn wl-btn-ghost lg-span-2" onClick={() => setChange(detailsOf(backToDefault(row)))}>Back to default</button>
        <button type="button" className="wl-btn wl-btn-primary lg-span-4" onClick={() => onSave(change)}>Save</button>
      </div>
    </div>
  );
}

function PeopleSheet({ open, people, perAngler, onClose, onChange }: { open: boolean; people: number; perAngler: number; onClose: () => void; onChange: (n: number) => void }) {
  return (
    <Sheet open={open} onClose={onClose} className="lg-sheet lg-sheet-float" aria-labelledby="people-title" data-people-sheet>
      {open ? (
        <div className="lg-sheet-in">
          <SheetHead id="people-title" title="People fishing" sub="Sets how many rods you can run." />
          <GridStepper label="People fishing" hint={`${rodsAllowed(people, perAngler)} rods allowed`} value={people} min={1} max={6} onChange={onChange} />
          <div className="lg-sheet-actions"><button type="button" className="wl-btn wl-glass-control lg-span-6" onClick={onClose}>Done</button></div>
        </div>
      ) : <span />}
    </Sheet>
  );
}

function SubHead({ title, sub, onBack }: { title: string; sub: string; onBack: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  // A new view starts at its top with focus on its title. Opened from the quick sheet, the sheet's closing steps its
  // history entry back a moment later and the browser puts the old scroll back, so that step back scrolls up again.
  useEffect(() => {
    const top = () => { window.scrollTo({ top: 0 }); heading.current?.focus({ preventScroll: true }); };
    const id = requestAnimationFrame(top);
    window.addEventListener("popstate", top);
    const stop = setTimeout(() => window.removeEventListener("popstate", top), 1000);
    return () => { cancelAnimationFrame(id); clearTimeout(stop); window.removeEventListener("popstate", top); };
  }, []);
  return (
    <div className="lg-grid mb-sub-head">
      <div className="lg-span-5 min-w-0"><h1 ref={heading} className="text-title-1 outline-none" tabIndex={-1} data-screen-heading>{title}</h1><p className="text-small text-ink-2">{sub}</p></div>
      <button type="button" className="wl-btn wl-glass-control lg-span-1 mb-back" aria-label="Back to My boat" onClick={onBack}><ArrowLeft size={20} strokeWidth={2.5} aria-hidden="true" /></button>
    </div>
  );
}

function AddRod({ target, onBack, onPick }: { target: SetupTarget; onBack: () => void; onPick: (t: RodType) => void }) {
  const [more, setMore] = useState(false);
  const { first: ROD_TYPES, more: MORE_ROD_TYPES } = rodTypesFor(target);
  const tile = (t: RodType) => (
    <button key={t} type="button" className="mb-tile lg-span-3" onClick={() => onPick(t)}>
      <span className="mb-fish-name"><RodIcon kind={kindOf(t)} /><span className="truncate">{rodTypeName(t)}</span></span>
      <ChevronRight size={18} strokeWidth={2.5} aria-hidden="true" className="text-ink-2" />
    </button>
  );
  return (
    <div className="boat-page lg-page mb-page" data-add-rod>
      <SubHead title="Add a rod" sub="Pick the kind of rod." onBack={onBack} />
      <div className="lg-grid" role="group" aria-label="Rod types">{ROD_TYPES.map(tile)}</div>
      <button type="button" className="mb-link-row" aria-expanded={more} onClick={() => setMore(!more)}><span className="text-body font-semibold text-ink">More types</span><ChevronRight size={18} strokeWidth={2.5} aria-hidden="true" className="text-ink-2" style={{ transform: more ? "rotate(90deg)" : undefined }} /></button>
      {more ? <div className="lg-grid" role="group" aria-label="More rod types">{MORE_ROD_TYPES.map(tile)}</div> : null}
    </div>
  );
}

function RodSettings({ draft: start, isNew, max, setupName, onBack, onSave, onRemove }: {
  draft: RodRow; isNew: boolean; max: number; setupName: string; onBack: () => void; onSave: (row: RodRow) => void; onRemove: (() => void) | null;
}) {
  const [draft, setDraft] = useState(start);
  const [removing, setRemoving] = useState(false);
  return (
    <div className="boat-page lg-page mb-page" data-rod-settings>
      <SubHead title={rowTitle(draft)} sub="Only what this kind of rod needs." onBack={onBack} />
      <section className="lg-card mb-card" aria-label="Settings">
        <RodDetails row={draft} onChange={(c) => setDraft((d) => ({ ...d, ...c }))} />
        <GridStepper label="How many" value={Math.min(draft.count, max)} min={1} max={max} onChange={(count) => setDraft((d) => ({ ...d, count }))} />
      </section>
      <button type="button" className="wl-btn wl-btn-primary" onClick={() => onSave({ ...draft, count: Math.min(draft.count, max) })}>Save rod</button>
      {removing && onRemove ? (
        <div className="lg-card mb-card" role="group" aria-label="Remove rod">
          <p className="text-body text-ink">Take {rowTitle(draft).toLowerCase()} out of {setupName}?</p>
          <div className="lg-grid">
            <button type="button" className="wl-btn wl-glass-control text-alert lg-span-3" onClick={onRemove}>Remove</button>
            <button type="button" className="wl-btn wl-glass-control lg-span-3" onClick={() => setRemoving(false)}>Keep</button>
          </div>
        </div>
      ) : (
        <div className="lg-grid">
          <button type="button" className={`wl-btn wl-btn-ghost ${isNew ? "lg-span-6" : "lg-span-3"}`} onClick={() => setDraft((d) => ({ ...backToDefault(d) }))}>Back to default</button>
          {onRemove ? <button type="button" className="wl-btn wl-btn-ghost text-alert lg-span-3" onClick={() => setRemoving(true)}>Remove rod</button> : null}
        </div>
      )}
    </div>
  );
}
