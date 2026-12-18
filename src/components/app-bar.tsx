import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { AskButton } from "@/components/ask/ask-sheet";
import { BottomBars } from "@/components/bottom-bars";
import { StatusLight } from "@/components/status-light";
import { ThemeToggle } from "@/components/theme-toggle";
import { WaypointLogo } from "@/components/waypoint-logo";

/**
 * The bar across the top of every angler screen. In Day and Red light it runs the full width; at Night it is a
 * floating glass pill that stays put as the page scrolls (.wl-topbar, docs/WATERLINE-2.md B2). Its contents stay on the content column.
 *
 * The places (Today, Map, Weather, Log) are the tabs at the foot of the screen (docs/HOME-NAV.md), so the bar keeps the
 * logo, the status light and the theme. Home puts its port and day button where the logo is (#appbar-lead).
 * A screen that is not one of the four places can still pass a way back (`link`, such as "Setups").
 */
/** The Waypoint logo starts the bar on every screen, as a link to Home named "Waypoint, Home" (docs/HOME-H1C.md, 8; DECISIONS, Dec 2026). */
export function AppBar({ link }: { link?: { href: string; label: string; icon: LucideIcon }; current?: "map" | "weather" | "log" }) {
  const back = link && link.href !== "/log" ? link : null;
  const Icon = back?.icon;
  return (
    <>
    <header className="wl-topbar">
      <div className="mx-auto flex h-topbar max-w-md items-center justify-between gap-2 pl-4 pr-1">
        <Link href="/" aria-label="Waypoint, Home" className="appbar-home"><WaypointLogo className="appbar-logo" /></Link>
        <div id="appbar-lead" className="appbar-lead" />
        <span className="flex items-center gap-1">
          <StatusLight />
          {/* Ask Waypoint (docs/ASK-TERN.md, Ways in): the search icon from 1024px; on the phone the round Ask button above the tabs. */}
          <AskButton />
          {back && Icon ? (
            <Link href={back.href} className="appbar-link inline-flex h-touch min-w-touch items-center justify-center gap-2 rounded-md px-3 text-body font-medium text-ink-2 transition-colors duration-fast ease-standard hover:bg-surface-3 hover:text-ink">
              <Icon size={20} strokeWidth={2.5} aria-hidden /> <span className="appbar-word">{back.label}</span>
            </Link>
          ) : null}
          <ThemeToggle />
        </span>
      </div>
    </header>
    <BottomBars />
    </>
  );
}
