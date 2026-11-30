/** Pure helpers for the account screens (docs/ACCOUNTS-PRIVACY.md). */

/** The typed email confirms a deletion only when it is the account's own, ignoring case and spaces at the ends. */
export function emailMatches(typed: string, actual: string | null): boolean {
  return Boolean(actual) && typed.trim().toLowerCase() === actual!.trim().toLowerCase();
}

interface StorageLike { readonly length: number; key(i: number): string | null; removeItem(key: string): void }

/**
 * What this phone keeps for the app besides the theme: saved answers, the last setup, the port
 * order, the offline log and its catalog, and remembered panels. Deleting the account clears them
 * all; deleting the log clears the log's own copy. The theme is a display choice and stays.
 */
export function clearPhone(storage: StorageLike, what: "log" | "account", userId: string): string[] {
  const keep = new Set(["theme"]);
  const logKeys = (k: string) => k === `trolling-log:${userId}` || k === "start-trip-wanted";
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (k !== null) keys.push(k); }
  const gone = keys.filter((k) => !keep.has(k) && (what === "account" || logKeys(k)));
  for (const k of gone) storage.removeItem(k);
  return gone;
}
