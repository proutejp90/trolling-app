/** Sign in with Google keeps only the email: name and picture never reach the database (docs/ACCOUNTS-PRIVACY.md, Sign-in). */
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const google = { iss: "https://accounts.google.com", sub: "1234", email: "google-test@example.com", email_verified: true, name: "Test Angler", full_name: "Test Angler", avatar_url: "https://example.com/a.png", picture: "https://example.com/a.png" };
const kept = { iss: google.iss, sub: google.sub, email: google.email, email_verified: true };

describe.skipIf(!url)("Google profile", () => {
  let db: pg.Client;
  const id = randomUUID();
  beforeAll(async () => { db = new pg.Client({ connectionString: url }); await db.connect(); await db.query("delete from auth.users where email = 'google-test@example.com'"); });
  afterAll(async () => { await db.query("delete from auth.users where id = $1", [id]); await db.end(); });

  it("drops name and picture from the user and the identity, on first sign-in and on every one after", async () => {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, google.email, google]);
    await db.query("insert into auth.identities (user_id, provider, identity_data) values ($1, 'google', $2)", [id, google]);
    const read = async () => (await db.query("select u.raw_user_meta_data as u, i.identity_data as i from auth.users u join auth.identities i on i.user_id = u.id where u.id = $1", [id])).rows[0];
    expect(await read()).toEqual({ u: kept, i: kept });
    await db.query("update auth.users set raw_user_meta_data = $2 where id = $1", [id, google]);
    await db.query("update auth.identities set identity_data = $2 where user_id = $1", [id, google]);
    expect(await read()).toEqual({ u: kept, i: kept });
  });
});
