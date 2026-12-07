"use client";

import { ChevronDown, Minus, Plus } from "lucide-react";
import { useId, useState } from "react";
import {
  addRod, BEHIND_BOARD, BOARD_SIDES, COPPER_FT, LEADCORE_COLORS, MAX_RODS, rodKey, rodLabel, rodTypeName, rodTypesFor, rodWithDefaults, setRodCount, SWR_COLORS, totalRods, typicalBoatFor, updateRod,
  type RodRow, type RodType, type SetupTarget,
} from "@recommender/engine";
import { Disclosure } from "@/components/ui/motion";
import { Choice } from "@/components/ui/choice";
import { Stepper } from "@/components/ui/stepper";

/** Types that take one row a length or combination, and so can be added again with other details. */
const MANY: readonly RodType[] = ["diver", "slide_diver", "lead_core", "copper", "inline_board", "mast_board", "bottom_bouncer"];
const yesNo = [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }] as const;
const yn = (v: boolean | null | undefined) => (v ? "yes" : "no");

/**
 * The details of one rod: every one has a default, so nothing has to be filled in. `quick` keeps only what changes trip
 * to trip (My boat's quick sheet, docs/MY-BOAT.md, 5): a diver's line, size, position and lead, a copper's length, colours.
 */
export function RodDetails({ row, onChange, quick = false }: { row: RodRow; onChange: (change: Partial<RodRow>) => void; quick?: boolean }) {
  const board = quick ? null : <Choice legend="On a board" options={yesNo} value={yn(row.on_board)} onChange={(v) => onChange({ on_board: v === "yes" })} />;
  switch (row.rod_type) {
    case "downrigger": return (
      <>
        <Choice legend="Runs sliders or stackers" options={yesNo} value={yn(row.runs_sliders)} onChange={(v) => onChange({ runs_sliders: v === "yes" })} />
        <Choice legend="Probe on one" options={yesNo} value={yn(row.has_probe)} onChange={(v) => onChange({ has_probe: v === "yes" })} />
      </>
    );
    case "diver": case "slide_diver": return (
      <>
        <Choice legend="Line" options={[{ value: "wire", label: "Wire" }, { value: "braid", label: "Braid" }] as const} value={row.line_type ?? "wire"} onChange={(v) => onChange({ line_type: v })} />
        <Choice legend="Diver size" options={[{ value: "standard", label: "Standard" }, { value: "magnum", label: "Magnum" }] as const} value={row.diver_size ?? "standard"} onChange={(v) => onChange({ diver_size: v })} />
        <Choice legend="Position" options={[{ value: "low", label: "Low" }, { value: "high", label: "High" }] as const} value={row.diver_position ?? "low"} onChange={(v) => onChange({ diver_position: v })} />
        {row.rod_type === "slide_diver" ? <Stepper label="Lead length" value={row.lead_ft ?? 20} onChange={(v) => onChange({ lead_ft: v })} step={5} min={5} max={100} unit="ft" /> : null}
      </>
    );
    case "lead_core": return (
      <>
        <Choice legend="Colors" options={LEADCORE_COLORS.map((c) => ({ value: String(c), label: c === 10 ? "10 (full core)" : String(c) }))} value={String(row.leadcore_colors ?? 10)} onChange={(v) => onChange({ leadcore_colors: Number(v) })} />
        {board}
      </>
    );
    case "copper": return (
      <>
        <Choice legend="Length" options={COPPER_FT.map((f) => ({ value: String(f), label: `${f} ft` }))} value={String(row.copper_ft ?? 300)} onChange={(v) => onChange({ copper_ft: Number(v) })} />
        {board}
      </>
    );
    case "swr": return <Choice legend="Colors of lead core off the downrigger" options={SWR_COLORS.map((c) => ({ value: String(c), label: String(c) }))} value={String(row.leadcore_colors ?? 3)} onChange={(v) => onChange({ leadcore_colors: Number(v) })} />;
    case "torpedo": return (
      <>
        <Stepper label="Weight" value={row.weight_oz ?? null} onChange={(v) => onChange({ weight_oz: v })} step={1} min={1} max={32} unit="oz" start={4} />
        <Stepper label="Line out" value={row.line_out_ft ?? null} onChange={(v) => onChange({ line_out_ft: v })} step={10} min={10} max={500} unit="ft" start={100} />
        <p className="text-small text-ink-3">No defaults for these yet. Left unset, the spread sets this rod to the depth it needs.</p>
      </>
    );
    case "flat_line": return board;
    case "inline_board": case "mast_board": return (
      <>
        <Choice legend="Behind the board" options={BEHIND_BOARD} value={row.behind_board ?? "flat"} onChange={(v) => onChange({ behind_board: v, weight_oz: null, leadcore_colors: null })} />
        {row.behind_board === "snap_weight" ? <Stepper label="Snap weight" value={row.weight_oz ?? null} onChange={(v) => onChange({ weight_oz: v })} step={0.5} min={0.5} max={8} unit="oz" start={2} /> : null}
        {row.behind_board === "leadcore_segment" ? <Choice legend="Colors" options={LEADCORE_COLORS.map((c) => ({ value: String(c), label: String(c) }))} value={String(row.leadcore_colors ?? "")} onChange={(v) => onChange({ leadcore_colors: Number(v) })} /> : null}
        <Choice legend="Side" options={BOARD_SIDES} value={row.side ?? "either"} onChange={(v) => onChange({ side: v })} />
      </>
    );
    case "bottom_bouncer": return <Stepper label="Weight" value={row.weight_oz ?? null} onChange={(v) => onChange({ weight_oz: v })} step={0.5} min={0.5} max={8} unit="oz" start={2} />;
  }
}

