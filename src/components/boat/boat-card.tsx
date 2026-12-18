"use client";

import Link from "next/link";
import { Play } from "lucide-react";
import { useEffect, useId, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { totalRods, type RodRow, type SetupTarget } from "@recommender/engine";
import { Sheet } from "@/components/ui/motion";
import { setupsFor, targetOf, type Boat } from "@/lib/boat";
import { spreadLine } from "@/lib/home-h1c";
import type { Recommendation } from "@/server/recommend";
import { RodsList } from "./rods-list";
import { WalleyeSpread } from "./spread-view";

/**
 * Start a trip on Home (docs/HOME-H1C.md, 4): the screen's one lume button, opening the log at Start a trip through
 * the start intent so the wish outlasts a sign-in. Under it, the boat row folded into one line: the setup's lines and
 * Edit rods, which opens the same rods sheet as setup and My boat. The setup choice and where each rod runs its lure
 * are in that sheet. Only for today: on another day the slot holds Back to today.
 *
 * The button itself sits in the action bar above the tabs (docs/HOME-NAV.md), always in reach; the boat line stays in
 * the page under the answer. While a trip is on, the bar shows the trip instead and there is no #bottom-action.
 */
/** Puts `children` in the action bar above the tabs once it is there; in the page until then. */
function InActionBar({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const find = () => setSlot(document.getElementById("bottom-action"));
    find();
    const mo = new MutationObserver(find);
    mo.observe(document.body, { childList: true });
    return () => mo.disconnect();
  }, []);
  return slot ? createPortal(children, slot) : null;
}
export function StartTripBlock({ boat, target = "salmon_trout", picked, onPick, rec, onRods, isToday, onToday }: {
  boat: Boat | null; /** What the port is fished for: only that target's setups are offered. */ target?: SetupTarget; picked: number; onPick: (i: number) => void; rec: Recommendation | null; onRods: (rows: RodRow[]) => void; isToday: boolean; onToday: () => void;
}) {
  const [open, setOpen] = useState(false);
  const pickId = useId();
  const setup = boat?.setups[picked] ?? null;
  const rods = setup ? totalRods(setup.rods) : 0;
  const line = spreadLine(setup && rods ? { name: setup.name, isDefault: setup.is_default, lines: rods } : null);
  const lure = (rank: number) => rec?.engine.setups.find((s) => s.rank === rank);
  if (!isToday) {
    return (
      <InActionBar>
        <div className="h1c-start" data-start-trip="other-day">
          <button type="button" className="wl-btn wl-glass-control h1c-start-btn" onClick={onToday}>Back to today</button>
        </div>
      </InActionBar>
    );
  }
  return (
    <section className="h1c-start" aria-label="Start a trip" data-start-trip="today">
      <InActionBar>
        <Link href="/log?start=1" className="wl-btn wl-btn-primary h1c-start-btn" data-start-button>
          <Play aria-hidden="true" size={20} strokeWidth={2.5} fill="currentColor" />Start a trip{rods ? <span className="h1c-start-lines"> · {rods} {rods === 1 ? "line" : "lines"}</span> : null}
        </Link>
      </InActionBar>
      <div className="h1c-text-line" data-boat-card>
        <span className="min-w-0 truncate text-small text-ink-2" data-boat-name>{line.text}</span>
        <button type="button" className="home-link" aria-haspopup="dialog" onClick={() => setOpen(true)}>{line.action}</button>
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} className="lg-sheet" aria-label="My rods">
        <div className="lg-sheet-in">
          <div className="lg-sheet-top" data-sheet-handle><span className="lg-grab" aria-hidden="true" /></div>
          {boat && setupsFor(boat, target).length > 1 ? (
            <div className="flex flex-col gap-1">
              <label htmlFor={pickId} className="wl-label">Setup</label>
              <select id={pickId} className="boat-select wl-glass-control" value={picked} onChange={(e) => onPick(Number(e.target.value))}>
                {boat.setups.map((s, i) => targetOf(s) === target ? <option key={s.id ?? i} value={i}>{s.name}</option> : null)}
              </select>
            </div>
          ) : null}
          {rec?.spread?.length && target === "walleye" ? <WalleyeSpread spread={rec.spread} setups={rec.engine.setups} /> : rec?.spread?.length ? (
            <ul className="boat-spread" aria-label="On your rods" data-boat-spread>
              {rec.spread.map((l, i) => (
                <li key={i} data-rod-type={l.rod_type}>
                  <span className="min-w-0"><span className="block text-ink">{l.rod}</span><span className="block text-small text-ink-2">{lure(l.setup_rank)?.lure_name ?? "Setup"} · {lure(l.setup_rank)?.finish_name ?? ""}{l.note ? ` · ${l.note}` : ""}</span></span>
                  <span className="font-data text-ui text-ink">{l.depth_ft} ft</span>
                </li>
              ))}
            </ul>
          ) : null}
          <RodsList rows={setup?.rods ?? []} onChange={onRods} target={target} />
          <button type="button" className="wl-btn wl-glass-control" onClick={() => setOpen(false)}>Done</button>
        </div>
      </Sheet>
    </section>
  );
}
