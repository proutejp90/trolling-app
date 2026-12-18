import { NextResponse } from "next/server";
import { deleteLog } from "@/server/account";
import { confirmedAngler } from "@/server/account-route";
import { db } from "@/server/db";
import { removeBoardFiles } from "@/server/board/entries";
import { boardStore } from "@/server/board/store";

export const dynamic = "force-dynamic";

/** Delete my log: every trip, pass, reading, note and recommendation. The account and its answers stay. */
export async function DELETE(request: Request) {
  const who = await confirmedAngler(request);
  if ("refused" in who) return who.refused;
  try {
    // The port board's photos go first: the row deletes below cascade to the entries but can't reach the files.
    { const store = boardStore(); if (store) await removeBoardFiles(db(), store, who.user.id); }
    const removed = await deleteLog(db(), who.user.id);
    return NextResponse.json({ deleted: "log", removed }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error("log delete failed", err);
    return NextResponse.json({ error: "Couldn't delete your log. Nothing was deleted. Try again." }, { status: 500 });
  }
}
