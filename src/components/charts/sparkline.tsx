import { lineSegments, scale } from "@/lib/chart-math";

/**
 * A 96 × 28px trend beside a station's reading: the shape of the last 48 hours, nothing more.
 * The line breaks where hours are missing. The latest point is a lume dot; its value is printed
 * beside the sparkline by whoever places it, so the picture never carries a number alone.
 */
export function Sparkline({ points, label, maxGap = 1.5 }: { points: { x: number; y: number | null }[]; /** What it shows, in words, with the latest value. */ label: string; maxGap?: number }) {
  const real = points.filter((p): p is { x: number; y: number } => p.y !== null);
  if (real.length < 2) return null;
  const W = 96, H = 28, pad = 4;
  const ys = real.map((p) => p.y), lo = Math.min(...ys), hi = Math.max(...ys);
  const x = scale([Math.min(...points.map((p) => p.x)), Math.max(...points.map((p) => p.x))], [pad, W - pad]);
  // A flat line sits in the middle, not on the floor.
  const y = hi === lo ? () => H / 2 : scale([lo, hi], [H - pad, pad]);
  const last = real.at(-1)!;
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="shrink-0">
      {lineSegments(points, maxGap).map((s, i) => (s.length > 1
        ? <path key={i} d={`M${s.map((p) => `${x(p.x).toFixed(1)},${y(p.y!).toFixed(1)}`).join("L")}`} fill="none" stroke="var(--ink-2)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        : <circle key={i} cx={x(s[0]!.x)} cy={y(s[0]!.y!)} r="1.5" fill="var(--ink-2)" />))}
      <circle cx={x(last.x)} cy={y(last.y)} r="3" fill="var(--lume)" stroke="var(--lume-edge)" strokeWidth="1" />
    </svg>
  );
}
