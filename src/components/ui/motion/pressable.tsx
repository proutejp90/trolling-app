"use client";
/**
 * Press feedback (docs/MOTION-SPEC.md, section 3, Press): on pointer down the control scales to --scale-press and
 * darkens one surface step over --motion-fast; on release it returns over --motion-base. The action fires on
 * release, as a click always does, without waiting for the animation. Button, Choice and tappable cards use it.
 */
import { createElement, type ElementType, type ComponentPropsWithoutRef } from "react";

import { PRESS } from "./classes";

export { PRESS };

type Props<T extends ElementType> = { as?: T; className?: string } & Omit<ComponentPropsWithoutRef<T>, "as" | "className">;
export function Pressable<T extends ElementType = "button">({ as, className = "", ...props }: Props<T>) {
  const tag = (as ?? "button") as ElementType;
  return createElement(tag, { ...(tag === "button" ? { type: "button" } : {}), ...props, className: `${PRESS} ${className}`.trim() });
}
