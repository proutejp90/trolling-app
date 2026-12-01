import Link from "next/link";
import { List, Map as MapIcon, type LucideIcon } from "lucide-react";
import { StatusLight } from "@/components/status-light";
import { ThemeToggle } from "@/components/theme-toggle";
import { FathomWordmark } from "@/components/fathom-logo";

/**
 * The bar across the top of every angler screen. In Day and Red light it runs the full width; at Night it is a
 * floating glass pill that stays put as the page scrolls (.wl-topbar, docs/WATERLINE-2.md B2). Its contents stay on the content column.
 */
/** `logo` shows the Fathom wordmark in place of the title (Home only); its accessible name is still "Fathom". */
export function AppBar({ title, link, logo = false }: { title: string; link: { href: string; label: string; icon: LucideIcon }; logo?: boolean }) {
  const Icon = link.icon;
  return (
    <header className="wl-topbar">
      <div className="mx-auto flex h-topbar max-w-md items-center justify-between gap-3 pl-4 pr-1">
        {logo ? <FathomWordmark className="text-[20px]" /> : <span className="truncate text-ui">{title}</span>}
        <span className="flex items-center gap-1">
          <StatusLight />
          {/* The lake map and its list (docs/PORT-MAP-REPORTS.md, 1). */}
          <Link href="/map" aria-label="Lake map" title="Lake map" className="appbar-icon"><MapIcon size={20} strokeWidth={2.5} aria-hidden /></Link>
          <Link href="/map?view=list" aria-label="Lake list" title="Lake list" className="appbar-icon"><List size={20} strokeWidth={2.5} aria-hidden /></Link>
          <Link href={link.href} className="inline-flex h-touch items-center gap-2 rounded-md px-3 text-body font-medium text-ink-2 transition-colors duration-100 hover:bg-surface-3 hover:text-ink">
            <Icon size={20} strokeWidth={2.5} aria-hidden /> <span className="appbar-word">{link.label}</span>
          </Link>
          <ThemeToggle />
        </span>
      </div>
    </header>
  );
}
