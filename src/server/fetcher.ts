/**
 * The one door to the outside. Every external fetch goes through here so it
 * gets a timeout, retries, a short in-process cache, an identifying User-Agent,
 * and a recorded-fixture mode for tests.
 *
 *   FIXTURES=replay:<set>  read fixtures/<set>/<key>.json, never touch the network
 *   FIXTURES=record:<set>  fetch live, then write that file
 *
 * Tests always replay. A missing fixture in replay mode is an error, not a fetch.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export interface Fetched { status: number; body: string; /** Only the headers asked for with `keepHeaders`, names in lower case. */ headers?: Record<string, string> }
export interface FetchOptions {
  /** Stable name for this request, independent of dates in the URL. Doubles as the fixture file name. */
  key: string;
  timeoutMs?: number;
  retries?: number;
  cacheMs?: number;
  headers?: Record<string, string>;
  /** "manual" hands a redirect back as its 3xx answer instead of following it. The store work uses it so it never leaves a store's own domain. */
  redirect?: "follow" | "manual";
  /** Return a 429 or a server error as the answer it is, with no retry. For a caller with its own rules about waiting. */
  anyStatus?: boolean;
  /** Response headers to hand back and to keep in a fixture. Nothing else from the headers is kept. */
  keepHeaders?: string[];
}

const cache = new Map<string, { at: number; value: Fetched }>();
const fixtureMode = () => {
  const [mode, set] = (process.env.FIXTURES ?? "").split(":");
  return (mode === "replay" || mode === "record") && set ? { mode, set } : null;
};
const fixturePath = (set: string, key: string) => join(process.cwd(), "fixtures", set, `${key.replace(/[^A-Za-z0-9._/-]/g, "_")}.json`);

/** In replay mode the clock can be pinned so fixtures line up with "now". Ignored otherwise. */
export function currentTime(): Date {
  const fixed = process.env.FIXED_NOW;
  return fixed && fixtureMode()?.mode === "replay" ? new Date(fixed) : new Date();
}

