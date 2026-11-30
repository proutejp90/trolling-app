"use client";
import { barPct } from "@/lib/dashboard";

/** A range of depth on a track from the surface to `scale` feet. Used on the dashboard's tiles and on Home's. */
export function DepthBar({ range, scale, tone, label }: { range: { min: number; max: number } | null; scale: number; tone: "viz-4" | "lume" | "viz-1"; label: string }) {
  const at = range ? barPct(range, scale) : null;
  return (
    <div className="dash-depth" role="img" aria-label={label}>
      <span className="dash-depth-track" aria-hidden="true">{at ? <span className="dash-depth-range" style={{ left: `${at.left}%`, width: `${at.width}%`, background: `var(--${tone})` }} /> : null}</span>
      <span className="flex justify-between font-data text-label-sm text-ink-2" aria-hidden="true"><span>0</span><span>{scale} ft</span></span>
    </div>
  );
}

