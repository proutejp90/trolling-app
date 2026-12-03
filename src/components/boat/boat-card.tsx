"use client";

import { useId, useState } from "react";
import { totalRods, type RodRow } from "@recommender/engine";
import { Sheet } from "@/components/ui/motion";
import type { Boat } from "@/lib/boat";
import type { Recommendation } from "@/server/recommend";
import { RodsList } from "./rods-list";

/**
 * The boat a recommendation is for, on Home: the angler's setup by name, or "Default" (docs/SETUP-FLOW-SPEC.md, the
 * default boat). It opens the same rods list as setup and My boat, and with the angler's rods it lists each rod and
 * where it runs its setup.
 */
export function BoatCard({ boat, picked, onPick, rec, onRods }: {
  boat: Boat | null; picked: number; onPick: (i: number) => void; rec: Recommendation | null; onRods: (rows: RodRow[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const pickId = useId();
  const setup = boat?.setups[picked] ?? null;
  const rods = setup ? totalRods(setup.rods) : 0;
  const name = rods && setup ? setup.name : "Default";
  const lure = (rank: number) => rec?.engine.setups.find((s) => s.rank === rank);
  return (
    // One row (docs/MOBILE-POLISH.md, 7): the boat and its lines or rods, and the button. My boat is in the settings menu.
    <section className="wl-panel wl-glass-panel boat-home" aria-label="Boat" data-boat-card>
      <div className="boat-home-head">
        <p className="min-w-0 text-ui text-ink" data-boat-name>{name}<span className="text-ink-2"> · {rods ? (rods === 1 ? "1 rod" : `${rods} rods`) : `${rec?.engine.lines ?? 4} lines`}</span></p>
        <button type="button" className="wl-btn wl-glass-control shrink-0" aria-haspopup="dialog" onClick={() => setOpen(true)}>{rods ? "Edit rods" : "Set up my rods"}</button>
      </div>
      {boat && boat.setups.length > 1 ? (
        <div className="flex flex-col gap-1">
          <label htmlFor={pickId} className="wl-label">Setup</label>
          <select id={pickId} className="boat-select wl-glass-control" value={picked} onChange={(e) => onPick(Number(e.target.value))}>
            {boat.setups.map((s, i) => <option key={s.id ?? i} value={i}>{s.name}</option>)}
          </select>
        </div>
      ) : null}
      {rec?.spread?.length ? (
        <ul className="boat-spread" aria-label="On your rods" data-boat-spread>
          {rec.spread.map((l, i) => (
            <li key={i} data-rod-type={l.rod_type}>
              <span className="min-w-0"><span className="block text-ink">{l.rod}</span><span className="block text-small text-ink-2">{lure(l.setup_rank)?.lure_name ?? "Setup"} · {lure(l.setup_rank)?.finish_name ?? ""}{l.note ? ` · ${l.note}` : ""}</span></span>
              <span className="font-data text-ui text-ink">{l.depth_ft} ft</span>
            </li>
          ))}
        </ul>
      ) : null}
      <Sheet open={open} onClose={() => setOpen(false)} className="lg-sheet" aria-label="My rods">
        <div className="lg-sheet-in">
          <div className="lg-sheet-top" data-sheet-handle><span className="lg-grab" aria-hidden="true" /></div>
          <RodsList rows={setup?.rods ?? []} onChange={onRods} />
          <button type="button" className="wl-btn wl-glass-control" onClick={() => setOpen(false)}>Done</button>
        </div>
      </Sheet>
    </section>
  );
}
