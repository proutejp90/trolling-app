/**
 * Who is asking. The log belongs to one angler, so every log request carries the sign-in token
 * Supabase gave that angler's phone. The app checks the token's signature against the project's
 * published keys and takes the angler's id from it, never from the request body.
 */
import { createPublicKey, verify, type JsonWebKey } from "node:crypto";
import { fetchText } from "./fetcher";

export interface Jwks { keys: (JsonWebKey & { kid?: string })[] }
export interface AuthUser { id: string; email: string | null }
type Read = { user: AuthUser } | { refused: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const decode = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as Record<string, unknown>;
const header = (token: string) => { try { return decode(token.split(".")[0] ?? ""); } catch { return null; } };

/** The angler a token names, or why it was refused. The reason is for logs, never for the caller. */
export function readSupabaseToken(token: string, jwks: Jwks, expected: { issuer: string; now: Date }): Read {
  const parts = token.split(".");
  if (parts.length !== 3) return { refused: "not a token" };
  let head: Record<string, unknown>, claims: Record<string, unknown>;
  try { head = decode(parts[0]!); claims = decode(parts[1]!); } catch { return { refused: "not a token" }; }
  if (head.alg !== "ES256" && head.alg !== "RS256") return { refused: "wrong algorithm" };
  const jwk = jwks.keys.find((k) => k.kid === head.kid);
  if (!jwk) return { refused: "unknown signing key" };
  let signed = false;
  try {
    const key = createPublicKey({ key: jwk, format: "jwk" });
    const data = Buffer.from(`${parts[0]}.${parts[1]}`), sig = Buffer.from(parts[2]!, "base64url");
    signed = head.alg === "ES256" ? verify("sha256", data, { key, dsaEncoding: "ieee-p1363" }, sig) : verify("RSA-SHA256", data, key, sig);
  } catch { return { refused: "bad signature" }; }
  if (!signed) return { refused: "bad signature" };
  return readClaims(claims, expected);
}

function readClaims(claims: Record<string, unknown>, expected: { issuer: string; now: Date }): Read {
  if (claims.iss !== expected.issuer) return { refused: "wrong issuer" };
  if (typeof claims.exp !== "number" || claims.exp < expected.now.getTime() / 1000) return { refused: "expired" };
  if (claims.aud !== "authenticated") return { refused: "wrong audience" };
  if (claims.role !== "authenticated" || claims.is_anonymous === true) return { refused: "not signed in" };
  if (typeof claims.sub !== "string" || !UUID.test(claims.sub)) return { refused: "no user" };
  return { user: { id: claims.sub.toLowerCase(), email: typeof claims.email === "string" ? claims.email : null } };
}

const projectUrl = () => (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");

async function projectKeys(): Promise<Jwks> {
  const res = await fetchText(`${projectUrl()}/auth/v1/.well-known/jwks.json`, { key: "supabase/jwks", cacheMs: 600_000 });
  if (res.status !== 200) throw new Error(`Supabase keys answered ${res.status}`);
  return JSON.parse(res.body) as Jwks;
}

/** Answers from the project about a shared-secret token, kept a few minutes so a sync does not ask per entry. */
const asked = new Map<string, { until: number; user: AuthUser | null }>();

/**
 * A project that signs with a shared secret publishes no keys, and the app does not hold the
 * secret. For those tokens the project itself is asked who the token belongs to.
 */
async function askProject(token: string, now: Date): Promise<AuthUser | null> {
  const hit = asked.get(token);
  if (hit && hit.until > now.getTime()) return hit.user;
  const res = await fetchText(`${projectUrl()}/auth/v1/user`, { key: "supabase/user", retries: 1, timeoutMs: 8_000, headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "", Authorization: `Bearer ${token}` } });
  let user: AuthUser | null = null;
  if (res.status === 200) {
    const body = JSON.parse(res.body) as { id?: unknown; email?: unknown; is_anonymous?: unknown; aud?: unknown };
    if (typeof body.id === "string" && UUID.test(body.id) && body.is_anonymous !== true && body.aud === "authenticated") user = { id: body.id.toLowerCase(), email: typeof body.email === "string" ? body.email : null };
  }
  if (asked.size > 500) asked.clear();
  asked.set(token, { until: now.getTime() + 300_000, user });
  return user;
}

/** The signed-in angler behind a request, or null. Never throws: a failed check is "not signed in". */
export async function userFrom(request: Request, now = new Date()): Promise<AuthUser | null> {
  const token = /^Bearer (.+)$/i.exec(request.headers.get("authorization") ?? "")?.[1] ?? "";
  if (!token || !projectUrl()) return null;
  try {
    if (header(token)?.alg === "HS256") return await askProject(token, now);
    const read = readSupabaseToken(token, await projectKeys(), { issuer: `${projectUrl()}/auth/v1`, now });
    if ("refused" in read) { console.warn("sign-in token refused:", read.refused); return null; }
    return read.user;
  } catch (err) {
    console.error("could not check a sign-in token", err);
    return null;
  }
}
