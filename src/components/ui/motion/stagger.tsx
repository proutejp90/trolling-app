"use client";
/**
 * List entrance (docs/MOTION-SPEC.md, section 3): the first five items fade in and rise --shift-1, --stagger apart;
 * the rest appear with the fifth. `play` false shows the list at once (a recap reopened, a list already seen).
 */
import { createElement, type ElementType, type ReactNode } from "react";

export function Stagger({ as = "ul", play = true, className = "", children, ...rest }: { as?: ElementType; play?: boolean; className?: string; children: ReactNode } & Record<string, unknown>) {
  return createElement(as, { ...rest, className: `${play ? "m-stagger " : ""}${className}`.trim() }, children);
}
