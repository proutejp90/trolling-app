"use client";

import { ArrowUp } from "lucide-react";
import { useRef } from "react";
import { TAP_HINT, TapLabel, useTap, useWidth } from "./tap";

export interface WindHour { hours_ago: number; dir_deg: number; speed_mph: number | null }
/** The hours the upwelling rule counts: wind from the north or east. */
export const fromNorthOrEast = (deg: number) => deg >= 315 || deg <= 135;

/**
 * The last 48 hours of wind direction, one cell an hour, oldest first. Hours from the north or
 * east are filled; the rest are not. Every cell carries an arrow pointing where the wind blew,
 * so direction never rests on the fill, and an hour with no reading is an empty outline.
 * On a phone the 48 cells run in two rows of 24, so each is wide enough to see.
 */
export function WindStrip({ hours, label, describe }: { hours: WindHour[]; label: string; /** The tap label for one hour. */ describe: (h: WindHour) => string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const grid = useRef<HTMLDivElement>(null);
  const by = new Map(hours.map((h) => [h.hours_ago, h]));
  const cells = Array.from({ length: 48 }, (_, i) => 48 - i); // 48 hours ago first
  const tap = useTap(48);
  const chosen = tap.at !== null ? by.get(cells[tap.at]!) ?? null : null;
  const cell = tap.at !== null ? grid.current?.children[tap.at] as HTMLElement | undefined : undefined;
  return (
    <div ref={(el) => { ref.current = el; tap.root.current = el; }} className="viz-plot" role="group" tabIndex={0} aria-label={`${label}. ${TAP_HINT}`} onKeyDown={tap.onKeyDown}>
      <div
        ref={grid} data-tap className="wind-strip"
        onClick={(e) => { const hit = (e.target as HTMLElement).closest<HTMLElement>("[data-hour]"); if (hit) tap.pick(cells.indexOf(Number(hit.dataset.hour))); }}
      >
        {cells.map((h, i) => {
          const r = by.get(h);
          return (
            <span key={h} data-hour={h} data-state={r ? (fromNorthOrEast(r.dir_deg) ? "counted" : "other") : "missing"} className="wind-cell" style={tap.at === i ? { outline: "2px solid var(--ink)", outlineOffset: 1 } : undefined}>
              {r ? <ArrowUp aria-hidden="true" size={10} strokeWidth={3} style={{ transform: `rotate(${(r.dir_deg + 180) % 360}deg)` }} /> : null}
            </span>
          );
        })}
      </div>
      <div className="flex justify-between pt-1 font-data text-label-sm text-ink-3" aria-hidden="true"><span>48 h ago</span><span>Now</span></div>
      {tap.at !== null && cell ? <TapLabel x={cell.offsetLeft + cell.offsetWidth / 2} y={cell.offsetTop + cell.offsetHeight + 2} width={width}>{chosen ? describe(chosen) : `${cells[tap.at]} h ago: no reading`}</TapLabel> : null}
    </div>
  );
}
