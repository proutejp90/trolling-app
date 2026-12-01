"use client";
/**
 * The disclosure pattern (docs/MOTION-SPEC.md, section 3): height opens with grid-template-rows 0fr to 1fr over
 * --motion-slow and the content fades in after 50ms; closing fades the content over --motion-fast and closes the
 * height over --motion-base, then the content leaves the page. Closed content is never rendered, or is `hidden`,
 * so nothing closed can be read or tabbed to. Under reduced motion the height change is instant.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { motionMs, reducedNow } from "./prefs";

/**
 * Whether the content is on the page (`mounted`) and drawn open (`shown`). Opening mounts it in the same render, so
 * a field that opens is there at once; it is drawn open a frame later, so the height can grow. Closing keeps it on the
 * page for the length of the close, then it leaves.
 */
export function useDisclosure(open: boolean, close: "height-close" | "fast" = "height-close"): { mounted: boolean; shown: boolean } {
  const [closing, setClosing] = useState(false);
  const [shown, setShown] = useState(open);
  const was = useRef(open);
  useEffect(() => {
    if (open) {
      was.current = true;
      setClosing(false);
      let inner = 0;
      const outer = requestAnimationFrame(() => { inner = requestAnimationFrame(() => setShown(true)); });
      return () => { cancelAnimationFrame(outer); cancelAnimationFrame(inner); };
    }
    setShown(false);
    if (!was.current) return;
    was.current = false;
    const ms = reducedNow() ? 0 : Math.max(motionMs(close), motionMs("fast"));
    if (!ms) return;
    setClosing(true);
    const t = setTimeout(() => setClosing(false), ms);
    return () => clearTimeout(t);
  }, [open, close]);
  return { mounted: open || closing, shown: open && shown };
}

/**
 * The wrapper. `keep` keeps the children on the page while closed, with `hidden` (for content the screen holds state
 * in, such as a collapsible panel's body); otherwise they are rendered only while open or closing.
 */
export function Disclosure({ open, children, id, className = "", keep = false }: { open: boolean; children: ReactNode; id?: string; className?: string; keep?: boolean }) {
  const { mounted, shown } = useDisclosure(open);
  if (!mounted && !keep) return null;
  return (
    // While it closes, what is fading out takes no taps or focus and is not read out.
    <div id={id} className={`m-disclosure ${className}`} data-open={shown ? "" : undefined} hidden={!mounted} inert={(mounted && !open) || undefined} aria-hidden={(mounted && !open) || undefined}>
      <div className="m-disclosure-inner">{children}</div>
    </div>
  );
}

/** The last value that was not null, so a closing disclosure or banner keeps its words while it closes. */
export function useKept<T>(value: T | null | undefined): T | null {
  const kept = useRef<T | null>(value ?? null);
  if (value !== null && value !== undefined) kept.current = value;
  return kept.current;
}

/**
 * A banner at the top of a screen (offline, stale data, a notice): the height opens over --motion-slow and closes over
 * --motion-base, keeping its words while it closes.
 */
export function Banner({ message, render }: { message: string | null | undefined; render: (message: string) => ReactNode }) {
  const kept = useKept(message);
  return <Disclosure open={Boolean(message)}>{kept ? render(kept) : null}</Disclosure>;
}
