"use client";

/**
 * Continue with Google (docs/ACCOUNTS-PRIVACY.md, Sign-in). Sits above the email form on both sign-in screens.
 * It is a secondary button, so the email form keeps the screen's one lume button. Google sends the angler back
 * to `redirectTo`, where the Supabase client picks the session out of the address.
 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { googleSignInError } from "@/lib/sign-in";

export function GoogleSignIn({ redirectTo, onBeforeLeave }: { redirectTo: () => string; onBeforeLeave?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
