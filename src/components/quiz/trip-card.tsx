"use client";
/**
 * The trip card (docs/HOME-H1C.md, 2): where and when as one 56px row that opens the port and day sheet, then
 * the fish. Ember marks only what's the angler's own: the home port's pin and tag.
 */
import { ChevronRight, MapPin } from "lucide-react";
import type { ReactNode } from "react";
import { Sheet } from "@/components/ui/motion";

export function TripCard({ port, lake = null, lakeChip = null, home, dateLine, stale, open, onOpen, onClose, sheet, fish }: {
  port: string; /** The port's lake, named only when more than one lake has a port. */ lake?: string | null;
  /** The lake chip (docs/LAKE-DRAWER.md, 1): above the port, in place of the lake line. */ lakeChip?: ReactNode; home: boolean; dateLine: string; stale: boolean; open: boolean; onOpen: () => void; onClose: () => void; sheet: ReactNode; fish: ReactNode;
}) {
  return (
    <section className="wl-panel wl-glass-panel h1c-trip" aria-label="Your trip" data-trip-card>
      {lakeChip ? <div className="ld-chip-row">{lakeChip}</div> : null}
      <button type="button" className="h1c-trip-row" aria-haspopup="dialog" aria-expanded={open} onClick={onOpen} data-port-button>
        <span className={`h1c-tile ${home ? "h1c-tile-ember" : "h1c-tile-sonar"}`} aria-hidden="true" data-pin={home ? "home" : "other"}><MapPin size={20} strokeWidth={2.5} /></span>
        <span className="h1c-row-words">
          <span className="h1c-trip-name">
            <span className="h1c-trip-port" data-port-name>{port}</span>
            {home ? <span className="h1c-home-tag" data-home-tag>Home port</span> : null}
          </span>
          {lake && !lakeChip ? <span className="pp-lake-line" data-lake-line>{lake}</span> : null}
          <span className="h1c-row-sub" data-fresh={stale ? "stale" : "fresh"} data-date-line>{dateLine}</span>
        </span>
        <ChevronRight aria-hidden="true" size={20} strokeWidth={2.5} className="h1c-chev" />
        <span className="sr-only">. Change port or day</span>
      </button>
      <div className="h1c-trip-fish">{fish}</div>
      <Sheet open={open} onClose={onClose} className="lg-sheet" aria-label="Port and day">
        <div className="lg-sheet-in h1c-trip-sheet" data-trip-sheet>
          <div className="lg-sheet-top" data-sheet-handle><span className="lg-grab" aria-hidden="true" /></div>
          <h2 className="text-title-3 m-0">Port and day</h2>
          {sheet}
          <button type="button" className="wl-btn wl-glass-control" onClick={onClose}>Done</button>
        </div>
      </Sheet>
    </section>
  );
}
