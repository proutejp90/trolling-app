import { PRESS } from "./motion/classes";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

/** A list of rows inside a panel, divided by hairlines and never boxed one by one. */
/** `stagger`: the list entrance pattern, the first five rows fading in and rising, --stagger apart (docs/MOTION-SPEC.md). */
export function List({ children, label, stagger = false }: { children: ReactNode; label?: string; stagger?: boolean }) {
  return <ul className={`wl-list${stagger ? " m-stagger" : ""}`} aria-label={label}>{children}</ul>;
}

/**
 * Waterline's ListRow: a ranked finish, a station, a log entry. Rank, a 44px lead tile (a lure
 * picture), a title with up to three chips, a sub-line, and a trailing value. Titles wrap; nothing
 * is cut off with an ellipsis. A row that opens something is one full-width button with a chevron.
 */
export function ListRow({ rank, lead, title, chips, sub, trail, onOpen, openLabel }: {
  rank?: number | string; lead?: ReactNode; title: ReactNode; chips?: ReactNode; sub?: ReactNode; trail?: ReactNode;
  onOpen?: () => void; openLabel?: string;
}) {
  const body = (
    <>
      {rank !== undefined ? <span className="wl-rank">{rank}</span> : null}
      {lead ? <span className="wl-row-lead">{lead}</span> : null}
      <span className="wl-row-main">
        <span className="wl-row-title">{title}{chips}</span>
        {sub ? <span className="wl-row-sub block">{sub}</span> : null}
      </span>
      {trail ? <span className="wl-row-trail">{trail}</span> : null}
      {onOpen ? <ChevronRight size={20} strokeWidth={2.5} aria-hidden="true" className="shrink-0 text-ink-3" /> : null}
    </>
  );
  if (onOpen) {
    return <li className="wl-row-item"><button type="button" onClick={onOpen} aria-label={openLabel} className={`${PRESS} wl-row w-full text-left`}>{body}</button></li>;
  }
  return <li className="wl-row">{body}</li>;
}

/** A trailing data value with its unit, for a ListRow: the main reading of a station. */
export function TrailValue({ value, unit, sub }: { value: string | number; unit?: string; sub?: ReactNode }) {
  return (
    <>
      <span className="wl-num text-data-sm">{value}</span>
      {unit ? <span className="wl-unit">{unit}</span> : null}
      {sub ? <span className="wl-row-sub block">{sub}</span> : null}
    </>
  );
}
