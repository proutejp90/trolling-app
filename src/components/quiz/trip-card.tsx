"use client";
/**
 * The trip card (docs/HOME-H1C.md, 2): where and when as one 56px row that opens the port and day sheet, then
 * the fish. Ember marks only what's the angler's own: the home port's pin and tag.
 */
import { ChevronRight, MapPin } from "lucide-react";
import type { ReactNode } from "react";
import { Sheet } from "@/components/ui/motion";

export function TripCard({ port, lake = null, home, dateLine, stale, open, onOpen, onClose, sheet, fish }: {
  port: string; /** The port's lake, named only when more than one lake has a port: plain words on the date line (docs/LAKE-DRAWER.md, revised). */ lake?: string | null; home: boolean; dateLine: string; stale: boolean; open: boolean; onOpen: () => void; onClose: () => void; sheet: ReactNode; fish: ReactNode;
}) {
  return (
    <section className="wl-panel wl-glass-panel h1c-trip" aria-label="Your trip" data-trip-card>
      <button type="button" className="h1c-trip-row" aria-haspopup="dialog" aria-expanded={open} onClick={onOpen} data-port-button>
        <span className={`h1c-tile ${home ? "h1c-tile-ember" : "h1c-tile-sonar"}`} aria-hidden="true" data-pin={home ? "home" : "other"}><MapPin size={20} strokeWidth={2.5} /></span>
        <span className="h1c-row-words">
          <span className="h1c-trip-name">
            <span className="h1c-trip-port" data-port-name>{port}</span>
            {home ? <span className="h1c-home-tag" data-home-tag>Home port</span> : null}
          </span>
          <span className="h1c-row-sub" data-fresh={stale ? "stale" : "fresh"} data-date-line>{lake ? <span data-lake-line>{lake}</span> : null}{lake ? " · " : ""}{dateLine}</span>
        </span>
        <ChevronRight aria-hidden="true" size={20} strokeWidth={2.5} className="h1c-chev" />
        <span className="sr-only">. Change port or day</span>
      </button>
      <div className="h1c-trip-fish">{fish}</div>
      <Sheet open={open} onClose={onClose} className="lg-sheet" aria-label="Port and day">
        <div className="lg-sheet-in h1c-trip-sheet" data-trip-sheet>
          <div className="lg-sheet-top" data-sheet-handle><span className="lg-grab" aria-hidden="true" /></div>
          {/* Done at the top (docs/PORT-PICKER-CALM.md): the first thing the sheet focuses, so no keyboard opens with it. */}
          <div className="h1c-sheet-head">
            <h2 className="text-title-3 m-0">Port and day</h2>
            <button type="button" className="home-link h1c-sheet-done" onClick={onClose} data-sheet-done>Done</button>
          </div>
          {sheet}
        </div>
      </Sheet>
    </section>
  );
}
