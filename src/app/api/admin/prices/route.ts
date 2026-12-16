import { NextResponse } from "next/server";
import { adminFrom, NO_STORE } from "@/server/admin-auth";
import { db } from "@/server/db";
import { currentTime } from "@/server/fetcher";
import { act, queue, QUEUE_TABS, type QueueAction, type QueueTab } from "@/server/prices/admin";

export const dynamic = "force-dynamic";

/** One tab of the price review queue (docs/PRICES.md, B3). Owner only. */
export async function GET(request: Request) {
  const who = await adminFrom(request);
  if (who instanceof NextResponse) return who;
  const tab = new URL(request.url).searchParams.get("tab") ?? "proposed";
  if (!QUEUE_TABS.includes(tab as QueueTab)) return NextResponse.json({ error: "No such tab." }, { status: 400 });
  try {
    return NextResponse.json(await queue(db(), tab as QueueTab, who.user.id, currentTime()), { headers: NO_STORE });
  } catch (err) {
    console.error("admin price queue failed", err);
    return NextResponse.json({ error: "Couldn't load. Try again." }, { status: 500 });
  }
}

const ACTIONS = ["confirm", "pick", "reject", "not_in_catalog", "ignore", "undo"];

/** One decision in the queue: confirm, pick another lure, reject, not in catalog, ignore, or undo the last one. Owner only. */
export async function POST(request: Request) {
  const who = await adminFrom(request);
  if (who instanceof NextResponse) return who;
  let body: QueueAction;
  try { body = (await request.json()) as QueueAction; } catch { return NextResponse.json({ error: "That wasn't an action." }, { status: 400 }); }
  if (!body || typeof body !== "object" || !ACTIONS.includes(body.action)) return NextResponse.json({ error: "That wasn't an action." }, { status: 400 });
  try {
    const out = await act(db(), who.user.id, body, currentTime());
    return NextResponse.json(out, { status: out.ok ? 200 : 409, headers: NO_STORE });
  } catch (err) {
    console.error("admin price action failed", err);
    return NextResponse.json({ error: "Couldn't save. Try again." }, { status: 500 });
  }
}
