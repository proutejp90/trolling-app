/**
 * The arc maths for Waterline's Gauge: a 270° ring with a live arc showing where a value, or a
 * range, sits on its scale. The ring is drawn with pathLength 100, so the 270° track is 75 long.
 */
export interface Scale { min: number; max: number }
/** Speed at the lure, in mph: the scale Waterline's Gauge README sets. */
export const SPEED_SCALE: Scale = { min: 1.0, max: 4.0 };
export const TRACK = 75;
/** A single value draws as a short arc, 2% of the track's scale. */
const POINT = 0.02 * TRACK;

const share = (v: number, s: Scale) => Math.min(1, Math.max(0, (v - s.min) / (s.max - s.min)));

/** The live arc for a range (or a single value, when min equals max): its dash length and its dash offset. */
export function gaugeArc(range: { min: number; max: number }, scale: Scale = SPEED_SCALE): { length: number; offset: number } {
  const from = share(Math.min(range.min, range.max), scale), to = share(Math.max(range.min, range.max), scale);
  const length = Math.max(POINT, (to - from) * TRACK);
  // A point at the very top of the scale is pulled back so its arc stays on the track.
  const start = Math.min(from * TRACK, TRACK - length);
  const round = (n: number) => Math.round(n * 100) / 100;
  // No signed zero: the offset goes straight into an SVG attribute.
  return { length: round(length), offset: round(-start) || 0 };
}
