/** The sign-in token check, with key pairs made for the test. No network. */
import { createSign, generateKeyPairSync, type KeyObject } from "node:crypto";
import { describe, expect, it } from "vitest";
import { readSupabaseToken, type Jwks } from "../src/server/auth";

const ec = generateKeyPairSync("ec", { namedCurve: "P-256" });
const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 });
const stranger = generateKeyPairSync("ec", { namedCurve: "P-256" });
const jwks: Jwks = { keys: [{ ...ec.publicKey.export({ format: "jwk" }), kid: "e1" }, { ...rsa.publicKey.export({ format: "jwk" }), kid: "r1" }] };
const now = new Date("2026-11-28T15:40:00Z");
const issuer = "https://example.supabase.co/auth/v1";
const user = "7b0a3f0e-58a4-4c0e-9a39-0f1f6a3f2c11";
const good = { iss: issuer, aud: "authenticated", role: "authenticated", sub: user, email: "angler@example.com", exp: now.getTime() / 1000 + 600 };
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
function token(claims: object, opts: { key?: KeyObject; kid?: string; alg?: string } = {}) {
  const alg = opts.alg ?? "ES256";
  const body = `${b64({ alg, kid: opts.kid ?? (alg === "RS256" ? "r1" : "e1"), typ: "JWT" })}.${b64(claims)}`;
  const key = opts.key ?? (alg === "RS256" ? rsa.privateKey : ec.privateKey);
  const sig = alg === "RS256" ? createSign("RSA-SHA256").update(body).sign(key) : createSign("SHA256").update(body).sign({ key, dsaEncoding: "ieee-p1363" });
  return `${body}.${sig.toString("base64url")}`;
}
const read = (claims: object, opts = {}) => readSupabaseToken(token(claims, opts), jwks, { issuer, now });

describe("sign-in token", () => {
  it("accepts a token the project signed for a signed-in angler", () => {
    expect(read(good)).toEqual({ user: { id: user, email: "angler@example.com" } });
    expect(read(good, { alg: "RS256" })).toEqual({ user: { id: user, email: "angler@example.com" } });
  });

  it("refuses anything else", () => {
    expect(read({ ...good, exp: now.getTime() / 1000 - 1 })).toEqual({ refused: "expired" });
    expect(read({ ...good, iss: "https://other.supabase.co/auth/v1" })).toEqual({ refused: "wrong issuer" });
    expect(read({ ...good, aud: "anon" })).toEqual({ refused: "wrong audience" });
    expect(read({ ...good, role: "anon" })).toEqual({ refused: "not signed in" });
    expect(read({ ...good, is_anonymous: true })).toEqual({ refused: "not signed in" });
    expect(read({ ...good, sub: "not-a-uuid" })).toEqual({ refused: "no user" });
    expect(read(good, { key: stranger.privateKey })).toEqual({ refused: "bad signature" });
    expect(read(good, { kid: "zz" })).toEqual({ refused: "unknown signing key" });
    expect(read(good, { alg: "none" })).toEqual({ refused: "wrong algorithm" });
    expect(readSupabaseToken("sb_publishable_abc", jwks, { issuer, now })).toEqual({ refused: "not a token" });
    // Claims swapped after signing: another angler's id on a real signature.
    const [h, , s] = token(good).split(".");
    expect(readSupabaseToken(`${h}.${b64({ ...good, sub: "11111111-1111-4111-8111-111111111111" })}.${s}`, jwks, { issuer, now })).toEqual({ refused: "bad signature" });
  });

  it("a token signed with a shared secret is never trusted on its word", () => {
    // Older projects sign with a shared secret. The app does not hold it, so it must ask the project instead.
    expect(read(good, { alg: "HS256", key: ec.privateKey })).toEqual({ refused: "wrong algorithm" });
  });
});
