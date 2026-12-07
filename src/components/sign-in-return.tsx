"use client";

/**
 * A sign-in that failed comes back with the auth service's error in the address (docs/ACCOUNTS-PRIVACY.md, Sign-in).
 * This takes the error out of the address, says what happened in the app's own words and offers another try.
 * It sits in the layout, so it answers on whichever page the angler is sent back to.
 */
import { useEffect, useState } from "react";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cleanReturnUrl, signInReturn, type SignInReturn as Return } from "@/lib/sign-in";

export function SignInReturn() {
  const [failed, setFailed] = useState<Return | null>(null);
  const [onLog, setOnLog] = useState(false);
  useEffect(() => {
    const url = new URL(window.location.href);
    const found = signInReturn(url);
    if (!found) return;
    // Before anything else reads the address: a reload or a shared link must not bring the error back.
    window.history.replaceState(window.history.state, "", cleanReturnUrl(url));
    setOnLog(url.pathname === "/log");
    setFailed(found);
  }, []);
  if (!failed) return null;
  return (
    <div className="signin-return wl-glass-panel" role="alert" data-signin-return={failed.kind}>
      <TriangleAlert size={20} strokeWidth={2.5} aria-hidden="true" className="signin-return-icon" />
      <div className="signin-return-words">
        <p className="text-ui text-ink">{failed.title}</p>
        <p className="text-small text-ink-2">{failed.message}</p>
      </div>
      <div className="signin-return-actions">
        {/* The sign-in screen is the log's. Already there, closing this shows it. */}
        {onLog ? <Button onClick={() => setFailed(null)}>Try again</Button> : <a className="wl-btn wl-glass-control" href="/log">Try again</a>}
        <Button variant="quiet" onClick={() => setFailed(null)}>Close</Button>
      </div>
    </div>
  );
}
