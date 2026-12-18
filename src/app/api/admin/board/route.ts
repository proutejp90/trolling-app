import { NextResponse } from "next/server";
import { review, reviewQueue, type ReviewAction } from "@/server/board/admin";
import { boardStore } from "@/server/board/store";
import { adminFrom, NO_STORE } from "@/server/admin-auth";
import { db } from "@/server/db";
import { currentTime } from "@/server/fetcher";

export const dynamic = "force-dynamic";

/** The port board's review queue (docs/PORT-BOARD.md, 6). Owner only. */
export async function GET(request: Request) {
  const who = await adminFrom(request);
  if (who instanceof NextResponse) return who;
  const store = boardStore();
  if (!store) return NextResponse.json({ error: "Photo storage isn't set up on this server." }, { status: 503 });
  try { return NextResponse.json(await reviewQueue(db(), store, who.user.id), { headers: NO_STORE }); } catch (err) {
    console.error("board queue failed", err);
    return NextResponse.json({ error: "Couldn't load. Try again." }, { status: 500 });
  }
}

const ACTIONS = ["approve", "weighed", "reject", "undo"];
/** One decision: approve, approve and mark Weighed, reject with a reason, or undo the last one. Owner only. */
export async function POST(request: Request) {
  const who = await adminFrom(request);
  if (who instanceof NextResponse) return who;
  const body = (await request.json().catch(() => null)) as ReviewAction | null;
  if (!body || typeof body !== "object" || !ACTIONS.includes(body.action)) return NextResponse.json({ error: "That wasn't an action." }, { status: 400 });
  try {
    const out = await review(db(), who.user.id, body, currentTime());
    return NextResponse.json(out, { status: out.ok ? 200 : 409, headers: NO_STORE });
  } catch (err) {
    console.error("board review failed", err);
    return NextResponse.json({ error: "Couldn't save. Try again." }, { status: 500 });
  }
}
