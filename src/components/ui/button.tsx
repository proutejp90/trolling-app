import type { ButtonHTMLAttributes } from "react";
import { PRESS } from "./motion/classes";

// Waterline's Button.
//   primary: lume fill, 56px, full width. One per screen: the step forward.
//   secondary: surface-2 with a border-strong edge, 48px.
//   quiet: lume-text words with no edge, still 48px. For moving to another view.
//   danger: a secondary button whose words are in the alert colour. The words still say what it does.
// Disabled: surface-1, and the label should say what is missing.
const variants = {
  primary: "wl-btn wl-btn-primary",
  secondary: "wl-btn wl-glass-control",
  quiet: "wl-btn wl-btn-ghost",
  danger: "wl-btn wl-glass-control text-alert",
} as const;

// A size sets a taller tap target than the kind's own: 56px, or 72px for the Active trip's big actions.
const sizes = { touch: "", "touch-lg": "min-h-touch-lg", "touch-xl": "min-h-touch-xl text-body" } as const;

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
}

export function Button({ variant = "secondary", size = "touch", className = "", type = "button", ...props }: ButtonProps) {
  return <button type={type} className={`${PRESS} ${variants[variant]} ${sizes[size]} ${className}`} {...props} />;
}
