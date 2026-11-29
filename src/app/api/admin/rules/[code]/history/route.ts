import { NextResponse } from "next/server";
import { ruleHistory } from "@/server/admin";
import { adminFrom, NO_STORE } from "@/server/admin-auth";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";

/** A rule's versions, newest first. Owner only. */
export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const who = await adminFrom(request);
  if (who instanceof NextResponse) return who;
  try {
    return NextResponse.json({ history: await ruleHistory(db(), (await params).code) }, { headers: NO_STORE });
  } catch (err) {
    console.error("rule history failed", err);
    return NextResponse.json({ error: "Couldn't load the history. Try again." }, { status: 500 });
  }
}
