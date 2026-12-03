import type { LucideIcon } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";

// Waterline's Chip: a small tag in capitals, in the data face. Three kinds:
//   status: a soft fill with a word, and an icon when it names a state;
//   source: an outline with a dot, saying where a number came from;
//   evidence tag: a 48px button around a chip (TagButton below).
const tones = { neutral: "", lume: "wl-chip-lume", ember: "wl-chip-ember", sonar: "wl-chip-sonar", warn: "wl-chip-warn", alert: "wl-chip-alert" } as const;
const dots = { neutral: "var(--ink-3)", lume: "var(--lume-text)", ember: "var(--ember)", sonar: "var(--sonar)", warn: "var(--warn)", alert: "var(--alert)" } as const;

export type ChipTone = keyof typeof tones;

/** Every chip carries a word. A status chip also takes a 14px icon, so nothing depends on colour, least of all in Red light. */
export function Chip({ tone = "neutral", kind = "status", icon: Icon, children }: { tone?: ChipTone; kind?: "status" | "source"; icon?: LucideIcon; children: ReactNode }) {
  if (kind === "source") {
    return (
      <span className="wl-chip wl-chip-outline wl-glass-control">
        <span aria-hidden="true" className="dot" style={{ color: dots[tone] }} />
        {children}
      </span>
    );
  }
  return (
    <span className={`wl-chip ${tones[tone] || "wl-glass-control"}`}>
      {Icon ? <Icon size={14} strokeWidth={2.5} aria-hidden="true" /> : null}
      {children}
    </span>
  );
}

/** A row of chips that wraps. */
export function ChipRow({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <span className={`wl-chiprow ${className}`}>{children}</span>;
}

/** The evidence tag: the one chip that is a button. 48px tall for the thumb; the chip inside stays small. */
export function TagButton({ tone = "neutral", children, className = "", ...props }: { tone?: ChipTone } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className={`wl-chip-btn ${className}`} {...props}>
      <Chip tone={tone}>{children}</Chip>
    </button>
  );
}

/** Evidence tags. The word always shows; colour is never the only signal. */
export const EVIDENCE_TAGS = {
  science: { label: "Science", tone: "sonar" },
  reports: { label: "Reports", tone: "warn" },
  lore: { label: "Experience", tone: "neutral" },
  // Ember means "this is yours" (docs/WATERLINE-2.md, B3). This chip is the one place ember-soft is a background.
  your_log: { label: "Your log", tone: "ember" },
} as const satisfies Record<string, { label: string; tone: ChipTone }>;

/** Confidence, always with its word and an icon. Waterline has no green: high confidence is a lume chip. */
export const CONFIDENCE = {
  high: { label: "High confidence", tone: "lume" },
  medium: { label: "Medium confidence", tone: "warn" },
  // Amber, not the red of a Small Craft Advisory (docs/MOBILE-POLISH.md, 6); its icon and word set it apart from Medium.
  low: { label: "Low confidence", tone: "warn" },
} as const satisfies Record<string, { label: string; tone: ChipTone }>;
