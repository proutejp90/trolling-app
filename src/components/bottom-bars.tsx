"use client";
/**
 * The foot of every angler screen (docs/HOME-NAV.md): four tabs for the places (Today, Map, Weather, Log), the action
 * bar above them, and Ask Waypoint as a round button above that. The action bar holds Start a trip on Home (the button
 * moves in from the page through #bottom-action) and, while a trip is on, the trip bar on every other screen.
 *
 * Screens that own the foot of the page (the trip, first-time setup) hide all of it, as they hid the Ask pill.
 */
import { CloudSun, House, Map as MapIcon, NotebookPen, Sparkles, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { askPillHidden, onAskPill, openAsk } from "@/lib/ask";
import { storedUser } from "@/lib/supabase";
import { tabFor, tripBarLine, type Tab } from "@/lib/bottom-bars";
import type { TripState } from "@/lib/trip";

const TABS: { key: Tab; href: string; label: string; icon: LucideIcon }[] = [
  { key: "today", href: "/", label: "Today", icon: House },
  { key: "map", href: "/map", label: "Map", icon: MapIcon },
  { key: "weather", href: "/weather", label: "Weather", icon: CloudSun },
  { key: "log", href: "/log", label: "Log", icon: NotebookPen },
];

/** The trip on this phone, read once when the bars mount: the log store is the trip screen's own, read only. */
function useTrip(): TripState | null {
  const [trip, setTrip] = useState<TripState | null>(null);
  useEffect(() => {
    const user = storedUser();
    if (!user) return;
    let live = true;
    void import("@/lib/log-store").then(({ loadLog }) => loadLog(user.id)).then((s) => { if (live) setTrip(s.trip && !s.trip.ended_at ? s.trip : null); }).catch(() => undefined);
    return () => { live = false; };
  }, []);
  return trip;
}

/** The minute, so the trip bar's time moves on while it is in view. */
function useNow(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { if (!on) return; const t = window.setInterval(() => setNow(Date.now()), 30_000); return () => window.clearInterval(t); }, [on]);
  return now;
}

export function BottomBars() {
  const path = usePathname() ?? "/";
  const [mounted, setMounted] = useState(false);
  const [hidden, setHidden] = useState(false);
  useEffect(() => { setMounted(true); const sync = () => setHidden(askPillHidden()); sync(); return onAskPill(sync); }, []);
  const trip = useTrip();
  const onTrip = Boolean(trip) && path !== "/log";
  const now = useNow(onTrip);
  const box = useRef<HTMLDivElement>(null);
  // The page keeps room under its last card for whatever the foot holds; the height changes with the action bar.
  useEffect(() => {
    const el = document.documentElement;
    if (hidden || !mounted || !box.current) { delete el.dataset.barsOn; el.style.removeProperty("--bottom-bars-h"); return; }
    el.dataset.barsOn = "";
    const set = () => el.style.setProperty("--bottom-bars-h", `${box.current?.offsetHeight ?? 0}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(box.current);
    return () => { ro.disconnect(); delete el.dataset.barsOn; el.style.removeProperty("--bottom-bars-h"); };
  }, [hidden, mounted]);
  if (!mounted || hidden) return null;
  const current = tabFor(path);
  const line = trip ? tripBarLine(trip, now) : null;
  // On the body, so a page transition's transform can't become the bars' containing block.
  return createPortal(
    <div className="bottom-bars" ref={box} data-bottom-bars data-trip-on={onTrip ? "" : undefined}>
      <div className="bottom-ask-row">
        <button type="button" className="bottom-ask" aria-haspopup="dialog" aria-label="Ask Waypoint" title="Ask Waypoint" onClick={() => openAsk()} data-ask-button>
          <Sparkles size={24} strokeWidth={2.5} aria-hidden />
        </button>
      </div>
      {onTrip && line ? (
        <div className="bottom-action">
          <div className="bottom-trip wl-glass-panel" data-trip-bar>
            <span className="wl-ember-dot bottom-trip-dot" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold text-ink">{line.title}</span>
              <span className="block truncate text-small text-ink-2">{line.sub}</span>
            </span>
            <Link href="/log" className="wl-btn wl-glass-control bottom-trip-open">Open trip</Link>
          </div>
        </div>
      ) : (
        // Home moves its Start a trip button in here; empty on the other screens.
        <div className="bottom-action" id="bottom-action" data-bottom-action />
      )}
      <nav className="bottom-nav" aria-label="Main">
        {TABS.map((t) => {
          const Icon = t.icon, on = current === t.key;
          return (
            <Link key={t.key} href={t.href} className="bottom-tab" aria-current={on ? "page" : undefined} data-tab={t.key}>
              <Icon size={24} strokeWidth={on ? 2.5 : 2} aria-hidden />
              <span>{t.label}</span>
              {t.key === "log" && trip ? <span className="wl-ember-dot bottom-tab-dot" aria-hidden="true" /> : null}
              {t.key === "log" && trip ? <span className="sr-only">, a trip is on</span> : null}
            </Link>
          );
        })}
      </nav>
    </div>,
    document.body,
  );
}
