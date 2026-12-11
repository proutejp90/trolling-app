import { NextResponse } from "next/server";
import { isAdmin } from "@/server/admin";
import { userFrom } from "@/server/auth";
import { db, hasDb } from "@/server/db";
import { logCatalog } from "@/server/log-catalog";

export const dynamic = "force-dynamic";

/**
 * Ports, lures and finishes for the log's pickers. Public, and kept on the phone so logging works with no signal.
 * An admin also gets the ports of a lake in testing; that answer is theirs alone and is not kept by a shared cache.
 */
export async function GET(request: Request) {
  if (!hasDb()) return NextResponse.json({ error: "The catalog is not available right now." }, { status: 503 });
  try {
    const q = db();
    let admin = false;
    try { const user = await userFrom(request); admin = Boolean(user && (await isAdmin(q, user.id))); } catch (err) { console.error("catalog: admin check failed", err); }
    return NextResponse.json(await logCatalog(q, { admin }), { headers: { "Cache-Control": admin ? "private, no-store" : "public, max-age=300", Vary: "Authorization" } });
  } catch (err) {
    console.error("catalog read failed", err);
    return NextResponse.json({ error: "Couldn't load the catalog. Try again." }, { status: 500 });
  }
}
