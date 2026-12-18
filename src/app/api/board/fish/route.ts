import { NextResponse } from "next/server";
import { fishForBoard } from "@/server/board/entries";
import { db } from "@/server/db";
import { currentTime } from "@/server/fetcher";
import { boardAngler, NO_STORE } from "../route-helpers";

export const dynamic = "force-dynamic";

/** One of the angler's own logged fish, as Add your fish shows it, and whether it can go on a board. */
export async function GET(request: Request) {
  const who = await boardAngler(request);
  if ("refused" in who) return who.refused;
  const pass = new URL(request.url).searchParams.get("pass") ?? "";
  try {
    const fish = await fishForBoard(db(), who.user.id, pass, currentTime());
    if (!fish) return NextResponse.json({ error: "That fish hasn't reached your account yet. Let the log sync, then try again." }, { status: 404 });
    return NextResponse.json(fish, { headers: NO_STORE });
  } catch (err) {
    console.error("board fish read failed", err);
    return NextResponse.json({ error: "Couldn't load that fish. Try again." }, { status: 500 });
  }
}
