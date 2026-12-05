/** Words for the sign-in screen. No React, so they can be tested alone. */

/** What to tell the angler when the sign-in email could not be sent. */
export function signInError(err: { status?: number; code?: string; message?: string } | null, online: boolean): string {
  if (!online) return "You're offline. Sign in when you have a signal.";
  if (err?.status === 429 || err?.code === "over_email_send_rate_limit" || err?.code === "over_request_rate_limit") return "Too many sign-in emails. Wait a few minutes and try again.";
  if (err?.code === "email_address_invalid" || err?.code === "validation_failed") return "Enter an email address like name@example.com.";
  return "Couldn't send the sign-in email. Try again.";
}

/** A light check before asking Supabase: something, an @, a dot after it. */
export const looksLikeEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

/** "Aug 20" for a trip row, in the phone's own time zone. */
export const tripDay = (iso: string, timeZone?: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone });

/** "3 passes, 1 hit". */
export function tripCounts(passes: number, hits: number): string {
  const n = (count: number, unit: string, plural = `${unit}s`) => `${count} ${count === 1 ? unit : plural}`;
  return `${n(passes, "pass", "passes")}, ${n(hits, "hit")}`;
}

/** What to tell the angler when Google sign-in could not start. */
export function googleSignInError(online: boolean): string {
  if (!online) return "You're offline. Sign in when you have a signal.";
  return "Couldn't open Google sign-in. Try again, or use your email below.";
}
