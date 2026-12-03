"use client";
/**
 * Menu, popover and select (docs/MOTION-SPEC.md, section 3): fade and scale from --scale-enter at the trigger over
 * --motion-base; out with a quicker fade over --motion-fast. Escape and a tap anywhere else close it, and Escape
 * gives focus back to the trigger.
 */
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { useDisclosure } from "./disclosure";

export function usePopover({ closeOnScroll = false }: { closeOnScroll?: boolean } = {}): { open: boolean; setOpen: (o: boolean) => void; root: RefObject<HTMLDivElement | null>; trigger: RefObject<HTMLButtonElement | null>; mounted: boolean; shown: boolean } {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const { mounted, shown } = useDisclosure(open, "fast");
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); trigger.current?.focus(); } };
    // An outside tap closes it, and with closeOnScroll so does scrolling the page (the settings menu, docs/MOBILE-POLISH.md,
    // 9; the log's More menu stays open so its last items can be scrolled to). Touch is listened for too: some phone
    // browsers send no pointer event for a tap on a plain area of the page.
    const onDown = (e: Event) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    // A real scroll, not the few pixels focus or a late layout can move the page.
    const from = window.scrollY;
    const onScroll = () => { if (Math.abs(window.scrollY - from) > 24) setOpen(false); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("touchstart", onDown, { passive: true });
    if (closeOnScroll) window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      document.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("touchstart", onDown); window.removeEventListener("scroll", onScroll);
    };
  }, [open, closeOnScroll]);
  return { open, setOpen, root, trigger, mounted, shown };
}

/** The panel. `origin` is the corner nearest the trigger, which the scale grows from. */
export function PopoverPanel({ shown, children, className = "", origin = "top right", ...rest }: { shown: boolean; children: ReactNode; className?: string; origin?: string } & React.HTMLAttributes<HTMLDivElement>) {
  return <div className={`m-pop ${className}`} data-open={shown ? "" : undefined} style={{ ["--m-origin" as string]: origin, zIndex: "var(--z-menu)", ...(rest.style ?? {}) }} {...rest}>{children}</div>;
}
