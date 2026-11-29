export interface TempBand { kind: "warm" | "target" | "cold"; label: string; from: number; to: number }

/**
 * Where a measured temperature profile is warmer than the target band, inside it, and colder,
 * by depth in feet. The crossings are read off the profile the same way the engine reads the
 * band's top: a straight line between the two readings either side. Nothing is guessed past the
 * deepest reading, and a profile that never crosses the band gives no bands at all.
 */
export function tempBands(profile: readonly { depth_ft: number; temp_f: number }[] | null | undefined, band: { min: number; max: number }): TempBand[] | null {
  if (!profile || profile.length < 3) return null;
  const p = [...profile].sort((a, b) => a.depth_ft - b.depth_ft);
  const top = p[0]!.depth_ft, bottom = p.at(-1)!.depth_ft;
  // The first depth at which the water is at or below a temperature.
  const reach = (temp: number): number | null => {
    if (p[0]!.temp_f <= temp) return top;
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1]!, b = p[i]!;
      if (a.temp_f > temp && b.temp_f <= temp) return Math.round(a.depth_ft + ((a.temp_f - temp) / (a.temp_f - b.temp_f)) * (b.depth_ft - a.depth_ft));
    }
    return null;
  };
  const enter = reach(band.max);
  if (enter === null) return null;
  // Colder than the band's bottom, not merely at it.
  const below = p.find((x) => x.temp_f < band.min) ? reach(band.min) : null;
  const leave = below ?? bottom;
  const range = `${band.min} to ${band.max} °F`;
  const out: TempBand[] = [];
  if (enter > top) out.push({ kind: "warm", label: `Warm, to ${enter} ft`, from: top, to: enter });
  if (leave > enter) out.push({ kind: "target", label: `${range}, ${enter} to ${leave} ft`, from: enter, to: leave });
  if (below !== null && bottom > below) out.push({ kind: "cold", label: `Cold, below ${below} ft`, from: below, to: bottom });
  return out.length >= 2 && out.some((b) => b.kind === "target") ? out : null;
}
