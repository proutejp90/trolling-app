/**
 * "Start a trip" from the dashboard opens the log at Start trip. The wish has to outlast a
 * sign-in, which can come back in another tab, so it is kept on the device for half an hour
 * and used once.
 */
const KEY = "start-trip-wanted";
export const START_INTENT_MINUTES = 30;
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Called when the log opens: remembers the wish if the address carries start=1, and says what the address should be without it. */
export function noteStartIntent(href: string, store: Store, now: number): string | null {
  const url = new URL(href);
  if (url.searchParams.get("start") !== "1") return null;
  try { store.setItem(KEY, String(now)); } catch { /* a phone that keeps nothing still opens the log */ }
  url.searchParams.delete("start");
  return `${url.pathname}${url.search}${url.hash}`;
}
/** Called once the angler is signed in: true when a recent wish is waiting. It is used up either way. */
export function takeStartIntent(store: Store, now: number): boolean {
  try {
    const at = Number(store.getItem(KEY));
    store.removeItem(KEY);
    return Number.isFinite(at) && at > 0 && now - at >= 0 && now - at <= START_INTENT_MINUTES * 60_000;
  } catch { return false; }
}
