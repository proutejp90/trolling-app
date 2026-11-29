import type { ReactNode } from "react";

/**
 * Waterline's DataField: one labelled number. The label sits above in capitals, the numeral is
 * in the data face with tabular figures, and its unit follows it. A missing value shows a dash,
 * with a sub-line that says why. The caller passes numbers already rounded.
 */
export function DataField({ label, value, unit, sub, size = "md", children }: {
  label: string; value: string | number | null; unit?: string; sub?: ReactNode; size?: "xl" | "lg" | "md" | "sm";
  /** A chip under the value, for one that needs a warning: colour never carries the meaning alone. */
  children?: ReactNode;
}) {
  return (
    <div className="wl-field">
      <span className="wl-label">{label}</span>
      <span className={`wl-field-value ${size} wl-num`}>
        {value === null || value === "" ? "—" : value}
        {unit && value !== null && value !== "" ? <span className="wl-unit">{unit}</span> : null}
      </span>
      {sub ? <span className="wl-field-sub">{sub}</span> : null}
      {children ? <span className="mt-1 block">{children}</span> : null}
    </div>
  );
}

/** A grid of fields divided by hairlines, two to four across. Under 360px they stack. */
export function FieldGrid({ cols = 2, children, className = "" }: { cols?: 2 | 3 | 4; children: ReactNode; className?: string }) {
  return <div className={`wl-fields wl-fields-stack ${className}`} style={{ ["--cols" as string]: cols }}>{children}</div>;
}
