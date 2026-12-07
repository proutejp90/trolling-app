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

/** What a failed sign-in left in the address when the auth service sent the angler back. */
export interface SignInReturn { kind: "timed_out" | "link_expired" | "cancelled" | "failed"; title: string; message: string }
const RETURN_KEYS = ["error", "error_code", "error_description"] as const;
const paramsOf = (url: URL): URLSearchParams[] => [url.searchParams, new URLSearchParams(url.hash.replace(/^#/, ""))];

/**
 * Reads the error Supabase puts in the address, in the query, the hash or both. The words shown are the app's own:
 * the error's description comes from the address bar, so it is untrusted and is never shown.
 */
export function signInReturn(url: URL): SignInReturn | null {
  const all = paramsOf(url);
  const get = (k: string) => all.map((p) => p.get(k)).find((v) => v) ?? "";
  const error = get("error"), code = get("error_code");
  if (!error && !code) return null;
  if (code === "bad_oauth_state" || code === "bad_oauth_callback" || code === "flow_state_expired" || code === "flow_state_not_found")
    return { kind: "timed_out", title: "Sign-in timed out", message: "Google sign-in took too long to finish, so it was stopped. Nothing is wrong with your account. Try again." };
  if (code === "otp_expired")
    return { kind: "link_expired", title: "That link has run out", message: "A sign-in link works once and runs out after an hour. Ask for a new link." };
  if (error === "access_denied")
    return { kind: "cancelled", title: "Sign-in was cancelled", message: "You weren't signed in. Try again when you're ready." };
  return { kind: "failed", title: "Couldn't sign you in", message: "Something went wrong on the way back. Try again, or use the email link." };
}

/** The address with the sign-in error taken out of the query and the hash, and everything else kept. */
export function cleanReturnUrl(url: URL): string {
  const [query, hash] = paramsOf(url) as [URLSearchParams, URLSearchParams];
  const hadError = RETURN_KEYS.some((k) => hash.has(k));
  for (const k of RETURN_KEYS) { query.delete(k); hash.delete(k); }
  // A hash that carried the error is Supabase's, with nothing else worth keeping. Any other hash is the page's own.
  const q = query.toString(), h = hadError ? "" : url.hash;
  return `${url.pathname}${q ? `?${q}` : ""}${h}`;
}

/**
 * The app whose built-in browser this is, or null in a real browser. Google refuses to sign in inside these, and a
 * hand-off to Safari or Chrome part-way loses the sign-in's place, so the screens offer the email link there.
 */
export function inAppBrowser(userAgent: string): string | null {
  if (/FBAN\/Messenger|FB_IAB\/MESSENGER|FB_IAB\/Orca/i.test(userAgent)) return "Messenger";
  if (/FBAN|FBAV|FB_IAB/.test(userAgent)) return "Facebook";
  if (/Instagram/.test(userAgent)) return "Instagram";
  if (/\bLine\//.test(userAgent)) return "Line";
  if (/musical_ly|BytedanceWebview|TikTok/i.test(userAgent)) return "TikTok";
  if (/Snapchat/.test(userAgent)) return "Snapchat";
  if (/LinkedInApp/.test(userAgent)) return "LinkedIn";
  return null;
}
