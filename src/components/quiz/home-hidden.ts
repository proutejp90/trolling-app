/**
 * Home sections hidden for now (owner, Dec 3 2026). Hidden, not deleted: set a flag back to false to bring the
 * section, and every link into it, back. See DECISIONS.md, "Home: three sections hidden for now".
 */
export const HOME_HIDDEN = {
  /** "Why the app thinks so", with the Run this today card's "Why this setup" link and the brief's rule chips. */
  why: true,
  /** The speed line or "Speed by lure type" chart at the top of Lure details. */
  speed: true,
  /** "Good to know" at the foot of Lure details. */
  goodToKnow: true,
  /** Each setup card's "Why this setup" fold, inside Lure details (owner, Dec 4 2026). */
  setupWhy: true,
  /** The "Ask about today" card under the answer. The Ask Waypoint button at the foot of the screen stays. */
  askToday: true,
} as const;
