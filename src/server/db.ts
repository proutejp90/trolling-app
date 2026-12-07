import pg from "pg";

/** Anything with query(): the pool in the app, a client inside a test transaction. */
export type Queryable = Pick<pg.Pool, "query">;

let pool: pg.Pool | null = null;

/** Without DATABASE_URL the app still runs: bundled rules, no live conditions. */
export const hasDb = () => Boolean(process.env.DATABASE_URL);

/**
 * Supabase's session pooler takes 15 clients in all, and every running copy of the server holds its own. Two each,
 * given back after five idle seconds, leaves room when a deploy has old and new copies running side by side.
 */
export const POOL_OPTIONS = { max: 2, idleTimeoutMillis: 5_000, connectionTimeoutMillis: 10_000 } as const;

/** True when the pooler (or Postgres) refused the connection because it is full. Nothing has run when it says so. */
export function poolerFull(err: unknown): boolean {
  const message = err instanceof Error ? err.message : "";
  return /max clients reached|EMAXCONN|too many clients/i.test(message);
}

const WAITS_MS = [150, 400, 1000];
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** Runs `fn`; when the pooler is full, waits and tries again, three times at most. Any other error is passed on at once. */
export async function retryWhenFull<T>(fn: () => Promise<T>, wait: (ms: number) => Promise<void> = sleep): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try { return await fn(); } catch (err) {
      if (!poolerFull(err) || attempt >= WAITS_MS.length) throw err;
      await wait(WAITS_MS[attempt]!);
    }
  }
}

export function db(): pg.Pool {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
  if (!pool) {
    const made = new pg.Pool({ connectionString: process.env.DATABASE_URL, ...POOL_OPTIONS });
    // A full pooler refuses at connect, before any statement runs, so trying again repeats nothing.
    const query = made.query.bind(made) as (...args: unknown[]) => Promise<unknown>;
    const connect = made.connect.bind(made) as (...args: unknown[]) => Promise<pg.PoolClient>;
    made.query = ((...args: unknown[]) => retryWhenFull(() => query(...args))) as typeof made.query;
    // The pool's own query() calls connect() with a callback: that call goes straight through, and is retried as a query.
    made.connect = ((...args: unknown[]) => (args.length ? connect(...args) : retryWhenFull(() => connect()))) as typeof made.connect;
    // An idle connection the pooler closes must not take the server down.
    made.on("error", (err) => console.error("idle database connection failed", err.message));
    pool = made;
  }
  return pool;
}
