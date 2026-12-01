/**
 * Tern's logo (docs/BRAND.md). The stacked lockup is a four-point star over TERN in Barlow ExtraBold, over a
 * water line the width of the word with a short lume end. The mark is the star over the water line, for icons.
 * Colours are Waterline's tokens, so both follow Night, Day and Red light.
 */
const STAR = "M50 2C53 38 62 47 98 50C62 53 53 62 50 98C47 62 38 53 2 50C38 47 47 38 50 2Z";

/** The stacked lockup. Its size follows the font size: 1em is the height of the word's line box. */
export function TernLogo({ className = "" }: { className?: string }) {
  return (
    <span className={`tern-logo ${className}`} role="img" aria-label="Tern">
      <svg viewBox="0 0 100 100" className="tern-logo-star" aria-hidden="true"><path d={STAR} /></svg>
      <span className="tern-logo-word" aria-hidden="true">TERN</span>
      <span className="tern-logo-line" aria-hidden="true"><span /><span /></span>
    </span>
  );
}

/** The star over the water line, on a 100 grid: the line is as wide as the star and sits one arm width below it. */
export function TernMark({ size = 32, label = "Tern" }: { size?: number; label?: string }) {
  return (
    <svg viewBox="0 -2.5 100 100" width={size} height={size} role="img" aria-label={label} className="tern-mark">
      <g transform="translate(22 6) scale(.56)"><path d={STAR} className="tern-lume" /></g>
      <path d="M25 77H59" className="tern-ink-line" />
      <path d="M68 77H75" className="tern-lume-line" />
    </svg>
  );
}
