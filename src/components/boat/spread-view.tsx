"use client";

import { useState } from "react";
import type { Setup, SpreadLine } from "@recommender/engine";
import { deliveryWords, leadWords, placeWords, UNKNOWN_DEPTH } from "@/lib/dive-depth";

const SIDES = [["port", "Port side"], ["starboard", "Starboard side"]] as const;
const PLACE = { outside: "Outside", middle: "Middle", inside: "Inside" } as const;

/**
 * A walleye spread in the rods sheet (docs/LAKES-WALLEYE-SPEC.md, sections 7 and 12): the rod view, one row a rod
 * with how it gets the lure down and the feet out from the angler's own depths, and next to it the board view, each
 * side of the boat from the outside board in. The board view is offered only when a board line is in the spread.
 * A lead the angler has not measured is said to be unknown, once, in the spec's words; none is worked out.
 */
export function WalleyeSpread({ spread, setups }: { spread: readonly SpreadLine[]; setups: readonly Setup[] }) {
  const [view, setView] = useState<"rods" | "boards">("rods");
  const boards = spread.filter((l) => l.side);
  const shown = boards.length ? view : "rods";
  const lure = (l: SpreadLine) => { const s = setups.find((x) => x.rank === l.setup_rank); return s ? `${s.lure_name} · ${s.finish_name}` : "Setup"; };
  const how = (l: SpreadLine, withPlace: boolean) => [l.delivery ? deliveryWords(l.delivery) : null, withPlace ? placeWords(l) : null, leadWords(l), l.note].filter(Boolean).join(" · ");
  const unknown = spread.some((l) => l.delivery && l.delivery.delivery_method !== "downrigger" && !l.lead);
  const row = (l: SpreadLine, key: number, title: string, withPlace: boolean) => (
    <li key={key} data-rod-type={l.rod_type} data-side={l.side ?? undefined} data-place={l.board_position ?? undefined}>
      <span className="min-w-0">
        <span className="block text-ink">{title}</span>
        <span className="block text-small text-ink-2">{lure(l)}</span>
        <span className="block text-small text-ink-2" data-line-delivery>{how(l, withPlace)}</span>
      </span>
      <span className="font-data text-ui text-ink">{l.depth_ft} ft</span>
    </li>
  );
  const outsideIn = (side: string) => boards.filter((l) => l.side === side).sort((a, b) => a.depth_ft - b.depth_ft);
  const others = spread.filter((l) => !l.side);
  return (
    <div className="boat-walleye" data-walleye-spread>
      {boards.length ? (
        <div className="boat-views" role="group" aria-label="Spread view">
          <button type="button" className="boat-view" aria-pressed={shown === "rods"} onClick={() => setView("rods")} data-view="rods">Rods</button>
          <button type="button" className="boat-view" aria-pressed={shown === "boards"} onClick={() => setView("boards")} data-view="boards">Boards</button>
        </div>
      ) : null}
      {shown === "rods" ? (
        <ul className="boat-spread" aria-label="On your rods" data-boat-spread>{spread.map((l, i) => row(l, i, l.rod, true))}</ul>
      ) : (
        <div className="boat-boards" data-board-view>
          {SIDES.map(([side, name]) => (
            <section key={side} aria-label={name} data-board-side={side}>
              <h3 className="wl-label">{name}</h3>
              {outsideIn(side).length ? (
                <ol className="boat-spread">{outsideIn(side).map((l, i) => row(l, i, l.board_position ? PLACE[l.board_position] : "One line", false))}</ol>
              ) : <p className="text-small text-ink-2">No board line on this side.</p>}
            </section>
          ))}
          {others.length ? (
            <section aria-label="Off the boat" data-board-side="boat">
              <h3 className="wl-label">Off the boat</h3>
              <ul className="boat-spread">{others.map((l, i) => row(l, i, l.rod, false))}</ul>
            </section>
          ) : null}
        </div>
      )}
      {unknown ? <p className="text-small text-ink-2" data-lead-unknown>{UNKNOWN_DEPTH}</p> : null}
    </div>
  );
}
