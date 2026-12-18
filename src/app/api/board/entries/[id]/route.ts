import { NextResponse } from "next/server";
import { deleteEntry } from "@/server/board/entries";
import { db } from "@/server/db";
import { boardAngler, NO_STORE } from "../../route-helpers";

export const dynamic = "force-dynamic";

/** Deletes one of the angler's own entries and both its photos, at once, whatever its status. */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const who = await boardAngler(request);
  if ("refused" in who) return who.refused;
  const { id } = await params;
  try {
    return (await deleteEntry(db(), who.store, who.user.id, id)) ? NextResponse.json({ deleted: id }, { headers: NO_STORE }) : NextResponse.json({ error: "That entry isn't yours, or it's already gone." }, { status: 404 });
  } catch (err) {
    console.error("board entry delete failed", err);
    return NextResponse.json({ error: "Couldn't delete it. Try again." }, { status: 500 });
  }
}
