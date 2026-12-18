/**
 * Where the port board's photos live (docs/PORT-BOARD.md, 3): the private `board-photos` bucket. Only the server
 * touches it, with the service key. The phone gets one signed upload address per photo, and short-lived read
 * addresses for its own photos; admins get them for every entry in the queue.
 *
 * Paths: incoming/<user>/<random>.jpg for what the phone uploads, entries/<user>/<entry>/fish.jpg and scale.jpg for
 * what the server has re-encoded and kept. Nothing in a path names a place.
 */
import { storageCall } from "../fetcher";
import { storageAuth, storageKeyProblem } from "../jobs/catalog-seed";

export const BOARD_BUCKET = "board-photos";
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

export interface BoardStore {
  /** A one-time address the phone PUTs one photo to. */
  signUpload(path: string): Promise<{ url: string }>;
  get(path: string): Promise<Uint8Array | null>;
  put(path: string, bytes: Uint8Array, contentType: string): Promise<void>;
  remove(paths: string[]): Promise<void>;
  /** A read address that stops working after `seconds`. */
  signRead(path: string, seconds: number): Promise<string>;
}

export const incomingPath = (userId: string, id: string) => `incoming/${userId}/${id}.jpg`;
export const entryPath = (userId: string, entryId: string, which: "fish" | "scale") => `entries/${userId}/${entryId}/${which}.jpg`;
/** A path the phone may hand back: one it was given, under its own user, nothing else. */
export const isOwnIncoming = (userId: string, path: string) => new RegExp(`^incoming/${userId}/[0-9a-f-]{36}\\.jpg$`).test(path);

/** Why storage can't be used here, or null. The answer names no secret. */
export function storageProblem(): string | null {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL, key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  if (!base || !key) return "Photo storage isn't set up on this server: NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are needed.";
  return storageKeyProblem(key);
}

/** The real bucket, over Supabase Storage's REST interface. */
export function supabaseBoardStore(): BoardStore {
  const base = `${(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "")}/storage/v1`;
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  const auth = storageAuth(key);
  const enc = (p: string) => p.split("/").map(encodeURIComponent).join("/");
  const call = (url: string, o: Omit<Parameters<typeof storageCall>[1], "key" | "bearer">) => storageCall(url, { ...o, key: auth.apikey, bearer: auth.bearer });
  const json = (b: Uint8Array) => JSON.parse(Buffer.from(b).toString("utf8")) as Record<string, string>;
  const fail = (what: string, r: { status: number; bytes: Uint8Array }) => new Error(`${what}: storage answered ${r.status} ${Buffer.from(r.bytes).toString("utf8").replace(/\s+/g, " ").slice(0, 200)}`);
  return {
    async signUpload(path) {
      const r = await call(`${base}/object/upload/sign/${BOARD_BUCKET}/${enc(path)}`, { method: "POST", body: "{}", contentType: "application/json" });
      if (r.status >= 300) throw fail("sign upload", r);
      return { url: `${base}${json(r.bytes).url}` };
    },
    async get(path) {
      const r = await call(`${base}/object/authenticated/${BOARD_BUCKET}/${enc(path)}`, { method: "GET", maxBytes: MAX_UPLOAD_BYTES + 1024 });
      if (r.status === 404 || r.status === 400) return null;
      if (r.status >= 300) throw fail("read", r);
      return r.bytes;
    },
    async put(path, bytes, contentType) {
      const r = await call(`${base}/object/${BOARD_BUCKET}/${enc(path)}`, { method: "POST", body: bytes, contentType, headers: { "x-upsert": "true" } });
      if (r.status >= 300) throw fail("write", r);
    },
    async remove(paths) {
      if (!paths.length) return;
      const r = await call(`${base}/object/${BOARD_BUCKET}`, { method: "DELETE", body: JSON.stringify({ prefixes: paths }), contentType: "application/json" });
      if (r.status >= 300) throw fail("remove", r);
    },
    async signRead(path, seconds) {
      const r = await call(`${base}/object/sign/${BOARD_BUCKET}/${enc(path)}`, { method: "POST", body: JSON.stringify({ expiresIn: seconds }), contentType: "application/json" });
      if (r.status >= 300) throw fail("sign read", r);
      return `${base}${json(r.bytes).signedURL}`;
    },
  };
}

/** The bucket in memory, for tests. */
export function memoryBoardStore(): BoardStore & { files: Map<string, { bytes: Uint8Array; type: string }> } {
  const files = new Map<string, { bytes: Uint8Array; type: string }>();
  return {
    files,
    async signUpload(path) { return { url: `memory://upload/${path}` }; },
    async get(path) { return files.get(path)?.bytes ?? null; },
    async put(path, bytes, type) { files.set(path, { bytes, type }); },
    async remove(paths) { for (const p of paths) files.delete(p); },
    async signRead(path, seconds) { return `memory://read/${path}?s=${seconds}`; },
  };
}

/**
 * The store the app uses: the real bucket when storage is set up; an in-process one when BOARD_STORE=memory, which
 * only the e2e build sets, so the flows can run with no network. Null when neither is there.
 */
let memory: ReturnType<typeof memoryBoardStore> | null = null;
export function boardStore(): BoardStore | null {
  if (process.env.BOARD_STORE === "memory") return memoryForApp();
  return storageProblem() ? null : supabaseBoardStore();
}
/** The e2e build's in-process store, with addresses the phone can reach on this server: /api/board/test-file. */
function memoryForApp(): BoardStore {
  const m = (memory ??= memoryBoardStore());
  const at = (path: string) => `/api/board/test-file?path=${encodeURIComponent(path)}`;
  return { ...m, signUpload: async (path) => ({ url: at(path) }), signRead: async (path) => at(path) };
}
export const memoryStoreForApp = () => (process.env.BOARD_STORE === "memory" ? (memory ??= memoryBoardStore()) : null);
