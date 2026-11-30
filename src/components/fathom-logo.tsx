/**
 * Fathom's logo (docs/BRAND.md). The wordmark is FATHOM in Barlow ExtraBold over one bar the width of the word;
 * only the stretch under the O is lume. The mark is the F over a three-part bar, lume in the middle.
 * Colours are Waterline's tokens, so both follow Night, Day and Red light.
 */
export function FathomWordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`fathom-word ${className}`} role="img" aria-label="Fathom">
      <span aria-hidden="true">FATH</span>
      <span aria-hidden="true" className="fathom-word-o">O</span>
      <span aria-hidden="true">M</span>
    </span>
  );
}

/** The F and its bar on a 64 grid, drawn as shapes so it needs no font. */
export function FathomMark({ size = 32, label = "Fathom" }: { size?: number; label?: string }) {
  return (
    <svg viewBox="12 10 40 42" width={size} height={size} role="img" aria-label={label} className="fathom-mark">
      <rect x="23" y="14" width="7" height="26" rx="1" className="fathom-ink" />
      <rect x="23" y="14" width="19" height="6.5" rx="1" className="fathom-ink" />
      <rect x="23" y="24.5" width="16" height="6" rx="1" className="fathom-ink" />
      <rect x="17" y="45" width="12" height="4" rx="2" className="fathom-ink" />
      <rect x="32" y="45" width="6" height="4" rx="2" className="fathom-lume" />
      <rect x="41" y="45" width="6" height="4" rx="2" className="fathom-ink" />
    </svg>
  );
}
