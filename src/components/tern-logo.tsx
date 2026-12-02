/**
 * Tern's logo (docs/BRAND.md). The lockup is the word TERN in Barlow ExtraBold with a small lume tern leaving the
 * top of the N. The mark is the tern alone, for icons. Colours are Waterline's tokens, so both follow Night, Day and
 * Red light.
 */
/** The tern, 100 wide and 37.4 tall: wings up, notched tail. Drawn from the owner's bird (board "Tern · P5"). */
export const BIRD = "M56.1 37.3C56.1 37.3 53.9 33.6 53.9 33.6C53.9 33.6 51.7 37.3 51.7 37.3C51.7 37.3 49.6 36.4 49 36C48.4 35.7 48.3 35.4 47.9 35C47.6 34.5 47.5 33.5 46.7 32.9C45.9 32.3 43.7 31.6 42.6 30.8C41.5 30.1 40.1 28.8 39.4 27.9C38.6 27.1 37.9 26.1 37.5 25.2C37.1 24.3 37.1 22.7 36.5 21.9C36 21.1 34.9 20.2 34 19.6C33.1 18.9 32.1 18.2 30.6 17.5C29.1 16.7 25.4 15.2 24.1 14.4C22.8 13.7 22.4 12.8 21.8 12.4C21.3 12 22.3 12.2 20.6 11.7C19 11.2 13.2 9.9 10.9 9.2C8.7 8.5 7 7.7 5.6 6.9C4.2 6.1 2.4 4.7 1.6 4C0.8 3.2 0.3 2.3 0.1 1.9C-0.1 1.4 -0 1.3 0 1.1C0 0.9 0.1 0.7 0.2 0.6C0.3 0.4 0.7 0.1 0.9 0.1C1.1 -0 0.8 -0.3 1.5 0C2.3 0.3 4.9 1.7 6.2 2.2C7.4 2.7 7.5 2.9 9.9 3.2C12.2 3.5 19.6 4 21.7 4.3C23.8 4.5 23.1 4.5 23.8 4.8C24.6 5 25.9 5.6 26.7 6C27.6 6.5 27.8 6.5 29.5 7.7C31.2 8.9 37.9 14.2 37.9 14.2C37.9 14.2 38.5 13.6 38.9 13.4C39.4 13.3 39.7 12.8 41 13.2C42.2 13.7 46 16 47.3 16.5C48.5 17 48.3 16.6 49.1 16.5C49.9 16.4 50.8 16.6 52.6 15.8C54.4 15.1 59.5 12.3 61.2 11.6C62.8 10.9 62.9 11.1 63.5 11C64.1 10.8 64.2 10.8 65.3 10.8C66.4 10.8 68.5 10.8 70.8 11.2C73.1 11.5 77.8 12.6 80.3 13C82.9 13.5 85.8 13.8 87.7 14C89.7 14.2 91.7 14.4 93.4 14.4C95.1 14.3 98 13.7 99 13.7C99.9 13.7 99.7 14.1 99.9 14.4C100.1 14.6 100.1 15.1 100 15.4C99.9 15.8 99.5 16.2 99.1 16.5C98.7 16.8 98 17.3 97.4 17.6C96.8 17.9 96 18.2 95.1 18.5C94.1 18.8 92.3 19.3 91.1 19.5C89.9 19.7 88.1 19.9 86.9 20C85.8 20.1 84.7 20.2 83.4 20.1C82.2 20 79.9 19.7 78.8 19.6C77.7 19.6 77.2 19.4 76.3 19.7C75.4 20 74.5 21.1 72.7 21.7C70.8 22.3 66.7 22.8 63.9 23.7C61.1 24.7 53.9 28.1 53.9 28.1C53.9 28.1 53.7 28.3 53.9 28.7C54.1 29.2 54.6 30.2 55.2 31C55.8 31.8 57.5 33.4 58 34C58.5 34.7 58.6 35 58.7 35.3C58.8 35.6 58.7 36 58.6 36.2C58.5 36.4 58.5 36.6 58.2 36.8C57.8 37 56.1 37.3 56.1 37.3Z";
const BIRD_VIEWBOX = "0 0 100 37.4";

/** The lockup. Its size follows the font size: the word's cap height is 0.72em and the tern is 1.05em wide. */
export function TernLogo({ className = "" }: { className?: string }) {
  return (
    <span className={`tern-logo ${className}`} role="img" aria-label="Tern">
      <span className="tern-logo-word" aria-hidden="true">TERN</span>
      <svg viewBox={BIRD_VIEWBOX} className="tern-logo-bird" aria-hidden="true"><path d={BIRD} /></svg>
    </span>
  );
}

/** The tern alone, centred in a square, for icons and the desktop rail. */
export function TernMark({ size = 32, label = "Tern" }: { size?: number; label?: string }) {
  return (
    <svg viewBox="0 -31.3 100 100" width={size} height={size} role="img" aria-label={label} className="tern-mark">
      <path d={BIRD} className="tern-lume" />
    </svg>
  );
}
