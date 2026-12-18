import { NextResponse } from "next/server";
import { uploadSlots } from "@/server/board/entries";
import { boardAngler, NO_STORE } from "../route-helpers";

export const dynamic = "force-dynamic";

/**
 * Signed upload addresses for one or two photos (docs/PORT-BOARD.md, 3). The phone sends each photo straight to
 * storage; its bytes never pass through the app. Each address works once, for one path under the angler's own folder.
 */
export async function POST(request: Request) {
  const who = await boardAngler(request);
  if ("refused" in who) return who.refused;
  const body = (await request.json().catch(() => null)) as { count?: unknown } | null;
  const count = typeof body?.count === "number" ? body.count : 1;
  try { return NextResponse.json({ slots: await uploadSlots(who.store, who.user.id, count) }, { headers: NO_STORE }); } catch (err) {
    console.error("board upload slots failed", err);
    return NextResponse.json({ error: "Couldn't get ready to upload. Try again." }, { status: 500 });
  }
}
