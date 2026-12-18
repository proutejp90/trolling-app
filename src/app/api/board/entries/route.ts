import { NextResponse } from "next/server";
import { entryInput, myEntries, submitEntry } from "@/server/board/entries";
import { db } from "@/server/db";
import { currentTime } from "@/server/fetcher";
import { boardAngler, NO_STORE } from "../route-helpers";

export const dynamic = "force-dynamic";

/** My board entries, newest first. */
export async function GET(request: Request) {
  const who = await boardAngler(request);
  if ("refused" in who) return who.refused;
  try { return NextResponse.json({ entries: await myEntries(db(), who.store, who.user.id) }, { headers: NO_STORE }); } catch (err) {
    console.error("board entries read failed", err);
    return NextResponse.json({ error: "Couldn't load your entries. Try again." }, { status: 500 });
  }
}

/** Sends a logged fish for review. Nothing appears on a board until an admin approves it. */
export async function POST(request: Request) {
  const who = await boardAngler(request);
  if ("refused" in who) return who.refused;
  const read = entryInput.safeParse(await request.json().catch(() => null));
  if (!read.success) return NextResponse.json({ error: "Check the entry and try again." }, { status: 400 });
  try {
    const out = await submitEntry(db(), who.store, who.user.id, read.data, currentTime());
    return out.ok ? NextResponse.json({ entry: out.entry }, { status: 201, headers: NO_STORE }) : NextResponse.json({ error: out.error }, { status: out.status, headers: NO_STORE });
  } catch (err) {
    console.error("board entry send failed", err);
    return NextResponse.json({ error: "Couldn't send it. Nothing was saved. Try again." }, { status: 500 });
  }
}
