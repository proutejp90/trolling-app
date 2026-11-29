import { gaugeArc, SPEED_SCALE, TRACK, type Scale } from "@/lib/gauge";

/**
 * Waterline's Gauge: a 270° ring around the one number a screen is about. The numeral is always
 * printed; the ring only shows where it sits on its scale. No needle, no animation on load.
 */
export function Gauge({ label, range, unit, scale = SPEED_SCALE, digits = 1, describe }: {
  label: string; range: { min: number; max: number }; unit: string; scale?: Scale; digits?: number;
  /** What the gauge says, for anyone who cannot see it: the value and the scale. */
  describe: string;
}) {
  const arc = gaugeArc(range, scale);
  const text = range.min === range.max ? range.min.toFixed(digits) : `${range.min.toFixed(digits)}–${range.max.toFixed(digits)}`;
  const ring = { cx: 84, cy: 84, r: 70, pathLength: 100, transform: "rotate(135 84 84)" };
  return (
    <div className="wl-gauge" role="img" aria-label={describe}>
      <svg viewBox="0 0 168 168" aria-hidden="true">
        <circle className="track" {...ring} strokeDasharray={`${TRACK} 100`} />
        <circle className="live" {...ring} strokeDasharray={`${arc.length} 100`} strokeDashoffset={arc.offset} />
      </svg>
      <div className="wl-gauge-center" aria-hidden="true">
        <span className="wl-label">{label}</span>
        <span className="wl-num">{text}</span>
        <span className="wl-unit" style={{ margin: 0 }}>{unit}</span>
      </div>
    </div>
  );
}
