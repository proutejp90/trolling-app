import { NextResponse } from "next/server";
import { userFrom } from "@/server/auth";
import { boardStore } from "@/server/board/store";
import { db, hasDb } from "@/server/db";
import { currentTime } from "@/server/fetcher";
import { snapshotFromCache } from "@/server/log/snapshot";
import { applyOps, syncInput } from "@/server/log/sync";

export const dynamic = "force-dynamic";

/** The phone's queue of log entries, in order. Safe to send twice. */
export async function POST(request: Request) {
  const user = await userFrom(request);
  if (!user) return NextResponse.json({ error: "Sign in to log." }, { status: 401 });
  if (!hasDb()) return NextResponse.json({ error: "The log is not available right now." }, { status: 503 });
  const parsed = syncInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "The entries are not in the expected shape." }, { status: 400 });
  try {
    const now = currentTime();
    return NextResponse.json(await applyOps(db(), user.id, parsed.data.ops, now, { snapshot: snapshotFromCache(db(), now), removePhotos: async (paths) => { await boardStore()?.remove(paths); } }));
  } catch (err) {
    console.error("log sync failed", err);
    // Nothing is lost: the phone keeps its queue and sends it again.
    return NextResponse.json({ error: "Couldn't save the log. It is still on this phone and will be sent again." }, { status: 500 });
  }
}
