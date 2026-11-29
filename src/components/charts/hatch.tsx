/**
 * The mark of a small sample: a 6px stripe at 45° of the mark's own colour and surface-2. In an
 * SVG it is a pattern, defined once per chart and used as a fill; on an HTML cell it is the
 * .viz-hatch class with --hatch set to the cell's colour.
 */
export function HatchDefs({ id, color }: { id: string; color: string }) {
  return (
    <defs>
      <pattern id={id} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="6" height="6" fill="var(--surface-2)" />
        <rect width="3" height="6" fill={color} />
      </pattern>
    </defs>
  );
}
export const hatchId = (id: string) => `hatch-${id.replace(/[^a-zA-Z0-9]/g, "")}`;
/** A ramp step as a colour. 0 is nothing: an empty cell. */
export const vizColor = (step: number) => (step <= 0 ? "var(--surface-1)" : `var(--viz-${Math.min(5, Math.round(step))})`);
