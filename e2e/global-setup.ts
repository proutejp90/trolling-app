/**
 * Sign-in for the e2e run. The app under test is built against a made-up Supabase project and,
 * in fixture replay, reads that project's signing keys from a fixture file. This makes a fresh
 * key pair for the run: the public half becomes the fixture, the private half signs the tokens
 * the tests use. Nothing here exists outside the test run, and no key is committed.
 */
import { generateKeyPairSync } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const KEY_DIR = join(process.cwd(), "fixtures", "autumn", "supabase");

export default function globalSetup() {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  mkdirSync(KEY_DIR, { recursive: true });
  writeFileSync(join(KEY_DIR, "jwks.json"), JSON.stringify({ status: 200, body: JSON.stringify({ keys: [{ ...publicKey.export({ format: "jwk" }), kid: "e2e", alg: "ES256", use: "sig" }] }) }));
  writeFileSync(join(KEY_DIR, "e2e-private.pem"), privateKey.export({ format: "pem", type: "pkcs8" }));
}
