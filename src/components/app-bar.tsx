import Link from "next/link";
import { CloudSun, Map as MapIcon, type LucideIcon } from "lucide-react";
import { AskButton, AskPill } from "@/components/ask/ask-sheet";
import { StatusLight } from "@/components/status-light";
import { ThemeToggle } from "@/components/theme-toggle";
import { WaypointLogo } from "@/components/waypoint-logo";

/**
 * The bar across the top of every angler screen. In Day and Red light it runs the full width; at Night it is a
 * floating glass pill that stays put as the page scrolls (.wl-topbar, docs/WATERLINE-2.md B2). Its contents stay on the content column.
 */
/** The Waypoint logo starts the bar on every screen, as a link to Home named "Waypoint, Home" (docs/HOME-H1C.md, 8; DECISIONS, Dec 2026). */
/** `current` puts the soft ring on the icon of the screen you are on (docs/WEATHER-RADAR.md, 1). */
export function AppBar({ link, current }: { link: { href: string; label: string; icon: LucideIcon }; current?: "map" | "weather" | "log" }) {
  const Icon = link.icon;
  return (
    <>
    <header className="wl-topbar">
      <div className="mx-auto flex h-topbar max-w-md items-center justify-between gap-2 pl-4 pr-1">
        <Link href="/" aria-label="Waypoint, Home" className="appbar-home"><WaypointLogo className="appbar-logo" /></Link>
        <span className="flex items-center gap-1">
          <StatusLight />
          {/* Ask Waypoint (docs/ASK-TERN.md, Ways in): the search icon from 1024px; on the phone the Ask Waypoint button at the
              foot of the screen is the way in. Weather took the Lake list's place; the map keeps its List tab. */}
          <AskButton />
          <Link href="/map" aria-label="Lake map" title="Lake map" className="appbar-icon" aria-current={current === "map" ? "page" : undefined}><MapIcon size={20} strokeWidth={2.5} aria-hidden /></Link>
          <Link href="/weather" aria-label="Weather" title="Weather" className="appbar-icon appbar-weather" aria-current={current === "weather" ? "page" : undefined}><CloudSun size={20} strokeWidth={2.5} aria-hidden /></Link>
          <Link href={link.href} aria-current={current === "log" && link.href === "/log" ? "page" : undefined} className="appbar-link inline-flex h-touch min-w-touch items-center justify-center gap-2 rounded-md px-3 text-body font-medium text-ink-2 transition-colors duration-fast ease-standard hover:bg-surface-3 hover:text-ink">
            <Icon size={20} strokeWidth={2.5} aria-hidden /> <span className="appbar-word">{link.label}</span>
          </Link>
          <ThemeToggle />
        </span>
      </div>
    </header>
    <AskPill />
    </>
  );
}
