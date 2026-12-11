/**
 * Pulling a bottom sheet down (docs/MOTION-SPEC.md, Bottom sheet dragging). A pull can start anywhere on the sheet,
 * not only on its grab bar, as long as the content under the finger is at its top and the move is downward.
 */

/** How far the finger moves before the sheet decides between a pull and leaving it to the content. */
export const PULL_SLOP_PX = 8;

/** "wait" until the finger has moved; then "pull" the sheet, or "leave" the move to the content (scroll, swipe across). */
export function pullStarts({ dx, dy, scrolled }: { dx: number; dy: number; scrolled: boolean }): "wait" | "pull" | "leave" {
  if (Math.abs(dx) < PULL_SLOP_PX && Math.abs(dy) < PULL_SLOP_PX) return "wait";
  return dy > 0 && dy >= Math.abs(dx) && !scrolled ? "pull" : "leave";
}

/** Released past 30% of its height, or a quick downward flick of a real distance: the sheet closes. */
export function pullCloses({ dy, height, ms }: { dy: number; height: number; ms: number }): boolean {
  return dy > height * 0.3 || (dy >= 64 && dy / Math.max(1, ms) > 0.6);
}
