import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ConnectionBadge } from "@/components/connection-badge";
import { ThemeToggle } from "@/components/theme-toggle";

/** The bar across the top of every angler screen. It runs the full width; its contents stay on the content column. */
export function AppBar({ title, link }: { title: string; link: { href: string; label: string; icon: LucideIcon } }) {
  const Icon = link.icon;
  return (
    <header className="border-b border-border-subtle bg-surface-1">
      <div className="mx-auto flex h-topbar max-w-md items-center justify-between gap-3 pl-4 pr-1">
        <span className="truncate text-t3">{title}</span>
        <span className="flex items-center gap-1">
          <ConnectionBadge />
          <Link href={link.href} className="inline-flex h-touch items-center gap-2 rounded-sm px-3 text-body font-medium text-fg-secondary transition-colors duration-100 hover:bg-surface-3 hover:text-fg">
            <Icon size={16} aria-hidden /> {link.label}
          </Link>
          <ThemeToggle />
        </span>
      </div>
    </header>
  );
}
