"use client";
/**
 * Home's lure tiles (docs/HOME-LAYOUT.md): one per lure type in the spread, two across. The glance before the
 * setup cards. Every number is one the setup cards already show; tapping a tile goes to that type's card.
 */
import { lureTiles, rangeWords } from "@/lib/dashboard";
import type { Setup } from "@recommender/engine";
import { DepthBar } from "./depth-bar";

export function LureTiles({ setups, scale, onLure }: { setups: readonly Setup[]; /** The depth the bars run to: the water fished, or the deepest lure. */ scale: number; onLure: (type: string) => void }) {
  const tiles = lureTiles(setups);
  if (!tiles.length) return null;
  return (
    <ul className="home-tiles" data-lure-tiles>
      {tiles.map((t) => (
        <li key={t.type} className={tiles.length === 1 ? "home-tile-wide" : undefined}>
          <button type="button" className="home-tile wl-glass-inner" data-lure-tile={t.type} onClick={() => onLure(t.type)}>
            <span className="flex items-start justify-between gap-2">
              <span className="text-title-2 text-ink">{t.name}</span>
              <span className="font-data text-label-sm uppercase text-ink-2">{t.lines} {t.lines === 1 ? "line" : "lines"}</span>
            </span>
            <span className="block"><span className="wl-label">Depth</span><span className="home-tile-num wl-num">{rangeWords(t.depth)}<span className="wl-unit"> ft down</span></span></span>
            <span className="block"><span className="wl-label">Speed</span><span className="home-tile-num home-tile-num-sm wl-num">{rangeWords(t.speed, 1)}<span className="wl-unit"> mph</span></span></span>
            <DepthBar range={t.depth} scale={scale} tone="viz-4" label={`${t.name}: ${rangeWords(t.depth).replace("–", " to ")} ft down, in ${scale} ft`} />
            {t.top ? <span className="font-data text-label-sm uppercase text-lume-text"><span aria-hidden="true">▲ </span>Top pick</span> : null}
          </button>
        </li>
      ))}
    </ul>
  );
}