export async function fetchText(url: string, opts: FetchOptions): Promise<Fetched> {
  const fx = fixtureMode();
  if (fx?.mode === "replay") {
    const path = fixturePath(fx.set, opts.key);
    if (!existsSync(path)) throw new Error(`No fixture for ${opts.key} in set ${fx.set}. Tests never call live APIs.`);
    const { status, body, headers } = JSON.parse(readFileSync(path, "utf8")) as Fetched;
    return opts.keepHeaders ? { status, body, headers: headers ?? {} } : { status, body };
  }

  const hit = cache.get(url);
  if (hit && opts.cacheMs && Date.now() - hit.at < opts.cacheMs) return hit.value;

  const retries = opts.retries ?? 2;
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": process.env.NWS_USER_AGENT ?? "conditions-recommender", Accept: "*/*", ...opts.headers },
        signal: AbortSignal.timeout(opts.timeoutMs ?? 20_000),
        redirect: opts.redirect ?? "follow",
      });
      // A 404 is an answer (a buoy pulled for winter), not a failure. Retry only server errors and rate limits.
      if (!opts.anyStatus && (res.status >= 500 || res.status === 429)) throw new Error(`HTTP ${res.status}`);
      const value: Fetched = { status: res.status, body: await res.text() };
      if (opts.keepHeaders) {
        value.headers = {};
        for (const name of opts.keepHeaders) { const v = res.headers.get(name); if (v !== null) value.headers[name.toLowerCase()] = v; }
      }
      cache.set(url, { at: Date.now(), value });
      if (fx?.mode === "record") {
        const path = fixturePath(fx.set, opts.key);
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, JSON.stringify({ url, recorded_at: new Date().toISOString(), ...value }, null, 1));
      }
      return value;
    } catch (err) {
      lastError = err;
      if (attempt < retries) await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
    }
  }
  // Node says only "fetch failed"; the reason (no such host, refused, a bad certificate) is in the cause.
  const cause = lastError instanceof Error && lastError.cause instanceof Error ? (lastError.cause as Error & { code?: unknown }) : null;
  const why = cause ? `: ${typeof cause.code === "string" ? cause.code : cause.message}` : "";
  throw new Error(`Fetch failed for ${opts.key}: ${lastError instanceof Error ? lastError.message : String(lastError)}${why}`);
}

export interface FetchedBytes { status: number; contentType: string; bytes: Uint8Array }

/**
 * A picture or other file, for the catalog seed job. One try and no cache: the job asks for each
 * link once. A fixture holds the bytes as base64. A download over `maxBytes` is refused.
 */
export async function fetchBytes(url: string, opts: { key: string; timeoutMs?: number; maxBytes: number }): Promise<FetchedBytes> {
  const fx = fixtureMode();
  const path = fx ? fixturePath(fx.set, opts.key) : "";
  if (fx?.mode === "replay") {
    if (!existsSync(path)) throw new Error(`No fixture for ${opts.key} in set ${fx.set}. Tests never call live APIs.`);
    const f = JSON.parse(readFileSync(path, "utf8")) as { status: number; content_type: string; base64: string };
    return { status: f.status, contentType: f.content_type, bytes: new Uint8Array(Buffer.from(f.base64, "base64")) };
  }
  let res: Response;
  try {
    res = await fetch(url, { headers: { "User-Agent": process.env.NWS_USER_AGENT ?? "conditions-recommender", Accept: "image/*" }, signal: AbortSignal.timeout(opts.timeoutMs ?? 30_000) });
  } catch (err) {
    throw new Error(`Fetch failed for ${opts.key}: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (Number(res.headers.get("content-length") ?? 0) > opts.maxBytes) throw new Error(`Fetch refused for ${opts.key}: the file is too large`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.byteLength > opts.maxBytes) throw new Error(`Fetch refused for ${opts.key}: the file is too large`);
  const value = { status: res.status, contentType: res.headers.get("content-type") ?? "", bytes };
  if (fx?.mode === "record") {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify({ url, recorded_at: new Date().toISOString(), status: value.status, content_type: value.contentType, base64: Buffer.from(bytes).toString("base64") }));
  }
  return value;
}

/**
 * Sends a file to the app's own storage. Never runs while fixtures replay: a test keeps its
 * files in memory. The key is the caller's secret and goes nowhere but the header.
 */
export async function putBytes(url: string, bytes: Uint8Array, opts: { contentType: string; bearer?: string; headers?: Record<string, string> }): Promise<{ status: number; body: string }> {
  if (fixtureMode()?.mode === "replay") throw new Error("Nothing is uploaded while fixtures replay.");
  const res = await fetch(url, {
    method: "POST", body: Buffer.from(bytes), signal: AbortSignal.timeout(30_000),
    headers: { "Content-Type": opts.contentType, ...(opts.bearer ? { Authorization: `Bearer ${opts.bearer}` } : {}), ...opts.headers },
  });
  return { status: res.status, body: await res.text() };
}

/**
 * A call to the app's own Supabase Storage (the port board's private photos, docs/PORT-BOARD.md). Never runs while
 * fixtures replay: tests keep their files in memory. The key is the caller's secret and goes nowhere but the headers.
 */
export async function storageCall(url: string, opts: { method: "GET" | "POST" | "DELETE"; key: string; bearer?: string; body?: Uint8Array | string; contentType?: string; headers?: Record<string, string>; maxBytes?: number }): Promise<{ status: number; bytes: Uint8Array }> {
  if (fixtureMode()?.mode === "replay") throw new Error("Storage is not called while fixtures replay.");
  const res = await fetch(url, {
    method: opts.method, signal: AbortSignal.timeout(30_000),
    body: opts.body === undefined ? undefined : typeof opts.body === "string" ? opts.body : Buffer.from(opts.body),
    headers: { apikey: opts.key, ...(opts.bearer ? { Authorization: `Bearer ${opts.bearer}` } : {}), ...(opts.contentType ? { "Content-Type": opts.contentType } : {}), ...opts.headers },
  });
  if (Number(res.headers.get("content-length") ?? 0) > (opts.maxBytes ?? 8_000_000)) throw new Error("Storage answered with a file that is too large.");
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.byteLength > (opts.maxBytes ?? 8_000_000)) throw new Error("Storage answered with a file that is too large.");
  return { status: res.status, bytes };
}
