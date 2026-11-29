"use client";

import { useEffect } from "react";

/** Every font file the page's styles declare, as absolute URLs. Read from the style sheets, because the built file names carry a hash. */
export function fontUrls(sheets: Iterable<CSSStyleSheet> = document.styleSheets): string[] {
  const urls = new Set<string>();
  for (const sheet of sheets) {
    let rules: CSSRuleList;
    try { rules = sheet.cssRules; } catch { continue; } // a sheet from another origin cannot be read
    for (const rule of rules) {
      if (rule.constructor.name !== "CSSFontFaceRule") continue;
      const src = (rule as CSSFontFaceRule).style.getPropertyValue("src");
      for (const m of src.matchAll(/url\((['"]?)([^'")]+\.woff2)\1\)/g)) urls.add(new URL(m[2]!, sheet.href ?? location.href).href);
    }
  }
  return [...urls];
}

/**
 * Registers the service worker that lets the app open with no signal, and hands it the fonts to
 * keep. Not in development, where it would serve stale code.
 */
export function OfflineReady() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => { /* the app works without it, only not offline */ });
    navigator.serviceWorker.ready.then((reg) => reg.active?.postMessage({ type: "precache", urls: fontUrls() })).catch(() => undefined);
  }, []);
  return null;
}
