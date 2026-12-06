"use client";

/**
 * Continue with Google (docs/ACCOUNTS-PRIVACY.md, Sign-in). Sits above the email form on both sign-in screens.
 * It is a secondary button, so the email form keeps the screen's one lume button. Google sends the angler back
 * to `redirectTo`, where the Supabase client picks the session out of the address.
 */
import { useEffect, useState } from "react";
import { Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { googleSignInError, inAppBrowser } from "@/lib/sign-in";

export function GoogleSignIn({ redirectTo, onBeforeLeave }: { redirectTo: () => string; onBeforeLeave?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Read after the first draw: the server does not know which browser this is.
  const [inApp, setInApp] = useState<string | null>(null);
  useEffect(() => { setInApp(inAppBrowser(navigator.userAgent)); }, []);

  async function go() {
    setBusy(true); setError(null);
    try {
      const { supabase } = await import("@/lib/supabase");
      const sb = supabase();
      if (!sb) { setError("Sign-in is not set up on this copy of the app."); setBusy(false); return; }
      onBeforeLeave?.();
      const { error: failed } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: redirectTo() } });
      // On success the page leaves for Google, so busy stays on.
      if (failed) { setError(googleSignInError(navigator.onLine)); setBusy(false); }
    } catch {
      setError(googleSignInError(navigator.onLine)); setBusy(false);
    }
  }

  // Google refuses to sign in inside another app's browser, and a hand-off to Safari or Chrome part-way loses the
  // sign-in's place. The email link is opened from the mail app, in the phone's own browser, so it is offered here.
  if (inApp) {
    return (
      <div className="flex flex-col gap-2" data-in-app={inApp}>
        <p className="flex gap-2 text-small text-ink-2" role="note">
          <Info size={16} strokeWidth={2.5} aria-hidden="true" className="mt-1 shrink-0" />
          <span>You&apos;re in {inApp}&apos;s browser, where Google sign-in doesn&apos;t work. Use the email link below. To use Google, open this page in Safari or Chrome from the menu at the top.</span>
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <Button onClick={() => void go()} disabled={busy} className="google-btn">
        <GoogleG />
        <span>{busy ? "Opening Google…" : "Continue with Google"}</span>
      </Button>
      {error ? <p role="alert" className="text-small text-alert">{error}</p> : null}
      <p className="or-rule text-small text-ink-3" aria-hidden="true"><span>or</span></p>
    </div>
  );
}

/** Google's G, in its own colours as Google's sign-in rules ask (public/google-g.svg). In Red light it takes the text colour. */
function GoogleG() {
  return <span className="google-g" aria-hidden="true" />;
}
