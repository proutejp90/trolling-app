/**
 * Asks a source for several things at once, a few at a time, so a job waits about as long as its
 * slowest request and not the sum of them. Each key fails alone: its error is kept and thrown where
 * the answer is used, so the caller's own per-station handling still names it.
 */
export interface Ahead<R> { take: (key: string) => R }

export const FETCH_AT_ONCE = 6;

export async function fetchAhead<R>(keys: string[], fetchOne: (key: string) => Promise<R>, atOnce = FETCH_AT_ONCE): Promise<Ahead<R>> {
  const todo = [...new Set(keys)];
  const done = new Map<string, { value: R } | { error: Error }>();
  let next = 0;
  const worker = async () => {
    while (next < todo.length) {
      const key = todo[next++]!;
      try { done.set(key, { value: await fetchOne(key) }); }
      catch (err) { done.set(key, { error: err instanceof Error ? err : new Error(String(err)) }); }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(atOnce, todo.length)) }, worker));
  return {
    take(key) {
      const got = done.get(key);
      if (!got) throw new Error(`${key} was never asked for`);
      if ("error" in got) throw got.error;
      return got.value;
    },
  };
}
