"use client";

import { ChevronRight } from "lucide-react";
import { useId, type ReactNode } from "react";
import { Disclosure } from "./motion";

/**
 * An addition to Waterline: a Panel whose header strip is a button. Closed, the header still
 * answers the glance, because its summary line carries the section's key reading. The summary
 * wraps and is never cut off. Whoever renders it holds the open state, so a screen can open or
 * close every section at once and remember them.
 */
export function Collapsible({ title, summary, aside, open, onToggle, children, level = "h2" }: {
  title: string; summary?: ReactNode; /** A small picture between the words and the chevron. Decorative only: the summary says what it shows. */ aside?: ReactNode; open: boolean; onToggle: () => void; children: ReactNode; level?: "h2" | "h3";
}) {
  const body = useId();
  const Heading = level;
  return (
    <section className="wl-panel wl-glass-panel min-w-0 max-w-full">
      <Heading className="m-0">
        <button type="button" className="wl-collapse-head" aria-expanded={open} aria-controls={body} onClick={onToggle}>
          <span className="min-w-0 flex-1">
            <span className="block text-title-2 text-ink">{title}</span>
            {summary ? <span className="block text-small font-normal text-ink-2">{summary}</span> : null}
          </span>
          {aside}
          <span className="wl-chev-wrap wl-glass-control shrink-0"><ChevronRight size={20} strokeWidth={2.5} aria-hidden="true" className="chev text-ink-3" /></span>
        </button>
      </Heading>
      <Disclosure open={open} keep id={body}><div className="min-w-0 border-t border-border">{children}</div></Disclosure>
    </section>
  );
}
