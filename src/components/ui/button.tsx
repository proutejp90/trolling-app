import type { ButtonHTMLAttributes } from "react";

const variants = {
  primary: "border-lume-edge bg-lume text-lume-ink",
  secondary: "border-border-strong bg-surface-2 text-ink hover:bg-surface-3",
  ghost: "text-ink-2 hover:bg-surface-3 hover:text-ink",
  danger: "bg-alert-soft text-alert",
} as const;

// Waterline's touch sizes: nothing an angler taps is under 48px.
const sizes = {
  touch: "h-touch px-4 text-ui",
  "touch-lg": "h-touch-lg px-5 text-ui",
} as const;

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
}

export function Button({ variant = "secondary", size = "touch", className = "", type = "button", ...props }: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md border-2 border-transparent transition-colors duration-100 disabled:cursor-not-allowed disabled:border-border disabled:bg-surface-1 disabled:text-ink-3 disabled:shadow-none ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    />
  );
}
