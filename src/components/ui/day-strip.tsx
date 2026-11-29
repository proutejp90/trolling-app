"use client";

import { useEffect, useRef } from "react";

export interface Day { date: string; weekday: string; day: string; /** The day's full name for screen readers, when the printed weekday is not enough: "Tomorrow". */ label?: string }

/**
 * Waterline's DayStrip: a sideways row of day toggles, weekday over date. The chosen day is
 * filled lume and scrolled into view whenever the choice changes, so it is never off-screen.
 * The last toggle is "Other", which opens the date field.
 */
export function DayStrip({ days, value, onChange, other, otherOpen = other, onOther, label = "Day", otherLabel = "Another day" }: {
  days: Day[]; value: string | null; onChange: (date: string) => void;
  /** True when a date outside the strip is chosen: "Other" is the pressed toggle. */
  other: boolean; onOther: () => void;
  /** True while the date field is showing, which can be before a date outside the strip is chosen. */
  otherOpen?: boolean; label?: string; otherLabel?: string;
}) {
  const row = useRef<HTMLDivElement>(null);
  const selected = other ? "other" : value;
  useEffect(() => {
    row.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, [selected]);
  return (
    <div ref={row} className="wl-days" role="group" aria-label={label}>
      {days.map((d) => (
        <button key={d.date} type="button" className="wl-day" aria-label={d.label} aria-pressed={!other && d.date === value} onClick={() => onChange(d.date)}>
          <span className="wl-label">{d.weekday}</span>
          <span className="wl-num">{d.day}</span>
        </button>
      ))}
      <button type="button" className="wl-day" aria-label={otherLabel} aria-pressed={other} aria-expanded={otherOpen} onClick={onOther}>
        <span className="wl-label">Other</span>
        <span className="wl-num" aria-hidden="true">…</span>
      </button>
    </div>
  );
}