/** One row: its name (opens the details when the count is above zero) and a plus and minus counter. */
function RodRowView({ label, count, full, open, onToggle, onCount, children }: {
  label: string; count: number; full: boolean; open: boolean; onToggle: (() => void) | null; onCount: (n: number) => void; children?: React.ReactNode;
}) {
  const details = useId();
  return (
    <li className="rods-row" data-rod-row={label}>
      <div className="rods-line">
        {onToggle ? (
          <button type="button" className="rods-name" aria-expanded={open} aria-controls={details} onClick={onToggle}>
            <span>{label}</span><ChevronDown size={18} strokeWidth={2.5} aria-hidden="true" className="m-chev" data-open={open ? "" : undefined} />
          </button>
        ) : <span className="rods-name rods-name-off">{label}</span>}
        <div className="rods-counter" role="group" aria-label={label}>
          <button type="button" className="rods-step" aria-label={`Fewer: ${label}`} disabled={count <= 0} onClick={() => onCount(count - 1)}><Minus size={18} strokeWidth={2.5} aria-hidden="true" /></button>
          <output className="rods-count" aria-live="polite">{count}</output>
          <button type="button" className="rods-step" aria-label={`More: ${label}`} disabled={full} onClick={() => onCount(count + 1)}><Plus size={18} strokeWidth={2.5} aria-hidden="true" /></button>
        </div>
      </div>
      {onToggle ? <Disclosure open={open}><div id={details} className="rods-details">{children}</div></Disclosure> : null}
    </li>
  );
}

/**
 * "My rods" (docs/SETUP-FLOW-SPEC.md, step 2): one row a rod type, lead core and copper one row a length, divers one
 * row a combination of line, size and position. The same list in setup, My boat and on the recommendation screen.
 */
