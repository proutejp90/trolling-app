"use client";
/**
 * One reminder per trip when the boat comes within `border_notice_miles` of the Ontario line or a state line
 * (docs/LAKES-WALLEYE-SPEC.md, 9). It says the line is near and links to the agency. It states no limit or rule,
 * and it shows nothing without location or on a lake that has no line.
 */
import { useEffect, useState, type RefObject } from "react";
import { borderNotice, lineNear, type Point } from "@/lib/border";
import type { Side } from "@/lib/border-lines";
import { usePortLimits } from "@/lib/use-limits";

const CHECK_MS = 10_000;
const key = (tripId: string) => `border-notice:${tripId}`;
const read = (tripId: string): { side: Side; done: boolean } | null => {
  try { return JSON.parse(localStorage.getItem(key(tripId)) ?? "null"); } catch { return null; }
};
const write = (tripId: string, v: { side: Side; done: boolean }) => { try { localStorage.setItem(key(tripId), JSON.stringify(v)); } catch { /* private mode: the reminder may show again */ } };

export function BorderReminder({ port, tripId, position }: { port: string; tripId: string; position: RefObject<{ where: Point } | null> }) {
  const border = usePortLimits(port)?.border ?? null;
  const [said, setSaid] = useState<{ side: Side; done: boolean } | null>(null);
  useEffect(() => { setSaid(read(tripId)); }, [tripId]);
  useEffect(() => {
    if (!border) return;
    const check = () => {
      // Once a trip has had its reminder, it gets no second one, for this line or another.
      if (read(tripId)) return;
      const where = position.current?.where;
      const side = where ? lineNear(where, border.miles) : null;
      if (!side) return;
      const next = { side, done: false };
      write(tripId, next); setSaid(next);
    };
    check();
    const id = setInterval(check, CHECK_MS);
    return () => clearInterval(id);
  }, [border, tripId, position]);
  if (!border || !said || said.done) return null;
  const url = border.links[said.side.code];
  return (
    <div className="wl-panel lg-border-note" role="status" data-border-notice={said.side.code}>
      <p className="m-0 text-ink">{borderNotice(said.side)}</p>
      <div className="lg-border-actions">
        {url ? <a href={url} target="_blank" rel="noreferrer" className="wl-btn wl-btn-ghost px-0 text-ink underline underline-offset-2">Check current limits</a> : null}
        <button type="button" className="wl-btn wl-btn-ghost" onClick={() => { const next = { ...said, done: true }; write(tripId, next); setSaid(next); }}>Got it</button>
      </div>
    </div>
  );
}
