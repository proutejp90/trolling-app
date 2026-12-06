import { NextResponse } from "next/server";
import { isAdmin } from "@/server/admin";
import { userFrom } from "@/server/auth";
import { db, hasDb } from "@/server/db";
import { portsAndLakes } from "@/server/ports";

export const dynamic = "force-dynamic";

/**
 * The ports and lakes this visitor is offered (docs/LAKES-WALLEYE-SPEC.md, 1 and 2). A lake in testing is listed for
 * an admin only; everyone else, signed in or not, gets the public list the pages already carry.
 */
export async function GET(request: Request) {
  let admin = false;
  try {
    const user = await userFrom(request);
    admin = Boolean(user && hasDb() && (await isAdmin(db(), user.id)));
  } catch (err) { console.error("ports: admin check failed", err); }
  return NextResponse.json({ ...(await portsAndLakes({ admin })), admin }, { headers: { "Cache-Control": "private, no-store" } });
}
