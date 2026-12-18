import { NextResponse } from "next/server";
import { readBoardName, saveBoardName } from "@/server/board/entries";
import { db } from "@/server/db";
import { boardAngler, NO_STORE } from "../route-helpers";

export const dynamic = "force-dynamic";

/** The name the angler shows on boards. Past entries keep the name they were sent with. */
export async function GET(request: Request) {
  const who = await boardAngler(request);
  if ("refused" in who) return who.refused;
  return NextResponse.json({ name: await readBoardName(db(), who.user.id) }, { headers: NO_STORE });
}
export async function PUT(request: Request) {
  const who = await boardAngler(request);
  if ("refused" in who) return who.refused;
  const body = (await request.json().catch(() => null)) as { name?: unknown } | null;
  if (typeof body?.name !== "string") return NextResponse.json({ error: "Enter a board name." }, { status: 400 });
  const out = await saveBoardName(db(), who.user.id, body.name);
  return out.ok ? NextResponse.json({ name: out.name }, { headers: NO_STORE }) : NextResponse.json({ error: out.error }, { status: 400 });
}
