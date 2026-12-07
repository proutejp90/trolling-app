"use client";
/**
 * A 56px list row on Home (docs/HOME-H1C.md, 6): an icon tile in column 1, the title and a one-line summary in
 * columns 2 to 5, a chevron in column 6. A row that opens in place has a down chevron that turns up when open;
 * a row that goes to another screen has a right chevron.
 */
import Link from "next/link";
import { ChevronDown, ChevronRight, ExternalLink, Ship } from "lucide-react";
import { useId, type ReactNode } from "react";
import { Disclosure } from "@/components/ui/motion";

function Words({ icon, title, summary }: { icon?: ReactNode; title: string; summary?: ReactNode }) {
  return (
    <>
      {icon ? <span className="h1c-tile" aria-hidden="true">{icon}</span> : null}
      <span className="h1c-row-words">
        <span className="h1c-row-title">{title}</span>
        {summary ? <span className="h1c-row-sub">{summary}</span> : null}
      </span>
    </>
  );
}

/** Opens its body in place, under the row. Whoever renders it holds the open state. */
export function OpenRow({ icon, title, summary, open, onToggle, children, id, data }: {
  icon?: ReactNode; title: string; summary?: ReactNode; open: boolean; onToggle: () => void; children: ReactNode; id?: string; data?: string;
}) {
  const body = useId();
  return (
    <div className="h1c-item" id={id} data-row={data}>
      <h2 className="m-0">
        <button type="button" className={`h1c-row ${icon ? "" : "h1c-row-plain"}`} aria-expanded={open} aria-controls={body} onClick={onToggle}>
          <Words icon={icon} title={title} summary={summary} />
          <ChevronDown aria-hidden="true" size={20} strokeWidth={2.5} className={`h1c-chev m-chev ${open ? "rotate-180" : ""}`} data-chevron="down" />
        </button>
      </h2>
      <Disclosure open={open} keep id={body}><div className="h1c-row-body">{children}</div></Disclosure>
    </div>
  );
}

/** Goes to another screen. */
export function LinkRow({ icon, title, summary, href, data }: { icon?: ReactNode; title: string; summary?: ReactNode; href: string; data?: string }) {
  return (
    <div className="h1c-item" data-row={data}>
      <Link href={href} className="h1c-row">
        <Words icon={icon} title={title} summary={summary} />
        <ChevronRight aria-hidden="true" size={20} strokeWidth={2.5} className="h1c-chev" data-chevron="right" />
      </Link>
    </div>
  );
}

/** A row that opens another site in a new tab, such as an agency's own page. */
export function OutRow({ icon, title, summary, href, data }: { icon?: ReactNode; title: string; summary?: ReactNode; href: string; data?: string }) {
  return (
    <div className="h1c-item" data-row={data}>
      <a href={href} target="_blank" rel="noreferrer" className="h1c-row">
        <Words icon={icon} title={title} summary={summary} />
        <ExternalLink aria-hidden="true" size={20} strokeWidth={2.5} className="h1c-chev" />
      </a>
    </div>
  );
}

/** A 36px section label outside a card, with an optional action on the right. */
export function SectionLabel({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return <div className="h1c-label"><span className="wl-label">{children}</span>{action}</div>;
}

/** Go deeper's My boat row: the rods and setups the spread is built from, on its own screen, any day. */
export function BoatRow({ summary }: { summary: string }) {
  return <LinkRow icon={<Ship size={20} strokeWidth={2.5} />} title="My boat" summary={summary} href="/boat" data="boat" />;
}

/** Go deeper with only the My boat row, for Home before there is a setup to go deeper into. */
export function GoDeeperBoat({ summary }: { summary: string }) {
  return (
    <section aria-label="Go deeper" className="h1c-section" data-go-deeper>
      <SectionLabel>Go deeper</SectionLabel>
      <div className="wl-panel wl-glass-panel h1c-list"><BoatRow summary={summary} /></div>
    </section>
  );
}
