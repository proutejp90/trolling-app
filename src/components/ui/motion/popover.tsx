"use client";
/**
 * Menu, popover and select (docs/MOTION-SPEC.md, section 3): fade and scale from --scale-enter at the trigger over
 * --motion-base; out with a quicker fade over --motion-fast. Escape and a tap anywhere else close it, and Escape
 * gives focus back to the trigger.
 */
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { useDisclosure } from "./disclosure";

export function usePopover(): { open: boolean; setOpen: (o: boolean) => void; root: RefObject<HTMLDivElement | null>; trigger: RefObject<HTMLButtonElement | null>; mounted: boolean; shown: boolean } {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const { mounted, shown } = useDisclosure(open, "fast");
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); trigger.current?.focus(); } };
    const onDown = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onDown); };
  }, [open]);
  return { open, setOpen, root, trigger, mounted, shown };
}

/** The panel. `origin` is the corner nearest the trigger, which the scale grows from. */
export function PopoverPanel({ shown, children, className = "", origin = "top right", ...rest }: { shown: boolean; children: ReactNode; className?: string; origin?: string } & React.HTMLAttributes<HTMLDivElement>) {
  return <div className={`m-pop ${className}`} data-open={shown ? "" : undefined} style={{ ["--m-origin" as string]: origin, zIndex: "var(--z-menu)", ...(rest.style ?? {}) }} {...rest}>{children}</div>;
}
