/** How a store's row reads on the admin Stores screen (docs/PRICES.md, B4). Pure, shared by the screen and its tests. */
/** A sync is late past 36 hours. An active store never read counts as late. */
export const SYNC_LATE_HOURS = 36;
export const syncLate = (s: { last_synced_at: string | Date | null; status: string }, now: Date): boolean =>
  s.status === "active" && (s.last_synced_at === null || now.getTime() - new Date(s.last_synced_at).getTime() > SYNC_LATE_HOURS * 3_600_000);

/** "3 hours ago", "2 days ago", "Never". */
export const syncedWords = (at: string | Date | null, now: Date): string => {
  if (at === null) return "Never";
  const min = Math.max(0, Math.round((now.getTime() - new Date(at).getTime()) / 60_000));
  if (min < 60) return min <= 1 ? "Just now" : `${min} minutes ago`;
  const h = Math.round(min / 60);
  if (h < 48) return h === 1 ? "1 hour ago" : `${h} hours ago`;
  return `${Math.round(h / 24)} days ago`;
};
