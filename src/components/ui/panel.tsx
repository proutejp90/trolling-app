import type { ReactNode } from "react";

/** Waterline's Panel: the bezel. A rounded face on surface-2 with a hairline edge and no shadow. It groups one thing. At Night it is glass (docs/WATERLINE-2.md). */
export function Panel({ children, className = "", id }: { children: ReactNode; className?: string; id?: string }) {
  return <section id={id} className={`wl-panel wl-glass-panel scroll-mt-2 ${className}`}>{children}</section>;
}

/** The 48px strip at the top of a panel: its title on the left, a chip or status on the right. */
export function PanelHeader({ title, right, level = "h3" }: { title: string; right?: ReactNode; level?: "h2" | "h3" }) {
  const Heading = level;
  return (
    <header className="wl-panel-head">
      <Heading className="wl-panel-title">{title}</Heading>
      {right}
    </header>
  );
}

/** A panel's padded body, for anything that is not a field grid or a list. */
export function PanelBody({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`wl-panel-body ${className}`}>{children}</div>;
}

/** The muted panel, on surface-1 with no edge: fine print such as Good to know. */
export function MutedPanel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`wl-panel wl-panel-muted wl-panel-body wl-glass-inner ${className}`}>{children}</div>;
}

/** A zone: a labelled group of panels. The label is a real heading, so screen readers can jump between zones. */
export function Zone({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="wl-label">{label}</h2>
      {children}
    </section>
  );
}
