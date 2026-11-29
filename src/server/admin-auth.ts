import { NextResponse } from "next/server";
import { isAdmin } from "./admin";
import { userFrom, type AuthUser } from "./auth";
import { db, hasDb } from "./db";

/**
 * The owner behind an admin request, or the answer to send instead. Signed out is 401; signed in
 * but not in app_admins is 403. An admin route does nothing at all before this has passed.
 */
export async function adminFrom(request: Request): Promise<{ user: AuthUser } | NextResponse> {
  const user = await userFrom(request);
  if (!user) return NextResponse.json({ error: "Sign in to open the admin screens." }, { status: 401 });
  if (!hasDb()) return NextResponse.json({ error: "The admin screens are not available right now." }, { status: 503 });
  try {
    if (!(await isAdmin(db(), user.id))) return NextResponse.json({ error: "This area is for the owner." }, { status: 403 });
  } catch (err) {
    console.error("admin check failed", err);
    return NextResponse.json({ error: "The admin screens are not available right now." }, { status: 503 });
  }
  return { user };
}
export const NO_STORE = { "Cache-Control": "private, no-store" };
