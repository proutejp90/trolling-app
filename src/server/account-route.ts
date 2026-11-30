/** The two deletions share their checks: a signed-in angler who typed their own email. */
import { NextResponse } from "next/server";
import { z } from "zod";
import { emailMatches } from "@/lib/account";
import { userFrom, type AuthUser } from "./auth";
import { db, hasDb } from "./db";

const body = z.object({ email: z.string().max(320) }).strict();

export async function confirmedAngler(request: Request): Promise<{ user: AuthUser } | { refused: NextResponse }> {
  const user = await userFrom(request);
  if (!user) return { refused: NextResponse.json({ error: "Sign in first." }, { status: 401 }) };
  if (!hasDb()) return { refused: NextResponse.json({ error: "Not available right now. Nothing was deleted." }, { status: 503 }) };
  const read = body.safeParse(await request.json().catch(() => null));
  // The account's own email, from the sign-in records rather than the token alone.
  const stored = (await db().query("select email from auth.users where id = $1", [user.id])).rows[0]?.email ?? user.email;
  if (!read.success || !emailMatches(read.data.email, stored)) {
    return { refused: NextResponse.json({ error: "That is not the email you signed in with. Nothing was deleted." }, { status: 400 }) };
  }
  return { user };
}
