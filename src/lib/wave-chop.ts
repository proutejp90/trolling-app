/**
 * Short, steep waves, described (docs/LAKES-WALLEYE-SPEC.md, section 8). A wave is steep when its height in feet is
 * more than half its period in seconds. The line says what the wave is and why it is named; it never rates the day
 * (docs/BUILD-SPEC.md: no go or no-go advice). `minFt` is the port's `steep_wave_min_ft`.
 */
export const isSteep = (heightFt: number, periodS: number | null | undefined): boolean => periodS != null && periodS > 0 && heightFt > periodS / 2;

const n = (v: number) => String(Math.round(v * 10) / 10);

export function chopLine(heightFt: number, periodS: number | null | undefined, minFt: number): string | null {
  if (!isSteep(heightFt, periodS) || heightFt < minFt) return null;
  const p = n(periodS!);
  return `${n(heightFt)} ft at ${p} ${p === "1" ? "second" : "seconds"}: short, steep chop`;
}

/** The tallest steep hour in a forecast, the earliest when two tie. */
export function steepestHour(hours: readonly { valid_at: string; height_ft: number; period_s: number | null }[], minFt: number): { valid_at: string; text: string } | null {
  let best: { valid_at: string; height_ft: number; text: string } | null = null;
  for (const h of hours) {
    const text = chopLine(h.height_ft, h.period_s, minFt);
    if (text && (!best || h.height_ft > best.height_ft)) best = { valid_at: h.valid_at, height_ft: h.height_ft, text };
  }
  return best ? { valid_at: best.valid_at, text: best.text } : null;
}
