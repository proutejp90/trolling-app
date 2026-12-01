"use client";

import { ArrowUp } from "lucide-react";
import { useEffect, useRef } from "react";
import type { HourRow, Span } from "@/lib/forecast-view";
import { SkyIcon } from "./sky-icon";
import { compassPoint } from "@/lib/format";

/**
 * An addition to Waterline: the forecast hours as a sideways row of cards, in the style of the
 * DayStrip. Each card prints every number for its hour, so the sky icon never carries a meaning
 * alone. The icons are two-tone, drawn with the sky tokens (sky-icon.tsx). The focus card (the current hour, or the first hour of the angler's time) has a
 * lume-text edge and is scrolled into view when the strip appears.
 */
export function HourStrip({ rows, focus, focusLabel, focusIsNow = false, window = null, label = "Forecast by hour" }: {
  rows: HourRow[]; focus: number; focusLabel: string;
  /** The focus card is the current hour: at Night it alone is lume. */ focusIsNow?: boolean;
  /** The angler's chosen hours: each gets the ember underline. */ window?: Span | null; label?: string;
}) {
  const yours = (iso: string) => { const t = Date.parse(iso); return window !== null && t >= window.from && t < window.to; };
  const strip = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    // Moved sideways only, so the page itself never jumps. A strip inside a closed panel has no width yet,
    // so it is placed as soon as the panel opens and the strip is laid out.
    const place = () => {
      const card = el.querySelector<HTMLElement>("[data-focus]");
      if (!card || !el.clientWidth) return false;
      el.scrollLeft = Math.max(0, card.offsetLeft - el.offsetLeft - 16);
      return true;
    };
    if (place() || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(() => { if (place()) watch.disconnect(); });
    watch.observe(el);
    return () => watch.disconnect();
  }, [focus, rows.length]);
  return (
    <ul ref={strip} className="wl-days wl-hours" aria-label={label}>
      {rows.map((r, i) => {
        return (
          <li key={r.valid_at} className="wl-hour wl-glass-inner" data-focus={i === focus ? "" : undefined} data-now={i === focus && focusIsNow ? "" : undefined} data-yours={yours(r.valid_at) ? "" : undefined} data-hour={r.hour}>
            <span className="wl-hour-time font-data text-label-sm uppercase text-ink-2">{i === focus && focusIsNow ? <>Now<span className="sr-only">, {r.hour}</span></> : r.hour}{i === focus ? <span className="sr-only">, {focusLabel}</span> : null}{yours(r.valid_at) ? <span className="sr-only">, your time</span> : null}</span>
            {yours(r.valid_at) ? <span className="wl-ember-underline" aria-hidden="true" /> : null}
            <SkyIcon kind={r.sky.icon} label={r.sky.label} />
            <span className="flex items-baseline gap-1">
              <span className="wl-num text-data-sm" data-field="wind">{r.wind_mph ?? "—"}</span>
              <span className="wl-unit" style={{ margin: 0 }}>mph</span>
            </span>
            <span className="flex h-[18px] items-center gap-1 text-small text-ink-2">
              {r.wind_dir_deg !== null ? <><ArrowUp size={12} strokeWidth={2.5} aria-hidden="true" style={{ transform: `rotate(${(r.wind_dir_deg + 180) % 360}deg)` }} /><span><span className="sr-only">from </span>{compassPoint(r.wind_dir_deg)}</span></> : null}
            </span>
            {r.wave_ft !== null ? <span className="text-small text-ink-2"><span data-field="waves">{r.wave_ft}</span> ft<span className="sr-only"> waves</span></span> : null}
            <span className="text-small text-ink-2"><span data-field="rain">{r.rain_pct === null ? "—" : `${r.rain_pct}%`}</span><span className="sr-only"> chance of rain</span></span>
            <span className="text-small text-ink-2"><span data-field="air">{r.air_f === null ? "—" : `${Math.round(r.air_f)}°`}</span><span className="sr-only"> air</span></span>
          </li>
        );
      })}
    </ul>
  );
}