export function RodsList({ rows, onChange, people, onPeople, rodLimit = 3, heading = "h3", intro = true, target = "salmon_trout" }: {
  rows: RodRow[]; onChange: (rows: RodRow[]) => void; /** What the setup is for: a walleye setup has its own rod types (docs/LAKES-WALLEYE-SPEC.md, section 6). */ target?: SetupTarget; /** The line under the heading; setup says it already. */ intro?: boolean;
  people?: number | null; onPeople?: (n: number) => void; rodLimit?: number; heading?: "h2" | "h3";
}) {
  const [open, setOpen] = useState<string | null>(null);
  const { first: ROD_TYPES, more: MORE_ROD_TYPES } = rodTypesFor(target);
  const [more, setMore] = useState(() => rows.some((r) => MORE_ROD_TYPES.includes(r.rod_type)));
  const [adding, setAdding] = useState<RodRow | null>(null);
  const total = totalRods(rows), full = total >= MAX_RODS;
  const H = heading;
  const block = (type: RodType) => {
    const mine = rows.filter((r) => r.rod_type === type);
    return (
      <li key={type} className="rods-type">
        <ul className="rods-rows">
          {mine.length ? mine.map((r) => {
            const k = rodKey(r);
            return (
              <RodRowView key={k} label={rodLabel(r)} count={r.count} full={full} open={open === k} onToggle={() => setOpen(open === k ? null : k)}
                onCount={(n) => { onChange(setRodCount(rows, k, n)); if (n === 0 && open === k) setOpen(null); }}>
                <RodDetails row={r} onChange={(change) => { const next = updateRod(rows, k, change); onChange(next); const moved = next.find((x) => x.rod_type === type && rodKey({ ...r, ...change }) === rodKey(x)); setOpen(moved ? rodKey(moved) : null); }} />
              </RodRowView>
            );
          }) : <RodRowView label={rodTypeName(type)} count={0} full={full} open={false} onToggle={null} onCount={() => onChange(addRod(rows, rodWithDefaults(type)))} />}
        </ul>
        {mine.length && MANY.includes(type) ? (
          adding?.rod_type === type ? (
            <div className="rods-add" role="group" aria-label={`Another ${rodTypeName(type).toLowerCase()}`}>
              <RodDetails row={adding} onChange={(change) => setAdding({ ...adding, ...change })} />
              <div className="rods-add-actions">
                <button type="button" className="wl-btn wl-glass-control" disabled={full} onClick={() => { onChange(addRod(rows, adding)); setAdding(null); }}>Add {rodLabel(adding)}</button>
                <button type="button" className="wl-btn wl-btn-ghost" onClick={() => setAdding(null)}>Cancel</button>
              </div>
            </div>
          ) : <button type="button" className="rods-another" disabled={full} onClick={() => setAdding(rodWithDefaults(type))}><Plus size={16} strokeWidth={2.5} aria-hidden="true" />Another {type === "lead_core" || type === "copper" ? "length" : rodTypeName(type).toLowerCase()}</button>
        ) : null}
      </li>
    );
  };
  return (
    <section className="rods" aria-labelledby="my-rods" data-rods-list>
      <div className="rods-head">
        <H id="my-rods" className="text-title-2">My rods</H>
        <span className="rods-total" aria-live="polite" data-rods-total>{total === 1 ? "1 rod" : `${total} rods`}</span>
      </div>
      {intro ? <p className="text-small text-ink-2">We build the spread from the rods you have.</p> : null}
      {total === 0 ? <button type="button" className="wl-btn wl-glass-control w-full" onClick={() => onChange([...typicalBoatFor(target)])}>{target === "walleye" ? "Use a typical walleye boat" : "Use a typical boat"}</button> : null}
      <ul className="rods-types">
        {ROD_TYPES.map(block)}
        <li className="rods-type">
          <button type="button" className="rods-more" aria-expanded={more} onClick={() => setMore(!more)}>
            <span>More</span><ChevronDown size={18} strokeWidth={2.5} aria-hidden="true" className="m-chev" data-open={more ? "" : undefined} />
          </button>
        </li>
        {more ? MORE_ROD_TYPES.map(block) : rows.some((r) => MORE_ROD_TYPES.includes(r.rod_type)) ? MORE_ROD_TYPES.filter((t) => rows.some((r) => r.rod_type === t)).map(block) : null}
      </ul>
      {full ? <p className="text-small text-ink-3">{MAX_RODS} rods at most in one spread.</p> : null}
      {onPeople ? (
        <div className="rods-people">
          <Stepper label="People fishing" value={people ?? 1} onChange={onPeople} step={1} min={1} max={6} unit={people === 1 || !people ? "person" : "people"} />
          <p className="text-small text-ink-2">Michigan rod limit: {rodLimit} per angler, so {rodLimit * (people ?? 1)} rods for {people ?? 1} {(people ?? 1) === 1 ? "angler" : "anglers"}.</p>
        </div>
      ) : null}
    </section>
  );
}
